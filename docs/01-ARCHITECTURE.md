# 01 ARCHITECTURE

## Stack (fixed; do not substitute)
| Concern | Choice |
|---|---|
| Hosting | One Cloudflare Worker (free tier) serving the API, the cron job and the static app |
| Build | Vite with the Cloudflare Vite plugin (`@cloudflare/vite-plugin`); config in `wrangler.jsonc` |
| Language | TypeScript, `strict` |
| API | Hono, routes under `/api/v1` |
| Database | Cloudflare D1 (SQLite), SQL migrations in `migrations/` |
| Cache | Workers KV (leaderboard snapshot, Learn more cache) |
| AI | Workers AI binding (`AI`) |
| App | Vue 3 (`<script setup>`), Pinia, vue-router, vue-i18n |
| UI | Tailwind CSS v4, shadcn-vue (Reka UI) components owned in `src/components/ui/` |
| Icons | Phosphor via `unplugin-icons` (`@iconify-json/ph`) |
| PWA | `vite-plugin-pwa` (Workbox), web app manifest, service worker |
| Prayer times | `adhan` (computed on the device) |
| Fonts | Fontsource: Manrope (Latin), Noto Sans Ethiopic (Amharic), Noto Naskh Arabic (Arabic); a Quran font for Quran text (see `08-SERVICES.md`) |
| Tests | Vitest (unit and Worker integration), Playwright (a few end-to-end flows and screenshots) |
| Package manager | npm |

VERIFY in Phase 1 (record the result in `DECISIONS.md`): `vite-plugin-pwa` works with the Cloudflare Vite plugin's build output; `Intl.DateTimeFormat` with `islamic-umalqura` works inside the Workers runtime (if not, generate a Hijri month table at build time with Node and import it).

## Shape of the system
```
Phone browser / installed PWA (Vue SPA + service worker)
        │  HTTPS, Authorization: Bearer <session token>
        ▼
Cloudflare Worker (Hono)
  ├─ /api/v1/*        JSON API
  ├─ scheduled()      one cron: season rollover, leaderboard snapshot, reminders (if built)
  └─ static assets    the built app + /content/* (public content, no answer keys)
        │
   D1 (SQL)   KV (snapshots, caches)   Workers AI   outside APIs (Quran Foundation, Qaf, OpenStreetMap)
```
`wrangler.jsonc` assets: `not_found_handling: "single-page-application"`, and `run_worker_first: ["/api/*"]` so only API calls run the Worker (static files are free and unlimited).

## Folder layout
```
AGENTS.md  CLAUDE.md  README.md  package.json  vite.config.ts  wrangler.jsonc  tsconfig*.json
content/          checked data: lessons, quizzes, sources, Quran (see 06-CONTENT.md)
docs/             this specification, PROGRESS.md, DECISIONS.md
migrations/       D1 SQL migrations 0001_init.sql, 0002_..., applied in order
scripts/          build-content.ts, seed-demo.ts, other build-time scripts
shared/           pure TypeScript used by app and Worker: constants, xp, levels, streak, calendar, learnSchedule, league, iftar rules, types
worker/           index.ts (fetch + scheduled), api/ (one Hono router per area), db/ (query helpers), auth/, services/ (qf, qaf, ai, places), jobs/
src/              Vue app: main.ts, App.vue, router/, stores/, views/, components/, i18n/{en,am,ar}.json, lib/, styles/, assets/
public/           manifest icons, robots.txt (generated content goes to the build output, not here)
tests/            unit/, integration/, e2e/
```

## Accounts and sessions
- **Try it now (guest).** `POST /api/v1/auth/guest` creates a user and returns a random session token (32 bytes, base64url). The server stores only its SHA-256 hash in `sessions`. The app keeps the token in `localStorage` and sends `Authorization: Bearer <token>` on every call.
- **Quran ID (optional, Should).** "Continue with Quran.com" uses Quran Foundation's OAuth 2.0 (authorization code + PKCE; the Worker is a confidential client). It either signs in an existing user linked to that Quran ID, or links Quran ID to the current guest so the account can be restored on another device. Details in `08-SERVICES.md`.
- Internal `users.id` is separate from every provider id. `identities(provider, provider_uid)` maps providers to users (`guest`, `quran`; more later).
- Sessions last 180 days, renewed on use. Sign out deletes the session row. `DELETE /api/v1/me` deletes the user and every row that belongs to them.
- **Judges** get in with "Try it now" (one tap, no email). See `11-SUBMISSION.md`.

## Free-tier limits (requirements)
| Limit (free) | Value | Rule for us |
|---|---|---|
| Worker requests | 100,000 a day | Static files don't count; batch writes; no polling |
| CPU per request | 10 ms | No heavy work in requests; precompute at build time |
| Subrequests per request | 50 | Every D1, KV and fetch call counts; use `db.batch()` |
| Cron triggers | 5 per account | Use one: every 10 minutes (`*/10 * * * *`) |
| D1 rows read | 5 million a day | Index every query; no full scans in requests |
| D1 rows written | 100,000 a day | One `db.batch()` per action; about 20 rows per active user a day |
| KV writes | 1,000 a day | Leaderboard snapshot at most every 10 minutes |
| Workers AI | 10,000 neurons a day | Learn more summaries are cached for 30 days |
Re-check these numbers in the Cloudflare docs in Phase 1.

## Design rules
1. **Server is the authority.** It grades answers, awards XP and computes the user's local date from their time zone.
2. **One write path per action.** Every XP-giving action runs one `db.batch()` that updates `day_log`, `user_stats` and `season_members` together.
3. **Lazy streak.** The streak is settled on the first request of a local day, never by a job over all users.
4. **Static content.** Lessons and questions (without answers) are static JSON under `/content/...?v=<version>`. Answer keys are compiled into the Worker only.
5. **Offline first for reading.** The service worker caches the app shell, fonts, content JSON and opened Quran surahs. API writes made offline are not queued in v1; the app says "You're offline" and disables those buttons.

## Bindings and variables (`wrangler.jsonc`, secrets in `.dev.vars` locally)
| Name | Type | Purpose |
|---|---|---|
| `DB` | D1 | Main database |
| `KV` | KV | Snapshots and caches |
| `AI` | Workers AI | Learn more summaries |
| `ASSETS` | Assets | Built app and content |
| `APP_URL` | var | Public URL (OAuth redirect, share links) |
| `ENV` | var | `development` or `production` |
| `DEMO_MODE` | var | `1` allows "Ramadan preview" and demo iftars (on for the hackathon) |
| `HIJRI_OFFSET_DAYS` | var | `0`, `1` or `-1`: shifts the calculated Hijri date when the local moon sighting differs |
| `QF_CLIENT_ID`, `QF_CLIENT_SECRET` | secrets | Quran Foundation (Content API and Quran ID) |
| `QF_ENV` | var | `prelive` or `production` |
| `QAF_API_KEY` | secret | Qaf library search and passages |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | var / secret | Web Push (only if reminders are built) |
| `ADMIN_TOKEN` | secret | Protects the few admin endpoints (report review) |

## Security checklist
Parameterised SQL everywhere; validate every request body (small schema validator, e.g. `valibot` or hand-written); rate limit per user (60 requests a minute; 30 for answer grading; tighter for Iftar Together writes); no secrets or tokens in logs; CORS closed (same origin); escape user text on output (Vue does by default; never `v-html` user text); security headers on HTML (CSP allowing only our origin plus the audio and API hosts in `08-SERVICES.md`).
