-- C16-07, A2-18, A6-15, C14-15: tasks within one job request.
CREATE TABLE job_tasks (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  name        TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','not_done')),
  reason      TEXT,                -- why not done (A6-15)
  done_by     TEXT,
  done_at     INTEGER,
  created_by  TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_tasks_job ON job_tasks(job_id, sort_order);
-- A photo, video or voice note filed against one task.
ALTER TABLE media ADD COLUMN task_id TEXT REFERENCES job_tasks(id) ON DELETE SET NULL;
CREATE INDEX idx_notifications_user_job ON notifications(user_id, job_id);
