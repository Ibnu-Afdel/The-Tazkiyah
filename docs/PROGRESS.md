# PROGRESS

Agents update this at the end of every phase. Keep it short and current.

## Status
| Phase | Owner | Status | Notes |
|---|---|---|---|
| 0 Plan, content, skeleton | planners | done | Docs, `content/`, project skeleton |
| 1 Foundation | Lead | done | Live at https://the-tazkiyah.weamv3.workers.dev; cron paused (see Known issues) |
| 2 Learn and game core | | not started | |
| 3 Today and Ramadan hub | | not started | |
| 4 Iftar Together | | not started | |
| 5 Quran | | not started | |
| 6 Leagues, circles, nearby | | not started | |
| 7 Learn more, Quran ID, reminders | | not started | |
| 8 Polish and judge-ready | | not started | |

## Human steps (cannot be done by an agent)
- [x] Cloudflare: D1 `the-tazkiyah` and KV `the-tazkiyah-kv` created, ids in `wrangler.jsonc`, `ADMIN_TOKEN` set.
- [ ] Cloudflare: free one cron trigger slot on the account (see Known issues).
- [ ] Secrets: `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `QAF_API_KEY`, `ADMIN_TOKEN` (and VAPID keys if push is built) in `.dev.vars` and with `npx wrangler secret put`.
- [ ] Quran Foundation portal: add the redirect URIs (`08-SERVICES.md`).
- [ ] Quran font: download, check licence, add (`08-SERVICES.md`).
- [ ] App icons (192, 512, maskable 512, Apple 180) from the brand mark.
- [ ] Talk to real users (`11-SUBMISSION.md`).

## How to deploy
Worker name: `the-tazkiyah` (the name `tazkiyah` is taken on the account by another Worker; never deploy under it).
Live URL: https://the-tazkiyah.weamv3.workers.dev

First time on a machine:
```
npm install
npx wrangler login
cp .dev.vars.example .dev.vars   # local overrides and secrets, never committed
```

Every deploy:
```
npm run verify
npx wrangler d1 migrations apply the-tazkiyah --remote   # only when migrations/ changed
npm run deploy                                           # build + wrangler deploy
curl https://the-tazkiyah.weamv3.workers.dev/api/v1/health
```

Secrets (production): `npx wrangler secret put <NAME>` and paste the value at the prompt. Never put a value in a command, a commit or a chat.
Set so far: `ADMIN_TOKEN`. Still to set when their phase needs them: `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `QAF_API_KEY`, `VAPID_PRIVATE_KEY`.

Vars: `wrangler.jsonc` holds the production values (`APP_URL` is the live URL, `ENV=production`). `.dev.vars` overrides `APP_URL` and `ENV` for local dev.

## Known issues
- **Cron paused.** The account already uses the Workers Free limit of 5 cron triggers, so `triggers.crons` in `wrangler.jsonc` is `[]`. The `scheduled` handler stays in the code. Before a phase needs cron jobs (reminders, league close, demo iftar auto-accept if it relies on cron), a human frees one slot on the account, then sets `"crons": ["*/10 * * * *"]` back and redeploys. Until then, do work that must happen on time lazily on the next request where possible.
- `/content/*` returns 404 until Phase 2 task 1 (content build) copies the public content into the build.

## User conversations
(One line per person, no names.)
