# Deploy Krikbuzz Live to a public HTTPS link

The submission needs a public GitHub repo, a live link that works in an incognito window, and a link that stays up until **31 January 2027**.

## Recommended free setup: Render + Neon PostgreSQL

| Piece | Service | Why |
| --- | --- | --- |
| App (API + WebSocket + web static) | **Render free web service** (Blueprint in `render.yaml`) | HTTPS + WSS automatic, Node build/start from this repo, health check `/api/health`. Free plan: 512 MB RAM, 0.1 CPU, sleeps after 15 min idle and wakes in about 1 minute, 750 instance hours/month per workspace. |
| Database | **Neon free PostgreSQL** | Free plan has **no time limit and no inactivity pause**; compute scales to zero after 5 min idle and resumes on the next query. 1 GB storage, 100 CU-hours/month, 5 GB egress. Needed because **Render free PostgreSQL expires 30 days after creation** — a database created on 27 Dec would expire around 26 Jan, before the 31 Jan cutoff. |
| Redis pub/sub + shared chat limiter | **Render free Key Value** (created by `render.yaml`) | 25 MB, Redis-compatible, in-memory only. No expiry; all permanent data lives in Neon. Optional for the app to run, but the Blueprint creates it so `/api/meta` shows `hub: "redis"` and G1 is live. |

No credit card is needed for Render free web/Key Value or Neon free. A paid option is listed below.

## What the user must create (do not paste secrets in chat)

1. **GitHub public repo** — create an empty public repo under your account. The brief requires a public repo created after 21 Dec, 12 AM; do not reuse an old repo. Send me only the repo URL so I can add the remote and push, or push yourself if you prefer.
2. **Neon account** — at <https://neon.com> (sign in with GitHub/Google), create a project. Region: **US West (Oregon)** to match Render's `oregon` region. Copy the connection string. Make sure it ends with `?sslmode=require` (Neon shows pooled and direct strings; either works for this app; the direct string is fine). Keep it out of commits/chat; you will paste it into Render.
3. **Render account** — at <https://dashboard.render.com/register> (sign in with GitHub).
4. **Groq API key** — at <https://console.groq.com/keys> (free tier). The default model in `render.yaml` is `openai/gpt-oss-20b` (Groq retired `llama-3.1-8b-instant` for free keys in Aug 2026). If you leave the key blank, the app still works in instant grounded mode, but AI features will not use an LLM. Set the key in Render's dashboard; optionally put it in local `.env` to run `npm run verify:llm`.
5. **Admin password** — choose a strong value for `ADMIN_PASSWORD` (do not use `admin123`). Email defaults to `admin@krikbuzz.dev` (`ADMIN_EMAIL`); you need this password to run the admin `/simulate` check.
6. **VAPID key pair** for Web Push (generate yourself, no company account needed):
   ```bash
   npm run push:keys
   ```
   Copy the printed keys into `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`; set `VAPID_SUBJECT=mailto:you@example.com`. You can reuse your local `.env` pair. Rotating the pair requires browsers to subscribe again.
7. `JWT_SECRET` is generated automatically by Render (`generateValue: true`).

## Deploy steps

### Step 1 — Commit and push to GitHub (after your approval)

Local checks first:

```bash
npm run typecheck && npm test && npm run build
git status
```

Make sure `.env` is not tracked (`git status` must not list it; `.env`, `data/`, `.freebuff/` are in `.gitignore`). Then, with the repo URL from the user:

```bash
git remote add origin https://github.com/<your-user>/<your-repo>.git
git branch -M main
git push -u origin main
```

If Git asks for credentials, sign in in the browser pop-up or use a GitHub Personal Access Token as the password (never commit it). Check on GitHub that the repo is **Public** and that `README.md` and `ARCHITECTURE.md` appear.

### Step 2 — Create Neon database

1. In Neon, **New Project** -> name `krikbuzz`, region Oregon, PostgreSQL version default.
2. **Connect** -> copy the connection string (starts `postgresql://...` and ends `?sslmode=require`).
3. No tables need to be created by hand: the app creates all tables and indexes on first boot. Seeded admin and matches are created at startup too.
4. Keep the Neon project on the Free plan; do not delete it before 31 Jan. It does not pause permanently; the first query after idle takes a few hundred ms.

### Step 3 — Create Render Blueprint

1. Render Dashboard -> **New +** -> **Blueprint** -> select the GitHub repo. Render reads `render.yaml`.
2. Render will show the resources: `krikbuzz-live` (free web service) and `krikbuzz-redis` (free Key Value).
3. Render asks for the `sync: false` values:
   - `DATABASE_URL` -> paste the Neon connection string (with `?sslmode=require`)
   - `ADMIN_PASSWORD` -> your strong admin password
   - `GROQ_API_KEY` -> your Groq key
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:your-email@example.com`)
4. Click **Apply**. Wait for build (`npm ci --include=dev && npm run build`) and deploy; Render checks `GET /api/health` -> `{"status":"ok"}`. The build command keeps dev dependencies: `NODE_ENV=production` is set on the service, and without `--include=dev` npm skips Vite and the build fails with `vite: not found`.
5. Copy the service URL: `https://krikbuzz-live-xxxx.onrender.com` (visible at top of the service page; WebSocket URL is automatically `wss://.../ws`).

If Render Blueprint rejects `plan: free` for a service type, remove the `plan:` line for that service and pick the lowest/free plan in the dashboard when prompted.

### Step 4 — Post-deploy verification

Run from the project folder on your computer (replace URL):

```bash
BASE=https://YOUR-SERVICE.onrender.com
curl -s $BASE/api/health
curl -s $BASE/api/meta
```

`/api/meta` should show a JSON object with:

- `"storage": { "engine": "postgres" }`
- `"realtime": { "hub": "redis" }`
- `"llm": { "configured": true, "provider": "groq", "model": "openai/gpt-oss-20b" }`
- `"push": { "configured": true, ... }`
- `"simulator": { "tickMs": 2500, "leader": true }`

Then run the contract and realtime checks:

```bash
ADMIN_EMAIL=admin@krikbuzz.dev ADMIN_PASSWORD='YOUR_DEPLOYED_ADMIN_PASSWORD' npm run verify:contract -- $BASE
npm run verify:fanout -- $BASE
DATABASE_URL='postgresql://...neon...?sslmode=require' npm run db:check
```

Expected: `Contract check PASSED.`, `PASS ball seq N reached all 50 sockets` with spread under 1000 ms, `Database check PASSED.` with `storage engine postgres` and row counts growing. Then open `$BASE` in an **incognito window** and check the UI steps in [VERIFY.md](VERIFY.md#7-deployed-link-checklist-incognito).

## Keeping the live link working until 31 January

- **Render free web sleep:** spins down after 15 minutes without inbound traffic (HTTP or WebSocket) and takes about 1 minute to wake on the next request. This satisfies "works without you" but a judge opening the link cold waits ~1 minute. Two options:
  - **Keep it warm for free:** create a free uptime monitor (for example UptimeRobot or cron-job.org) that sends `GET https://YOUR-SERVICE.onrender.com/api/health` every 5–10 minutes. December has 5 days left (~120 h) and January has 744 h; free workspace allows 750 instance hours per calendar month, so one always-on free service fits January with only a few hours to spare. If you add a second free web service, monitor only one or upgrade.
  - **Remove cold starts with paid web:** Render Starter is $7/month, does not sleep.
- **Neon free:** no expiry, 1 GB storage, 100 CU-hours/month, 5 GB egress. Compute auto-suspends after 5 minutes idle and resumes on the next query; do not delete the project. At this app's low traffic it should stay far under the allowance.
- **Render Key Value free:** no expiry, in-memory only; if Render restarts it, pub/sub and the shared chat limiter lose only transient state and reconnect/recreate state automatically. All durable rows are in Neon.
- **Do not create a Render free PostgreSQL** for this submission: it expires 30 days after creation and would be inaccessible before 31 Jan (14-day grace, then deleted). If you prefer a single vendor and paid DB, upgrade a Render Postgres instance to a paid plan (Postgres Starter is $6/month) and add its Internal Database URL as `DATABASE_URL`; remove/ignore the Neon step.

## Alternative: all-Render paid (no cold start, no expiry concern)

Render Web Starter ($7/month) + Render Postgres Starter ($6/month) + Render Key Value free = about $13/month. In `render.yaml`, add a `databases:` block with `plan: basic-64mb` or similar paid plan and set `DATABASE_URL` with `fromDatabase`; or create the Postgres database in the Render dashboard and paste its Internal Database URL into the web service's `DATABASE_URL`. The paid web service never sleeps. Do not use Render free Postgres for the 31 Jan deadline.

## Common problems

- **Build fails on Node version:** repo has `.node-version` (`22`); Render uses Node 22+. The app needs Node >= 22.5 for `node:sqlite` in fallback/tests; production uses PostgreSQL and `node:sqlite` only in scripts/tests.
- **`/api/meta` shows `storage: sqlite`:** `DATABASE_URL` was not set or is empty in Render. Paste the Neon URL again and redeploy. Render free web has no persistent disk, so SQLite data would be lost on restart.
- **`/api/meta` shows `hub: local`:** Key Value is still provisioning or its URL is missing. Check the Render Key Value service and the `REDIS_URL` env var; if Redis is unreachable the app intentionally falls back to local hub and still works on one instance.
- **`/api/meta` shows `llm: instant`:** `GROQ_API_KEY` is empty or still a placeholder (the server deliberately rejects template values like `your_key` and keeps instant mode). Set a real Groq key in Render env vars and restart/redeploy.
- **Admin simulate check fails with 401:** `ADMIN_PASSWORD` passed to `verify:contract` differs from the password stored for the admin. The admin account is created only on the first boot; changing `ADMIN_PASSWORD` in Render later does not change the stored hash. Use the original password. To reset it, open Neon SQL editor, delete the admin row (`DELETE FROM users WHERE email = 'admin@krikbuzz.dev';`) and restart the Render web service, which recreates the admin from the current `ADMIN_PASSWORD`.
- **Neon connection error:** ensure the URL includes `?sslmode=require` and the Neon project is active; the free compute may be suspended after idle and resumes on the first query, which can add a second to the first request.
- **WebSocket closes behind a proxy:** Render supports WebSockets natively; use `https://` and let the app derive `wss://`. The 50-client script tests the exact production URL.
- **Free web keeps sleeping:** add an external uptime monitor ping (above), or upgrade the web service to Starter. Opening the URL in a tab before an interview also wakes it.
- **Submission form asks for a live link:** use the Render service URL (not the GitHub URL or `/api/health`). Submit the GitHub repo URL and the 3-line description (see below).

## Suggested 3-line submission description (within 600 characters)

```text
Krikbuzz Live is a mobile-first real-time cricket match centre with an always-live demo match, sub-second WebSocket ball fan-out, reconnect replay via `since`, over predictions with a live leaderboard, moderated fan chat, grounded "Ask the Match" AI, innings summaries, web push wicket alerts and an offline-capable PWA.
It is built with React + Vite on the client and Node.js + TypeScript + Express + native `ws` on the server, using PostgreSQL (Neon) for durable data, optional Redis pub/sub for scale-out and an OpenAI-compatible LLM adapter (Groq) with deterministic grounded fallbacks.
Next I would add snapshot deltas in the ball broadcast, Redis-cached hot state and PgBouncer/batched scoring for 100k concurrent fans, plus a Redis leader lease for multi-host simulators.
```

## Before submitting (screenshot checklist)

- [ ] GitHub repo is public and was created after 21 Dec, 12 AM.
- [ ] No secrets in repo or history (`.env`, keys, tokens are untracked/ignored).
- [ ] Live link works in an incognito window and stays up until 31 Jan (keep Neon, Render web/Key Value alive; add uptime ping or paid web).
- [ ] `README.md` has setup, `.env.example`, test logs, feature status, AI usage log.
- [ ] `ARCHITECTURE.md` has diagram, data model, trade-offs.
- [ ] Required endpoints and tool names kept exactly: `/api/health`, `/api/auth/signup`, `/api/auth/login`, `/api/matches`, `/api/matches/:id/balls?since=`, `/ws?matchId=&since=`, `/api/matches/:id/predictions`, `/api/matches/:id/leaderboard`, `/api/matches/:id/chat`, `/api/matches/:id/ask`, `/api/matches/:id/simulate` (admin only); match id `demo`; buckets `0-5`, `6-10`, `11+`; event `type:"ball"` with increasing `seq`.
- [ ] Run `verify:contract`, `verify:fanout` and `db:check` against the deployed URL and keep the outputs/test logs in README.
- [ ] Tick the confirmation box: repo is public with README and ARCHITECTURE, built and understood by you.
