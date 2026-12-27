-- A4-17, A4-18, BR-59, X-27 (spec 0.47): clients the office adds and runs
-- until handover (no emails, reminders or notifications), and company clients
-- (users.name holds the company name, contact_name the contact person).
ALTER TABLE users ADD COLUMN office_run INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN is_company INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN contact_name TEXT;
ALTER TABLE users ADD COLUMN handed_over_at INTEGER;

-- C4-06 (spec 0.48): the Solvo Plus saving range is no longer shown.
DELETE FROM settings WHERE key IN ('plus_saving_low_eur', 'plus_saving_high_eur');
