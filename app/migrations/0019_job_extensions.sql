-- A6-13, A6-14, C14-13, BR-47: job extensions.
-- Later visits of one job (one call-out, one bill): they hold time like a booking.
CREATE TABLE job_visits (
  id           TEXT PRIMARY KEY,
  job_id       TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  start        INTEGER NOT NULL,
  duration_min INTEGER NOT NULL,
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_visits_start ON job_visits(start);
CREATE INDEX idx_job_visits_job ON job_visits(job_id);
-- A booking moved by another job's extension: the old start, until the client answers.
ALTER TABLE jobs ADD COLUMN moved_from_start INTEGER;
ALTER TABLE jobs ADD COLUMN moved_at INTEGER;
