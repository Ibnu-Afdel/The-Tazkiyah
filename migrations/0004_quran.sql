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
