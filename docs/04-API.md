# 04 API (`/api/v1`)

All routes need `Authorization: Bearer <token>` unless marked "no auth". JSON in and out. Errors: `{ "error": { "code": "snake_case", "message": "English text for logs" } }` with the right HTTP status; the app shows its own translated text per `code`. Validate every body. Rate limit per user (60 a minute by default). Response types live in `shared/types.ts` and are imported by the app; change them only by adding fields.

`{today}` below is always the user's local date computed on the server (Ramadan preview may move it, `02-FEATURES.md` §1).

## Health and auth
| Method and path | Purpose | Notes |
|---|---|---|
| `GET /health` | Liveness | No auth. `{ok, version, time}` |
| `POST /auth/guest` | Start without an account | No auth. Body `{lang, tz}`. Creates user, settings, stats (1 freeze), alias. Returns `{token, user}` |
| `POST /auth/logout` | Sign out | Deletes this session |
| `GET /auth/quran/start` | Begin Quran ID sign-in | Query `mode=link|signin`. Returns `{url}` to open; stores state, PKCE verifier and nonce |
| `GET /auth/quran/callback` | Quran ID returns here | No auth (state is the key). Exchanges the code, links or signs in, then redirects to `/#/auth/done?code=<one-time>` |
| `POST /auth/quran/finish` | Swap the one-time code for a session | No auth. `{code}` → `{token, user}` |
| `DELETE /auth/quran` | Disconnect Quran.com | Revokes and deletes tokens |

## Session and profile
| Method and path | Purpose | Notes |
|---|---|---|
| `POST /session` | App open | Body `{tz, lang?}`. Updates tz, settles the streak, returns user, settings, stats, today (xp, goal, status, checkin done), dates (Gregorian, Hijri with month name keys, Ethiopian), streak state, league summary, content version, feature flags (`learnMore`, `quranId`, `push`, `demo`) and unseen Iftar updates count |
| `PATCH /me` | Profile | `{lang?, name_mode?, nickname?, seeker_kind?, onboarded?}` |
| `PUT /settings` | Settings | Partial update (fields of `settings`) |
| `DELETE /me` | Delete all data | 204 |
| `GET /profile` | Me screen | Level, XP, trophies, streak, badges |
| `GET /stats/heatmap?weeks=13` | Activity calendar | `[{date, status}]` |

## Daily
| Method and path | Purpose | Notes |
|---|---|---|
| `POST /checkin` | Check-in | `{habits: string[]}`; once a day; returns `XpResult` |
| `POST /streak/rest-day` | Rest today | Max 5 per Hijri month; 409 `no_rest_days_left` |

## Learn
| Method and path | Purpose | Notes |
|---|---|---|
| `GET /learn/progress` | Done lessons (with `completed_at`) and chapter reviews | The app combines this with content and the Hijri date to lay out Learn |
| `POST /learn/answer` | Grade one answer, no writes | `{questionId, choiceId}` → `{correct, correctId?}` (`correctId` only after the second try) |
| `POST /learn/lessons/:id/complete` | Finish a lesson | `{answers:[{questionId, choiceId, attempts}]}` → `XpResult`; 403 `lesson_locked` if not open today |
| `POST /learn/review/start` | Quick Review | 5 question ids, deterministic per user and day; 409 `not_enough_lessons` under 3 |
| `POST /learn/review/complete` | Finish Quick Review | `{answers}` → `XpResult` |
| `POST /learn/chapters/:id/review/complete` | Chapter Review | `{answers}` → `{passed, correct, total, xp}` |
| `GET /learn/more/:questionId?lang=` | Learn more | `{summary, passages:[{text, book, author, volume?, page?, url}]}`; cached; 503 `learn_more_off` when not configured |
`XpResult`: `{xp, leagueXp, breakdown:[{reason, xp}], xpTotal, level, levelUp, today:{xp, goal, status}, streak:{current, best, event?}, badges:[]}`.

## Ramadan
| Method and path | Purpose | Notes |
|---|---|---|
| `GET /ramadan` | Hub data for this Ramadan | `{hijriYear, day, days:[{day, status, qiyam}], khatm:{targetDay, pagesRead, pagesToday, behindBy}, qada:{owed, done}}` |
| `PUT /ramadan/day/:day` | Log a day | `{status?, qiyam?}`; day ≤ today's Ramadan day |
| `PUT /ramadan/khatm` | Khatm progress | `{pagesRead?, targetDay?}` |
| `GET/PUT /qada` | Make-up fasts | `{owed, done}` |

## Iftar Together (`07-IFTAR-TOGETHER.md`)
| Method and path | Purpose | Notes |
|---|---|---|
| `POST /iftars` | Host | Body per the form; 409 `too_many_iftars`; 400 `not_ramadan_day`, `area_name_invalid` |
| `GET /iftars/nearby?lat&lon&date&audience?` | Find | No exact coordinates or address; includes demo iftars when allowed |
| `GET /iftars/mine` | Hosting and requested | Host view includes requests; guest view includes status, and place details only when accepted |
| `GET /iftars/:id` | Detail | Place details only for host and accepted guests |
| `PATCH /iftars/:id` | Edit (host) | Seats (not below taken), notes, meeting time, address details; date/place only while nobody is accepted |
| `POST /iftars/:id/cancel` | Cancel (host) | Requests become `cancelled` |
| `POST /iftars/:id/requests` | Ask to join | `{people, note?}`; 409 `iftar_full`, `audience_mismatch`, `too_many_requests`, `blocked`, `own_iftar`, `already_requested` |
| `POST /iftars/:id/requests/:rid/accept` · `decline` · `remove` | Host answers | Accept reserves seats (409 `iftar_full`) |
| `POST /iftar-requests/:rid/withdraw` | Guest cancels | Frees seats if it was accepted |
| `POST /iftars/:id/report` | Report | `{reason, guestId?}`; once per person; hides at 3 |
| `POST /users/:id/block` · `DELETE /users/:id/block` | Block | |
| `GET /iftars/updates` | Unseen changes | Marks them seen when `?ack=1` |
| `GET /admin/reports` · `POST /admin/iftars/:id/restore` · `POST /admin/iftars/:id/remove` | Review hidden iftars | Header `X-Admin-Token` |

## Quran
| Method and path | Purpose | Notes |
|---|---|---|
| `GET /hifz` | Memorisation plan | `{today, items:[{surah, intervalDays, ease, dueDate, reviews, lapses, due}], dueCount}` |
| `POST /hifz/:surah` | Add to plan | Idempotent |
| `POST /hifz/:surah/review` | Review | `{grade: again|hard|good|easy}` → next due date |
| `DELETE /hifz/:surah` | Remove | 204 |
Quran text, words, reciters and timings are static files (`06-CONTENT.md`), not API calls.

## Leagues and circles
| Method and path | Purpose | Notes |
|---|---|---|
| `GET /league` | My cohort | Rows `{rank, name, tier, xp, isMe}`, zones, season end, own row |
| `GET /leaderboard/total` | All-time top 50 | From KV snapshot; own rank or `"50+"` |
| `POST /seasons/claim` | Claim last season's rewards | Idempotent |
| `GET /circles` | My circles | `{circles:[{id, name, purpose, memberCount, isOwner, myRank, goal}]}` |
| `POST /circles` | Create | `{name (2–32), purpose}`; 409 `too_many_circles` |
| `GET /circles/invite/:code` | Preview an invite | `{name, purpose, memberCount, full, alreadyMember}` |
| `POST /circles/join` | Join | `{code}` |
| `GET /circles/:id` | Board | Members by this week's XP, done today, weekly goal; `inviteCode` for the owner only |
| `PATCH /circles/:id` · `POST /circles/:id/invite` · `DELETE /circles/:id/members/:uid` · `POST /circles/:id/leave` | Owner tools and leaving | |
| `PUT /circles/:id/nearby` | Findable on/off | `{on, location?}` (friends and class only) |
| `GET /circles/nearby?lat&lon` | Findable circles within 10 km | No coordinates returned |
| `POST /circles/:id/request` · `POST /circles/:id/requests/:uid/approve|decline` | Ask to join, owner answers | |
| `POST /circles/:id/encourage` | Pre-written phrase | Could |

## Places (Should)
| Method and path | Purpose | Notes |
|---|---|---|
| `GET /places/mosques?lat&lon` | Mosques nearby | From OpenStreetMap (`08-SERVICES.md`); cached in KV for 24 h by location rounded to 3 decimals |

## Push (Could)
`POST /push/subscribe` `{endpoint, keys:{p256dh, auth}}`, `DELETE /push/subscribe`, `GET /push/latest` (what the service worker shows after a push without a payload).

## Static content (not API)
`/content/version.json`, `/content/learn/<lang>/chapters.json`, `/content/learn/<lang>/lessons/<id>.json`, `/content/learn/<lang>/questions/<chapterId>.json` (answers removed), `/content/quran/index.json`, `/content/quran/surahs/<n>.json`, `/content/quran/words/<n>.json`, `/content/quran/reciters.json`, `/content/quran/listen-timings/<id>.json`. Served with `?v=<contentVersion>` and cached by the service worker.
