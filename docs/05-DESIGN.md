# 05 DESIGN

Goal: calm, modern and distinctive, with careful details. It should feel like an installed app on a phone, not a website.

## Brand
- Idea: **growth**. Tree rings, leaves, geometry. Plants and geometric patterns only; never people or animals.
- Signature elements: (1) **growth ring**, the daily-goal progress drawn like a tree ring, with a small leaf when the goal is met; (2) a subtle eight-point-star **lattice** pattern at 4–6% opacity on hero cards; (3) seven **league emblems** (plants); (4) tabular numerals for XP, ranks and times; (5) for Ramadan, a crescent and lantern-free geometric night palette on the Ramadan hub and Iftar Together.
- Voice: warm, brief, never preachy, never shaming. Short sentences. At most one emoji per message from 🔥 🌱 🌙 ✅ 🏆 🍽️.

## Tokens (`src/styles/tokens.css`, Tailwind v4 `@theme`)
| Token | Light | Dark |
|---|---|---|
| `--bg` | `#F6F8F7` | `#000000` |
| `--surface` (cards) | `#FFFFFF` | `#131716` |
| `--text` | `#0E1512` | `#EEF2F0` |
| `--muted` | `#5B6762` | `#93A09A` |
| `--hairline` | `#E3E8E6` | `#232A28` |
| `--accent` (growth green) | `oklch(0.56 0.11 165)` | `oklch(0.72 0.13 165)` |
| `--accent-fg` | white | `oklch(0.2 0.03 165)` |
| `--gold` (XP, trophies) | `oklch(0.78 0.14 85)` | `oklch(0.84 0.14 88)` |
| `--flame` (streak) | `oklch(0.62 0.21 28)` | `oklch(0.7 0.19 30)` |
| `--sand` (soft tint) | `oklch(0.96 0.015 85)` | `oklch(0.26 0.01 85)` |
| `--night` (Ramadan hero) | `#0B3326` | `#06201A` |
| `--danger` | `#C2410C` | `#FB923C` |
League colours (primary / secondary): seed `#B08A5A / #E6D3B3`, sprout `#7BC47F / #D9F0DA`, sapling `#3FA66B / #CDEBD9`, olive `#7A8F3A / #DDE6B8`, palm `#C9A227 / #F3E6A8`, cedar `#17605F / #BFE0DE`, orchard `#0F7B5B / #F2D675`.
Check contrast: text 4.5:1, large text and icons 3:1. Radius: card 20, button 14, chip 999, sheet 28. 4-pt spacing grid. Hairline borders over shadows; at most one soft shadow for floating things. Dark mode is true black.

## Typography
Manrope (400–800) for Latin; Noto Sans Ethiopic for Amharic; Noto Naskh Arabic for Arabic UI; the Quran font only for Quran text. Self-host with Fontsource, `font-display: swap`, preload only Latin regular; load Ethiopic only when the language is Amharic and Naskh only for Arabic. Initial fonts ≤ 120 KB (the Quran font loads on the Quran screens only).
Sizes (px): 12, 14, 16 (body), 18, 22, 28, 34. Line height 1.4 Latin, 1.6 Ethiopic, 1.7 Arabic UI, 2 for Quran text. Western digits (0–9) in every language. Amharic runs about 40% longer: no fixed-width buttons, allow wrapping.

## Motion
120 ms tap, 200 ms state, 320 ms screen, 600 ms celebration. Ease `cubic-bezier(0.2, 0.8, 0.2, 1)`. Buttons scale to 0.97 on press. Celebrations (XP count-up, ring fill, leaf pop, leaf confetti on milestones and level-ups) are skipped with `prefers-reduced-motion`. Never block input during an animation. No animation on things used many times a minute (tab switches, list taps).

## Layout and navigation
- **Bottom tab bar, 5 tabs:** **Today**, **Learn**, **Quran**, **Together** (Iftar Together, circles, leagues, nearby mosques), **Me**. Height 56 + `env(safe-area-inset-bottom)`. Active tab: filled icon and accent label. Hidden in the lesson player and the Quran player full screen. In Ramadan (or preview) the Together tab shows a dot when Iftar Together has news.
- History router (`createWebHistory`) with the Worker's SPA fallback. Every screen has a real URL so links and refresh work: `/`, `/learn`, `/learn/lesson/:id`, `/quran`, `/quran/:surah`, `/together`, `/iftar/:id`, `/iftar/host`, `/join/:code`, `/me`, `/settings`, `/ramadan`.
- Sub-screens have a back button in the header (top start corner), and the system back gesture works (router history).
- Page padding 16; content max width 560, centred on tablets and desktop (the app must look intentional on a laptop too, because judges may open it there).
- Use `100dvh`, never `100vh`. Respect `env(safe-area-inset-*)` with `viewport-fit=cover`.

## Screens
**First run (under 60 seconds):** welcome with "Try it now" (primary) and "Continue with Quran.com" (secondary, only when configured); language (each in its own script: English / አማርኛ / العربية); daily goal (Light, Steady, Serious); "You are Quiet Olive 42" with a link to change the name later. Then Today. Install prompt comes later (see `10-EASY-TO-MISS.md`).
**Today:** as `02-FEATURES.md` §7; one Today card holds ring, level bar and the day's rows.
**Learn:** as `02-FEATURES.md` §6. Each chapter is one card: title, theme, progress bar with "done / total", lessons as numbered step rows joined by a line through the step dots (accent when done); states done (check, "Replay"), next (accent ring, "Start"), later (grey), locked (lock, "Opens in Rajab"). Chapter review is the last step (crown dot).
**Lesson player:** top progress bar and close; one card per step; bottom primary button; verdict sheet slides up with the explanation and source; summary screen.
**Quran:** surah list with search; reader; player bar (Listen) at the bottom; Memorize controls; memorisation plan with "due today".
**Together:** in Ramadan (or preview) Iftar Together on top: "Iftars near you" (list + map toggle), "Host an iftar", "My iftars". Then Circles, Leagues (My league | All-time), Nearby mosques.
**Ramadan hub:** night-palette hero with day counter and iftar countdown, today's lesson, fasting log strip (30 squares), khatm planner card, qiyam and last ten nights, Iftar Together card.
**Me:** profile card, streak and freezes, activity calendar (13 weeks, Sunday-first grid, legend, "days met"), badges, settings entry, share, delete data.
**Settings:** cards in this order: App (language, appearance), Daily practice (goal, rest day), Dates (Hijri adjustment, Ethiopian date), Prayer times (location, method, Asr), Name on boards, Reminders (if built), Account (Quran.com, sign out, delete), Demo (Ramadan preview, only when `DEMO_MODE`). Every change shows at once and rolls back with a toast if saving fails.
**Empty, loading, error:** skeletons shaped like the final layout (no layout shift), empty states with an action, error toast with Retry, an offline banner.

## Components (shadcn-vue, restyled to the tokens)
Button, Card, Tabs/Segmented, Progress, Switch, Select, Drawer (bottom sheet), Toast (`vue-sonner`), Skeleton, Avatar, Badge, Dialog. Custom: GrowthRing, StreakFlame, XpPill, LeagueEmblem, StepPath, QuestionCard, VerdictSheet, PrayerStrip, HeatmapGrid, LeaderRow, IftarCard, SeatsMeter, MapPicker.

## Maps
Use Leaflet with OpenStreetMap tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`, attribution "© OpenStreetMap contributors" visible) for the host place picker and the nearby map. Lazy-load the map code only on those screens. Follow the OSM tile usage policy (valid User-Agent/Referer, no bulk downloads, no offline tile caching). If the map fails, the list still works.

## Accessibility (also needed for the submission's accessibility note)
Tap targets ≥ 44 px; visible focus rings; labels on every input and icon button (`aria-label`); works with a keyboard on desktop (tab order, Enter/Space, Escape closes sheets); colour is never the only signal (icons + text for right/wrong, zones, statuses); `prefers-reduced-motion`; zoom allowed (no `user-scalable=no`); inputs ≥ 16 px so iOS doesn't zoom; `lang` and `dir` set on `<html>`; Quran text has `lang="ar"`; screen-reader text for the growth ring ("18 of 30 XP today").

## Performance budget
Initial JavaScript ≤ 250 KB gzipped; each route lazy-loaded; first paint under 2 s on a throttled Slow 4G phone; no layout shift after first render; images are SVG; content JSON fetched per screen.
