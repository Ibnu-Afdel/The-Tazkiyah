# PROGRESS

Agents update this at the end of every phase. Keep it short and current.

## Status
| Phase | Owner | Status | Notes |
|---|---|---|---|
| 0 Plan, content, skeleton | planners | done | Docs, `content/`, project skeleton |
| 1 Foundation | Lead | done | Live at https://the-tazkiyah.weamv3.workers.dev |
| 2 Learn and game core | Track A | done | Content build, XP/levels/streak rules, Learn schedule, XP batch write path, Learn API, Learn screen, Lesson player, Quick Review, Chapter Review |
| 3 Today and Ramadan hub | Track B | done | `adhan` prayer strip & map pin/city picker, Today screen & daily check-in, Demo Ramadan preview & Hijri adjustment, Ramadan hub (fasting log, khatm planner, last 10 nights), Qada make-up fasts |
| 4 Iftar Together | Track B | done | `shared/iftar.ts` rules, `0003_iftar.sql` & full Iftar API (privacy, conditional seats, reports, blocks, admin), Host form with Leaflet picker & safety tips, Nearby list/map & ask-to-join, Host management + updates dot, Report & block sheets, Demo 5s auto-accept |
| 5 Quran | Track C | done | Surah list & reader with `@fontsource/amiri-quran` and word-by-word modal, Listen player with reciter picker & word/ayah timing, Memorize A-B loop & preloading player, Hifz spaced-review plan (`0004_quran.sql`, SM-2, Today due card), Khatm reading link via 30-Juz Mushaf map |
| 6 Leagues, circles, nearby | Track D | done | `0005_leagues.sql` monthly Hijri seasons & scaled rollover + KV top-50 leaderboard + 7 plant emblems, `0006_circles.sql` invite circles & nearby discovery/requests + ownership handoff on leave/delete, Overpass nearby mosques with 24h KV cache, Qibla bearing & live compass |
| 7 Learn more, Quran ID, reminders | Track D | done | Qaf classical passages + Workers AI Gemma summary + 30d KV cache in VerdictSheet, Quran ID OAuth2 PKCE + HKDF AES-GCM sealed tokens + Welcome/Settings UI, Payload-less VAPID Web Push + SW receiver + 2/day & quiet-hour scheduler, 13-week activity heatmap + badges + Web Share on Me |
| 8 Polish and judge-ready | | not started | |

## Human steps (cannot be done by an agent)
- [x] Cloudflare: D1 `the-tazkiyah` and KV `the-tazkiyah-kv` created, ids in `wrangler.jsonc`, `ADMIN_TOKEN` set.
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
- The account is at the Workers Free limit of 5 cron triggers. This app has one (`*/10 * * * *`); do not add a second schedule, put new timed work into that one handler.
- UI strings for Learn (`src/i18n/am.json`, `src/i18n/ar.json`) are drafted and marked for human review.

## User conversations
(One line per person, no names.)
