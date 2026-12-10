-- 0006_circles.sql (Phase 6)

CREATE TABLE circles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'friends',      -- friends | family | class
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invite_code TEXT NOT NULL UNIQUE,
  member_count INTEGER NOT NULL DEFAULT 0,
  discoverable INTEGER NOT NULL DEFAULT 0,
  lat REAL,
  lon REAL,                                     -- rounded to 0.01 when discoverable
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
