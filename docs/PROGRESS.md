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
| 8 Polish and judge-ready | All | done | Full Settings (board display name, rest day, sign out, delete account), `10-EASY-TO-MISS.md` audit, initial JS bundle 105.57 kB gzip (≤ 250 KB), Playwright E2E suite (onboarding+XP, 2-context iftar host/join, 320px dark Arabic RTL) passing |
| 9 UI polish | Agent | done | Fixed broken layouts/i18n plurals & Leaflet z-index stacking; unified tokens/components; completed `/break-ui`, `/fix-layout-shift` (`CLS=0` on 26/32 runs, max `0.0041`), `/mobile-native` (`0` `<44px` controls), `/review-animations`, and `/emil-design-eng` (WCAG AA contrast >= `4.6:1` light & dark, initial JS `106.09 kB` gzip). Details in `docs/ui-audit/FINDINGS.md`. Left: real iPhone/Android hardware check (standalone safe areas, touch feel, soft keyboard `resizes-content`), and review/deploy when ready. |
| 10 Parity with the Telegram app | Agent | done, not deployed | Streak met by a finished lesson or review (D-017); install button in the Today header; Circles New circle and Nearby buttons reworked; Recite (time-of-day passages, audio, Recite now card); Quran.com activity and reading-session sync with streak in Settings (`0009`); seasonal Journeys with badges (`0010`); follow-up questions in Learn more (`0011`, D-021); countdowns from Rajab and a moon-watch card (D-020); circle encouragements and nearby reports (`0012`, D-022, D-023). Before deploy: `npx wrangler d1 migrations apply the-tazkiyah --remote` (0009 to 0012). Quran.com users must reconnect once to grant the new scopes. |

## Human steps (cannot be done by an agent)
- [x] Cloudflare: D1 `the-tazkiyah` and KV `the-tazkiyah-kv` created, ids in `wrangler.jsonc`, `ADMIN_TOKEN` set.
- [x] Secrets set in Cloudflare: `ADMIN_TOKEN`, `QF_CLIENT_ID` and `QF_CLIENT_SECRET` (prelive client for now, `QF_ENV=prelive`), `QAF_API_KEY`, `VAPID_PRIVATE_KEY` (public key in `wrangler.jsonc`). Local dev uses the prelive client from `.dev.vars`.
- [x] Quran Foundation portal (prelive client): redirect URIs for localhost and the live URL added.
- [ ] Quran Foundation portal (production client): add `https://the-tazkiyah.weamv3.workers.dev/api/v1/auth/quran/callback`, then set the production client id/secret as Cloudflare secrets and `QF_ENV` to `production` in `wrangler.jsonc`, and redeploy.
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
Set: `ADMIN_TOKEN`, `QF_CLIENT_ID`, `QF_CLIENT_SECRET`, `QAF_API_KEY`, `VAPID_PRIVATE_KEY`. Changing the VAPID key pair breaks existing push subscriptions; keep it.

Vars: `wrangler.jsonc` holds the production values (`APP_URL` is the live URL, `ENV=production`). `.dev.vars` overrides `APP_URL` and `ENV` for local dev.

## How to add content
1. Lesson, chapter, and question files live in `content/learn/<lang>/` (`chapters.json`, `lessons/<id>.json`, `questions/<chapterId>.json`), with source passage IDs in `content/learn/sources/learn_more.json`.
2. Add or edit entries in `en`, `am`, and `ar`, setting `"status": "reviewed"` once verified by a scholar/translator.
3. Bump `"version"` in `content/version.json` so browsers bust cached static content (`?v=<contentVersion>`).
4. Run `npm run verify` (`content:build` + `content:check` validate schema parity, answer keys, and `learn_more` IDs before regenerating `public/content/` and `worker/generated/answers.ts`).

## Known issues & limits
- The account is at the Workers Free limit of 5 cron triggers. This app has one (`*/10 * * * *`); all scheduled cleanup, league rollover, leaderboard caching, and push reminders share that single handler.
- UI strings for Learn (`src/i18n/am.json`, `src/i18n/ar.json`) are drafted and marked for human review.
- Quran fallback font uses `@fontsource/amiri-quran` (`D-014`) until human-verified `UthmanicHafs1Ver18.woff2` is added.
- Learn More, Quran ID, and Web Push gracefully hide behind feature flags (`learnMore`, `quranId`, `push`) until production secrets (`QAF_API_KEY`, `QF_CLIENT_ID`/`QF_CLIENT_SECRET`, `VAPID_PRIVATE_KEY`) are configured.
- UI polish audit & Playwright visual checks passed at 320px/375px/390px/1440px (Light & Dark, EN/AR); physical phone testing (iOS Safari & Android Chrome standalone PWA safe areas, hardware touch/overscroll, keyboard `resizes-content`) remains open for hardware verification before deploy.

## Phase 8 checklist (`docs/10-EASY-TO-MISS.md` audit)
- [x] Install & SW: iOS standalone check & prompt, `registerType: 'prompt'` update toast, `/api/*` `NetworkOnly` & excluded from navigateFallback, `?v=<contentVersion>` busting, 192/512/maskable/Apple-180 icons, SPA deep links (`/iftar/:id`, `/join/:code`) preserving `?redirect`, offline banner & disabled write controls.
- [x] Mobile layout: `100dvh`, `viewport-fit=cover` + `env(safe-area-inset-*)`, 16 px inputs (zoom allowed), `touch-action: manipulation`, `overscroll-contain` on sheets, verified 0 horizontal overflow at 320 px & 375 px in English, Amharic, and Arabic dark/light.
- [x] Privacy, dates & security: location only requested on tap with city/pin fallbacks; server computes user-local dates; exact iftar place revealed only to host & accepted guests; server grades answers & awards XP atomically inside `db.batch()`; zero secrets in git.

- [x] Tilawa test screen at `/lab/tilawa` (D-030): recite from memory and see whether on-device checking works on this phone; copy the report back to the team.

## User conversations
(One line per person, no names.)
