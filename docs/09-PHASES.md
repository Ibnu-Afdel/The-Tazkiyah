# 09 PHASES (the build pipeline)

Build window: **Wed 9 Dec to Fri 11 Dec**. Sat 12 Dec: feature freeze, fixes, demo video. Sun 13 Dec: submit. Deploy from Phase 1 onward and keep the live URL working all the time.

## How to use this file
- Phases run in order. **Phase 1 must be finished by one person before anyone starts Phase 2+.** After Phase 1, phases 2–7 can run in parallel as tracks (one person and their agent per track), because each one owns its own folders. Phase 8 is everyone together.
- Each task has a priority: **Must** (the demo fails without it), **Should** (strong for judging), **Could** (only if time is left). Finish all Musts of a phase before its Shoulds. When behind schedule, drop Coulds first, then Shoulds, never Musts.
- An agent working a phase: do the tasks in order, run `npm run verify`, commit after each task (suggested message given), update `docs/PROGRESS.md` at the end of the phase, then **stop** and report. Do not push or open PRs unless asked.
- "Check" lines are the acceptance tests. Write automated tests for the `shared/` rules and API routes listed; check UI by running the app.

| Track | Phases | Owns |
|---|---|---|
| Lead | 1, then 8 | config, app shell, auth, deploy, PWA |
| A: Learn and game | 2 | `shared/{xp,levels,streak,learnSchedule}`, `worker/api/learn*`, `src/views/learn*` |
| B: Today, Ramadan, Iftar | 3, 4 | `shared/{calendar,prayer,ramadan,iftar}`, `worker/api/{daily,ramadan,iftars}`, `src/views/{today,ramadan,iftar}*` |
| C: Quran | 5 | `src/views/quran*`, `worker/api/hifz`, `shared/hifz` |
| D: Community and extras | 6, 7 | leagues, circles, places, Learn more, Quran ID, push |
Shared files everyone touches (`src/router`, `src/i18n/*.json`, `worker/api/index.ts`, `shared/types.ts`, `migrations/`): add your lines only, keep them sorted by area, and expect small merge conflicts. Migration numbers are fixed per phase (`03-DATA-MODEL.md`) so they never clash.

---

## Phase 1: Foundation (Lead, Must, Wed)
Goal: an installable, deployed, empty app with accounts, i18n and the design system.

1. **Project setup** (Must). The skeleton (Vue + Vite + Cloudflare Vite plugin + Worker) is in the repo. Add: TypeScript strict, ESLint (with a rule or script that flags hard-coded strings in templates), Prettier, Vitest (unit + Workers pool for integration), Playwright. Scripts: `dev`, `build`, `preview`, `deploy`, `test`, `lint`, `typecheck`, `verify` (= typecheck + lint + test + content check). Add `.gitignore` (`node_modules`, `dist`, `.wrangler`, `.dev.vars`, generated files), `.dev.vars.example` with every variable name and no values. *Commit: `chore: tooling and verify script`.* Check: `npm run verify` passes on the empty app.
2. **Worker and D1** (Must). Hono app at `/api/v1` in `worker/`, `GET /health`. `wrangler.jsonc`: assets with SPA fallback and `run_worker_first: ["/api/*"]`, D1 `DB`, KV `KV`, AI `AI`, vars from `01-ARCHITECTURE.md`, one cron `*/10 * * * *`. Migration `0001_core.sql`. Error format and request validation helper, rate limiter. *Commit: `feat(api): worker, health, D1 schema`.* Check: `/api/v1/health` answers locally and an integration test covers it.
3. **Accounts** (Must). `POST /auth/guest`, bearer middleware (hash lookup in `sessions`, 180-day expiry renewed on use), `POST /auth/logout`, `POST /session` (minimal for now: user, settings, today's dates), `PATCH /me`, `PUT /settings`, `DELETE /me`. Alias generator in `shared/alias.ts` (deterministic, word lists per language). *Commit: `feat(auth): try it now accounts and session`.* Check: integration tests for guest create, auth required (401), delete removes rows.
4. **Calendar core** (Must). `shared/calendar.ts`: local date from a time zone, Hijri date (Umm al-Qura via `Intl`, offsets), Ethiopian date, Ramadan preview override. Unit tests with the vectors in `02-FEATURES.md` §1. VERIFY `Intl` islamic-umalqura inside the Worker runtime; record in `DECISIONS.md`. *Commit: `feat(shared): calendars`.*
5. **App shell** (Must). Vue + Pinia + router (history mode, routes in `05-DESIGN.md`), vue-i18n with `en`, `am`, `ar` (`ar` sets `<html dir="rtl" lang="ar">`; logical Tailwind classes `ms-`/`me-`/`ps-`/`pe-`/`text-start`), Tailwind v4 tokens, fonts per language, shadcn-vue base components, bottom tab bar with 5 tabs and placeholder screens, light/dark/auto. API client in `src/lib/api.ts` (adds the bearer token, handles 401 by returning to welcome, maps error codes to i18n). *Commit: `feat(app): shell, tabs, i18n, theme`.* Check: tabs switch; Arabic is right to left; dark mode is true black; 320 px has no horizontal scroll.
6. **First run** (Must). Welcome (Try it now), language, daily goal, alias. Session stored; returning users go straight to Today. *Commit: `feat(app): first run`.*
7. **PWA** (Must). `vite-plugin-pwa`: manifest (name "Tazkiyah", short_name, `display: standalone`, theme and background colours from the tokens, `start_url: "/"`, `scope: "/"`, icons 192/512 + maskable 512 + Apple touch icon 180), service worker precaching the app shell and fonts, runtime caching for `/content/*` (stale-while-revalidate) and never for `/api/*`. Update flow: when a new service worker is waiting, show "New version ready, Refresh". Offline banner. iOS meta tags (`apple-mobile-web-app-capable`, status bar style, `viewport-fit=cover`). Install prompt: capture `beforeinstallprompt` (Android/desktop), show our own "Install app" card on Today after the 2nd visit; on iOS Safari show "Tap Share, then Add to Home Screen" with an illustration. *Commit: `feat(pwa): manifest, service worker, install and update`.* Check: Lighthouse PWA/installability passes; installs on Android and iOS; opens offline to the shell.
8. **Deploy** (Must). Create the D1 database and KV namespace, apply migrations remotely, deploy to `*.workers.dev`, set secrets. Write the exact commands in `docs/PROGRESS.md` under "How to deploy". *Commit: `chore: deploy config`.* Check: the live URL loads on a phone and "Try it now" works.

---

## Phase 2: Learn and the game core (Track A, Must, Wed–Thu)
1. **Content build** (Must). `scripts/build-content.ts` per `06-CONTENT.md` (validate, copy public content, generate `worker/generated/answers.ts`), hooked into `build`, `dev` and `verify`. *Commit: `feat(content): build and validate content`.* Check: a broken reference fails the build (unit test with a fixture); answers are not in `dist/`.
2. **Game rules** (Must). `shared/constants.ts`, `xp.ts`, `levels.ts`, `streak.ts` (settle, freeze, repair, rest days, milestones) with full unit tests from `02-FEATURES.md` §2–5. *Commit: `feat(shared): xp, levels and streak rules`.*
3. **Learn schedule** (Must). `shared/learnSchedule.ts`: chapter locking, lesson days, event card (season, White Days, surprise with FNV-1a), month groups (this month, next month, other months), Hijri ordering. Unit tests for each rule, including: Rajab locked in Jumada II; Ramadan day 5 shows `e09_d05`; a season's quiet day after its last lesson is done shows the White Days; the surprise pick is stable for 6 days after completion. *Commit: `feat(shared): learn schedule`.*
4. **XP write path** (Must). `worker/db/xp.ts`: one `db.batch()` per grant (day_log, user_stats, later season_members), streak settle on session. `POST /checkin`, `POST /streak/rest-day`. *Commit: `feat(api): xp, check-in, rest day`.*
5. **Learn API** (Must). `GET /learn/progress`, `POST /learn/answer`, `POST /learn/lessons/:id/complete` (re-grade, lock check, XP, first time only), Quick Review start/complete, Chapter Review complete. *Commit: `feat(api): learn grading and progress`.* Check: integration tests (correct/incorrect, replay gives 0 XP, locked lesson 403, keys never in responses).
6. **Learn screen** (Must). Layout per `02-FEATURES.md` §6 and `05-DESIGN.md` (event card, This month, Quick Review row, Next month locked, Other months toggle, chapter cards with step path). *Commit: `feat(learn): learn screen`.*
7. **Lesson player** (Must). Steps, answer and verdict sheet (explanation, source), one retry then reveal, summary with XP breakdown, level-up and streak celebrations, leave confirmation mid-lesson. *Commit: `feat(learn): lesson player`.* Check: complete a lesson in all three languages; the XP shows on Today.
8. **Chapter Review** (Should). *Commit: `feat(learn): chapter review`.*

## Phase 3: Today and the Ramadan hub (Track B, Must, Thu)
1. **Prayer times** (Must). `adhan` on the device; location by tap (rounded, saved in settings), city list, or map pin; methods and Asr. Next prayer and countdown. *Commit: `feat(today): prayer times`.*
2. **Today screen** (Must). Header with dates and streak capsule, Today card (growth ring, level bar, Check-in row, Next lesson row), check-in sheet, streak card (freezes, rest day, repair), prayer row, upcoming special days, seasonal countdown card. *Commit: `feat(today): today screen and check-in`.*
3. **Ramadan preview** (Must). Settings switch (only when `DEMO_MODE=1`), server override of today's Hijri date for that user, banner on every screen with "Turn off". *Commit: `feat(demo): ramadan preview`.* Check: switching it on shows Ramadan day 5 everywhere (Learn event card, Today, Ramadan hub).
4. **Ramadan hub** (Must). Migration `0002_ramadan.sql`; `GET /ramadan`, `PUT /ramadan/day/:day`, `PUT /ramadan/khatm`; screen per `05-DESIGN.md`: day counter, suhoor/iftar times and countdown, today's lesson, fasting log strip, khatm planner (`shared/khatm.ts`: pages per day, today's target, behind by), qiyam, last ten nights, Iftar Together card. *Commit: `feat(ramadan): ramadan hub`.*
5. **Make-up fasts** (Could). `GET/PUT /qada`, card on Me and in Sha'ban. *Commit: `feat(ramadan): make-up fasts`.*

## Phase 4: Iftar Together (Track B, Must, Thu–Fri)
Spec: `07-IFTAR-TOGETHER.md`. This is the demo's centre; give it the most care.
1. **Rules** (Must). `shared/iftar.ts`: area rounding, distance (haversine), audience match, seat checks, area-name validation, demo iftar generator (deterministic). Unit tests. *Commit: `feat(shared): iftar rules`.*
2. **API** (Must). Migration `0003_iftar.sql`; all routes in `04-API.md` Iftar section; place details only for host and accepted guests; conditional seat updates; rate limits; reports hide at 3; blocks. *Commit: `feat(api): iftar together`.* Check: integration tests for each 409 code, the privacy test (no `lat`/`lon`/address for non-accepted users), report hiding, block.
3. **Host flow** (Must). Host form with map picker (Leaflet, lazy-loaded), meeting time defaulting to 20 minutes before Maghrib at the place, seats stepper, audience, kind of place, notes chips, address details, preview card, safety tips sheet on first use, seeker kind (brother/sister) asked once. *Commit: `feat(iftar): host an iftar`.*
4. **Find and join** (Must). Nearby list (date chips, audience filter, distance, seats left, iftar time at the place), map toggle, detail screen, ask-to-join sheet (people count, preset note), states: pending, accepted (place revealed, open in maps, "Can't come anymore"), declined, cancelled. *Commit: `feat(iftar): find and join`.*
5. **Host management** (Must). My iftars: requests with accept/decline, accepted guests with remove, seats meter, cancel. Updates dot on the Together tab and Ramadan hub (`GET /iftars/updates`), toast on open. *Commit: `feat(iftar): manage requests`.*
6. **Report and block** (Must). Sheets with reasons; admin endpoints protected by `ADMIN_TOKEN`. *Commit: `feat(iftar): report and block`.*
7. **Demo iftars** (Must). In demo mode with Ramadan preview, nearby includes generated iftars around the user; asking to join one is accepted after ~5 s (client simulation driven by the server response `demoAutoAcceptMs`). *Commit: `feat(iftar): demo iftars for judges`.* Check: the full judge path in `07-IFTAR-TOGETHER.md` "Acceptance checks".

## Phase 5: Quran (Track C, Must reader, Should the rest, Thu–Fri)
1. **Surah list and reader** (Must). Static content (`06-CONTENT.md`); Quran font on Quran screens only; translation by app language (none in Arabic); word by word on tap; remember last read position (localStorage); "Continue reading" card on Today. *Commit: `feat(quran): surah list and reader`.*
2. **Listen** (Should). Reciter picker (popular first), whole-surah audio with ayah highlighting from timings and auto-scroll, fallback when the surah is missing, loop, speed, Media Session controls, keeps playing with the screen off. *Commit: `feat(quran): listen`.*
3. **Memorize** (Should). Ayah-by-ayah player with repeat count, pause after each play, range loop; preload the next ayah (two `<audio>` elements alternating). *Commit: `feat(quran): memorize`.*
4. **Memorisation plan** (Should). Migration `0004_quran.sql` (hifz part); `shared/hifz.ts` (SM-2 style); API; plan screen; due count on Today. *Commit: `feat(quran): memorisation plan`.*
5. **Khatm link** (Should). From the Ramadan hub khatm card, "Read today's pages" opens the reader at the right place (604-page Madani mushaf page map: ask a human for the page-start table or use surah/ayah ranges per juz' if no page data exists; record the choice). *Commit: `feat(quran): khatm reading link`.*

## Phase 6: Leagues, circles, nearby (Track D, Should, Thu–Fri)
1. **Leagues** (Should). Migration `0005_leagues.sql`; `shared/league.ts` (bands, rollover, trophies) with unit tests; season row created when a Hijri month starts (cron); cohort assignment in the XP batch; `GET /league`, `GET /leaderboard/total` (KV snapshot every 10 minutes from the cron), `POST /seasons/claim`; Leagues screen with emblems (7 SVGs, plants only). *Commit: `feat(league): monthly leagues`.*
2. **Circles** (Should). Migration `0006_circles.sql`; API; screens: list, create, invite link (`/join/<code>` + Web Share), join preview, board with weekly goal, owner tools, leave. *Commit: `feat(circles): circles`.*
3. **Findable circles** (Could). Nearby opt-in, ask to join, owner approves. *Commit: `feat(circles): find circles nearby`.*
4. **Nearby mosques** (Should). `GET /places/mosques` (Overpass, KV cache), list with distance and "Open in maps". *Commit: `feat(places): mosques nearby`.*
5. **Qibla** (Could). *Commit: `feat(places): qibla`.*

## Phase 7: Learn more, Quran ID, reminders (Track D, Should/Could, Fri)
1. **Learn more** (Should). `worker/services/qaf.ts` (read by id, search fallback), `worker/services/ai.ts` (summary), `GET /learn/more/:questionId`, KV cache, feature flag when keys are missing; sheet in the verdict with passages, citations and "AI summary" label. Migration `0007_ai.sql` only if follow-up questions are built (Could). *Commit: `feat(learn): learn more from the books`.*
2. **Quran ID** (Should). Migration `0004_quran.sql` (links part, if not applied yet); flow in `08-SERVICES.md`; "Continue with Quran.com" on welcome and "Connect Quran.com" in Settings; name on boards can use the Quran.com name. *Commit: `feat(auth): quran id`.*
3. **Push reminders** (Could). Migration `0008_push.sql`; VAPID; subscribe from Settings (after install on iOS); cron sends streak nudge and lesson reminder within the cap; Iftar Together events. *Commit: `feat(push): reminders`.*
4. **Badges, encouragements, share** (Could). *Commits per feature.*

## Phase 8: Polish and judge-ready (everyone, Fri evening; freeze Sat noon)
1. **Me and Settings complete** (Must): every setting in `05-DESIGN.md` works and rolls back on failure; delete account works.
2. **Run the checklist in `10-EASY-TO-MISS.md`** on a real Android phone and a real iPhone, in all three languages, light and dark. Fix what fails. *Commit per fix.*
3. **Seed and judge account** (Must): `DEMO_MODE=1` in production for the judging period; confirm the private-window judge path in `11-SUBMISSION.md`.
4. **Performance** (Must): bundle ≤ 250 KB gzip initial; Lighthouse mobile ≥ 90 performance and accessibility; fix layout shifts.
5. **Docs** (Must): `docs/PROGRESS.md` final status, "How to deploy", "How to add content", known limits (they go into the submission's "key decisions").
6. **Playwright** (Should): onboarding → lesson → XP on Today; host + join iftar (two contexts); Arabic RTL screenshot of Learn.
