# DECISIONS

Format: `D-NNN | decision | reason`. Agents and humans append here when they make a choice the docs did not make, or change one they did.

| ID | Decision | Reason |
|---|---|---|
| D-001 | A PWA served by one Cloudflare Worker (Vue + Hono + D1), not a native app | Judges and users open a link; installable; free tier; one deploy |
| D-002 | "Try it now" guest accounts; Quran ID optional; no email/password | Judges must get in without help; no email infrastructure |
| D-003 | No XP for worship (prayer, fasting, charity, Quran reading), Ramadan logs or Iftar Together | Avoid showing off and false reporting |
| D-004 | Quiz answers are graded on the server; keys never reach the browser | Fair leagues |
| D-005 | Hijri dates are calculated (Umm al-Qura) with a server offset and a per-user adjustment | No admin needed to run the calendar; local sightings differ |
| D-006 | Ramadan preview and demo iftars, only when `DEMO_MODE=1` | Judging happens in December; Ramadan is in February |
| D-007 | Iftar places: exact location only for the host and accepted guests; public area rounded to 0.01° | Safety and privacy |
| D-008 | No free text between users (preset notes only) | No moderation load; safer |
| D-009 | Content in `content/` is shipped as is and never rewritten by agents | It is already researched with sources |
| D-010 | Verified `Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn')` works in `workerd`; no build-time Hijri table needed | Tested inside `@cloudflare/vitest-plugin` Workers runtime with 2026–2027 vectors |
| D-011 | Verified `vite-plugin-pwa@2.0.0` works with `@cloudflare/vite-plugin` | Emits `sw.js`, `workbox-*.js`, and `manifest.webmanifest` into `dist/client/` with `/api/` excluded from navigation fallback and cached with `NetworkOnly` |
| D-012 | Worker, D1 and KV are named `the-tazkiyah` / `the-tazkiyah-kv` | The name `tazkiyah` is already used by another Worker on the account; deploying under it would replace that Worker |
| D-013 | One cron only (`*/10 * * * *`) | The account is at the free limit of 5 cron triggers; all timed work shares this one handler |
| D-014 | Use `@fontsource/amiri-quran` loaded lazily on Quran screens | Human-supplied `UthmanicHafs1Ver18.woff2` is not yet added; `08-SERVICES.md` specifies Amiri Quran (Fontsource) as the fallback |
| D-015 | Map Khatm page-read targets via a 30-Juz `(startPage, surah, ayah)` table (`shared/mushafJuz.ts`) | `content/quran/` ships surah and word data without a 604-page index; Juz starts from QPC Hafs API v4 provide reliable reading links without adding large static assets |
| D-016 | Use `overpass.private.coffee` (with `maps.vk.com` fallback) for Overpass mosque lookups (`worker/api/places.ts`) | Per `08-SERVICES.md`, avoids `overpass-api.de` for app traffic using mirrors listed on the OpenStreetMap Overpass API wiki page |
| D-017 | A finished lesson or review meets the day for the streak, even below the daily goal; the growth ring still tracks XP against the goal | One lesson gives at most 25 XP, so learners who finished a lesson still saw a 0 streak |
| D-018 | `content/quran/recitations.json` is imported unchanged from the Tazkiyah Telegram app (same team, same review status) | Recite needs the passages the Sunnah ties to a time of day; the list was already researched with sources there. Where `virtue.am` or `virtue.ar` is null the app shows the English line and the reference |
| D-019 | Seasonal journeys (`content/journeys/`, `shared/journeys.ts`) imported from the Tazkiyah Telegram app; ticking a day is private and gives no XP; doing 80% of a journey's days earns its badge | Gives a daily reason to come back in the months that matter (Ramadan most of all) without rewarding worship with points (D-003) |
| D-020 | The Ramadan countdown starts on 1 Rajab (about 59 days out) and Eid al-Adha's on 21 Dhul Qa'dah; days across a month whose length is unknown are counted at 29.53. On the 29th and 30th before Ramadan, Shawwal and Dhul Hijjah, Today asks the user to look for the moon and links to the Hijri adjustment | The bot counts down for longer than the first web build did; the moon card points to the user's local announcement instead of the app deciding the month |
| D-021 | Follow-up questions (`POST /learn/ask`) are answered only with Qaf passages and a labelled AI summary; a model first sorts the question, and personal rulings or off-topic questions are declined with no search. 3 a day per user, 300 a day for the app (`ai_usage`) | Ported from the Tazkiyah Telegram app; the app limit keeps the shared Qaf quota safe |
| D-022 | Circle encouragements use the Telegram app's eight pre-written phrases (no free text); one a day from each sender, three a day per receiver, dated by the sender's local day. They show in the app only (web push here carries no text) | Ported from the Tazkiyah Telegram app; no free text means no moderation work |
| D-023 | Any signed-in user but the owner can report a circle listed nearby once; three reports hide it from the nearby list, and a reporter never sees it again | Nearby circles are the only place strangers meet; mirrors the Telegram app's mosque-listing reports |
| D-024 | Together opens on Leagues, then Nearby, Circles and Iftar, in every month; Ramadan links go straight to the Iftar tab | The owner's order: the league is the daily social pull, Iftar is seasonal |
| D-025 | Nearby (`GET /places/nearby?kind=mosque\|halal`) asks Makan first over the `MAKAN_API` service binding and fills mosques from OpenStreetMap when Makan has fewer than three. With Makan set up, halal food comes from Makan only; without `MAKAN_API_KEY`, both come from OpenStreetMap. Results are cached by a rounded location, never by user | Same rules as the Telegram app: a wrong "halal" is worse than none |
| D-026 | Quran.com sign-in always uses APP_URL as its callback, then sends the user back to the host they started on (kept in KV by OAuth state for 10 minutes) | Quran ID knows one callback; the app also runs on tazkiyah.isnaad.tech, where the session lives |
