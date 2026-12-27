-- 0012: free accounts and members-only emergency (spec v0.9/v0.11: BR-48, BR-50, C5, C6-11).

-- BR-48: membership is an optional upgrade. A client who chose to join but
-- whose first payment has not arrived has membership_requested_at set; a
-- client with neither this nor is_member is on a free account.
ALTER TABLE users ADD COLUMN membership_requested_at INTEGER;

-- BR-50: emergency service is for members only at launch; one switch opens it.
INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('emergency_open_to_all', 'false', 'BR-50 emergency service open to free accounts and enquiries too');
