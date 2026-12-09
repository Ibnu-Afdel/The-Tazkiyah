# 03 DATA MODEL (D1 / SQLite)

Migrations live in `migrations/NNNN_name.sql` and are applied in order (`wrangler d1 migrations apply`). Never edit a migration that has been applied to production; add a new one. Local dates are `YYYY-MM-DD` text, instants are ISO `YYYY-MM-DDTHH:MM:SSZ` text. Ids are integers unless stated. Every foreign key to `users` uses `ON DELETE CASCADE`. Index writes count as rows written on the free tier, so keep write-heavy tables lightly indexed.

Each migration below belongs to the phase that needs it (`09-PHASES.md`).

## 0001_core.sql (Phase 1–2)
```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  lang TEXT NOT NULL DEFAULT 'en',              -- en | am | ar
  tz TEXT NOT NULL DEFAULT 'UTC',               -- IANA zone from the device
  name_mode TEXT NOT NULL DEFAULT 'alias',      -- alias | nickname | quran
  nickname TEXT,
  alias TEXT NOT NULL,                          -- generated, deterministic from id
  seeker_kind TEXT,                             -- brother | sister (self-declared, Iftar Together)
  onboarded INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT
);

CREATE TABLE identities (
  provider TEXT NOT NULL,                       -- guest | quran
  provider_uid TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, provider_uid)
);
CREATE INDEX idx_identities_user ON identities(user_id);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,                  -- hex SHA-256 of the bearer token
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  daily_goal INTEGER NOT NULL DEFAULT 30,       -- 20 | 30 | 50
  appearance TEXT NOT NULL DEFAULT 'auto',      -- light | dark | auto
  hijri_adjust INTEGER NOT NULL DEFAULT 0,      -- -1 | 0 | 1
  prayer_lat REAL, prayer_lon REAL,             -- rounded to 2 decimals, or NULL
  prayer_city TEXT,
  prayer_method TEXT NOT NULL DEFAULT 'MWL',    -- MWL | UQ | EGY | KHI | ISNA
  asr_method TEXT NOT NULL DEFAULT 'standard',  -- standard | hanafi
  show_ethiopian INTEGER NOT NULL DEFAULT 0,
  reminder_hour INTEGER,                        -- local hour or NULL (off)
  streak_nudge INTEGER NOT NULL DEFAULT 1,
  ramadan_preview_day INTEGER                   -- 1..30 when Ramadan preview is on (DEMO_MODE only), else NULL
);

CREATE TABLE user_stats (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp_total INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  trophies INTEGER NOT NULL DEFAULT 0,
  league_tier INTEGER NOT NULL DEFAULT 1,
  streak_current INTEGER NOT NULL DEFAULT 0,
  streak_best INTEGER NOT NULL DEFAULT 0,
  streak_last_met TEXT,
  freezes INTEGER NOT NULL DEFAULT 1,
  repair_open INTEGER NOT NULL DEFAULT 0,
  repair_date TEXT,
  repair_target INTEGER,
  rest_used INTEGER NOT NULL DEFAULT 0,
  rest_period TEXT                              -- Hijri 'YYYY-MM' that rest_used counts for
);
CREATE INDEX idx_stats_xp ON user_stats(xp_total DESC);

CREATE TABLE day_log (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  league_xp INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',          -- open | met | rest | frozen | missed
  checkin TEXT,                                 -- JSON array of habit ids (private)
  flags TEXT,                                   -- JSON: {"review_done":true}
  PRIMARY KEY (user_id, local_date)
);

CREATE TABLE lesson_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL,
  completed_at TEXT NOT NULL,
  xp INTEGER NOT NULL,
  perfect INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, lesson_id)
);

CREATE TABLE chapter_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  chapter_id TEXT NOT NULL,
  review_passed_at TEXT,
  PRIMARY KEY (user_id, chapter_id)
);

CREATE TABLE jobs (name TEXT PRIMARY KEY, cursor TEXT, updated_at TEXT NOT NULL);
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start TEXT NOT NULL);
```

## 0002_ramadan.sql (Phase 3)
```sql
CREATE TABLE ramadan_log (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hijri_year INTEGER NOT NULL,
  day INTEGER NOT NULL,                         -- 1..30
  status TEXT,                                  -- fasted | excused | missed | NULL
  qiyam INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, hijri_year, day)
);
CREATE TABLE khatm (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hijri_year INTEGER NOT NULL,
  target_day INTEGER NOT NULL DEFAULT 29,       -- finish by this Ramadan day
  pages_read INTEGER NOT NULL DEFAULT 0,        -- 0..604
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, hijri_year)
);
CREATE TABLE qada (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  owed INTEGER NOT NULL DEFAULT 0,
  done INTEGER NOT NULL DEFAULT 0
);
```

## 0003_iftar.sql (Phase 4)
```sql
CREATE TABLE iftars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,                           -- local date of the iftar at the place
  hijri_day INTEGER NOT NULL,                   -- Ramadan day 1..30
  meet_time TEXT NOT NULL,                      -- 'HH:MM' local at the place
  tz TEXT NOT NULL,                             -- time zone of the place
  lat REAL NOT NULL, lon REAL NOT NULL,         -- exact; only for accepted guests and the host
  area_lat REAL NOT NULL, area_lon REAL NOT NULL, -- rounded to 0.01
  area_name TEXT NOT NULL,
  address_details TEXT,                         -- private, accepted guests only
  place_kind TEXT NOT NULL,                     -- home | mosque | restaurant | other
  audience TEXT NOT NULL,                       -- brothers | sisters | families | anyone
  seats INTEGER NOT NULL,
  seats_taken INTEGER NOT NULL DEFAULT 0,
  notes TEXT,                                   -- JSON array of note ids
  status TEXT NOT NULL DEFAULT 'open',          -- open | cancelled | hidden
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_iftars_near ON iftars(status, date, area_lat);
CREATE INDEX idx_iftars_host ON iftars(host_id, date);

CREATE TABLE iftar_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  iftar_id INTEGER NOT NULL REFERENCES iftars(id) ON DELETE CASCADE,
  guest_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  people INTEGER NOT NULL DEFAULT 1,            -- 1..4
  note TEXT,                                    -- one note id or NULL
  status TEXT NOT NULL DEFAULT 'pending',       -- pending | accepted | declined | withdrawn | removed | cancelled
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  seen_by_host INTEGER NOT NULL DEFAULT 0,
  seen_by_guest INTEGER NOT NULL DEFAULT 1,
  UNIQUE (iftar_id, guest_id)
);
CREATE INDEX idx_requests_guest ON iftar_requests(guest_id, status);

CREATE TABLE iftar_reports (
  iftar_id INTEGER NOT NULL REFERENCES iftars(id) ON DELETE CASCADE,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id INTEGER,                       -- set when a guest is reported
  reason TEXT NOT NULL,                         -- unsafe | fake | inappropriate | other
  created_at TEXT NOT NULL,
  PRIMARY KEY (iftar_id, reporter_id)
);

CREATE TABLE user_blocks (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
);
```
Seat changes are conditional updates in the same batch as the request change, e.g. `UPDATE iftars SET seats_taken = seats_taken + ? WHERE id = ? AND seats_taken + ? <= seats AND status = 'open'`; check `changes` and fail with `409 iftar_full` if 0.

## 0004_quran.sql (Phase 5)
```sql
CREATE TABLE hifz_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  surah INTEGER NOT NULL,                       -- 1..114
  interval_days INTEGER NOT NULL DEFAULT 0,
  ease REAL NOT NULL DEFAULT 2.5,
  due_date TEXT NOT NULL,
  reviews INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  added_at TEXT NOT NULL,
  last_reviewed_at TEXT,
  PRIMARY KEY (user_id, surah)
);
CREATE TABLE quran_links (                      -- Quran ID tokens, sealed with AES-GCM
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sub TEXT NOT NULL UNIQUE,
  name TEXT,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  expires_at TEXT NOT NULL,
  connected_at TEXT NOT NULL
);
CREATE TABLE oauth_states (                     -- one row per sign-in in progress, 10 minutes
  state TEXT PRIMARY KEY,
  user_id INTEGER,                              -- NULL when signing in from a new device
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```
User preferences that do not need the server (reciter, repeat count, pause, font size) are kept in `localStorage`.

## 0005_leagues.sql (Phase 6)
```sql
CREATE TABLE seasons (
  id TEXT PRIMARY KEY,                          -- Hijri 'YYYY-MM'
  hijri_year INTEGER NOT NULL, hijri_month INTEGER NOT NULL,
  starts_on TEXT NOT NULL, ends_on TEXT,        -- Gregorian dates (calculated)
  status TEXT NOT NULL DEFAULT 'active'         -- active | closing | closed
);
CREATE TABLE cohorts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id TEXT NOT NULL REFERENCES seasons(id),
  tier INTEGER NOT NULL,
  size INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_cohorts_open ON cohorts(season_id, tier, size);
CREATE TABLE season_members (
  season_id TEXT NOT NULL REFERENCES seasons(id),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier INTEGER NOT NULL,
  cohort_id INTEGER NOT NULL REFERENCES cohorts(id),
  xp INTEGER NOT NULL DEFAULT 0,
  reached_at TEXT NOT NULL,
  rank INTEGER, result TEXT,                    -- promoted | demoted | stayed
  PRIMARY KEY (season_id, user_id)
);
CREATE INDEX idx_members_cohort ON season_members(cohort_id, xp DESC);
CREATE TABLE rewards (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id TEXT NOT NULL,
  freezes INTEGER NOT NULL DEFAULT 0, trophies INTEGER NOT NULL DEFAULT 0,
  badges TEXT, claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, season_id)
);
CREATE TABLE badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id TEXT NOT NULL, season_id TEXT NOT NULL DEFAULT '',
  earned_at TEXT NOT NULL,
  PRIMARY KEY (user_id, badge_id, season_id)
);
```
Cohort assignment on first league XP of a season: pick `SELECT id FROM cohorts WHERE season_id=? AND tier=? AND size<30 ORDER BY size DESC LIMIT 1`; if none insert one; insert the member and `UPDATE cohorts SET size=size+1 WHERE id=? AND size<30` (retry once if it changed nothing). Rollover runs in chunks of 20 cohorts per cron run with a cursor in `jobs`.

## 0006_circles.sql (Phase 6)
```sql
CREATE TABLE circles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'friends',      -- friends | family | class
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invite_code TEXT NOT NULL UNIQUE,
  member_count INTEGER NOT NULL DEFAULT 0,
  discoverable INTEGER NOT NULL DEFAULT 0,
  lat REAL, lon REAL,                           -- rounded to 0.01 when discoverable
  created_at TEXT NOT NULL
);
CREATE INDEX idx_circles_near ON circles(discoverable, lat);
CREATE TABLE circle_members (
  circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (circle_id, user_id)
) WITHOUT ROWID;
CREATE INDEX idx_circle_members_user ON circle_members(user_id);
CREATE TABLE circle_requests (
  circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_at TEXT NOT NULL,
  PRIMARY KEY (circle_id, user_id)
);
CREATE TABLE encouragements (
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phrase_id TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  PRIMARY KEY (recipient_id, local_date, sender_id)
) WITHOUT ROWID;
```
Caps (50 members, 5 circles per user, 3 encouragements received a day) are checked inside the `INSERT … SELECT … WHERE` so two requests at once cannot pass them. When an owner leaves or deletes their account, ownership passes to the earliest member first.

## 0007_ai.sql (Phase 7)
```sql
CREATE TABLE ai_usage (
  user_id INTEGER NOT NULL,                     -- 0 = app-wide total per UTC day
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
```

## 0008_push.sql (Phase 7, only if reminders are built)
```sql
CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL, auth TEXT NOT NULL,
  notify_minute_utc INTEGER,                    -- reminder minute of the day in UTC, recomputed when tz or hour changes
  created_at TEXT NOT NULL
);
CREATE INDEX idx_push_minute ON push_subscriptions(notify_minute_utc);
CREATE TABLE send_log (
  user_id INTEGER NOT NULL, message_key TEXT NOT NULL, local_date TEXT NOT NULL,
  PRIMARY KEY (user_id, message_key, local_date)
);
```

## Write-path rules
| Action | One `db.batch()` with |
|---|---|
| Grant XP (any source) | upsert `day_log` (xp, league_xp, status); update `user_stats` (xp_total, level, streak); upsert `season_members` (+ cohort on first league XP) |
| Lesson complete | `INSERT OR IGNORE lesson_progress`; if inserted, grant XP as above |
| Check-in | update `day_log.checkin` only if NULL; grant 10 XP |
| Iftar request accept | update request status; conditional seat update (above) |

## Delete account
`DELETE /me`: leave every circle (pass ownership), cancel hosted iftars (guests are told), then delete the user (cascades). Return 204.
