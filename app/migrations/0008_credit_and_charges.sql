-- 0008: credit ledger, charges, call-out waivers. Implementation plan stage 4.
--
-- Credit is a LEDGER, not a balance column: the balance, what expires when,
-- and what a deduction consumed are all derived from these rows (A4-05,
-- BR-02, BR-05, BR-17, BR-24; Critical Rule 8). A column would drift from
-- its history; a ledger cannot.
--
-- Money is REAL euros, matching job_lines; every amount shown goes through
-- src/lib/rates.ts eurExact, which rounds to cents.

CREATE TABLE credit_entries (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('topup','deduction','expiry','forfeit','adjustment')),
  amount_eur  REAL NOT NULL,             -- positive adds credit, negative removes it
  expires_at  INTEGER,                   -- topups (and positive adjustments): when the unused part lapses (BR-05)
  job_id      TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  source_id   TEXT,                      -- expiry: the topup that lapsed
  reason      TEXT,                      -- required for manual adjustments (A4-05)
  created_by  TEXT,                      -- user id, or NULL for the system
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_credit_user ON credit_entries(user_id, created_at);
CREATE UNIQUE INDEX idx_credit_expiry_once ON credit_entries(source_id) WHERE kind = 'expiry';

-- Late cancellation, no access, late reschedule, emergency call-out after
-- dispatch (BR-25..BR-30). A charge is settled from credit first for members
-- (BR-26), and any shortfall is `due` until collected — by hand until a
-- payment gateway exists (implementation plan stage 8).
CREATE TABLE charges (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id          TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('late_cancel','no_access','late_reschedule','emergency_callout')),
  amount_eur      REAL NOT NULL,          -- what the rule says is owed
  from_credit_eur REAL NOT NULL DEFAULT 0,
  due_eur         REAL NOT NULL DEFAULT 0,
  status          TEXT NOT NULL CHECK (status IN ('free','settled','due','collected','waived')),
  reason          TEXT,
  created_by      TEXT,
  settled_at      INTEGER,
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_charges_user ON charges(user_id, created_at);
CREATE INDEX idx_charges_job ON charges(job_id);

-- Bill settlement at completion (A6-08): how much credit was applied, worked
-- out once and kept, so a later change to the ledger never rewrites a bill.
ALTER TABLE jobs ADD COLUMN credit_applied_eur REAL NOT NULL DEFAULT 0;
