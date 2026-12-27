# Manual Verification Guide

Use this checklist to verify the local build, the deployed URL, and the database. Run commands from the project root in Git Bash on Windows (or any POSIX shell). The API contract, WebSocket replay, predictions, chat, Ask and admin-only simulate are all covered by one script, plus raw `curl` steps below if you want to check by hand.

## 1. Automated checks (local)

```bash
npm run typecheck          # server + web TypeScript
npm test                   # 66 tests, 13 files on SQLite (default)
npm run build              # Vite web + tsup server build
```

PostgreSQL contract suite (uses `krikbuzz_test`, creates and drops one temporary schema per test file):

```bash
TEST_DATABASE_URL=$(node -e "require('dotenv').config();process.stdout.write(process.env.DATABASE_URL.replace(/\/[^/]*$/,'/krikbuzz_test'))") npm test
```

Expected on 27 December 2026: 13 files, 66 tests passed on both SQLite (about 3.5 s) and PostgreSQL (about 5.7 s), no type errors, build succeeds.

Start a fresh built server on SQLite (use a temp DB to avoid touching `data/krikbuzz.db`):

```bash
rm -f "$TEMP/krikbuzz-final-audit.db"
DATABASE_URL="" PORT=4100 HOST=127.0.0.1 NODE_ENV=production DB_PATH="$TEMP/krikbuzz-final-audit.db" node dist/server/index.js
```

Open a second terminal for checks. Startup should print `AI provider : instant grounded mode (no LLM key set)`, `Storage : sqlite`, `Simulators : 4 matches, one ball every 2500 ms`. `GET /api/meta` shows the same state.

## 2. One-command contract check (recommended manual check for judges)

Against local:

```bash
npm run verify:contract -- http://127.0.0.1:4100
```

Against the deployed URL (use the admin credentials you set on Render so the admin-success check runs; `npm run verify:contract` reads local `.env` for admin only if env vars are not set, so pass them explicitly for a deployed server):

```bash
ADMIN_EMAIL=admin@krikbuzz.dev ADMIN_PASSWORD='YOUR_DEPLOYED_ADMIN_PASSWORD' npm run verify:contract -- https://YOUR-APP.onrender.com
```

If you do not have the deployed admin password handy, prefix the command with `SKIP_ADMIN=1` to skip only the admin-success check (the 401/403 role checks still run). Run the full command with `ADMIN_PASSWORD` for the complete check.

The script checks:

- `GET /api/health` -> `{status:"ok"}` and `GET /api/meta`;
- `GET /api/matches` lists `demo`; demo scoreboard has `runs`, `wickets`, `overs`, `runRate`;
- `GET /api/matches/demo/balls?since=0` ordered increasing integer `seq`, `since=<seq>` only later balls, invalid `since` -> 400;
- live WS `/ws?matchId=demo` gets a ball within 12 s (simulator is 2.5 s);
- reconnect WS `/ws?matchId=demo&since=<seq>` replays missed balls in order;
- signup forces `role: fan` even if `role: admin` is sent; login and `/api/auth/me` work;
- `/api/matches/demo/simulate` -> 401 without token, 403 as fan, 200 with a ball as admin (with credentials);
- predictions -> 401 without token, 409 for a locked over, 201 for open target, 409 duplicate, leaderboard 200 array;
- chat -> abuse 422 `MODERATION_BLOCKED`, five messages 201, sixth 429 with `Retry-After: 10`, public history;
- Ask -> named top scorer grounded answer (`source=data`), outside question refusal (`source=refusal`);
- smoke checks for `/api/upcoming`, `/api/series`, `/api/rankings`, `/api/players`, `/api/teams/india`, scorecard, squads, summary.

Observed on 27 December 2026 against the built server: all checks PASSED on SQLite (port 4100) and on a fresh temporary PostgreSQL schema (port 4102).

## 3. Raw `curl` checks (manual endpoint-by-endpoint)

Use `BASE=http://127.0.0.1:4100` locally or `BASE=https://YOUR-APP.onrender.com` after deploy. Run each line on its own; for JSON pretty printing, `node -e` is used instead of `jq` because `jq` may not be installed.

```bash
BASE=http://127.0.0.1:4100

# Health: must be exactly {"status":"ok"}
curl -s $BASE/api/health

# Matches list and demo snapshot
curl -s $BASE/api/matches
curl -s $BASE/api/matches/demo

# All stored demo balls, then only balls after seq 2
curl -s "$BASE/api/matches/demo/balls?since=0"
curl -s "$BASE/api/matches/demo/balls?since=2"

# Signup (role in body is ignored: response role is fan; 201)
curl -s -i -X POST $BASE/api/auth/signup -H 'Content-Type: application/json' \
  -d '{"email":"manual-fan-1@example.com","password":"password123","name":"Manual Fan"}'

# Login and save token (replace password if changed)
TOKEN=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"manual-fan-1@example.com","password":"password123"}' \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).token")
echo "$TOKEN"

# Bearer auth works
curl -s $BASE/api/auth/me -H "Authorization: Bearer $TOKEN"

# Read the open prediction target from the snapshot (copy innings and over)
curl -s $BASE/api/matches/demo | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const m=JSON.parse(s).match;console.log(JSON.stringify(m.predictionTarget))})"

# Post a prediction for that open target (use the printed innings/over; 201)
curl -s -i -X POST $BASE/api/matches/demo/predictions \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"innings":1,"over":0,"bucket":"6-10"}'

# Posting the same target again -> 409 ALREADY_PREDICTED
# Wrong/locked over -> 409 OVER_LOCKED. Valid buckets: 0-5, 6-10, 11+.
curl -s -i -X POST $BASE/api/matches/demo/predictions \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"innings":1,"over":0,"bucket":"6-10"}'

curl -s $BASE/api/matches/demo/leaderboard

# Chat abuse -> 422 MODERATION_BLOCKED
curl -s -i -X POST $BASE/api/matches/demo/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"text":"You are an idiot and I will kill you"}'

# Chat rate limit: 5 accepted, 6th -> 429 + Retry-After header
for i in 1 2 3 4 5; do curl -s -o /dev/null -w "msg $i: %{http_code}\n" -X POST $BASE/api/matches/demo/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d "{\"text\":\"Manual check $i\"}"; done
curl -s -i -X POST $BASE/api/matches/demo/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"text":"Manual check 6"}'

# Ask the Match: grounded answer, then refusal for outside knowledge
curl -s -X POST $BASE/api/matches/demo/ask -H 'Content-Type: application/json' -d '{"question":"Who is the top scorer?"}'
curl -s -X POST $BASE/api/matches/demo/ask -H 'Content-Type: application/json' -d '{"question":"Who won the 2011 Cricket World Cup?"}'

# Simulate: 401 without token, 403 with fan token
curl -s -o /dev/null -w "anon simulate: %{http_code}\n" -X POST $BASE/api/matches/demo/simulate -H 'Content-Type: application/json' -d '{}'
curl -s -o /dev/null -w "fan simulate: %{http_code}\n" -X POST $BASE/api/matches/demo/simulate -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}'

# Admin simulate: 200 with ball (set ADMIN_PASSWORD to your server value)
ADMIN_TOKEN=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"admin@krikbuzz.dev\",\"password\":\"$ADMIN_PASSWORD\"}" \
  | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).token")
curl -s -X POST $BASE/api/matches/demo/simulate -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{}'
```

If you run the prediction lines later, read `predictionTarget` again first; the open over changes every 2.5 seconds. The contract script handles this automatically.

### WebSocket manual check in the browser

1. Open the app in Chrome/Edge DevTools -> **Network** -> filter **WS** -> reload and click `/ws?matchId=demo...`.
2. **Messages** tab: every 2.5 seconds a frame arrives with `"type":"ball"` and an increasing `"seq"`.
3. Reconnect/replay: select the `demo` socket in DevTools, wait a few balls, copy the last `seq` (for example 12), then run in the browser console:
   ```js
   const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/ws?matchId=demo&since=12`);
   ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'ball') console.log(m.seq); };
   ```
   Messages with `seq` 13, 14, ... arrive in order immediately, then live balls continue in order. No gaps or duplicates.
4. UI check: take the site offline in DevTools -> Network -> Offline for ~8 seconds, then back Online. The app shows reconnecting/offline status, then catches up the missed balls and score. In **Application -> Service Workers**, `sw.js` is active in the production build; cached scorecard works offline after one load.

## 4. Database verification

`npm run db:check` reads the same `DATABASE_URL` / `DB_PATH` as the running server (from local `.env` or shell env). It prints row counts for all 9 tables, checks demo match/admin/unique seq/valid snapshot, and shows the last three demo balls, predictions and chat counts.

```bash
# Local SQLite temp server used in step 1:
DATABASE_URL="" DB_PATH="$TEMP/krikbuzz-final-audit.db" npm run db:check

# Local PostgreSQL from .env (schema public):
npm run db:check

# Deployed Neon PostgreSQL (paste the same connection string you set in Render DATABASE_URL;
# keep it in a shell variable or Render dashboard, do not commit it):
DATABASE_URL='postgresql://...neon.tech/neondb?sslmode=require' npm run db:check
```

Expected on a fresh database after `verify:contract`: `users 3` (1 admin + 2 fans), `matches 4`, `match_cycles 4`, `match_state 4`, `chat_messages 5`, `predictions 1` (pending, 0 points until the over ends), `balls` grows by 4 matches every 2.5 s (demo has its own increasing `seq`), demo seq unique, snapshot valid. Observed PASS on both SQLite and PostgreSQL on 27 December 2026.

Manual SQL (pgAdmin Query Tool or `psql "$DATABASE_URL"`; for SQLite use `sqlite3 "$TEMP/krikbuzz-final-audit.db"` if installed):

```sql
-- Tables and row counts
SELECT 'users' AS table_name, COUNT(*) FROM users
UNION ALL SELECT 'matches', COUNT(*) FROM matches
UNION ALL SELECT 'match_cycles', COUNT(*) FROM match_cycles
UNION ALL SELECT 'balls', COUNT(*) FROM balls
UNION ALL SELECT 'predictions', COUNT(*) FROM predictions
UNION ALL SELECT 'chat_messages', COUNT(*) FROM chat_messages
UNION ALL SELECT 'summaries', COUNT(*) FROM summaries
UNION ALL SELECT 'match_state', COUNT(*) FROM match_state
UNION ALL SELECT 'push_subscriptions', COUNT(*) FROM push_subscriptions;

-- Roles: admin must exist, signup fans must be fan
SELECT role, COUNT(*) FROM users GROUP BY role;

-- Demo balls: seq starts at 1 and strictly increases; legal balls drive overs
SELECT seq, cycle, innings, over_no, ball, legal, runs, is_wicket, score_runs, score_wickets,
       commentary_source, left(commentary, 60) AS commentary
FROM balls WHERE match_id = 'demo' ORDER BY seq DESC LIMIT 10;

-- No duplicate seq per match
SELECT match_id, seq, COUNT(*) FROM balls GROUP BY match_id, seq HAVING COUNT(*) > 1;
-- Expected: zero rows

-- Predictions: locked per fan/over, scored 0/3/10 after the over ends
SELECT user_id, cycle, innings, over_no, bucket, points, runs_scored, scored_at
FROM predictions ORDER BY id DESC LIMIT 10;

-- Leaderboard totals from stored predictions
SELECT u.name, COALESCE(SUM(p.points),0) AS score, COUNT(*) FILTER (WHERE p.points > 0) AS scored
FROM predictions p JOIN users u ON u.id = p.user_id
GROUP BY u.id, u.name ORDER BY score DESC LIMIT 10;

-- Chat history (abusive messages must be absent)
SELECT id, user_id, left(text, 60) AS text, created_at FROM chat_messages ORDER BY id DESC LIMIT 10;

-- Latest match snapshot
SELECT match_id, cycle, snapshot::json->>'runs' AS runs, snapshot::json->>'overs' AS overs, updated_at
FROM match_state WHERE match_id = 'demo';
```

SQLite note: `left()` and `FILTER`/`::json` syntax above are PostgreSQL syntax; `db:check` works on both and the raw `SELECT * FROM ...` statements work everywhere.

For a full-match data check without waiting 50+ seconds, the automated test `tests/match-cycle.test.ts` runs a complete two-innings cycle on a temporary DB: it verifies every stored ball rebuilds the scorecard, prediction scoring runs, each innings summary has exactly 3 highlights, and the next cycle continues with higher `seq`.

## 5. 50-client realtime test (run once on the live link)

```bash
npm run verify:fanout -- https://YOUR-APP.onrender.com
```

It opens 50 secure WebSockets (`wss://`), waits for the next automatic ball, and reports the spread between the first and last socket. Limit is 1000 ms. Local built-server run on 27 December 2026: `PASS ball seq 17 reached all 50 sockets. Fan-out spread: 4 ms (limit 1000 ms).` Run it once against the deployed URL; Render's 0.1 CPU will be slower than local but should stay well under 1 s.

## 6. Live LLM verification

**Verified on 27 December 2026 with Groq `openai/gpt-oss-20b`:** after adding a real key to local `.env`, `npm run verify:llm` passed all 6 checks:

```text
Provider: groq / openai/gpt-oss-20b (configured: true)
PASS  provider call: reply: OK
PASS  commentary upgrade: seq 1: "Cameron Green bowls the first ball, Rohit Sharma fails to score, 0 runs on ball one."
PASS  moderation allows normal fan chat: HTTP 201
PASS  AI moderation blocks subtle abuse with 422: HTTP 422 (harassment)
PASS  grounded Ask uses LLM: source=llm: India is batting first at Wankhede Stadium...
PASS  Ask refuses outside knowledge: source=refusal: I can only answer from the stored match data, and that is not in it.
```

To verify again on a machine or deploy with a key:

1. Create a free Groq key at <https://console.groq.com/keys> and put it in local `.env` as `GROQ_API_KEY=...` (or set it only in Render; do not paste keys into chat or commit them).
2. Run `npm run verify:llm` locally. Expected 6 PASS lines: provider call, commentary upgrade, moderation allows normal chat, moderation blocks subtle abuse with 422, grounded Ask uses LLM, Ask refuses outside knowledge.
3. On the deployed URL, `GET /api/meta` must show `"llm": { "configured": true, "provider": "groq", "model": "openai/gpt-oss-20b" }`, and `verify:contract` will show `llm=groq` in the meta line.
4. If the provider fails or times out, instant commentary and rules stay active by design; the feed is never blocked. A missing or template key (`your_key`) keeps instant grounded mode, and `npm run verify:llm` then exits with `FAIL provider configured: No usable LLM key in .env.`

## 7. Deployed link checklist (incognito)

1. Open the Render URL in an incognito window (first load can take ~1 minute if the free service slept).
2. `GET https://YOUR-APP.onrender.com/api/health` -> `{"status":"ok"}`.
3. `GET /api/meta` -> `storage.engine: "postgres"` (Neon), `realtime.hub: "redis"` (Render Key Value), `llm.configured: true`, `push.configured: true`.
4. Run `verify:contract` and `verify:fanout` against the URL (steps 2 and 5).
5. In the UI: score updates every 2.5 s without reload; sign up/login; predict next over; send chat; Ask top scorer; open Rankings, Players, Teams, a player profile and a team page; player SVG portraits load.
6. `npm run db:check` against Neon (step 4) shows stored rows.
7. Run the **Rankings** and **Players** pages after a fresh deploy: these are curated static data and work even before the first ball.
