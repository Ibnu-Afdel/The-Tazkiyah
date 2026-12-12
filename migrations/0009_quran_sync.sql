-- When Tazkiyah last reported reading to the user's Quran.com account.
ALTER TABLE quran_links ADD COLUMN last_sync_at TEXT;
