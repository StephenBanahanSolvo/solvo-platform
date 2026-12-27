-- BR-52, A4-13: last activity and the inactive-account deletion schedule.
ALTER TABLE users ADD COLUMN last_active_at INTEGER;
ALTER TABLE users ADD COLUMN retention_warned_at INTEGER;
ALTER TABLE users ADD COLUMN retention_reminded_at INTEGER;
ALTER TABLE users ADD COLUMN retention_delete_at INTEGER;
UPDATE users SET last_active_at = MAX(
  created_at,
  COALESCE((SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = users.id), 0),
  COALESCE((SELECT MAX(j.updated_at) FROM jobs j WHERE j.user_id = users.id), 0)
);
