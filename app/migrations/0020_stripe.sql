-- X-15, C5-10, BR-53, C13-08/09, C14-10/14, A4-14: Stripe payments.
ALTER TABLE users ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE users ADD COLUMN stripe_subscription_id TEXT;
-- Stripe's subscription status: active, past_due, canceled, ... (A4-14)
ALTER TABLE users ADD COLUMN stripe_sub_status TEXT;
-- C13-08: set when a Stripe membership is cancelled, to the end of the paid month.
ALTER TABLE users ADD COLUMN membership_ends_at INTEGER;
-- A4-14: 'stripe' or 'manual' (activated by the office, paid by transfer or cash).
ALTER TABLE users ADD COLUMN membership_source TEXT;

-- One row per Stripe Checkout started for a bill or a charge (C14-10, C14-14).
CREATE TABLE payments (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  job_id            TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  charge_id         TEXT REFERENCES charges(id) ON DELETE SET NULL,
  kind              TEXT NOT NULL CHECK (kind IN ('bill','charge')),
  amount_eur        REAL NOT NULL,
  stripe_session_id TEXT UNIQUE,
  stripe_payment_intent TEXT,
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','processing','paid','failed','expired')),
  method            TEXT,
  created_at        INTEGER NOT NULL DEFAULT (unixepoch()),
  paid_at           INTEGER,
  updated_at        INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_payments_job ON payments(job_id);
CREATE INDEX idx_payments_charge ON payments(charge_id);

-- Webhook idempotency: every Stripe event is acted on once.
CREATE TABLE stripe_events (
  id         TEXT PRIMARY KEY,
  type       TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- BR-53: one credit top-up per Stripe invoice.
CREATE UNIQUE INDEX idx_credit_topup_source ON credit_entries(source_id) WHERE kind = 'topup' AND source_id IS NOT NULL;
