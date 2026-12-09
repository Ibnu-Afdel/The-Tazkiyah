# 11 SUBMISSION (Sun 13 Dec, before 11:59 pm ET)

One submission per team. Everything below must work **without us**.

## What we submit
| Item | What to put |
|---|---|
| Live app link | The production `*.workers.dev` URL (or a custom domain). Open it in a private window right before submitting |
| Code link | This GitHub repository (private is fine; give judges access only when asked). The commit history shows the build started this week |
| How judges sign in | "No account needed. Open the link and tap **Try it now**. To see Ramadan features in December, open Settings → **Ramadan preview** (or tap the Ramadan preview card on Today)." |
| Demo video | YouTube, unlisted, **4 minutes or less** (script below) |
| The Ramadan need | `00-OVERVIEW.md` "The Ramadan need", in 3–4 sentences |
| The people it's for | Who, and what we learned from them (see "User conversations" below) |
| Key decisions | Choices, current limits, what's next (from `DECISIONS.md` and `PROGRESS.md`) |
| Accessibility note | What we checked (below) |
| Tools, data and credits | List below |

## Demo video script (≤ 4:00)
1. **0:00–0:30 The problem.** Ramadan is when people most want to grow, and many spend it alone. Show a phone, the app's icon on the home screen.
2. **0:30–1:00 Start.** Open the link, Try it now, pick Amharic or Arabic for a moment (right to left), back to English. Install to home screen.
3. **1:00–1:50 Learn.** Ramadan preview on. Today's Ramadan lesson: read, answer, verdict with its source, Learn more from the books (passages + AI summary). XP, growth ring, streak.
4. **1:50–3:00 Iftar Together.** Host an iftar (2 seats, sisters, map, privacy note). Second phone: find iftars nearby, ask to join, host accepts, the place is revealed. Show report and block in one second.
5. **3:00–3:40 The rest.** Ramadan hub (iftar countdown, fasting log, khatm planner), Quran reader with a reciter, leagues or a family circle.
6. **3:40–4:00 What works today, what's next.** Say plainly what is live and what is planned.
Record on a real phone (screen recording) with a clean demo account; no personal data on screen.

## Judge account check (do it twice: laptop private window, phone private tab)
- [ ] Link opens, Try it now works, no email or password.
- [ ] Ramadan preview is easy to find and works.
- [ ] Demo iftars appear and join → accept works.
- [ ] Learn lesson completes and XP shows.
- [ ] Quran reader opens and audio plays.
- [ ] Nothing breaks in Arabic or Amharic.

## Accessibility note (fill with what we actually checked)
Phone-first layout from 320 px; tap targets ≥ 44 px; keyboard navigation on desktop (tab order, Enter, Escape); labels on icon buttons; contrast checked in light and dark; reduced motion respected; zoom allowed; three languages including right-to-left Arabic and Ethiopic script; colour never the only signal.

## Tools, data and credits (list honestly; keep it current)
- AI coding tools used by the team (name each: e.g. Claude Code, Codex, Replit Agent, Cursor).
- Cloudflare Workers, D1, KV, Workers AI (`@cf/google/gemma-4-26b-a4b-it`).
- Quran Foundation: Content API (Quran text QPC Hafs, word by word) and Quran ID.
- Qaf (qaf.ai): classical library used to research lesson sources and for Learn more.
- Translations: Saheeh International (English), Sadiq & Sani Habib (Amharic).
- Audio: mp3quran.net (whole-surah recordings and timings), cdn.islamic.network (ayah audio).
- Maps: OpenStreetMap contributors (tiles and mosque data), Leaflet.
- Libraries: Vue, Pinia, vue-router, vue-i18n, Tailwind CSS, shadcn-vue / Reka UI, Phosphor icons, adhan, Hono, Workbox / vite-plugin-pwa, Fontsource fonts, the Quran font (source per `DECISIONS.md`).
- Lesson content: researched with Qaf's library, marked for scholarly review.

## User conversations (needed for "the people it's for")
Before Saturday, each team member talks to 2–3 real people (a revert, a student abroad, a parent, an imam or mosque volunteer, someone who fasts alone). Ask: how was your last iftar? Would you host or join one through an app? What would make you feel safe? What do you do to prepare for Ramadan? Write one line per person in `docs/PROGRESS.md` (no names). Use what they say in the write-up and the video.

## Daily check-ins (hackathon portal)
One line a day from the portal or `/checkin` on Discord: what the team worked on. Mark "I'm stuck" if blocked.
