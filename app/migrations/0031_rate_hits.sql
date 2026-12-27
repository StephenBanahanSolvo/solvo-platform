-- X-26: per-connection limits on the forms that send email or make accounts.
-- `key` is a SHA-256 of the form name and the visitor's IP address, so no
-- address is stored. Rows older than a day are deleted by the daily cron.
CREATE TABLE rate_hits (
  key        TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_rate_hits ON rate_hits(key, created_at);
