-- A2-29: a job the client paid for before the work, booked without a proposal.
ALTER TABLE jobs ADD COLUMN prepaid_eur REAL;
ALTER TABLE jobs ADD COLUMN prepaid_method TEXT;
ALTER TABLE jobs ADD COLUMN prepaid_at INTEGER;
