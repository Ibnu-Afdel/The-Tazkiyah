-- Follow-up questions asked per day. user_id 0 counts the whole app.
CREATE TABLE ai_usage (
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day)
);
