-- X-19: terms acceptance, kept apart from the privacy consent (consent_at / consent_version).
ALTER TABLE users ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER;
