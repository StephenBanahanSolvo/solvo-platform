-- BR-46 (spec 0.49): minutes past a quarter hour below this are not billed.
-- Steve, 17 Dec 2026: 5 minutes.
INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('billing_grace_minutes', '5', 'BR-46 grace in minutes before time past a quarter hour is billed');
