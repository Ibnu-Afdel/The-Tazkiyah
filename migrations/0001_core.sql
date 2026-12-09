-- 0001_core.sql (Phase 1-2)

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
  prayer_lat REAL,
  prayer_lon REAL,                              -- rounded to 2 decimals, or NULL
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

CREATE TABLE jobs (
  name TEXT PRIMARY KEY,
  cursor TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start TEXT NOT NULL
);
