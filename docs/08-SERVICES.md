# 08 OUTSIDE SERVICES

Facts below were checked in December 2026. Before coding against a service, open its official docs and confirm the endpoint and fields (`AGENTS.md` rule 1). Record anything that changed in `DECISIONS.md`.

## Quran Foundation (Quran.com's platform)
Docs: `https://api-docs.quran.foundation`. Credentials: `QF_CLIENT_ID`, `QF_CLIENT_SECRET` (from the Quran Foundation developer portal), `QF_ENV` = `prelive` or `production`.

### Content API (build time only)
The Quran text, translations and word by word in `content/quran/` were already downloaded from the Content API v4 (`text_qpc_hafs`). The app reads them as static files; **no Content API call is needed at runtime**. Do not re-download or change them.

### Quran ID sign-in (Should, Phase 7)
OAuth 2.0 authorization code flow with PKCE; the Worker is a **confidential client** (the secret never reaches the browser).
| | prelive | production |
|---|---|---|
| authorize | `https://prelive-oauth2.quran.com/oauth2/auth` | `https://oauth2.quran.com/oauth2/auth` |
| token | `https://prelive-oauth2.quran.foundation/oauth2/token` | `https://oauth2.quran.foundation/oauth2/token` |
| revoke | `https://prelive-oauth2.quran.foundation/oauth2/revoke` | `https://oauth2.quran.foundation/oauth2/revoke` |
| user APIs | `https://apis-prelive.quran.foundation/auth` | `https://apis.quran.foundation/auth` |
- Scopes: `openid offline_access user` (add `activity_day reading_session streak` only if we sync reading). Token endpoint auth: HTTP Basic with client id and secret. User API calls send headers `x-auth-token: <access token>` and `x-client-id: <client id>`.
- Flow: `GET /api/v1/auth/quran/start` → store `state`, `verifier` (PKCE S256) and `nonce` in `oauth_states` → redirect to authorize → Quran ID calls `/api/v1/auth/quran/callback?code&state` → exchange code, read the user (`sub`, name from the id token) → link or sign in → redirect to `/auth/done?code=<one-time code>` → app calls `POST /auth/quran/finish` to get its session token.
- Store tokens sealed with AES-GCM (key derived with HKDF from `QF_CLIENT_SECRET`). Never log them.
- **Human step:** register the redirect URI `https://<APP_URL>/api/v1/auth/quran/callback` (and the local dev URL) in the Quran Foundation portal. Pre-live accounts may be separate from real Quran.com accounts (VERIFY); judges must never depend on Quran ID. "Try it now" is the judge path.
- If `QF_CLIENT_ID` is missing, hide every Quran ID button (feature flag `quranId`).

### Quran font
Show Quran text in the King Fahd Complex **Uthmanic Hafs** font (the font made for the QPC Hafs text; file name like `UthmanicHafs1Ver18.woff2`). **Human step:** download it from the King Fahd Glorious Quran Printing Complex (`fonts.qurancomplex.gov.sa`) or Quran Foundation's font resources, check its licence for web use, put it in `src/assets/fonts/`, and record the source in `DECISIONS.md`. Load it only on Quran screens. Fallback if not allowed: `Amiri Quran` (Fontsource) and record the decision.

## Qaf (classical Islamic library) for Learn more (Should, Phase 7)
Docs: `https://docs.qaf.ai`. Secret: `QAF_API_KEY` (`Authorization: Bearer <key>`). Base `https://api.qaf.ai/v1`.
- `GET /passages/{id}?locale=ar|en` (optional `radius` 0–5): read a passage by id. **Always send `locale`** (an empty locale returns 422). Reads do not count against the search quota.
- `POST /search` `{ query (1–2000 chars, Arabic works best), filters: { authorIds: [...] }, limit: 1–20, locale: "ar"|"en" }` → `{ results: [{ id, title, url, turathUrl, text, pages, book{ id, title, titleArabic }, author{ id, name, nameArabic } }] }`. Filter to `content/learn/sources/trusted_authors.json`.
- Limits: 60 requests a minute per account; **2,500 searches a week** (failed searches don't count). So: Learn more reads the chosen ids from `learn_more.json` and only searches when a read fails; follow-up questions (if built) are capped at 3 per user per day and 300 per app per day (`ai_usage`).
- Citation rules: quote passages exactly as returned (shorten only with "…"), cite book, author, volume/page and link (`url`), never change or complete a verse or hadith, say a passage can be one scholar's view.

## Workers AI (Should, Phase 7)
Binding `AI`; free allowance 10,000 neurons a day per account.
- Model: `@cf/google/gemma-4-26b-a4b-it` with `chat_template_kwargs: { enable_thinking: false }`, `temperature: 0.2`, `max_tokens: 400`. About 2–3 s and ~13 neurons per 3-passage summary; good Arabic and Amharic. (Llama 3.1 8B writes unusable Amharic; Llama 4 Scout mixes in wrong Amharic words and paraphrases hadith as quotes. Don't use them.)
- System prompt rules: summarise **only** the given passages, in the learner's language, 2–4 sentences; never quote or translate a Quran verse or hadith; never give a ruling or a personal fatwa; if the passages don't answer, say so. Label the result "AI summary" in the UI.
- Cache the whole Learn more answer in KV: key `lm:<questionId>:<lang>:<contentVersion>`, 30 days.

## Audio
- **Listen:** whole-surah MP3s from `cdn.mp3quran.net` (URLs and ayah timings in `content/quran/listen-timings/`).
- **Memorize:** ayah MP3s from `cdn.islamic.network` (`https://cdn.islamic.network/quran/audio/{bitrate}/{id}/{globalAyah}.mp3`).
- Both stream straight from the CDN to the phone (no cost to us). Allow these hosts in the CSP (`media-src`). Do not cache whole-surah MP3s in the service worker (too large); runtime-cache Memorize ayahs only for the surah being practised (cap 50 MB, expire after 7 days).
- Background play: use the Media Session API (`navigator.mediaSession.metadata`, play/pause/next handlers) so lock-screen controls work.

## Maps and places
- **Tiles:** Leaflet + OpenStreetMap tiles (`05-DESIGN.md`). Show the attribution.
- **Mosques nearby (Should):** OpenStreetMap through the Overpass API from the Worker: `node/way["amenity"="place_of_worship"]["religion"="muslim"]` around the point (3 km, then 10 km if fewer than 3). Use a public mirror rather than `overpass-api.de` for app traffic (check the current list on the OSM wiki "Overpass API" page), send a descriptive `User-Agent`, cache results in KV for 24 h keyed by kind + location rounded to 3 decimals, timeout 8 s, and show "Maps are busy, try again" on failure. Never store a user's location.
- **Qibla (Could):** great-circle bearing to the Kaaba (21.4225, 39.8262) computed on the device. Live compass from `deviceorientationabsolute` (Android) or `webkitCompassHeading` (iOS, after `DeviceOrientationEvent.requestPermission()` from a tap). If no compass, show the static bearing from north.

## Web Push (Could, Phase 7)
- Use **push without a payload**: the Worker sends an empty push with VAPID authentication (RFC 8292: an ES256 JWT signed with WebCrypto; header `Authorization: vapid t=<jwt>, k=<public key>`, `TTL`), and the service worker then calls `GET /api/v1/push/latest` and shows the notification. This avoids payload encryption code. VERIFY the exact headers against RFC 8292 / RFC 8030 before building.
- Generate VAPID keys once (human step), keep the private key as a secret.
- iOS: push only for the installed app (iOS 16.4+), permission asked from a tap.
- A 404 or 410 from the push service means the subscription is gone: delete it.

## Cloudflare
Docs: `https://developers.cloudflare.com/workers/`. Vite plugin: `https://developers.cloudflare.com/workers/vite-plugin/`. Static assets and SPA fallback: `https://developers.cloudflare.com/workers/static-assets/`. D1: `https://developers.cloudflare.com/d1/`. Use `wrangler` (via `npx wrangler`) for D1 migrations, secrets and deploy.
