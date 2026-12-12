-- Reports on circles listed nearby; enough reports hide a circle from the nearby list.
ALTER TABLE circles ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;

CREATE TABLE circle_reports (
  circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_at TEXT NOT NULL,
  PRIMARY KEY (circle_id, user_id)
) WITHOUT ROWID;
