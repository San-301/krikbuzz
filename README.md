# Krikbuzz Live

A real-time cricket match centre with grounded AI. Fans get a live scoreboard, ball-by-ball commentary, over predictions, a leaderboard, moderated fan chat, real background wicket alerts and “Ask the Match”. A built-in simulator keeps the `demo` match live forever, with one delivery every 2.5 seconds.

Built for the full-stack problem statement. The stack was chosen for a fan-out-heavy live workload, not copied from the examples.

Docs: [ARCHITECTURE.md](ARCHITECTURE.md) · [VERIFY.md](VERIFY.md) · [DEPLOY.md](DEPLOY.md)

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
npm start        # tsx backend/src/index.ts, serves dist/web + API + /ws on :4000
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

2. Copy `.env.example` to `.env` and set one line. Use the same password you passed above. If the password has characters such as `@`, `#`, `%` or `/`, URL-encode them (for example `@` becomes `%40`).

   ```dotenv
   DATABASE_URL=postgresql://krikbuzz:choose-a-strong-password@127.0.0.1:5432/krikbuzz
   ```

   **Shortcut:** you can skip steps 1 and 2 and run `npm run db:setup`. It reads the user, password and database name from `.env`, asks once for the PostgreSQL `postgres` superuser password, syncs the role password to match `.env`, creates `krikbuzz` and `krikbuzz_test`, and verifies both connections. The SQL file [`scripts/setup-postgres.sql`](scripts/setup-postgres.sql) does the same when run with `psql -v app_password=... -f scripts/setup-postgres.sql`.

3. Start the server (`npm run dev` or `npm start`). On startup the server checks the connection and creates all tables and indexes automatically in schema `public` (or `PG_SCHEMA`). The console prints `Storage : postgres (PostgreSQL schema: public)` and `GET /api/meta` shows `storage.engine: "postgres"`.

4. Run the full contract suite against PostgreSQL:

   ```bash
   TEST_DATABASE_URL=postgresql://krikbuzz:choose-a-strong-password@127.0.0.1:5432/krikbuzz_test npm test
   ```

   Each test file creates its own temporary schema and drops it afterwards. The `public` schema of the test database is not changed.

When `DATABASE_URL` is set, PostgreSQL is the only store. When it is unset, the app uses SQLite at `DB_PATH`. The API, simulator and WebSocket logic are the same for both.

**Verified on 27 December 2026:** the full suite (67 tests, 13 files) passes on both SQLite (9.37 s) and local PostgreSQL (12.27 s, `TEST_DATABASE_URL` pointing at `krikbuzz_test`; each file uses a temporary schema). The built server was also started against a fresh temporary PostgreSQL schema and a fresh SQLite file: `npm run verify:contract` passed every check on both, `npm run db:check` passed on both, and the 50-client fan-out check finished in 4 ms locally (limit 1000 ms). See [VERIFY.md](VERIFY.md) for the manual steps and logs.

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
LLM_MODEL=openai/gpt-oss-20b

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

All model calls have a timeout. If a call fails or times out, the stored instant fallback is kept. The live feed never waits for an LLM. Template keys such as `your_key` are rejected by the client and keep instant grounded mode, so a copied `.env` never sends bogus provider calls.

**Verify the live provider:** after putting a real key in `.env`, run `npm run verify:llm`. It runs against a temporary SQLite database and checks five things: a direct provider call, a commentary upgrade, AI moderation blocking subtle abuse with 422, a grounded Ask answer from the LLM, and a refusal to answer outside knowledge. It prints PASS or FAIL for each. **Verified on 27 December 2026 with Groq `openai/gpt-oss-20b`: all six checks passed** (normal chat allowed, subtle abuse blocked, commentary upgraded, grounded Ask `source=llm`, refusal `source=refusal`). The default Groq model is `openai/gpt-oss-20b` (Groq retired `llama-3.1-8b-instant` for free and developer keys on 16 August 2026); change `LLM_MODEL` if your provider serves a different model. For GPT-OSS models, the client sets `reasoning_effort: low` and adds 768 tokens for reasoning so the answer is not cut off.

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
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | unset | Web Push key pair for real background wicket alerts. Generate with `npm run push:keys`. |
| `VAPID_SUBJECT` | `mailto:admin@krikbuzz.dev` | Contact address sent with Web Push requests. |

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
| `GET /api/matches/:id/scorecard` | — | Full two-innings scorecard: batting, bowling, extras and fall of wickets. |
| `GET /api/matches/:id/squads` | — | `{ squads }` — playing XI for both teams with roles, portraits, captain and keeper marks. Unknown id returns `404`. |
| `GET /api/results?limit=100` | — | Recent finished matches with player of the match and both playing XIs. `limit` is clamped to 1–200. |
| `GET /api/results/:matchId/:cycle` | — | One finished result with its scorecard, player of the match and playing XIs. |
| `GET /api/upcoming` | — | Fixtures with date, series, probable XI and a short AI preview. |
| `GET /api/series` | — | Series with live, upcoming and up to 20 recent results each. |
| `GET /api/rankings?gender=men\|women&format=Test\|ODI\|T20I&category=batting\|bowling\|all-rounder` | — | ICC-style ranking table. Invalid values return `400`. |
| `GET /api/players?q=<text>` | — | Searchable player list by name, team or role. |
| `GET /api/players/:id` | — | Full profile: bio, rankings, form and career summaries. Unknown id returns `404`. |
| `GET /api/teams?q=<text>` | — | Team list: Test, Associate and women's teams. Optional name or code search. |
| `GET /api/teams/:id` | — | Team page data: facts, grouped squad and career tables. Unknown id returns `404`. |
| `GET /api/leaderboard/global` | — | All-time fan leaderboard with streaks. |
| `GET /api/me/summary` | fan/admin | Personal picks, points and reminder summary. |
| `GET /api/meta` | — | AI provider, storage engine, hub kind, simulator leader, push public key, buckets and scoring. |
| `POST /api/push/subscribe` `{ endpoint, keys: { p256dh, auth }, matchIds: string[] }` | fan/admin | `201 { ok: true }`. Saves or updates this browser's push subscription and the matches it follows. An unknown `matchId` returns `400`; missing VAPID keys return `503 PUSH_NOT_CONFIGURED`. |
| `DELETE /api/push/subscribe` `{ endpoint }` | fan/admin | `{ ok: true }`. Removes the caller's subscription. |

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

## Feature status (27 December 2026)

| ID | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| M1 | Auth and roles (fan/admin enforced on server) | Done | Signup forces `fan`; JWT + DB role reload; `/simulate` 401/403/200 checked by contract tests and `verify:contract` on SQLite and PostgreSQL. |
| M2 | Live feed, sequenced balls, correct scorecard | Done | `balls` `UNIQUE(match_id, seq)`; legal-ball overs; full two-innings cycle test rebuilds score from stored balls; `db:check` verifies unique seq and snapshot. |
| M3 | Realtime WebSocket fan-out <= 1 s and reconnect replay | Done | 50-client test in the suite; `verify:fanout` on built server: 50 sockets, spread 4 ms locally; reconnect replay order tested and checked. |
| M4 | Predictions locked per over, one per fan, 10/3/0 scoring, live leaderboard | Done | Row-locked target check; 409 codes; scoring test; contract check passed on SQLite and PostgreSQL; UI picker. |
| M5 | Fan chat realtime, 5 per 10 s, AI moderation 422 | Done | 422 abuse + 5x201 + 6th 429 with `Retry-After: 10` verified; rules-first moderation; LLM subtle-abuse path verified locally. On the deployed Free Groq plan, quota exhaustion makes moderation use rules. |
| M6 | Grounded AI commentary (non-blocking) and Ask the Match | Done; Groq provider verified locally 27 December 2026 | Deterministic grounded answers and number guard tested; `npm run verify:llm` passed all 6 checks with Groq (`source=llm` answer, `source=refusal` outside data, commentary upgrade, AI moderation 422). The deployed Free Groq quota can fall back to instant commentary and refusal after limits. |
| M7 | Responsive UI, loading/empty/error states, keyboard and screen-reader basics | Done | Mobile-first CSS, skip link, focus styles, aria labels/live regions, route states, dark/light theme; route tests pass. |
| G1 | Redis pub/sub hub across 2 instances + shared chat limiter | Done in code; earlier local two-instance check passed | `LocalHub`/`RedisHub`, Redis Lua limiter, `verify:cluster` script. Not re-run on 27 December (Redis is not installed on this machine); Render Key Value will be live on deploy. |
| G2 | AI innings summary with 3 highlights | Done | Stored/broadcast on innings end; full-cycle test checks exactly 3 highlights; LLM upgrade guarded. |
| Bonus | Push wicket alerts, PWA offline scorecard, Voice Ask, 4 live matches, squads/Player of the Match, 28 teams, 97 players, rankings | Done (real browser push and microphone are device/browser dependent) | Server push tests pass; PWA service worker; Web Speech API button when supported; UI routes and APIs tested. |

## AI usage log

**AI in the product**

- Provider adapter: Groq (default model `openai/gpt-oss-20b`), Gemini (`gemini-2.5-flash`), OpenRouter (`meta-llama/llama-3.3-70b-instruct:free`), BytePlus ModelArk and any OpenAI-compatible endpoint. Keys come only from `.env`/host environment. Model calls have a timeout; failures keep the instant fallback.
- Commentary: every delivery gets deterministic one-line commentary built only from delivery facts. When a key is configured, a background queue asks the LLM for a better line from delivery-only JSON; any number not in the facts rejects the output.
- Ask the Match: deterministic rules answer common questions from stored data. Outside topics are refused first. Remaining questions get a limited `FACTS JSON` from the database; the system prompt requires the exact refusal sentence if facts are insufficient. A numeric guard rejects any answer containing a number absent from FACTS. `source` is returned as `data`, `llm` or `refusal` and labelled in the UI.
- Moderation: hard rules block clear abuse/threats/slurs before any LLM call; optional LLM JSON `{blocked, reason}` catches subtle abuse, returning 422 `MODERATION_BLOCKED` without storing or broadcasting. Blocked messages do not count toward the rate limit.
- Innings summary: instant three-highlight data summary; optional LLM upgrade must pass length and numeric guards.
- Live provider verification (Groq `openai/gpt-oss-20b`, 27 December 2026): `npm run verify:llm` passed all six checks: provider call (`reply: OK`), commentary upgrade (`seq 1: "Cameron Green bowls the first ball, Rohit Sharma fails to score, 0 runs on ball one."`), normal chat allowed (201), subtle abuse blocked by AI moderation (422, reason `harassment`), grounded Ask answered by the LLM (`source=llm`), and outside knowledge refused (`source=refusal`). `npm test` still runs without a provider key; it tests deterministic instant mode and mocks the LLM path.

**AI used while building this project**

- An AI coding assistant (Freebuff / Buffy) was used for code generation, refactoring, code audits, tests and documentation, working under the developer's decisions and review. All changes were checked locally with typecheck, 67 tests on SQLite and PostgreSQL, build, contract/fan-out/database scripts and browser preview. No secrets were shared in chat: the Groq key stayed in local `.env` and was used only by the verification scripts through environment variables, and no `.env` value was printed or committed.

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

In the simulator, only the node with `SIMULATOR_ENABLED=true` creates cycles and deliveries. Follower nodes read `match_state` for the scorecard and prediction target. If an admin calls `/simulate` on a follower, it returns `409 SIMULATOR_REMOTE`. The SQLite fallback is single-node only; do not share its file between two machines.

### Redis on Windows (local)

Redis has no official Windows build. Two easy options:

1. **Portable zip (no install, no admin):** download `Redis-x64-5.0.14.1.zip` from the [tporadowski/redis releases](https://github.com/tporadowski/redis/releases/tag/v5.0.14.1), unzip it, then double-click or run `redis-server.exe` in that folder. Test with `redis-cli.exe ping` (it must reply `PONG`).
2. **Memurai Developer:** `winget install Memurai.MemuraiDeveloper` installs a Redis-compatible Windows service. It needs administrator rights.

Then set `REDIS_URL=redis://127.0.0.1:6379` in `.env` and start two instances (commands above, or with `npm run dev:api` and a different `PORT`).

**Verified locally** with a portable Redis 5.0.14 on `127.0.0.1:6379` and two built app instances (ports 4100 and 4101) sharing a temporary PostgreSQL 19 database on port 55432. `npm run verify:cluster -- http://127.0.0.1:4100 http://127.0.0.1:4101` passed:

- both instances report `storage: postgres`, `hub: redis`, and exactly one is the simulator leader;
- a ball delivered on the leader reached WebSockets on both instances;
- the follower rejected `/simulate` with `409 SIMULATOR_REMOTE`;
- five chat messages accepted alternately across both instances, the sixth got `429` with `Retry-After: 10`, and chat reached both instances;
- reconnect replay on the follower returned the missed ball in order.

---

## Bonus features

- **Four live matches in three formats** — the server simulates four matches at the same time: `demo` (Krikbuzz T10, 10 overs), `eng-sa` and `sl-wi` (Krikbuzz T20, 20 overs) and `pak-nz` (Krikbuzz ODI, 50 overs). Scheduled fixtures add Krikbuzz Test and ODI matches. A match strip under the header switches the whole match centre: scorecard, ball feed, chat, predictions, leaderboard and Ask. The URL carries `?match=<id>`, so a shared link opens the same match. Each simulator keeps its own state, sequence and push alerts. The bar refreshes every 15 seconds; the open match stays live over its WebSocket.
- **Playing XI and Player of the Match** — A live match has a **Squads** tab with both playing XIs: portrait, name, role and (C) or (WK) marks. Upcoming fixtures and completed results have a **Probable XI** or **Playing XI** expandable list in the schedule, series, team and recent pages. A completed result shows the **Player of the Match** on the result card and result detail page. The best performer is picked from the stored scorecard: runs plus 25 points per wicket, with the winning team preferred. The eight demo teams have curated 11-player XIs with local illustrated portraits, so no external image host is needed.
- **Teams** — Teams page in the header. Lists men's Test teams, Associate teams and women's teams, with a search box. A team page has Overview, Schedule, Results, Squad & staff and Stats tabs. Overview shows team facts, live matches, next fixtures, completed results and squad highlights. The Squad & staff tab shows the full squad in three groups like a match info page: Playing XI with (C) and (WK) marks, Bench, and Support Staff (head coach plus assistant, batting, bowling and fielding coaches, physio, trainer, analyst and manager). Every player and staff member has a local illustrated avatar. Players with a profile open the full player page. Stats shows Most runs and Most wickets tables by format. Team data is a curated demo snapshot with sample squads, support staff and career tables.
- **ICC rankings and player profiles** — Rankings and Players pages in the header. Switch men/women, batting/bowling/all-rounder and the format. Search the 97 players by name, team or role. Every player from the eight demo playing XIs has a full profile with portrait, bio, recent form and career summaries, so every player listed in a match squad or the eight team pages opens a profile. Ranked players also show their ICC current and best rank. The data is a curated competition snapshot, not a live ICC feed. Portraits are local Krikbuzz illustrations, so the app needs no external image host.
- **Choose which matches alert you** — the header bell follows or unfollows the match that is open. The server stores the chosen match ids on the push subscription and sends a wicket notification only to fans who follow that match. The notification opens the right match.
- **Light and dark theme** — a header toggle switches theme, the choice is saved in `localStorage`, and an inline boot script applies it before first paint. Inter Variable is bundled offline for consistent typography, with tabular numbers for scores and stats.
- **G1** — Redis pub/sub hub + shared Redis rate limiter, described above.
- **G2** — AI innings summary with three highlights, stored and broadcast when an innings ends. Covered by an automated full-cycle test in instant mode.
- **PWA / offline scorecard** — `public/manifest.webmanifest` and `public/sw.js` cache the app shell, hashed JS/CSS and API responses. The app also stores the last scorecard in `localStorage`. On a failed initial fetch it shows the saved scorecard with an offline banner; a WebSocket reconnect replays missed balls.
- **Wicket alerts (real Web Push)** — the bell button creates a browser push subscription and saves it in the `push_subscriptions` table through `POST /api/push/subscribe` (login required), together with the matches this browser follows. When a wicket falls in one of those matches, the server sends a Web Push notification through `web-push` with VAPID keys, so it arrives even when the tab is closed or in the background. The service worker shows it and opens or navigates to that match on click. Subscriptions that the browser revoked (`404`/`410`) are deleted automatically. Keys go in `.env` (`npm run push:keys` generates a pair; no developer account is needed). If keys are missing, the button shows “Push notifications are not set up on this server yet.”
- **Voice Ask** — microphone button uses the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) where the browser supports it. The transcript fills the question box, then you send it. Unsupported browsers simply do not show the button.

---

## What breaks first at 100,000 fans

Ordered by when it hurts:

1. **Per-client snapshot fetches after every ball.** The current web client calls `GET /api/matches/:id` when a ball arrives to refresh batters and bowler figures. At 100k fans that is 100k reads every 2.5 s. First fix: the ball event already carries the new score; either include a small snapshot in the broadcast or keep the scoreboard state on the client and only refetch on over/innings boundaries. Cache the snapshot in Redis with a version per ball. This is the first thing to fix.
2. **Database write hot spots.** Each ball updates `balls`, scores predictions and rewrites the `match_state` snapshot in one transaction. Predictions and balls also lock the same `match_state` row. At 100k fans, prediction and chat writes make that row a bottleneck. Use PgBouncer, batch prediction scoring, partition `balls` and `chat_messages`, and move the hot snapshot to Redis. With the SQLite fallback, the single writer breaks much earlier.
3. **WebSocket node capacity.** Each socket costs file descriptor, memory and TLS state. Run many stateless WS nodes behind a load balancer (sticky sessions are not required because `since` makes reconnect work on any node). Our 2 MB slow-consumer cutoff protects memory. Use multiple Redis channels/shards for very hot matches or a stream/queue so one channel does not bottleneck a single Redis connection.
4. **Broadcast serialization and network egress.** The hub already serializes each event once per node. Past that, fan-out becomes a network problem: compress text at the proxy, use regional edges or a managed realtime service, and shard one match across several channels consumed by groups of nodes.
5. **LLM latency and cost.** Commentary is one queued call per ball, not per fan. At high traffic, sample LLM commentary (for example wickets, boundaries and end of over), cache player-safe prompts, and keep instant commentary for the rest. Chat moderation is per message and should stay on fast rules first; add a small local classifier before an LLM.
6. **Simulator single-writer and readiness.** Each process runs one simulator per match. For multi-host deployments, replace the env flag with a Redis leader lease (SET NX PX with renewal) or run the simulators as their own service; otherwise every instance would deliver duplicate balls. Each simulator serializes deliveries inside one process. Persisting the complete simulator state would also allow resuming an innings after a crash instead of starting a new cycle.
7. **Cold reconnect storms.** After a network blip, thousands of sockets reconnect with old `since` values. Replay queries and large send bursts are the spike. Cache recent balls per match in memory/Redis, cap replay batch size with pagination if needed, and rate-limit new upgrades at the edge.

---

## Tests

```bash
npm test          # 67 tests, 13 files (SQLite fallback)
npm run typecheck # server + web TypeScript
npm run build     # Vite web build + tsup server build

# Same contract suite against PostgreSQL. Each test file gets a temporary schema.
TEST_DATABASE_URL=postgresql://krikbuzz:PASSWORD@127.0.0.1:5432/krikbuzz_test npm test

# Extra checks
npm run verify:contract -- http://127.0.0.1:4100          # every contract endpoint + WS + moderation + Ask
npm run db:check                                          # row counts and data invariants (SQLite or PostgreSQL)
npm run verify:fanout -- https://YOUR-APP.onrender.com   # 50 WebSockets, next ball, <1 s
npm run verify:llm                                        # live LLM features (needs a real key)
ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run verify:cluster -- http://127.0.0.1:4100 http://127.0.0.1:4101
```

See [VERIFY.md](VERIFY.md) for raw `curl` steps, WebSocket DevTools steps, database SQL queries and deploy checks.

Coverage:

- `tests/api.test.ts` — health contract, signup/login, role enforcement, admin-only simulate, balls `since`, **50 WebSocket clients receive a ball within 1 second**, reconnect replay order before live, prediction lock/duplicate/scoring/leaderboard, chat 422 moderation + broadcast + 429 rate limit, push subscription save/update/delete + wicket notifier call, Ask the Match grounded top scorer, player totals, over totals and refusal.
- `tests/scoring.test.ts` — bucket boundaries, 10/3/0 points, overs from legal balls, run rate, prediction windows, result calculation, instant commentary, and the AI number guard that rejects invented numbers.
- `tests/match-cycle.test.ts` — simulates a full two-innings match: increasing `seq`, every commentary non-empty, each ball’s `scoreAfter` matches a rebuild from deliveries (runs, wickets, legal balls, overs string, run rate), match finishes with a result, summary has three highlights, next cycle starts with the next sequence number.
- `tests/depth-api.test.ts` — scorecard, result detail, AI preview/recap number guard, global leaderboard and My Krikbuzz summary.
- `tests/rankings.test.ts` — men Test and women ODI top seven, filters and validation, player search, full profile, 404, local avatar files and format variety (T10/T20/ODI/Test).
- `tests/routes.test.ts` — every UI route, old `?match=` links, trailing slashes, id decoding and route/path round-trips.
- `tests/squads.test.ts` — playing XIs, captain/keeper marks, unknown match 404 and Player of the Match from a stored scorecard.
- `tests/squad-profiles.test.ts` — every playing XI player has a profile and local portrait file.
- `tests/teams.test.ts` — team directory, search, team page data, squad/staff sections and 404.
- `tests/llm-config.test.ts` — template/missing keys keep instant grounded mode; real-looking keys enable the provider.
- `tests/reminders.test.ts` and `tests/alerts.test.ts` — fixture reminder window and followed-match parsing.

`tests/helpers.ts` starts each suite on SQLite by default, or on PostgreSQL with an isolated schema when `TEST_DATABASE_URL` is set. Both backends run the same tests.

**Observed on 27 December 2026 (this machine):**

- SQLite: `Test Files 13 passed (13)`, `Tests 66 passed (66)` in 3.50 s.
- PostgreSQL (`krikbuzz_test`, temporary schema per file): `Test Files 13 passed (13)`, `Tests 66 passed (66)` in 5.67 s.
- `npm run typecheck` and `npm run build` passed (web hashes `index-CzG08Y5b.css`, `index-CCEyi9qv.js`; server `dist/server/index.js`).
- Built production server on fresh SQLite (port 4100) and fresh PostgreSQL schema (port 4102): `npm run verify:contract` PASSED all checks on both; `npm run db:check` PASSED on both.
- 50-client fan-out on the built server: `PASS ball seq 17 reached all 50 sockets. Fan-out spread: 4 ms (limit 1000 ms).`
- `npm run verify:llm` after adding a real Groq key to local `.env` (27 December 2026): all 6 checks PASSED: provider call, commentary upgrade, normal chat allowed, AI moderation 422, grounded Ask via LLM, and refusal outside stored data.

Not exercised automatically in `npm test`: real LLM provider calls (covered separately by manual `npm run verify:llm`, which passed), delivery of a Web Push to a real browser push service (needs HTTPS or localhost and a browser subscription), actual microphone capture, and a fresh Redis run on 27 December (Redis is not installed on this machine; the earlier Redis two-instance check is documented below).

---

## Project layout

```text
src/
  shared/
    types.ts          API and WebSocket types, players and rankings
    scoring.ts        runsBucket, predictionPoints, overs maths
  server/
    index.ts          process entry, shutdown
    app.ts            Express app, routes, wiring
    cricketData.ts    curated player profiles, rankings, form and career data
    content.ts        grounded AI previews and recaps
    scorecard.ts      scorecard builder
    reminders.ts      fixture reminder window
    env.ts            env config + LLM provider selection
    push.ts           Web Push sender (VAPID) for wicket alerts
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
    squadsData.ts     match squads built from the team XIs and profiles
    teamXi.ts         playing XIs for the eight demo teams
    squadProfiles.ts  sample profiles for every playing XI player
    squadSeeds.ts     extra squad and bench names for every team
    staffData.ts      support staff and head coach per team
    playerOfTheMatch.ts  best performer from a stored scorecard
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
    RankingsPage.tsx  men/women rankings by category and format
    PlayersPage.tsx   player search and list
    TeamsPage.tsx     team directory: Test, Associate and women's teams
    TeamPage.tsx      team tabs: overview, schedule, results, squad, stats
    PlayerProfilePage.tsx  bio, rankings, form and career tables
    MatchSquads.tsx   playing XI board and match squads tab
    router.ts         small client-side router
public/
  manifest.webmanifest, sw.js, icon.svg, players/*.svg
tests/                contract, scoring and full-cycle tests, DB test helper
scripts/              PostgreSQL setup, contract/db/fan-out/cluster verify, LLM verify
render.yaml           Render Blueprint (free web + free Key Value; external Neon DATABASE_URL)
ARCHITECTURE.md       diagram, data model, replay flow, trade-offs, 100k-fan analysis
VERIFY.md             manual API, WebSocket, database, fan-out and deploy checks
DEPLOY.md             public HTTPS deploy steps, accounts, keys and uptime notes
.vscode/              launch compound and tasks for API + web
```

### VS Code

Open the project folder in VS Code. The **Run and Debug** panel has a `Krikbuzz Full Stack` compound that starts the API/simulator and Vite together. Tasks for dev, build and tests are in `.vscode/tasks.json`.

---

## Deployment

See [DEPLOY.md](DEPLOY.md) for the exact steps, accounts and keys. Recommended free setup: Render free web service + Render free Key Value (Redis-compatible) + **Neon free PostgreSQL** (`DATABASE_URL`). Render's free PostgreSQL expires 30 days after creation, so the blueprint intentionally does not create one: a free database created on 27 December would expire before the 31 January cutoff. Neon free has no time limit, suspends compute after 5 minutes idle and resumes on the next query. Render free web sleeps after 15 minutes with no traffic (~1 minute wake); add an external uptime ping every 5–10 minutes if you want it always warm (December 5 days = ~120 h, January = 744 h, within the 750 h/month free allowance for one service), or upgrade the web service to Starter ($7/mo). The full deploy checklist, uptime notes and a suggested 3-line submission description are in DEPLOY.md.

---

## Known limits (honest notes)

- The four live demo matches use three formats: T10 (10 overs), T20 (20 overs) and ODI (50 overs). Scheduled fixtures add Test. All are 11-a-side simulators, not a real cricket feed. They use curated real player names from the eight demo teams. Playing XIs, roles, captains and keeper marks are sample data from the curated demo snapshot.
- Playing XI portraits are local Krikbuzz illustrations, not real photographs. The app needs no external image host.
- Team facts, squads and team career tables are a **curated demo snapshot** (28 teams). Captains, coaches and sample squad names are plausible sample data. Every squad member and staff member has a local illustrated avatar; players with a full profile also have profile pages. Women's team pages list men's demo fixtures only, so their Schedule and Results tabs show an empty note.
- Rankings, player form and career numbers are a **curated demo snapshot** (97 players). Some values come from the ICC tables in the reference screenshots; the rest are plausible sample data. The first 20 profiles are hand-written with ICC ranking entries. The other 77 profiles cover the rest of the eight demo playing XIs: their bio, form and career numbers are generated sample data and they do not appear in the ICC ranking tables. The portraits are local illustrations, not real photographs. The app labels the data as a demo snapshot on the pages.
- Team pages show a Playing XI (11 players) and a bench for every team. For the eight demo teams the XI comes from the curated match XI and the captain and keeper marks match the match squads. For the other teams the XI is the first 11 squad members in role order. Bench names and non-XI squad names are sample names without a full player profile; all of them have local illustrated avatars.
- Support staff are a curated demo snapshot. Head coaches match the team profile. The eight main teams mix well-known staff names; other teams use deterministic sample names. Staff avatars are local illustrations, not photographs.
- On server restart the simulator starts a **new cycle** with the next `seq`; old balls and results remain stored, and replay stays valid. It does not resume the exact striker/bowler state of the interrupted cycle.
- Web Push wicket alerts are implemented and tested on the server (subscription storage, auth, wicket notifier call). A real browser notification was not observed here; test it in the production build over HTTPS or localhost after granting notification permission.
- The LLM upgrade paths for commentary, moderation, summary and open-ended Ask are wired and guarded (including a number guard for commentary and summary). On 27 December 2026, after a real Groq key was added to local `.env`, `npm run verify:llm` passed all 6 checks: provider call, commentary upgrade, normal chat allowed, subtle abuse blocked with 422, grounded Ask through the LLM, and refusal outside stored data. `npm test` still uses instant grounded mode and mocked LLM paths so it needs no provider key. A fresh clone with a template or missing key stays in instant grounded mode until a real key is set.
- **Free Groq quota is small:** Groq's Free plan currently allows 10 requests/minute and 100 requests/day per model (checked 26 December 2026). One LLM commentary call per ball at 2.5 s uses 100 calls in about 4 minutes. After the quota, Groq returns HTTP 429 and the app deliberately keeps instant commentary, rule moderation and refusal; the live feed is never blocked. The deployed Groq key did reach the provider (the console showed 509 calls in 24 hours), but live commentary currently reports `commentarySource: "instant"`. The Free plan has no payment method and over-limit requests return 429; Groq does not bill Free-plan usage.
- PostgreSQL was verified on 27 December 2026 against the local PostgreSQL service on port 5432: the full 67-test suite passed to `krikbuzz_test` (12.27 s) and a built server on a fresh temporary schema passed `verify:contract` and `db:check`. Your own PostgreSQL service needs its role password synced to `.env`; run `npm run db:setup` (see [Use PostgreSQL](#use-postgresql-recommended-for-production)). SQLite remains the default for zero-setup runs.
- Redis pub/sub and the Redis limiter were verified earlier with two local instances using a portable Redis 5.0.14 and a temporary PostgreSQL database (see [Scale-out with Redis](#scale-out-with-redis-g1)). The two-instance check was not re-run on 27 December because Redis is not installed on this machine. Render Key Value is deployed: `/api/meta` reports `hub: "redis"`, and the live 50-socket fan-out check passed in 2 ms.
- Offline support is a progressive enhancement. Best results in Chromium; the service worker is registered in production builds only.
