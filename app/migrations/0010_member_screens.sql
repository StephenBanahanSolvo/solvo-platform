-- 0010: member screens (implementation plan stage 6).

-- C12 to-do list, as PD-002 designed it and v0.7 C12-03 still describes it:
-- short reminders, visible to Solvo (C12-01, A4-07). An item can be ticked
-- off by hand (C12-03), or turned into a job (C12-02), in which case what it
-- shows is derived from that job — so it cannot say "done" for work that
-- never happened. Several items can point at one job (PD-002 bundling).
CREATE TABLE todo_items (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id TEXT REFERENCES properties(id) ON DELETE SET NULL,
  text        TEXT NOT NULL,
  done_at     INTEGER,
  job_id      TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_todo_user ON todo_items(user_id, done_at);

-- C20-04: every tap on Call or Message on the emergency screen, so the office
-- can turn it into a job afterwards (A4-09 log, A1-04 pinned).
CREATE TABLE emergency_contacts (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel    TEXT NOT NULL CHECK (channel IN ('call','whatsapp')),
  handled_at INTEGER,
  job_id     TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_emergency_open ON emergency_contacts(handled_at, created_at);

-- C13-04: notification preferences. Email on by default; account emails
-- (verification, password reset, invitations, receipts) are always sent.
ALTER TABLE users ADD COLUMN email_notifications INTEGER NOT NULL DEFAULT 1;

-- C13-05 / A9-08: a client's request to delete their data, and when the
-- office carried it out (personal data anonymised; financial records kept).
ALTER TABLE users ADD COLUMN deletion_requested_at INTEGER;
ALTER TABLE users ADD COLUMN anonymised_at INTEGER;
