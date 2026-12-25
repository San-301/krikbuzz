# Krikbuzz Live

A real-time cricket match centre with grounded AI. Fans get a live scoreboard, ball-by-ball commentary, over predictions, a leaderboard, moderated fan chat and “Ask the Match”. A built-in simulator keeps the `demo` match live forever, with one delivery every 2.5 seconds.

Built for the full-stack problem statement. The stack was chosen for a fan-out-heavy live workload, not copied from the examples.

---

## Tech stack and why

| Layer | Choice | Why this choice |
| --- | --- | --- |
| Web client | React 18 + Vite + TypeScript, plain CSS | Small bundle, fast mobile first paint. No UI framework weight. |
| API | Node.js 22+ + TypeScript + Express 4 | One async runtime for HTTP, timers, WebSockets and AI calls. |
| Realtime | Native `ws` WebSocket server | The contract is a raw WebSocket with explicit `since` replay. Socket.IO adds a protocol layer we do not need and makes the replay contract harder to see. |
| Storage | **PostgreSQL** through `pg` (production), plus SQLite through Node’s built-in `node:sqlite` (zero-setup fallback) | Both implement one `DataStore` interface. PostgreSQL gives real row locks and shared storage for multiple instances. SQLite keeps local demos and tests zero-install. |
| Fan-out at scale | Optional Redis pub/sub (`REDIS_URL`) | Every API/WS node subscribes to a match channel. A ball is published once and each node fans it out to its own sockets. |
| Rate limit at scale | Redis sliding-window Lua script, with in-memory fallback | The 5-per-10-seconds chat limit must be shared when there are two instances. |
| AI | Provider adapter for Groq, Gemini, OpenRouter, BytePlus ModelArk or any OpenAI-compatible endpoint | No vendor SDK lock-in. No key means a grounded deterministic engine still answers and writes commentary. |
| Tests | Vitest + real HTTP/WebSocket clients | Contract tests run against a real server instance, not mocks. |

**Why not put everything in Next.js?** The simulator, persistent WebSocket hub and AI queue are long-lived server processes. A separate API process is simpler to scale horizontally behind a load balancer, and Vite gives a smaller client bundle.

**Why PostgreSQL, with SQLite as a fallback?** Scores, predictions and chat are relational and need unique constraints (one prediction per fan per over), transactions and ordered reads. PostgreSQL provides row locks so the ball simulator and prediction requests cannot race. SQLite is kept for a zero-setup demo and for fast local tests. Both stores use the same schema and pass the same contract tests. See [What breaks first at 100,000 fans](#what-breaks-first-at-100000-fans).

---

## Quick start

Requirements: Node.js **22.5 or newer** (for the built-in SQLite fallback). No database server is needed for the default local run. PostgreSQL is recommended for production and multi-instance scale-out; see the next section.

```bash
npm install
npm run dev
```

- Web app (Vite): <http://127.0.0.1:5173>
- API + WebSocket: <http://127.0.0.1:4000> (Vite proxies `/api` and `/ws`)
- Health: <http://127.0.0.1:4000/api/health>

Single-port production-style run:

```bash
npm run build
npm start        # tsx src/server/index.ts, serves dist/web + API + /ws on :4000
# or: npm run start:prod   (node dist/server/index.js)
```

Open <http://127.0.0.1:4000>. The simulator starts with the server.

### Use PostgreSQL (recommended for production)

PostgreSQL 14 or newer is recommended. On Windows, `psql` is often at `C:\Program Files\PostgreSQL\<version>\bin\psql.exe` if it is not on PATH.

1. Create a role and two databases (one for the app, one for tests) as the `postgres` user:

   ```sql
   CREATE USER krikbuzz WITH PASSWORD 'choose-a-strong-password';
   CREATE DATABASE krikbuzz OWNER krikbuzz;
   CREATE DATABASE krikbuzz_test OWNER krikbuzz;
   ```

   Run these in pgAdmin Query Tool, or with `psql -U postgres` in a terminal.

2. Copy `.env.example` to `.env` and set one line:

   ```dotenv
   DATABASE_URL=postgresql://krikbuzz:choose-a-strong-password@127.0.0.1:5432/krikbuzz
   ```

3. Start the server (`npm run dev` or `npm start`). On startup the server checks the connection and creates all tables and indexes automatically in schema `public` (or `PG_SCHEMA`). The console prints `Storage : postgres (PostgreSQL schema: public)` and `GET /api/meta` shows `storage.engine: "postgres"`.

4. Run the full contract suite against PostgreSQL:

   ```bash
   TEST_DATABASE_URL=postgresql://krikbuzz:choose-a-strong-password@127.0.0.1:5432/krikbuzz_test npm test
   ```

   Each test file creates its own temporary schema and drops it afterwards. The `public` schema of the test database is not changed.

When `DATABASE_URL` is set, PostgreSQL is the only store. When it is unset, the app uses SQLite at `DB_PATH`. The API, simulator and WebSocket logic are the same for both.

**Verified on PostgreSQL 19.0** using a temporary local instance on port 55432 (the default PostgreSQL service on port 5432 was not touched): the 25-test suite passes, the 50-client fan-out finished in 512 ms, a full two-innings cycle finished in 2.34 s, and the built server logged `Storage : postgres (PostgreSQL schema: public)`.

### Seeded admin

`POST /api/matches/:id/simulate` needs an admin token. On startup the server creates:

```text
email:    admin@krikbuzz.dev
password: admin123
```

Change these with `ADMIN_EMAIL`, `ADMIN_PASSWORD` and put a long random `JWT_SECRET` in `.env` before deploying. Signup always creates a **fan**; a role sent in the signup body is ignored.

### Optional LLM key

Without a key, the app runs in **instant grounded mode**: deterministic commentary, direct data answers, rule-based moderation and a data-engine innings summary. To turn on real LLM generation, copy `.env.example` to `.env` and set one provider:

```dotenv
# Groq (OpenAI-compatible)
LLM_PROVIDER=groq
GROQ_API_KEY=...
LLM_MODEL=llama-3.1-8b-instant

# or Gemini
# LLM_PROVIDER=gemini
# GEMINI_API_KEY=...
# LLM_MODEL=gemini-2.5-flash

# or OpenRouter
# LLM_PROVIDER=openrouter
# OPENROUTER_API_KEY=...
# LLM_MODEL=meta-llama/llama-3.3-70b-instruct:free

# or BytePlus ModelArk (OpenAI-compatible; use your endpoint/model id)
# LLM_PROVIDER=byteplus
# ARK_API_KEY=...
# BYTEPLUS_MODEL=<your-model-endpoint-id>
# BYTEPLUS_BASE_URL=https://ark.cn-beijing.volces.com/api/v3

# or any OpenAI-compatible endpoint
# LLM_PROVIDER=compatible
# LLM_API_KEY=...
# LLM_BASE_URL=...
# LLM_MODEL=...
```

All model calls have a timeout. If a call fails or times out, the stored instant fallback is kept. The live feed never waits for an LLM.

---

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | API/WS/web port. Non-positive values fall back to `4000`. |
| `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` in a container. |
| `NODE_ENV` | `development` | Runtime mode. |
| `CORS_ORIGIN` | `*` | Comma-separated allowed origins. |
| `DB_PATH` | `./data/krikbuzz.db` | SQLite file. Used only when `DATABASE_URL` is unset. |
| `DATABASE_URL` | unset | PostgreSQL connection string. When set, PostgreSQL replaces SQLite. |
| `PG_SCHEMA` | `public` | PostgreSQL schema for tables. Use lowercase letters, numbers and underscores only. |
| `JWT_SECRET` | dev secret (warned) | Bearer token signing key. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | see above | Seeded admin account. |
| `SIM_TICK_MS` | `2500` | Delay between automatic balls. Keep at or below `3000`. |
| `SIMULATOR_ENABLED` | `true` | Set `false` on extra API/WS nodes so only one simulator writes balls. |
| `REDIS_URL` | unset | Enables Redis pub/sub hub and shared rate limiter. |
| `LLM_PROVIDER` | auto-detect | `groq`, `gemini`, `openrouter`, `byteplus`, `compatible`. |
| `LLM_TIMEOUT_MS` | `6000` | Provider timeout. |

---

## API contract

Base URL: `http://127.0.0.1:4000`. JSON in and out. Protected routes use `Authorization: Bearer <token>`.

| Method and path | Auth | Response / notes |
| --- | --- | --- |
| `GET /api/health` | — | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{ email, password, name }` | — | `201 { token, user: { id, email, name, role } }`. Role is always `fan`. |
| `POST /api/auth/login` `{ email, password }` | — | `{ token, user }` |
| `GET /api/auth/me` | fan/admin | `{ user }` |
| `GET /api/matches` | — | `{ matches: MatchSnapshot[] }` |
| `GET /api/matches/:id` | — | `{ match: MatchSnapshot }` |
| `GET /api/matches/:id/balls?since=<seq>` | — | `{ balls: BallEvent[] }` — every ball with `seq > since`, ascending. Default `since=0`. |
| `WS /ws?matchId=<id>&since=<seq>` | — | JSON events. Every ball is `{ "type": "ball", "seq": <int>, ... }` with increasing `seq`. |
| `POST /api/matches/:id/predictions` `{ innings, over, bucket }` | fan/admin | `201 { prediction, target }`. `bucket` is `"0-5"`, `"6-10"` or `"11+"`. |
| `GET /api/matches/:id/predictions/me` | fan/admin | `{ predictions, target, cycle }` for the current cycle. |
| `GET /api/matches/:id/leaderboard` | — | `{ leaderboard: [{ rank, userId, name, score, correct, adjacent, scored, pending }], cycle }` |
| `GET /api/matches/:id/chat?limit=60` | — | `{ messages: ChatMessage[] }` last 60, oldest first. |
| `POST /api/matches/:id/chat` `{ text }` | fan/admin | `201 { message }`. Abuse returns **422**; 6th accepted message in 10 s returns **429** with `Retry-After`. |
| `POST /api/matches/:id/ask` `{ question }` | — | `{ answer, source }` where `source` is `data`, `llm` or `refusal`. |
| `POST /api/matches/:id/simulate` | **admin** | Default action delivers one ball now: `{ ok, ball, match }`. Optional body `{ "action": "stop" \| "start" \| "ball" }`. |
| `GET /api/matches/:id/summary/latest` | — | `{ summary }` — latest innings summary with exactly three highlights. |

### Indexing and shapes

- `innings` is `1` or `2`.
- `over` is **0-based** in the API and in stored balls. The UI shows `over + 1`. Always read `predictionTarget` from the match snapshot for the open prediction:
  ```json
  "predictionTarget": { "innings": 1, "over": 4, "label": "Innings 1 · Over 5" }
  ```
- `bucket` strings are exactly `"0-5"`, `"6-10"`, `"11+"`.
- Innings 1 uses the home team (`India`) batting first. The chase target is `innings1Runs + 1`.
- `<seq>` is per match, starts at `1`, and never goes backwards, including across demo cycles and server restarts.
- A demo cycle ends after both innings. The next ball starts a new cycle with `cycle + 1`, score `0/0`, and the next `seq`. Leaderboard points are cumulative for the match across cycles. Innings summaries are stored per cycle and innings.

### WebSocket behaviour

- With `since` present, the server replays every stored ball with `seq > since`, in order, before sending any live ball. With `since` absent, it sends live events only.
- Other event types: `chat`, `commentary` (LLM upgrade), `summary`, `leaderboard` (an over was scored), `result`.
- Slow clients: if `bufferedAmount` exceeds 2 MB, the socket closes with `1013`. Heartbeat ping/pong removes dead sockets every 30 s.
- Unknown match is rejected at upgrade with `404`; missing `matchId` or invalid `since` with `400`.

### MatchSnapshot highlights

`GET /api/matches/:id` includes:

- `score: { runs, wickets, overs, legalBalls, runRate, target?, runsNeeded?, ballsRemaining?, requiredRunRate?, equation? }`
- top-level aliases `runs`, `wickets`, `overs`, `runRate`, `currentOver`, `ballsInOver`, `lastSeq`
- `batters`, `bowler`, `thisOver`, `recentBalls` (last 40 of the cycle), `cycle`, `innings`, `phase`, `result`, `predictionTarget`
- `overs` counts **legal balls only**; wides and no-balls do not advance it.

---

## How the core requirements are met

### M1 — Auth and roles

- Passwords are hashed with bcrypt (10 rounds). Emails are lower-cased and unique.
- JWT payload carries `sub` and `role`, expires in 7 days. Auth middleware loads the user from storage on every request and uses that stored role. Admin is enforced by `requireAdmin`.
- Fan and admin UI paths are separate only for convenience; the server is the authority. `POST /simulate` returns `401` without a token and `403` for a fan.

### M2 — Live feed and data model

- Every delivery is stored in `balls` with `UNIQUE(match_id, seq)` and cumulative `score_runs`, `score_wickets`, `legal_balls`. The sequence is allocated inside the write transaction (`BEGIN IMMEDIATE` on SQLite; `SELECT ... FOR UPDATE` on `match_state` and `INSERT ... RETURNING` on PostgreSQL), so it cannot get stuck on a stale in-memory counter. The simulator serializes its own timer and admin deliveries in one queue.
- The simulator tracks strike, batting order, bowler rotation, legal balls, extras, wickets, target and innings transitions. `legal` is false for wides and no-balls, so the over continues.
- Over end: strike swaps, bowler overs increment, next bowler is chosen. Innings end: all out, overs complete, or target reached. A summary is queued. After the second innings the next ball starts a fresh cycle.
- `match_state` stores the latest read model snapshot so follower instances can serve the same scorecard.

### M3 — Realtime fan-out and reconnect replay

The reconnect path avoids the classic “missed a ball during replay” race:

1. Upgrade the WebSocket.
2. **Subscribe first** to the match hub (in Redis mode, wait for the Redis subscription to be ready). Live events that arrive now go into a small per-socket buffer.
3. Query `balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`.
4. Send every missed ball in order and update `lastSentSeq`.
5. Stop buffering, then flush the buffer, skipping any ball with `seq <= lastSentSeq`.
6. Switch to live delivery.

A live ball is published after the database commit. The hub serializes each event once; sockets receive the same JSON string. 50-client fan-out is covered by the contract test and completes in well under one second.

### M4 — Predictions and leaderboard

- `predictionTarget` is open:
  - before an over starts: that over;
  - while an over is in progress: the next over (so fans have the whole current over to predict);
  - during the last over of innings 1: innings 2, over 0;
  - during the last over of the chase: closed.
- A prediction is accepted only for `predictionTarget`. A wrong over, closed target or duplicate returns `409` with a specific code (`OVER_LOCKED`, `PREDICTIONS_CLOSED`, `ALREADY_PREDICTED`).
- Unique key: `(match_id, cycle, user_id, innings, over_no)`.
- **Atomic lock:** the prediction insert and the simulator's ball write both lock the same `match_state` row inside a transaction. The open target is read under that lock. If a ball starts the over first, the prediction sees the moved target and returns `409`. On SQLite, `BEGIN IMMEDIATE` gives the same ordering.
- When an over ends (or an innings ends mid-over), actual runs are summed from the deliveries of that over. Points: **10** exact bucket, **3** adjacent bucket, **0** otherwise. Scoring runs in the same database transaction before the ball is broadcast, so the leaderboard is already updated when clients see the ball.
- A `leaderboard` WebSocket event asks clients to refresh. The leaderboard is public; the UI highlights the logged-in fan.

### M5 — Fan chat

- All chat messages are stored in `chat_messages` and broadcast as `{ type: "chat", ... }`.
- **Moderation:** hard rule patterns block obvious abuse, slurs, threats and insults immediately. If an LLM is configured, subtle cases go to a moderation prompt that must return JSON `{ blocked, reason }`. A blocked message returns **422** `MODERATION_BLOCKED` and is not stored or broadcast. Blocked messages do not consume rate-limit allowance.
- **Rate limit:** 5 accepted messages per 10 seconds per fan per match. Memory limiter by default; Redis sorted-set sliding window when `REDIS_URL` is set. The 6th accepted message returns **429**, `Retry-After`, and `{ retryAfterMs }`.
- UI enforces 500 chars and handles 422/429 with clear messages. Reading chat is public; sending requires login.

### M6 — AI that stays grounded

**Commentary**

- Every stored ball gets a complete one-line commentary immediately, built only from that delivery and the resulting score.
- On the live path, the ball is inserted, committed and published **before** any LLM call. If a key is configured, a background queue generates a better one-line call from a small JSON object containing only delivery facts. The result updates storage and is pushed as `{ type: "commentary", seq, commentary }`. An upgraded line is rejected if it contains a number that is not in that delivery's JSON, so the model cannot add a fake milestone or speed.
- Slow or failed LLM calls leave the instant line in place. Commentary is one LLM call per ball, never per fan.

**Ask the Match**

1. A deterministic rules layer answers common questions directly from stored facts: top scorer, top wicket-taker, score, chase equation, run rate, current batters/bowler, leaderboard leader, sixes/fours, last ball, extras, prediction target, venue, teams, result, a named player's runs/wickets/strike rate/economy, and runs in a named over. These answers never touch an LLM.
2. Questions about outside topics (World Cup, IPL, career stats, weather, odds, years, etc.) are refused before keyword rules run.
3. Other questions go to the LLM with a strictly limited `FACTS JSON` built from SQLite for the current cycle: score, target, batters, bowlers, over summaries, recent balls, leaderboard, aggregates. The system prompt requires an exact refusal sentence when the facts do not contain the answer.
4. **Number guard:** every numeric token in the LLM answer must already exist in the facts object (recursively collected from numbers and strings). A new number rejects the answer and returns the refusal. The summary LLM output uses the same numeric guard.
5. Without a key, anything outside the rules is refused with: `I can only answer from the stored match data, and that is not in it.`

The UI labels each answer as “From stored data”, “AI · grounded in data” or “Not in stored data”.

**Innings summary (G2)**

When an innings ends, an instant summary with exactly three data highlights is stored and broadcast immediately. With an LLM key, a background call may upgrade it; length and number checks must pass before the upgrade is stored.

---

## Scale-out with Redis (G1)

The hub has two implementations behind `EventHub`: `LocalHub` and `RedisHub`. With `REDIS_URL`, every node subscribes to `krikbuzz:match:<matchId>`. A publish from the simulator node reaches every node, and each node writes once to each of its own sockets.

Run two instances sharing PostgreSQL and Redis:

```bash
# terminal 1 — owns the simulator
DATABASE_URL=postgresql://krikbuzz:PASSWORD@127.0.0.1:5432/krikbuzz \
  PORT=4000 REDIS_URL=redis://127.0.0.1:6379 SIMULATOR_ENABLED=true npm run start:prod

# terminal 2 — API + hub only
DATABASE_URL=postgresql://krikbuzz:PASSWORD@127.0.0.1:5432/krikbuzz \
  PORT=4001 REDIS_URL=redis://127.0.0.1:6379 SIMULATOR_ENABLED=false npm run start:prod
```

Put a load balancer in front of `:4000` and `:4001`. Both nodes read and write the same PostgreSQL tables. A WebSocket client can reconnect to either node: `since` replay comes from PostgreSQL and the Redis hub carries live events to both nodes. The chat limit uses the same Redis connection via a Lua sliding-window script. If Redis is unreachable at startup, the server logs a warning and falls back to the local hub. If Redis calls fail later, the rate limiter falls back to its local window.

Redis was not running in the development environment, so the local hub path is what the automated tests exercise. The Redis code is optional and isolated in `src/server/hub.ts` and `src/server/rateLimit.ts`.

In the simulator, only the node with `SIMULATOR_ENABLED=true` creates cycles and deliveries. Follower nodes read `match_state` for the scorecard and prediction target. If an admin calls `/simulate` on a follower, it returns `409 SIMULATOR_REMOTE`. The SQLite fallback is single-node only; do not share its file between two machines.

> Redis was not running in the development environment, so the local hub path is what the automated tests exercise. The Redis code is optional and isolated in `src/server/hub.ts` and `src/server/rateLimit.ts`.

---

## Bonus features

- **G1** — Redis pub/sub hub + shared Redis rate limiter, described above.
- **G2** — AI innings summary with three highlights, stored and broadcast when an innings ends. Covered by an automated full-cycle test in instant mode.
- **PWA / offline scorecard** — `public/manifest.webmanifest` and `public/sw.js` cache the app shell, hashed JS/CSS and API responses. The app also stores the last scorecard in `localStorage`. On a failed initial fetch it shows the saved scorecard with an offline banner; a WebSocket reconnect replays missed balls.
- **Wicket alerts** — bell button requests browser notification permission. When the app is open, each wicket produces a browser notification through the service worker. This is **not** a background Web Push server; true push needs VAPID keys, a subscription table and a server sender.
- **Voice Ask** — microphone button uses the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) where the browser supports it. The transcript fills the question box, then you send it. Unsupported browsers simply do not show the button.

---

## What breaks first at 100,000 fans

Ordered by when it hurts:

1. **Per-client snapshot fetches after every ball.** The current web client calls `GET /api/matches/:id` when a ball arrives to refresh batters and bowler figures. At 100k fans that is 100k reads every 2.5 s. First fix: the ball event already carries the new score; either include a small snapshot in the broadcast or keep the scoreboard state on the client and only refetch on over/innings boundaries. Cache the snapshot in Redis with a version per ball. This is the first thing to fix.
2. **Database write hot spots.** Each ball updates `balls`, scores predictions and rewrites the `match_state` snapshot in one transaction. Predictions and balls also lock the same `match_state` row. At 100k fans, prediction and chat writes make that row a bottleneck. Use PgBouncer, batch prediction scoring, partition `balls` and `chat_messages`, and move the hot snapshot to Redis. With the SQLite fallback, the single writer breaks much earlier.
3. **WebSocket node capacity.** Each socket costs file descriptor, memory and TLS state. Run many stateless WS nodes behind a load balancer (sticky sessions are not required because `since` makes reconnect work on any node). Our 2 MB slow-consumer cutoff protects memory. Use multiple Redis channels/shards for very hot matches or a stream/queue so one channel does not bottleneck a single Redis connection.
4. **Broadcast serialization and network egress.** The hub already serializes each event once per node. Past that, fan-out becomes a network problem: compress text at the proxy, use regional edges or a managed realtime service, and shard one match across several channels consumed by groups of nodes.
5. **LLM latency and cost.** Commentary is one queued call per ball, not per fan. At high traffic, sample LLM commentary (for example wickets, boundaries and end of over), cache player-safe prompts, and keep instant commentary for the rest. Chat moderation is per message and should stay on fast rules first; add a small local classifier before an LLM.
6. **Simulator single-writer and readiness.** There is one simulator. For multi-host deployments, replace the env flag with a Redis leader lease (SET NX PX with renewal) or run the simulator as its own service. The simulator serializes deliveries inside one process. Persisting the complete simulator state would also allow resuming an innings after a crash instead of starting a new cycle.
7. **Cold reconnect storms.** After a network blip, thousands of sockets reconnect with old `since` values. Replay queries and large send bursts are the spike. Cache recent balls per match in memory/Redis, cap replay batch size with pagination if needed, and rate-limit new upgrades at the edge.

---

## Tests

```bash
npm test          # 25 tests, 3 files (SQLite fallback)
npm run typecheck # server + web TypeScript
npm run build     # Vite web build + tsup server build

# Same contract suite against PostgreSQL. Each test file gets a temporary schema.
TEST_DATABASE_URL=postgresql://krikbuzz:PASSWORD@127.0.0.1:5432/krikbuzz_test npm test
```

Coverage:

- `tests/api.test.ts` — health contract, signup/login, role enforcement, admin-only simulate, balls `since`, **50 WebSocket clients receive a ball within 1 second**, reconnect replay order before live, prediction lock/duplicate/scoring/leaderboard, chat 422 moderation + broadcast + 429 rate limit, Ask the Match grounded top scorer, player totals, over totals and refusal.
- `tests/scoring.test.ts` — bucket boundaries, 10/3/0 points, overs from legal balls, run rate, prediction windows, result calculation, instant commentary, and the AI number guard that rejects invented numbers.
- `tests/match-cycle.test.ts` — simulates a full two-innings match: increasing `seq`, every commentary non-empty, each ball’s `scoreAfter` matches a rebuild from deliveries (runs, wickets, legal balls, overs string, run rate), match finishes with a result, summary has three highlights, next cycle starts with the next sequence number.

`tests/helpers.ts` starts each suite on SQLite by default, or on PostgreSQL with an isolated schema when `TEST_DATABASE_URL` is set. Both backends run the same tests.

Observed on this machine: SQLite 25/25 in about 2.4 s; PostgreSQL 19.0 25/25 in about 6.8 s. The built UI was also loaded against PostgreSQL at 1280 px and 390 px with no horizontal overflow and a clean console.

Not exercised automatically: real LLM provider calls (no key), Redis hub (no Redis server in this environment), and actual microphone capture.

---

## Project layout

```text
src/
  shared/
    types.ts          API and WebSocket types
    scoring.ts        runsBucket, predictionPoints, overs maths
  server/
    index.ts          process entry, shutdown
    app.ts            Express app, routes, wiring
    env.ts            env config + LLM provider selection
    storage.ts        shared async DataStore interface + store factory
    db.ts             SQLite schema and Store
    pgDb.ts           PostgreSQL schema, PgStore, row-lock transactions
    auth.ts           bcrypt, JWT, requireAuth, requireAdmin
    simulator.ts      demo match state machine, commentary, snapshots
    ws.ts             upgrade handling, replay buffer, heartbeat
    hub.ts            LocalHub, RedisHub
    rateLimit.ts      memory + Redis sliding window
    llm.ts            OpenAI-compatible and Gemini REST adapter
    ai.ts             facts, direct answers, grounding guard, moderation, summary
    http.ts           error handling helpers
    demo.ts           demo teams and match seed
  web/
    App.tsx           state, WebSocket reconnect, offline cache, layout
    api.ts            typed fetch wrapper
    ScoreHero.tsx     scoreboard, chase equation, this over, batters, bowler
    BallFeed.tsx      ball-by-ball list
    SummaryCard.tsx   innings summary with highlights
    Predictions.tsx   bucket picker, lock state, recent picks
    Leaderboard.tsx   live table
    Chat.tsx          realtime chat composer
    AskMatch.tsx      grounded Q&A + voice input
    AuthModal.tsx     login/signup dialog
    Header.tsx, MobileNav.tsx, icons.tsx, utils.ts, styles.css
public/
  manifest.webmanifest, sw.js, icon.svg
tests/                contract, scoring and full-cycle tests, DB test helper
.vscode/              launch compound and tasks for API + web
```

### VS Code

Open the project folder in VS Code. The **Run and Debug** panel has a `Krikbuzz Full Stack` compound that starts the API/simulator and Vite together. Tasks for dev, build and tests are in `.vscode/tasks.json`.

---

## Known limits (honest notes)

- Demo match has 10 overs per side, 11 players, 5 bowlers; it is a simulator, not a real cricket feed.
- On server restart the simulator starts a **new cycle** with the next `seq`; old balls and results remain stored, and replay stays valid. It does not resume the exact striker/bowler state of the interrupted cycle.
- The `wicket alerts` are local browser notifications while the app is running, not server-sent background push.
- The LLM upgrade paths for commentary, moderation, summary and open-ended Ask are wired and guarded (including a number guard for commentary and summary), but were not called against a live provider here because no API key was set. Instant grounded mode is what the automated tests verify.
- PostgreSQL was verified against a temporary local PostgreSQL 19.0 instance. To use your own service, set `DATABASE_URL` in `.env` (see [Use PostgreSQL](#use-postgresql-recommended-for-production)). SQLite remains the default for zero-setup runs.
- Redis pub/sub and the Redis limiter are implemented behind env config but were not exercised here because Redis was not installed.
- Offline support is a progressive enhancement. Best results in Chromium; the service worker is registered in production builds only.
