-- Contact details. The site told people to "please call" while publishing no
-- number anywhere (cold review, 2026-10-04). These render only when set, so a
-- blank value removes the claim rather than leaving a dead instruction.
INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('contact_phone', '""', 'Public phone number. Blank hides every "call us" line.'),
  ('contact_email', '""', 'Public email address. Must be a mailbox that actually receives.');
