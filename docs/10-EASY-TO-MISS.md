# 10 EASY TO MISS (check every item before the freeze)

These are the details that make a PWA feel broken or make judges give up. Each one has bitten real apps. Tick them in `docs/PROGRESS.md`.

## Install and the service worker
- [ ] **iOS has no install prompt.** `beforeinstallprompt` never fires on iPhone. Detect iOS Safari (not already standalone) and show our own "Share → Add to Home Screen" card. Detect standalone with `matchMedia('(display-mode: standalone)')` or `navigator.standalone` and hide install cards there.
- [ ] **Stale app after deploy.** A service worker can keep serving the old app for days. Use a "New version ready, Refresh" toast (`registerType: 'prompt'`) and test: deploy, reopen, see the toast, refresh, see the new version.
- [ ] **Never cache `/api/*`** in the service worker. Cached API answers show yesterday's streak and someone else's state after sign-out.
- [ ] **Content cache busting.** Every content URL carries `?v=<contentVersion>`; bump `content/version.json` when content changes.
- [ ] **Manifest icons:** 192 and 512 PNG, a separate 512 `purpose: "maskable"` with safe padding (Android crops it), and `apple-touch-icon` 180 (iOS ignores manifest icons). Splash/background colour matches the first screen (no white flash in dark mode).
- [ ] **SPA deep links:** refreshing `/iftar/12` or opening `/join/AB12` from a message must load the app, not a 404 (Worker `not_found_handling: single-page-application`), and the route must work for a signed-out user (welcome first, then continue to the link).
- [ ] **Offline:** the shell opens offline; screens that need the network say so instead of spinning forever; buttons that write are disabled with "You're offline".

## Phone layout
- [ ] `100dvh` everywhere, never `100vh` (iOS address bar).
- [ ] `viewport-fit=cover` plus `env(safe-area-inset-*)` padding: tab bar above the home indicator, header below the notch, in standalone mode too.
- [ ] Inputs at least 16 px font (else iOS zooms on focus). Zoom must stay allowed.
- [ ] `touch-action: manipulation` on buttons (no double-tap zoom delay); no grey tap flash (`-webkit-tap-highlight-color: transparent`) while keeping a visible pressed state.
- [ ] `overscroll-behavior: contain` on sheets and scrolling lists (pull-to-refresh must not fire inside a sheet).
- [ ] Bottom sheets and the keyboard: the focused input stays visible when the keyboard opens (test the host form on iPhone).
- [ ] No horizontal scroll at 320 px, in Amharic (long words) and Arabic.
- [ ] Laptop view: content centred at max 560 px; nothing stretched. Judges may open it on a laptop.

## Location
- [ ] Ask for location **only after a tap**, never on load (browsers and judges punish surprise prompts). Explain why first ("to find iftars near you").
- [ ] Handle "denied": explain how to allow it, and offer the city list or a map pin instead. Never a dead end.
- [ ] Geolocation needs HTTPS (fine on workers.dev; `localhost` also works for dev).
- [ ] Round before sending; never store a user's location (only an iftar's place).
- [ ] Iftar time comes from the **iftar's place and date**, not the viewer's location or today.

## Dates and time zones
- [ ] The server decides "today" from the user's time zone; test a user in UTC−5 at 23:30 and one in UTC+3 just after midnight.
- [ ] Hijri dates can differ by a day by country: the Hijri adjustment setting must move Learn locks, the Ramadan hub and Iftar Together dates together.
- [ ] **Judging is in December, Ramadan is in February.** Without Ramadan preview the best features are invisible to judges. Ramadan preview must be easy to find (first-run hint and a Today card in demo mode).
- [ ] Ramadan has 29 or 30 days: day 30's lesson must not break a 29-day month.

## Language and right to left
- [ ] `<html lang dir>` updates when the language changes, without a reload.
- [ ] Use logical CSS (`ms-`, `me-`, `start`, `end`); direction icons (back arrow, chevrons) flip in Arabic (`rtl:rotate-180`); progress bars fill from the right in Arabic.
- [ ] Numbers stay Western digits (0–9) in all languages; times use the user's 12/24 h preference.
- [ ] Arabic plural forms (zero, one, two, few, many, other) for every count string.
- [ ] Quran text always in the Quran font with `dir="rtl" lang="ar"`, never in the UI font; Arabic lesson phrases in Naskh.
- [ ] Amharic: Noto Sans Ethiopic loaded; buttons wrap instead of clipping.
- [ ] Every new string exists in en, am and ar (a check script in `verify` fails otherwise).

## Accounts and data
- [ ] A guest who clears browser data loses the account: say so in Settings ("Connect Quran.com to keep your progress on other devices").
- [ ] After sign-out or delete, clear Pinia stores, `localStorage` user data and any per-user cache (Learn more is per question, fine to keep).
- [ ] Never show another user's exact iftar place to non-accepted users; test with the API, not just the UI.
- [ ] Two taps at once (double submit) must not grant XP twice or take two seats: idempotent writes and conditional updates.
- [ ] D1 free tier: ~20 writes per active user per day; no write on every screen open.

## Audio
- [ ] Mobile browsers only start audio from a user gesture: the first play must come from a tap.
- [ ] iOS stops audio when the PWA is in the background unless it is a plain `<audio>` element with Media Session set; test with the screen off.
- [ ] Preload the next ayah in Memorize; show a spinner while buffering, not a frozen UI.

## The judges' path
- [ ] A private window on a laptop and on a phone: open the link → "Try it now" → language → goal → Today in under 60 seconds, no email, no password.
- [ ] Ramadan preview on → Learn shows today's Ramadan lesson → finish it → XP and streak update on Today.
- [ ] Together → Iftars near you → demo iftars appear for any location (also when location is denied: they appear around the chosen city) → Ask to join → accepted in ~5 s → place revealed.
- [ ] Host an iftar → it appears in My iftars.
- [ ] Nothing in the app says "TODO", "Lorem", a raw i18n key (`learn.title`), or a raw error.
- [ ] Error states are friendly and have Retry.

## Free tier and secrets
- [ ] No secret in git history (`git log -p | grep -i -E "key|secret|token"` before submitting).
- [ ] `.dev.vars.example` lists every variable; production secrets set with `wrangler secret put`.
- [ ] Cron runs every 10 minutes and finishes well under its limits; no full-table scans.
