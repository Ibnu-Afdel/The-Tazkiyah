# PROGRESS

Agents update this at the end of every phase. Keep it short and current.

## Status
| Phase | Owner | Status | Notes |
|---|---|---|---|
| 0 Plan, content, skeleton | planners | done | Docs, `content/`, project skeleton |
| 1 Foundation | | not started | |
| 2 Learn and game core | | not started | |
| 3 Today and Ramadan hub | | not started | |
| 4 Iftar Together | | not started | |
| 5 Quran | | not started | |
| 6 Leagues, circles, nearby | | not started | |
| 7 Learn more, Quran ID, reminders | | not started | |
| 8 Polish and judge-ready | | not started | |

## Human steps (cannot be done by an agent)
- [ ] Cloudflare: log in (`npx wrangler login`), create D1 `tazkiyah` and a KV namespace, paste their ids into `wrangler.jsonc`.
- [ ] Secrets: `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `QAF_API_KEY`, `ADMIN_TOKEN` (and VAPID keys if push is built) in `.dev.vars` and with `npx wrangler secret put`.
- [ ] Quran Foundation portal: add the redirect URIs (`08-SERVICES.md`).
- [ ] Quran font: download, check licence, add (`08-SERVICES.md`).
- [ ] App icons (192, 512, maskable 512, Apple 180) from the brand mark.
- [ ] Talk to real users (`11-SUBMISSION.md`).

## How to deploy
(Filled in by Phase 1.)

## Known issues
(None yet.)

## User conversations
(One line per person, no names.)
