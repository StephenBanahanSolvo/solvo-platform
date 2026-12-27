-- 0011: coverage check and the About page (implementation plan stage 7).

-- C5-04, X-07: the service radius is measured from these coordinates. The
-- values are the approximate centre of Ericeira, a starting point for Steve
-- to replace with his real base in Settings. No geocoding provider is used
-- (Sam, 2026-10-08): clients give their location from their own phone's
-- location, or the office checks the address by hand.
INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('service_base_lat', '38.9627', 'BR-12 base latitude the radius is measured from'),
  ('service_base_lng', '-9.4149', 'BR-12 base longitude the radius is measured from'),
  ('out_of_scope', '"Structural work, roofing, plastering, concrete, demolition, locks and anything needing a permit"',
   'BR-14 work Solvo does not take on; referrals are offered');

-- C6-05: enquiry media is filed under the enquiry, uploaded with the form.
-- (media.enquiry_id has existed since 0001; nothing wrote it until now.)
