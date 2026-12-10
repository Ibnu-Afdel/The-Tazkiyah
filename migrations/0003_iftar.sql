CREATE TABLE iftars (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,                           -- local date of the iftar at the place
  hijri_day INTEGER NOT NULL,                   -- Ramadan day 1..30
  meet_time TEXT NOT NULL,                      -- 'HH:MM' local at the place
  tz TEXT NOT NULL,                             -- time zone of the place
  lat REAL NOT NULL,
  lon REAL NOT NULL,                            -- exact; only for accepted guests and the host
  area_lat REAL NOT NULL,
  area_lon REAL NOT NULL,                       -- rounded to 0.01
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
