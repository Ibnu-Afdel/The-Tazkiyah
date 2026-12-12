-- What people say about OpenStreetMap places: halal or not halal, and "not here any more".
-- Enough votes hide a place (shared/placeDetail.ts HIDE_AFTER_VOTES). Makan places take reports
-- in Makan instead, so they never appear here.
CREATE TABLE place_votes (
  place_key TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  halal TEXT CHECK (halal IN ('halal', 'not_halal')),
  gone INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (place_key, user_id)
) WITHOUT ROWID;
