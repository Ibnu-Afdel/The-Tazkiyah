-- 0005_leagues.sql (Phase 6)

CREATE TABLE seasons (
  id TEXT PRIMARY KEY,                          -- Hijri 'YYYY-MM'
  hijri_year INTEGER NOT NULL,
  hijri_month INTEGER NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT,                                 -- Gregorian dates (calculated)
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
  rank INTEGER,
  result TEXT,                                  -- promoted | demoted | stayed
  PRIMARY KEY (season_id, user_id)
);
CREATE INDEX idx_members_cohort ON season_members(cohort_id, xp DESC);

CREATE TABLE rewards (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id TEXT NOT NULL,
  freezes INTEGER NOT NULL DEFAULT 0,
  trophies INTEGER NOT NULL DEFAULT 0,
  badges TEXT,
  claimed INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, season_id)
);

CREATE TABLE badges (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_id TEXT NOT NULL,
  season_id TEXT NOT NULL DEFAULT '',
  earned_at TEXT NOT NULL,
  PRIMARY KEY (user_id, badge_id, season_id)
);
