-- 0007: spec v0.7 foundations — staff roles, the propose-and-accept job model,
-- line items, assignment, job messages, notifications, per-client rates and an
-- audit log. Plan: ~/projects/solvo/implementation-plan-v0.7.md stages 0 and 1.
--
-- Two different strategies, deliberately:
--
-- * `users` is NOT rebuilt. sessions, properties, media, jobs and more all
--   reference it ON DELETE CASCADE, and in SQLite a DROP TABLE performs an
--   implicit DELETE that fires those cascades — a rebuild would wipe every
--   session, house profile and photo. Staff roles are an added column instead:
--   `role` stays 'client' | 'admin' and means "is staff"; `staff_role` says
--   which kind (owner | office | technician).
--
-- * `jobs` IS rebuilt, because its status CHECK must grow from 5 values to 10
--   and SQLite cannot alter a CHECK. job_events and media reference jobs ON
--   DELETE CASCADE, so both are copied aside first and restored afterwards.
--   (Production had 0 jobs, 0 job_events and 0 job media on 2026-10-08; the
--   copy-aside is there so this migration is safe on any data, not just that.)

PRAGMA defer_foreign_keys = true;

-- ---------------------------------------------------------------- staff roles
-- B-07, BR-39, A9-01. Existing admins become owners.
ALTER TABLE users ADD COLUMN staff_role TEXT
  CHECK (staff_role IN ('owner','office','technician') OR staff_role IS NULL);
ALTER TABLE users ADD COLUMN finance_access INTEGER NOT NULL DEFAULT 0;  -- A9-01: Office "finances optional"
ALTER TABLE users ADD COLUMN internal_notes TEXT;                        -- A4-10, never shown to the client
-- J-04: job numbers count per client and are never reused, even when a draft
-- is deleted. MAX(job_seq)+1 would hand the newest number out again.
ALTER TABLE users ADD COLUMN next_job_seq INTEGER NOT NULL DEFAULT 1;

UPDATE users SET staff_role = 'owner' WHERE role = 'admin';
UPDATE users SET next_job_seq = 1 + COALESCE(
  (SELECT MAX(job_seq) FROM jobs WHERE jobs.user_id = users.id), 0);

-- --------------------------------------------------------- per-client rates
-- A4-10, A9-04: e.g. the €25/h legacy handyman rate. One row per client per
-- pricing kind ('handyman' | 'trade'), replacing that kind's hourly rate.
CREATE TABLE client_rates (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  pricing    TEXT NOT NULL CHECK (pricing IN ('handyman','trade')),
  rate_eur   REAL NOT NULL,
  note       TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, pricing)
);

-- ---------------------------------------------------------------- audit log
-- B-19, A9-09: who changed what and when, for jobs, money, settings and
-- deletions. Written by one helper (src/lib/audit.ts), never by hand.
CREATE TABLE audit_log (
  id         TEXT PRIMARY KEY,
  actor_id   TEXT,              -- no FK: the trail must outlive the account
  actor_name TEXT,
  entity     TEXT NOT NULL,     -- 'job' | 'setting' | 'user' | 'credit' | ...
  entity_id  TEXT,
  action     TEXT NOT NULL,
  detail     TEXT,              -- JSON
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id, created_at);
CREATE INDEX idx_audit_time ON audit_log(created_at);

-- ------------------------------------------------------------- media flags
-- A6-05, BR-37, C10-03: staff media is tagged before/during/after and is
-- visible to the client unless switched off per item. Added BEFORE the jobs
-- rebuild below so the copied-aside media rows have the same columns.
ALTER TABLE media ADD COLUMN tag TEXT
  CHECK (tag IN ('before','during','after') OR tag IS NULL);
ALTER TABLE media ADD COLUMN client_visible INTEGER NOT NULL DEFAULT 1;

-- ------------------------------------------------------------ jobs, rebuilt
CREATE TABLE _bk_job_events AS SELECT * FROM job_events;
CREATE TABLE _bk_job_media  AS SELECT * FROM media WHERE job_id IS NOT NULL;

CREATE TABLE jobs_new (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id     TEXT REFERENCES properties(id) ON DELETE SET NULL,
  job_seq         INTEGER NOT NULL,
  name            TEXT NOT NULL,                 -- J-03: MUR01-003 Plumbing
  type            TEXT,                          -- label of the first type chosen (J-06); NULL on a fresh draft
  status          TEXT NOT NULL DEFAULT 'Draft'
                  CHECK (status IN ('Draft','Requested','Proposed','Confirmed',
                                    'In progress','Under review','Completed',
                                    'Paid','Declined','Cancelled')),
  draft_step      INTEGER NOT NULL DEFAULT 1,    -- C18-02: resume where they left off (1..3)
  is_emergency    INTEGER NOT NULL DEFAULT 0,    -- BR-34
  created_by      TEXT,                          -- the client, or the staff member (BR-38)

  -- client's request (C15-C17)
  client_note     TEXT,                          -- description
  access_override TEXT,
  client_home     INTEGER,
  use_credit      INTEGER NOT NULL DEFAULT 0,    -- C17-01
  requested_start INTEGER,                       -- preferred start (C17-02)

  -- office's proposal (A2-02..04, BR-31/32)
  proposed_start    INTEGER,
  duration_min      INTEGER,
  proposal_note     TEXT,
  proposed_at       INTEGER,
  response_deadline INTEGER,
  -- C14-02 "Request changes": the job stays Proposed and goes back on the
  -- office's list with the client's note (A3-03). Cleared by a new proposal.
  changes_requested_at INTEGER,

  -- confirmed booking (J-05: the calendar is built from these)
  confirmed_start INTEGER,
  confirmed_at    INTEGER,

  admin_note      TEXT,                          -- A2-10 internal, never shown to the client

  -- endings
  declined_at     INTEGER,
  cancelled_at    INTEGER,
  cancelled_by    TEXT,
  cancel_reason   TEXT,

  -- on site and completion (A6) — filled by later stages
  started_at       INTEGER,
  timer_started_at INTEGER,                      -- non-NULL while the timer runs
  timer_seconds    INTEGER NOT NULL DEFAULT 0,   -- accumulated across pauses
  finished_at      INTEGER,                      -- technician completed -> Under review
  report_text      TEXT,
  released_at      INTEGER,                      -- office released -> Completed
  paid_at          INTEGER,
  paid_method      TEXT,
  receipt_media_id TEXT,

  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (user_id, job_seq)
);

INSERT INTO jobs_new
  (id, user_id, property_id, job_seq, name, type, status, draft_step,
   created_by, client_note, access_override, client_home, requested_start,
   duration_min, confirmed_start, confirmed_at, admin_note,
   cancelled_at, cancelled_by, created_at, updated_at)
SELECT
   id, user_id, property_id, job_seq, name,
   CASE WHEN type IN ('First visit','Visit') THEN 'Assessment' ELSE type END,
   status, 3,
   user_id, client_note, access_override, client_home, requested_start,
   duration_min, confirmed_start, confirmed_at, admin_note,
   cancelled_at, cancelled_by, created_at, updated_at
FROM jobs;

DROP TABLE jobs;
ALTER TABLE jobs_new RENAME TO jobs;

CREATE INDEX idx_jobs_user ON jobs(user_id, status);
CREATE INDEX idx_jobs_status ON jobs(status);
CREATE INDEX idx_jobs_confirmed_start ON jobs(confirmed_start);
CREATE INDEX idx_jobs_proposed ON jobs(status, response_deadline);

INSERT OR IGNORE INTO job_events SELECT * FROM _bk_job_events;
INSERT OR IGNORE INTO media SELECT * FROM _bk_job_media;
DROP TABLE _bk_job_events;
DROP TABLE _bk_job_media;

-- --------------------------------------------------------------- line items
-- BR-43: every job is priced as separate lines, each with its own type and
-- either hours at that type's rate or a quoted price. Rate and discount are
-- snapshotted when the line is written, so a later rate change never rewrites
-- a proposal the client has already seen.
CREATE TABLE job_lines (
  id           TEXT PRIMARY KEY,
  job_id       TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  type_key     TEXT NOT NULL,
  type_label   TEXT NOT NULL,
  description  TEXT,
  mode         TEXT NOT NULL CHECK (mode IN ('hours','quote')),
  hours        REAL,              -- estimate (proposal)
  actual_hours REAL,              -- at completion (A6-08)
  rate_eur     REAL,              -- per hour, after member discount / override
  quote_eur    REAL,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_lines_job ON job_lines(job_id, sort_order);

-- A job's types as the CLIENT chose them (C15-02), before any pricing exists.
-- The office turns these into job_lines when it proposes.
CREATE TABLE job_types_chosen (
  job_id     TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  type_key   TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (job_id, type_key)
);

-- B-08, A2-11: one or more technicians per job, from launch.
CREATE TABLE job_assignees (
  job_id     TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (job_id, user_id)
);
CREATE INDEX idx_job_assignees_user ON job_assignees(user_id);

-- Notes on a job: the client's change request (C14-02), "Ask for more info"
-- (A3-05), the office's reply, and internal notes (A2-10). `visibility` is
-- what keeps an internal note away from the client — checked in one reader.
CREATE TABLE job_messages (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  author_id   TEXT REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'note'
              CHECK (kind IN ('note','info_request','change_request','reschedule_request','system')),
  visibility  TEXT NOT NULL DEFAULT 'client' CHECK (visibility IN ('client','internal')),
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_messages_job ON job_messages(job_id, created_at);

-- In-app notifications (C3-06, A1-03). One row per recipient. With no phone
-- app there is no push, so every row is also emailed (implementation plan,
-- stage 3); `emailed_at` records that it was.
CREATE TABLE notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id     TEXT REFERENCES jobs(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT,
  link       TEXT,
  urgent     INTEGER NOT NULL DEFAULT 0,
  read_at    INTEGER,
  emailed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_notifications_user ON notifications(user_id, read_at, created_at);

-- --------------------------------------------------------------- settings
-- BR-41 job types with BR-42 pricing. 'handyman' and 'trade' take the hourly
-- rates already in settings (0005); 'quote' is always proposed as a quoted
-- price. Replaces the phase-1 list ["First visit","Visit"].
UPDATE settings
   SET value = '[{"key":"assembly","label":"Assembly","pricing":"handyman"},{"key":"repair","label":"Repair","pricing":"handyman"},{"key":"assessment","label":"Assessment","pricing":"handyman"},{"key":"electrical","label":"Electrical","pricing":"trade"},{"key":"plumbing","label":"Plumbing","pricing":"trade"},{"key":"tiling","label":"Tiling","pricing":"quote"},{"key":"carpentry","label":"Carpentry","pricing":"quote"},{"key":"other","label":"Other","pricing":"quote"}]',
       description = 'BR-41 job types a client may pick, each with its BR-42 pricing: handyman | trade | quote',
       updated_at = unixepoch()
 WHERE key = 'job_types';

INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('response_deadline_hours',    '96',  'BR-31 a proposal must be answered within this many hours of being sent...'),
  ('response_cutoff_hours',      '36',  'BR-31 ...or this many hours before the proposed start, whichever is first'),
  ('short_notice_response_hours','6',   'BR-32 inside the cut-off window, the client has this many hours to respond'),
  ('materials_margin_pct',       '15',  'BR-35 default margin on materials, percent of cost'),
  ('callout_waivers_per_month',  '3',   'BR-04 waived call-outs a member gets per calendar month, counted per job'),
  ('late_cancel_hours',          '24',  'BR-25 notice needed to cancel or reschedule free'),
  ('late_cancel_pct',            '50',  'BR-26 late cancellation charge, percent of the estimated job cost'),
  ('free_late_cancels_per_year', '1',   'BR-29 free late cancellations or reschedules per client per year');
