-- Journey days a user ticked as done (private; no XP).
CREATE TABLE journey_days (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  journey_id TEXT NOT NULL,
  hijri_year INTEGER NOT NULL,
  day INTEGER NOT NULL,
  done_at TEXT NOT NULL,
  PRIMARY KEY (user_id, journey_id, hijri_year, day)
);
