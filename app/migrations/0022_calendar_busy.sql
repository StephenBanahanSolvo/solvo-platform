-- A5-09: a block can run over several days (NULL = the same day).
ALTER TABLE availability_blocks ADD COLUMN end_date TEXT;

-- A5-08: busy times read from Steve's Google Calendar, replaced on each sync.
CREATE TABLE calendar_busy (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  source   TEXT NOT NULL,
  start    INTEGER NOT NULL,
  end      INTEGER NOT NULL,
  all_day  INTEGER NOT NULL DEFAULT 0,
  summary  TEXT
);
CREATE INDEX idx_calendar_busy_time ON calendar_busy(start, end);

CREATE TABLE calendar_sync (
  source          TEXT PRIMARY KEY,
  last_attempt_at INTEGER,
  last_ok_at      INTEGER,
  last_error      TEXT,
  busy_count      INTEGER NOT NULL DEFAULT 0
);
