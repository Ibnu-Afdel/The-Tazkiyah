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
