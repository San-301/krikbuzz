# Krikbuzz Live — Architecture

Krikbuzz Live is a live cricket match centre built as one Node.js/TypeScript service (HTTP API + WebSocket hub + ball simulators) serving a React mobile-first web client. The same service can run as a single process with SQLite, or as multiple processes sharing PostgreSQL and Redis for pub/sub.

## System diagram

```mermaid
flowchart LR
  subgraph Clients["Fans (mobile-first React PWA)"]
    UI["Scoreboard, ball feed, predictions,\nleaderboard, chat, Ask the Match"]
    SW["Service Worker\n(app shell + API cache)"]
    UI --- SW
  end

  subgraph Node["Node.js process (repeatable N times)"]
    API["Express API\n/api/*"]
    WS["WebSocket server\n/ws?matchId&since"]
    SIM["Simulator leader\n4 live matches, 1 ball / 2.5 s"]
    AI["AI service\ninstant rules + async LLM queue"]
    HUB["EventHub\nLocalHub or RedisHub"]
    LIM["Rate limiter\nmemory or Redis Lua"]
    API --- AI
    API --- LIM
    SIM --> HUB
    API --> HUB
    WS --> HUB
    HUB --> WS
  end

  UI -- HTTPS JSON --> API
  UI -- WSS events/replay --> WS
  WS -- replay query --> DB[(PostgreSQL\nproduction)]
  API --> DB
  SIM --> DB
  HUB <-- pub/sub --> REDIS[(Redis / Render Key Value\noptional for G1)]
  LIM --> REDIS
  AI -- async, non-blocking --> LLM[Groq / Gemini / OpenRouter /\ncompatible LLM endpoint]
```

Single-process local mode replaces Redis with `LocalHub` and an in-memory rate limiter, and SQLite with the same tables. Render deployment topology: Render free web service (HTTPS/WSS, 0.1 CPU, 512 MB) + Render Key Value (Redis-compatible, 25 MB) + external Neon free PostgreSQL (1 GB, no expiry). See [DEPLOY.md](DEPLOY.md).

## Components and responsibilities

| Component | Main files | Responsibility |
| --- | --- | --- |
| Entry & wiring | `backend/src/index.ts`, `app.ts` | Config, storage/hub/AI/push wiring, routes, error handling, static web build, graceful shutdown. |
| Auth | `backend/src/auth.ts` | bcrypt password hashes, 7-day JWT, DB-backed role lookup on every request, `requireAuth`, `requireAdmin`. |
| Storage | `storage.ts`, `db.ts`, `pgDb.ts` | One async `DataStore` interface; SQLite and PostgreSQL implementations with identical schema. |
| Match simulator | `simulator.ts`, `demo.ts` | Deterministic state machine for runs, extras, wickets, strikes, overs, innings, chase, cycle loop, snapshots, instant commentary. |
| Realtime | `ws.ts`, `hub.ts` | Upgrade + validation, subscribe-before-replay buffering, heartbeat, slow-client cutoff, local/Redis fan-out. |
| AI | `llm.ts`, `ai.ts`, `content.ts` | Grounded rules, FACTS JSON, numeric guard, async commentary/summary upgrades, moderation, previews/recaps. |
| Rate limiting | `rateLimit.ts` | Memory sliding window or Redis sorted-set Lua window (5 accepted chat messages / 10 s / fan / match). |
| Web client | `frontend/src/*` | React 18 SPA with router, live scoreboard, ball feed, predictions, leaderboard, chat, Ask, push bell, PWA cache, light/dark theme. |
| Curated content | `cricketData.ts`, `teamsData.ts`, `squadsData.ts`, `teamXi.ts`, `squadProfiles.ts`, `staffData.ts`, `scorecard.ts`, `playerOfTheMatch.ts` | 28 teams, 97 players, rankings, squads and staff, scorecard and Player of the Match calculation. |
| Ops scripts | `scripts/*` | Contract check, 50-client fan-out check, DB check, Redis cluster check, LLM verify, PostgreSQL setup, push key generation. |

## Realtime flow and reconnect replay

1. Simulator computes the next delivery, then in **one database transaction**: locks `match_state` (PostgreSQL `SELECT ... FOR UPDATE`; SQLite `BEGIN IMMEDIATE`), inserts the ball with the next `seq` (`UNIQUE (match_id, seq)`), scores any prediction for the finished over (10 exact bucket / 3 adjacent / 0), updates `match_state` with the new snapshot. The commit happens before fan-out.
2. The simulator publishes one `{type:"ball", ...}` event to the hub. In Redis mode `PUBLISH krikbuzz:match:<id>` reaches every API/WS node; each node writes the serialized JSON once to each of its sockets.
3. A WebSocket upgrade at `/ws?matchId=<id>&since=<seq>` follows the order below, so a ball arriving during replay is not lost and not duplicated:
   - accept upgrade and validate `matchId`/`since`;
   - subscribe to the match hub first and buffer live events for this socket (in Redis mode wait for `SUBSCRIBE` readiness);
   - query `balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`;
   - send every missed ball in order, tracking `lastSentSeq`;
   - stop buffering, flush buffered events, skipping any ball with `seq <= lastSentSeq`;
   - continue live delivery.
4. Other event types: `chat`, `commentary` (LLM upgrade), `leaderboard` refresh, `summary`, `result`.
5. Slow consumers above 2 MB `bufferedAmount` close with `1013`; ping/pong heartbeat removes dead sockets. Invalid `matchId` -> `404`, missing/invalid `since` -> `400`.

Why `seq` never goes backwards: it is allocated from the stored maximum inside the transaction, not from a memory counter. Demo cycles continue the same sequence across cycles and restarts.

## Data model

Defined in `backend/src/db.ts` (SQLite) and `backend/src/pgDb.ts` (PostgreSQL). PostgreSQL uses identity columns and foreign keys for user-owned rows; both enforce the same unique and check constraints.

| Table | Key columns and constraints | Purpose |
| --- | --- | --- |
| `users` | `id PK`, `email UNIQUE`, `password_hash`, `name`, `role CHECK fan/admin`, `created_at` | Auth accounts. Signup always inserts `fan`. |
| `matches` | `id PK`, `title`, `home_team`, `away_team`, `venue`, `format`, `max_overs`, `status`, `created_at` | Seeded matches: `demo` plus `eng-sa`, `pak-nz`, `sl-wi`. |
| `match_cycles` | `id`, `match_id`, `cycle`, `started_at`, `ended_at`, `result`, `UNIQUE(match_id, cycle)` | One completed/active cycle of the looping demo match. |
| `balls` | `id`, `match_id`, `cycle`, `seq`, `innings`, `over_no`, `ball`, `legal`, `runs`, `bat_runs`, `extra_runs`, `extra`, `is_wicket`, `wicket_type`, `dismissed_batter`, `batter`, `non_striker`, `bowler`, `score_runs`, `score_wickets`, `legal_balls`, `commentary`, `commentary_source`, `created_at`, `UNIQUE(match_id, seq)` | Ordered delivery log and replay source of truth. Indexes on `(match_id, seq)` and `(match_id, cycle, innings, over_no)`. |
| `predictions` | `id`, `match_id`, `cycle`, `user_id`, `innings`, `over_no`, `bucket CHECK ('0-5','6-10','11+')`, `points`, `runs_scored`, `scored_at`, `created_at`, `UNIQUE(match_id, cycle, user_id, innings, over_no)` | One pre-over bucket pick per fan, locked to the open target; scored when the over ends. |
| `chat_messages` | `id`, `match_id`, `user_id`, `text`, `created_at`, index `(match_id, id)` | Moderated fan chat history and broadcast source. |
| `summaries` | `match_id`, `cycle`, `innings`, `batting_team`, `summary`, `highlights` (JSON array), `source`, `created_at`, `PK(match_id, cycle, innings)` | Innings summary with three highlights (G2). |
| `match_state` | `match_id PK`, `cycle`, `snapshot` (JSON), `updated_at` | Latest read-model snapshot; used for follower reads and row-lock serialization of ball/prediction writes. |
| `push_subscriptions` | `endpoint PK`, `user_id`, `p256dh`, `auth`, `match_ids` (JSON array), `created_at` | Browser Web Push subscriptions and followed matches. |

Important invariants:

- `seq` is positive, starts at 1 per match, strictly increases, and is unique per match.
- `legal` is false for wides/no-balls, so overs are `legal_balls` based and the over continues.
- A prediction is accepted only for `predictionTarget`; duplicate/wrong/closed returns `409` with codes `ALREADY_PREDICTED`, `OVER_LOCKED`, `PREDICTIONS_CLOSED`.
- Over score = sum of runs in that over; `points` is 10/3/0.

## AI grounding and non-blocking design

- Every ball is stored with a complete deterministic one-line commentary first. If an LLM is configured, a background queue generates an improved line from a small delivery-only JSON; the stored line updates and a `commentary` event is pushed. A numeric guard rejects any generated text containing a number not present in the delivery facts. The feed never waits for the LLM.
- Ask the Match: (1) deterministic rules answer common questions directly from stored data (top scorer, wickets, score, run rate, current players, leaderboard, extras, named over/player, result, etc.); (2) outside-topic questions (other tournaments, career/weather/odds/history) are refused before LLM use; (3) remaining questions send a strictly limited FACTS JSON built from storage; (4) any numeric token in the LLM answer not present in FACTS rejects the answer and returns the refusal sentence. Without a key, everything outside the rules returns `I can only answer from the stored match data, and that is not in it.`
- Moderation: hard rule patterns block obvious abuse/threats/slurs before the LLM. With a key, subtle messages go to a JSON moderation prompt; a blocked message returns HTTP 422 `MODERATION_BLOCKED` and is not stored, broadcast or counted against the chat rate limit.
- Innings summary (G2): instant three-highlight data summary stored and broadcast on innings end; optional LLM background upgrade must pass length and numeric guards.

## Trade-offs

| Decision | Benefit | Cost / mitigation |
| --- | --- | --- |
| Express + native `ws` instead of Next.js/Socket.IO | Explicit raw WebSocket contract, `since` replay is easy to see, small client bundle, one process for HTTP/WS/timers/AI. | More manual wiring than a framework; covered by 66 contract tests. |
| PostgreSQL primary + SQLite fallback behind one store interface | Production row locks and shared multi-instance storage; zero-install local demo/tests. | Two schema implementations to keep in sync; tests run same suite on both. |
| Optional Redis pub/sub + Redis rate limiter | G1 scale-out across nodes; shared 5/10 s limit; graceful fallback to single node if Redis is absent/unreachable. | Extra service to operate; Render free Key Value is in-memory only (fine for pub/sub and limiter; persistent data is in Postgres). |
| Ball write and prediction share `match_state` row lock | Prevents prediction/ball race and strict sequence ordering. | Hot row at large prediction write volume; at 100k fans this is a known bottleneck (batch/queue or move hot snapshot to Redis). |
| Deterministic instant AI + async LLM upgrades | Live feed never blocks; app works without a key; conservative guardrails against invented numbers. | Instant commentary is less varied when no key is set; live Groq paths were verified with `npm run verify:llm` on 27 December 2026 (all 6 checks passed). |
| JWT stateless auth with DB role reload | No session store needed; role changes take effect immediately. | One user lookup per authenticated request; cache later if needed. |
| 4 live simulators in one process with env leader flag | Simple, deterministic always-live demo matches with T10/T20/ODI variety. | Not multi-host leader safe; use Redis lease or separate simulator service for real multi-host. SQLite is single-node only. |
| Curated local data and local SVG portraits | Offline-capable UI, no external image/data API dependency or rate limit. | Data is a demo snapshot, not live ICC/official feed; clearly labeled in UI/docs. |
| Render + Neon free deployment | Public HTTPS/WSS link that stays valid past 31 Jan; no card required for Neon free. | Render free web sleeps after 15 min (~1 min wake) and has 0.1 CPU; keep warm with an external ping if needed or upgrade $7/mo. Free Render Postgres expires after 30 days so it is intentionally not used. |

## What breaks first at 100,000 fans

1. Per-client `GET /api/matches/:id` snapshot refreshes on every ball -> 100k reads each 2.5 s. First fix: include needed batter/bowler delta in the broadcast or cache snapshot per ball version in Redis; refresh only on over/innings boundaries.
2. Database write hot spots: every ball rewrites `match_state` and scores predictions under the same row lock; chat/prediction writes grow. Use PgBouncer, batch scoring, partition `balls`/`chat_messages`, move snapshot hot path to Redis.
3. WebSocket node capacity and egress: add stateless WS nodes behind a load balancer (reconnect + `since` works on any node), shard hot match channels, compress at proxy, use regional edges.
4. Reconnect storms after a blip: cache recent balls per match, cap replay batch size, rate-limit upgrades at the edge.
5. LLM cost/latency: commentary already runs once per ball per match (not per fan); sample at high traffic and keep instant line for the rest; keep rules-first moderation.

## Deployment and operations

- `render.yaml` defines the free web service and free Key Value only. `DATABASE_URL` is a `sync: false` input for Neon (free, no expiry; compute scales to zero after 5 min idle and resumes on the next query). Render's free PostgreSQL is omitted because it expires 30 days after creation and would not last until 31 January.
- Startup creates tables/indexes automatically, seeds the admin user from `ADMIN_EMAIL`/`ADMIN_PASSWORD`, seeds matches and starts simulators on the leader. `JWT_SECRET` is generated by Render.
- Health check: `GET /api/health` -> `{"status":"ok"}`. `GET /api/meta` exposes storage engine, hub kind, LLM configured state, simulator tick and push public key.
- Secrets stay in Render environment variables / local `.env`; `.env` and `.freebuff/` are git-ignored and never committed. See [DEPLOY.md](DEPLOY.md) and [VERIFY.md](VERIFY.md).
