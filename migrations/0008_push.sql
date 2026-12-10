-- 0008_push.sql (Phase 7)

CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  notify_minute_utc INTEGER,                    -- reminder minute of the day in UTC
  created_at TEXT NOT NULL
);
CREATE INDEX idx_push_minute ON push_subscriptions(notify_minute_utc);

CREATE TABLE send_log (
  user_id INTEGER NOT NULL,
  message_key TEXT NOT NULL,
  local_date TEXT NOT NULL,
  PRIMARY KEY (user_id, message_key, local_date)
);
