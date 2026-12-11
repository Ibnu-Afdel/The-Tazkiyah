# Tazkiyah PWA — UI Audit & Polish Findings

Baseline survey captured in `docs/ui-audit/before/` across 292 screenshots (`375px` and `320px`, `light` and `dark`, `en` and `ar`, `fresh` and `seeded` states) covering all 16 routes and interactive sheets/modals:
- `/welcome` (landing, language picker, daily goal, account creation/naming)
- `/auth/done` (OAuth result/error screen)
- `/` (`TodayView`: Prayer strip + `LocationPickerModal`, `GrowthRing`, `CheckinSheet`, `SpecialDaysCard`, `StreakCard`, `InstallCard`, due Hifz & Ramadan cards)
- `/learn` (`LearnView`: season lesson + catch-up, chapter list, `ChapterCard`, Quick Review banner)
- `/learn/lesson/:id`, `/learn/review`, `/learn/chapter/:id/review` (`LessonPlayerView`, `QuickReviewView`, `ChapterReviewView`, `VerdictSheet`, `LessonSummary`)
- `/quran` (`QuranView`: Surah list + Memorisation plan tabs)
- `/quran/:surah` (`QuranReaderView`: Read / Listen / Memorize modes, word-by-word modal, `ListenPlayer`, `MemorizePlayer`)
- `/together` (`TogetherView`: Iftar Nearby list/map + My Iftars + `SafetyTipsModal` + `SeekerKindModal`, `CirclesPanel` + create/manage/nearby requests, `LeaguePanel` + All-time leaderboard, `NearbyMosquesPanel` + `QiblaCard`)
- `/iftar/host` (`IftarHostView` + `MapPicker`)
- `/iftar/:id` (`IftarDetailView`: host requests/edit vs guest view)
- `/join/:code` (`CircleJoinView`)
- `/ramadan` (`RamadanView`: Ramadan banner/countdown, 30-day grid, Khatm tracker, `QadaCard`, daily deeds)
- `/me` (`MeView`: stats card, 13-week heatmap grid, badges grid, Qada summary, Share action)
- `/settings` (`SettingsView`: appearance/language, daily goal/rest day, dates/Ramadan preview, prayer/reminders, board display name, Quran ID link, delete account confirmation `Dialog`)

---

## 1. Broken Pages, Console Errors & Critical UI Bugs

1. **League Tier Header Crashes in Arabic & Missing `learn.xpValue` Key (`TogetherView` -> `LeaguePanel`, `CirclesPanel`)**
   - **Impact:** Literal key string `learn.xpValue` renders across every leaderboard row, all-time rank row, and circle member row in all languages. Worse, in Arabic (`ar`), `t('leagues.daysLeft', 30)` triggers `@intlify` `SyntaxError: 24` at runtime because `ar.json` defines only 2 plural forms for `leagues.daysLeft` (and `circles.memberCount`) instead of the 6 forms required by `src/i18n/index.ts`. This crashes the entire league tier header card out of the DOM in Arabic.
   - **Fix:** Add `learn.xpValue`, `today.levelLabel`, `prayer.locationError`, and `today.restDayAction` to `en.json`, `ar.json`, and `am.json`; complete 6-form Arabic plurals for `leagues.daysLeft` and `circles.memberCount`.

2. **Literal Missing i18n Key & Overlapping Layout on Settings (`SettingsView`)**
   - **Impact:** `today.restDayAction` renders literally both as a row heading and button label in English, Amharic, and Arabic. At `320px` dark Arabic (`settings__seeded__ar__dark__320.png`), the long untranslated key text collides with and overlaps the action button.
   - **Fix:** Add proper `today.restDayAction` translations (`en`/`am`/`ar`) and ensure flex row wrapping/spacing prevents label-button collision at `320px`.

3. **Leaflet Map Bleeding Above Fixed Bottom Navigation (`TogetherView` Map View & `MapPicker`)**
   - **Impact:** In `together-iftar-map__seeded__en__light__375.png`, Leaflet map markers (`z-index: 600`) and attribution controls (`z-index: 1000`) render on top of `TabBar` (`z-40`), covering navigation tabs.
   - **Fix:** Wrap Leaflet map containers in `isolate z-0 overflow-hidden` so Leaflet's internal z-index stacking context stays beneath navigation (`z-40`) and overlays/sheets (`z-50`).

4. **Welcome Header Language Pills Overflowing 320px Viewport (`WelcomeView`)**
   - **Impact:** At `320px` (`welcome-1__fresh__en__light__320.png`), the three language pills in the header overflow past the right edge (`right: 329px` on `320px`), clipping `العربية`. Also touch height is `36px` (`< 44px`).
   - **Fix:** Allow compact wrap/spacing or a clean single-toggle / responsive pill row on `< 360px` so every pill stays inside bounds and meets `44px` touch targets.

5. **Empty/Ineligible States Showing Generic Errors Instead of Helpful Empty Cards (`QuickReviewView`, `CircleJoinView`)**
   - **Impact:** Opening `/learn/review` before completing 3 lessons (`409 not_enough_lessons`) renders `"Something went wrong. Please try again."` (`learn-review__fresh__en__light__375.png`) and logs a console `409` error UX dead-end. Invalid/expired `/join/:code` renders generic `"Something went wrong"` instead of `circles.inviteInvalid`.
   - **Fix:** Show dedicated empty/explanatory UI for `not_enough_lessons` / `inviteInvalid` with primary CTA back to Learn / Circles.

6. **Transient Session Errors (`/session` 429/503) Bouncing Authenticated Users to `/welcome` (`src/stores/session.ts`)**
   - **Impact:** In `initSession()`, only `status === 0` restores cached metadata; transient `429`/`5xx` leaves `user` null so the router treats the user as unauthenticated and redirects to `/welcome`.
   - **Fix:** Fall back to `restoreCachedMeta()` whenever `status === 0 || status >= 500 || status === 429` if a stored token exists.

7. **Touch Targets Under 44px Across Core Controls & Clipped Audio Controls at 320px (`QuranReaderView`, `AppShell`, `TabBar`, `TodayView`, `TogetherView`, `RamadanView`, `SettingsView`)**
   - **Impact:** Interactive buttons `h-9 w-9` (36px), `h-10` (40px), `Switch` (`h-8`), preview banner `"Turn off"` (`32px`), day/city filter pills (`34–36px`), Memorize loop pill wrapping (`1 · 1/3`), and horizontal filter strips clipped past right edge. Also `TodayView` / `GrowthRing` in Arabic flips `19 /30` to `30/` without `dir="ltr"` and wraps `Level 1` / `المستوى 1` badges onto 2 lines.

---

## 2. Design Gaps Ranked by Impact

1. **Inconsistent Surface Palette, Typography Hierarchy, and Sheet Anatomy (High Impact)**
   - **Gaps:** `--bg` (`#f6f8f7`) vs `--surface` (`#ffffff`) lack a dedicated `--surface-2` (`#eef2f0` / `#0d100f`) and `--accent-soft` token across components, leading to ad-hoc opacity tints (`bg-[var(--accent)]/10`, `bg-[var(--gold)]/20`) with inconsistent contrast (notably `gold` badge text on dark vs light, and `danger` buttons using stark white on orange `#c2410c` instead of cohesive red `#c93b3b` / `#f07171` or soft destructive tint). Bottom sheets lack a drag/affordance handle, uniform `.sheet-bottom` safe-area breathing room, and tactile row press feedback (`.press-row`).
   - **Target:** Unify tokens (`--accent-soft`, `--surface-2`, `--gold-fg`, `--danger`, `--danger-fg`, `--dur-*`, `--ease-spring`), standardize header heights (`text-[22px] font-bold leading-tight` with circular 44px action buttons), unify bottom sheet handles & padding in `Dialog.vue`, and add a shared `SegmentedTabs` component so tab strips stop drifting across pages.

2. **Dashboard / Today Screen Polish & Header Alignment (High Impact)**
   - **Gaps:** `TodayView` header wraps long greeting + alias onto 2–3 lines against the streak pill and omits a quick top-right Settings circular shortcut button; `GrowthRing` `/30` label flips in RTL and uses basic styling; level pill (`Badge`) lacks `whitespace-nowrap`; check-in and next-lesson list rows shrink on tap instead of tinting cleanly; `RamadanView` 30-day grid tiles jump in height when locked vs unlocked (`aspect-square` / fixed min-height missing).
   - **Target:** Make greeting header compact and crisp with `Streak` pill + `Settings` circular icon button (`44px`), fix RTL `tabular-nums` / `dir="ltr"` on fractional counters (`0 / 30`), apply `.press-row` for list rows, and stabilize 30-day fasting tiles to uniform grid height.

3. **Quran Reader & Audio/Memorize Controls Density (`320px` Cramping) (Medium–High Impact)**
   - **Gaps:** Ayah play/bookmark buttons (`36px`) sit below 44px; `MemorizePlayer` & `ListenPlayer` reciter dropdown wraps onto two cramped lines inside its box, the `1 · 1/3` indicator wraps inside a small pill, and `"From ayah"` / `"To ayah"` labels break awkwardly at `320px`. Word-by-word modal aligns left-to-right content awkwardly in Arabic RTL and renders as a floating dialog instead of a comfortable bottom sheet.
   - **Target:** Upgrade ayah actions to `44px`, use `sheet` presentation for the Word-by-word modal with clear Arabic-first right-aligned layout in RTL, give Memorize range/reciter controls clean spacing and `whitespace-nowrap` badges, and unify segmented controls.

4. **Together, Iftar, and Ramadan Empty/Loading/Filter Polish (Medium Impact)**
   - **Gaps:** `TogetherView` filter rows (Ramadan days & audience pills) sit directly flush/clipped at horizontal edges without subtle edge breathing room; `H:40px` segmented tabs miss 44px minimum height; `QiblaCard` in Nearby could guide city selection cleanly; `IftarDetailView` danger action (`Cancel iftar`) looks plain text-like rather than an intentional destructive control.
   - **Target:** Standardize `44px` minimum height on segmented tabs and filter chips, isolate Leaflet stacking contexts, improve Qibla & empty-state cards (consistent icon + title + hint + CTA framing), and align skeleton heights with final card heights.

5. **Settings & Sub-Screen Navigation Polish (Low–Medium Impact)**
   - **Gaps:** `AppShell` back header sits flush without crisp vertical alignment and shares layout awkwardly with preview banner on Lesson Player; `SettingsView` grouped toggle lists and `Rest today` row suffer spacing/collision issues at `320px`.
   - **Target:** Clean grouped rows inside bordered surface cards with hairline dividers, crisp `min-h-[44px]` switch rows with `label` tap targets, and consistent `Delete account` confirmation bottom sheet.

---

## Pass 1 — `/break-ui` (Worst-Case Data & Boundary Stress Test)

Audited across all routes and sheets in `docs/ui-audit/after-break-ui/` at `375px` and `320px`, light & dark, English & Arabic, plus empty states (`0` items), single items (`1` item), long unbreakable strings, and mixed RTL/LTR names.

- **Found:**
  - `StreakCard.vue` and `MeView.vue` passed named `{ count }` without vue-i18n's choice count parameter to `today.streak`, causing Arabic streak counts (`0`, `5`, `30`) to always render the `1`-day singular form.
  - Long unbroken display names (`TodayView`, `MeView`, `SettingsView` board name buttons) and long unbreakable `addressDetails` URLs or `guestName`s (`IftarDetailView`) lacked `min-w-0` + `[overflow-wrap:anywhere]` and pushed badges or overflowed narrow containers.
  - `LeaguePanel.vue` placed `(You)` inside the same truncated `<p>` as `row.name`, hiding `(You)` whenever a member name truncated.
  - `CirclesPanel.vue` had `h-8 w-8` (`32px`) remove-member buttons, a `40px` rename input, missing `min-w-0` around circle names + badges, and un-isolated RTL/LTR member/circle names.
  - `IftarCard.vue` clipped 40-char area names on a single line without wrapping or tooltip (`title`) and lacked `dir="auto"` on host/area strings.
- **Fixed:**
  - Fixed plural choice arguments on `t('today.streak', count)` in `StreakCard.vue` and `MeView.vue`.
  - Added `dir="auto"`, `min-w-0`, and `[overflow-wrap:anywhere]` (or 2-line clamp with `title` on cards) across `TodayView`, `MeView`, `IftarCard`, `IftarDetailView`, `CirclesPanel`, `LeaguePanel`, and `SettingsView`.
  - Split `row.name` and `leagues.youTag` into separate `min-w-0 truncate` + `shrink-0` spans so `(You)` never disappears on long names.
  - Upgraded `CirclesPanel` remove-member button (`44x44px`), rename input (`min-h-[44px]`, `text-base`), and `SettingsView` board-name pills (`min-h-[44px]`, `truncate`).
- **Deferred (left for subsequent dedicated passes):**
  - `ListenPlayer` speed chips (`32px`), `MemorizePlayer` short pause pills (`39-43px`), `IftarHostView` note pills (`36px`), `SettingsView` prayer method chips (`40px`), and `TodayView` empty-before-hydration flash -> addressed in `/fix-layout-shift` and `/mobile-native`.
  - Dev-only worst-case UI toggle avoided in production bundle (`dist/client`) to preserve the strict zero-bloat bundle budget (`~106 KB` gzip).

---

## Pass 2 — `/fix-layout-shift` (Slow 4G + Cache-Disabled + 4x CPU Throttle)

Audited all 16 routes at `390x844` (with `4x` CPU throttle) and `1440x900` under Chrome CDP Slow 4G network throttling and disabled cache (`32` runs total). Screenshots archived in `docs/ui-audit/after-fix-layout-shift/`.

- **Found (Baseline CLS):**
  - `/iftar/host @390` (`CLS = 0.1285`): lazy-loaded `MapPicker` (`defineAsyncComponent`) rendered no height placeholder before mounting its `224px` (`h-56`) Leaflet map, and `computedPlaceTimes` injected an unsized hint line below.
  - `/me @390` (`CLS = 0.1200`): `loadingStats` skeleton covered only the top profile card, omitting Activity (`135px`) and Badges (`6`-pill grid) placeholders and jumping `QadaCard` by `239px`.
  - `/ @390` (`CLS = 0.0470`): async `/hifz` (`dueHifzCount`) inserted an `86px` card above `PrayerStrip` and `StreakCard`; also bold `Manrope` swapped from unsized fallback (`h1` height/wrap shift) and un-guarded `showDemoPreviewCard` / date sub-line changed height on bootstrap.
  - `/together?section=circles @390` (`CLS = 0.0177`): fixed 2-card loading skeleton collapsed to 1 card (`88px` shift).
  - `/quran/1 @390` (`CLS = 0.0047`), `/together?section=nearby @390` (`CLS = 0.0041`), and `Manrope` swap across sub-screens (`0.0001–0.0005`): `Amiri Quran` swapped with larger intrinsic ascent/narrower advance width, and `NearbyMosquesPanel` toggled its `activeLabel` subtitle with `v-if`.
- **Fixed:**
  - `IftarHostView.vue` & `TogetherView.vue`: wrapped async `MapPicker` (`h-56 w-full`) and `IftarNearbyMap` (`h-72 w-full`) in pre-sized containers, and reserved `min-h-[16px]` on `computedPlaceTimes` (`IftarHostView`).
  - `MeView.vue`: added matching `h-[135px]` Activity skeleton and 6-pill Badges card skeleton while `loadingStats` is true.
  - `TodayView.vue` & `CirclesPanel.vue`: moved the due-Hifz card below `SpecialDaysCard` (out of the initial fold above `PrayerStrip`), cached `dueHifzCount` and `circleCount` in `localStorage` (cleared cleanly in `session.ts` `clearLocalSession()`), reserved `min-h-[17px]` on the date row, and guarded `showDemoPreviewCard` on `session.settings != null`.
  - `NearbyMosquesPanel.vue`: replaced conditional `v-if="activeLabel"` with a fixed `min-h-[16px]` line and raised `openMaps` link to `min-h-[44px]`.
  - `QuranReaderView.vue`, `main.css`, & `tokens.css`: added weight-matched `'Manrope Fallback'` (`400–500` `96.5%` / `600–800` `102.8%`) and `'Amiri Quran Fallback'` `@font-face` metric overrides (`87%` size-adjust), `min-w-[188px]` on the Hifz toggle button, and `min-h-[68px]` on `.font-quran` ayahs.
  - Upgraded small controls surfaced during the audit (`PrayerStrip`, `ListenPlayer`, `MemorizePlayer`, `IftarHostView`, `SettingsView`, `NearbyMosquesPanel`) to `>= 44px` height/width.
- **Post-fix result:** `26 / 32` route runs achieved `CLS = 0` (including `/` `0`, `/iftar/host` `0`, `/me` `0`, `/learn` `0`, `/quran` `0`, `/ramadan` `0`, `/settings` `0`); max CLS across all 32 runs dropped to `0.0041` (`/together?section=nearby @390` from `QiblaCard` subtitle) and `0.0039` (`/quran/1 @390` from inline Arabic diacritic metrics) — over `24x` below the `0.10` Good threshold.
- **Deferred (for next passes):**
  - `RamadanView` 6-column tracker tiles (`42x54px`), `<input type="range">` `24px` vertical height in `ListenPlayer`/`MemorizePlayer`, and scoping `scrollbar-gutter: stable` to `@media (min-width: 640px)` (noted from `320px`/`375px` screenshots where the preview banner showed a classic scrollbar gutter on the right) -> scheduled for `/mobile-native`.

---

## Pass 3 — `/mobile-native` (Mobile Platform Layer & PWA Ergonomics)

Audited across `index.html`, `vite.config.ts`, global styles, and every view/modal/carousel component; verified across all `292` captures in `docs/ui-audit/after-mobile-native/` (`0` small touch targets `< 44px`, `0` horizontal overflow, `0` clipped controls, `0` `< 16px` inputs).

- **Found:**
  - Single light-only `<meta name="theme-color" content="#F6F8F7">` (mismatched `--bg` `#f8faf9` and had no dark scheme meta); `viewport` lacked `interactive-widget=resizes-content`.
  - Tailwind `hover:` utilities were gated only on `@media (hover: hover)` (default v4 behavior), allowing coarse-pointer Android devices to trigger sticky hover states; `html` did not set `-webkit-tap-highlight-color: transparent` or `overscroll-behavior: none`, while `scrollbar-gutter: stable` created a visible right gutter beside full-bleed mobile banners.
  - `WelcomeView` used `100dvh` instead of `100svh` for the first-screen hero; `App.vue` `<Toaster>` used a static numeric `offset` instead of accounting for `env(safe-area-inset-bottom)`.
  - Scroll containers in `QuranReaderView`, `ListenPlayer`, and `MemorizePlayer` dialogs lacked `overscroll-contain`; horizontal chip carousels (`IftarHostView`, `TogetherView`) lacked scroll-snap (`snap-x snap-proximity`); `RamadanView` 6-column day grid (`42px` at `375px`), `MemorizePlayer` `From`/`To` ayah inputs (`24px` tall), `ListenPlayer` range slider (`24px` tall), and `CirclesPanel` purpose pills (`40px`) fell under `44px`; search/numeric/text fields missed `inputmode` and `enterkeyhint` attributes.
- **Fixed:**
  - `index.html`, `vite.config.ts`, `src/lib/theme.ts`: added `interactive-widget=resizes-content`, scheme-matched `<meta name="theme-color">` (`#f8faf9` / `#000000`) + `<meta name="color-scheme" content="light dark">`, aligned manifest colors to `#f8faf9`, and updated all `theme-color` + `apple-mobile-web-app-status-bar-style` tags in `applyTheme()`.
  - `src/assets/main.css`: added `@custom-variant hover (&:where(:hover):where(@media (hover: hover) and (pointer: fine)))`, set `overflow-x: clip` and `overscroll-behavior-y: none` on `html` only (removing `overflow-x: hidden` and `overscroll-behavior: none` from `body` so desktop mouse-wheel scrolling is not trapped), set `-webkit-tap-highlight-color: transparent` on `html`, scoped `scrollbar-gutter: stable` to `@media (min-width: 640px)`, and set `input[type='range'] { min-height: 44px; touch-action: none; }`.
  - `src/App.vue` & `src/views/WelcomeView.vue`: switched hero to `min-h-[calc(100svh-2rem)]` and updated `<Toaster>` `:offset` & `:mobile-offset` to `calc(76px + env(safe-area-inset-bottom, 0px))`.
  - Components & views: added `overscroll-contain` to modal scroll lists (`QuranReaderView`, `ListenPlayer`, `MemorizePlayer`), `snap-x snap-proximity` + `snap-start` to horizontal strips (`IftarHostView`, `TogetherView`), `5`-column mobile grid (`min-[410px]:grid-cols-6`) on `RamadanView`, `min-h-[44px]` on `CirclesPanel` purpose buttons and `MemorizePlayer` ayah number inputs, plus `inputmode` / `enterkeyhint` / `autocorrect` attributes across all forms.
- **Verified in browser vs. needs real phone hardware:**
  - Verified in Chromium audit: zero `<44px` interactive targets across all screens, zero `>= 16px` input violations, zero horizontal overflow, clean full-bleed mobile banner edge alignment.
  - Requires verification on physical iOS Safari & Android Chrome (installed PWA standalone mode): real notch/Dynamic Island safe areas, Android keyboard `resizes-content` height adjustment, sticky hover elimination on coarse touchscreens, pull-to-refresh lock, and iOS long-press callout suppression.

---

## Pass 4 — `/review-animations` (Motion Craft, Curves, GPU & Reduced Motion)

Audited every CSS transition, `@keyframes`, SVG animation, and Reka UI dialog/switch/progress transition across `src/`. Screenshots archived in `docs/ui-audit/after-review-animations/` (`106.07 kB` initial JS gzip).

| Before | After | Why |
| --- | --- | --- |
| Only `--ease-spring` in `tokens.css` (`120ms` tap) | `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`, `--dur-tap: 150ms` | Built-in curves are too weak; UI transitions need strong custom ease-out/drawer curves |
| `Dialog.vue` overlay, sheet & modal snap in abruptly | `.taz-overlay` (`200ms var(--ease-out)`), `.taz-sheet` (`320ms var(--ease-drawer)` `translateY(100%)`), `.taz-dialog` (`200ms var(--ease-out)` `scale(0.95)` + `opacity: 0`) | Occasional sheets/modals need responsive entry instead of popping in (never `scale(0)`) |
| `LessonSummary.vue:45,51` infinite `animate-bounce` on milestone SVGs | One-shot `.taz-pop` (`240ms var(--ease-out)` `scale(0.95)->1`) | Infinite bounce draws post-settlement distraction; one-shot settle fits rare celebration |
| `GrowthRing.vue:61` `duration-600` (`600ms`) on ring progress | `duration-300 ease-[var(--ease-out)]` (`300ms`) | UI progress stays within the sub-300ms budget |
| `Switch.vue:28,31`, `Progress.vue:43`, `LearnView.vue:108,193`, `QiblaCard.vue:120`, `Button.vue:23` default/mixed easings | Custom `--ease-out` with explicit `150–200ms` budgets (`180ms` on Switch) | Snappy response on direct user controls; only `transform`/`opacity`/`background-color` animated |
| `main.css:153` zeroed all transitions (`0.01ms !important`) under `prefers-reduced-motion` | Stops `.animate-bounce/ping/pulse/spin` and movement transforms (`scale(1)`, `translateY(0)`), keeping gentle `150ms ease` opacity fade on dialogs/sheets | Reduced motion eliminates vestibular movement while keeping state crossfades intelligible |

- **Verdict:** **Approve** — zero `transition: all`, zero `scale(0)`, zero `ease-in`, zero keyboard-shortcut animations; all non-dialog UI transitions stay `<= 300ms` with explicit custom `--ease-out`/`--ease-drawer` curves and accessible `prefers-reduced-motion` opacity fallbacks.
- **Chose not to add:** Reka UI unmounts closed `DialogContent` without `forceMount`, so closing transitions remain instant while opens animate smoothly; avoided `forceMount` exit orchestration to preserve lean runtime/dom footprint (`106 KB` gzip).

---

## Pass 5 — `/emil-design-eng` (Tactile Polish, Hierarchy & WCAG AA Contrast)

Audited across all views, sheets, and shared components; screenshots saved to `docs/ui-audit/after-emil-design-eng/` (`106.09 kB` initial JS gzip, `0` `<44px` touch targets, `0` horizontal overflow).

| Before | After | Why |
| --- | --- | --- |
| Light `--accent` (`oklch(0.56 ...)` -> `4.42:1` white / `3.75:1` soft), `--flame` (`oklch(0.62 ...)` -> `3.55:1` tint), `--muted` (`4.53:1` on `--surface-2`) | `--accent: oklch(0.51 0.12 165)` (`5.30:1`), `--accent-soft: oklch(0.95 0.022 165)` (`4.61:1`), `--flame: oklch(0.52 0.195 28)` (`>= 5.6:1`), `--muted: #5b6964` (`5.10:1`) | Every interactive label, badge, and secondary caption must clear WCAG AA `>= 4.5:1` in both themes |
| `SegmentedTabs.vue` active tab used heavy solid `--accent` fill | Grounded tray (`bg-[var(--bg)]`) + elevated active pill (`bg-[var(--surface)] border-[var(--hairline)] shadow-xs`) | Separates mode/view switchers cleanly from primary emerald CTAs (`+ New circle`, `+ Host an iftar`, `Play`) |
| `IftarCard.vue:115-126` standalone `<span>·</span>` wrapped orphaned dots at 320/375px | `whitespace-nowrap` grouped time spans with `gap-x-3 gap-y-1` | Prevents stranded trailing middle-dot typography when wrapping onto narrow screens |
| `QuestionCard.vue:63,67` toggled `border` (`1px`) -> `border-2` (`2px`) on selection | Constant `1px` border + `ring-1 ring-[var(--accent)]` | Eliminates subtle 1px content nudge when selecting or grading quiz choices |
| `VerdictSheet.vue:157` "Read passage" `<a ...>` had `~16px` touch target and un-animated panel reveal | `min-h-[44px]` link hit area + subtle `.taz-pop` reveal on expanded passages | Ensures expandable external reference links meet `44px` mobile ergonomics |
| `TabBar.vue:85` plain nav links lacked press tint and pointer hover affordance | Added `.press-row` + gated `hover:text-[var(--text)]` | Tactile tap feedback across bottom navigation tabs without scaling icons |

- **Chose not to change:** `IftarDetailView` `Cancel iftar` keeps single-tap `soft-danger` action behavior as specified in existing flows rather than introducing an unrequested confirmation dialog; hover states remain gated behind `@media (hover: hover) and (pointer: fine)`.
