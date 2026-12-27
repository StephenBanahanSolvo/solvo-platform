-- 0005: rates, membership terms and the service area become settings rows.
--
-- Steve's spec is explicit that none of this may be typed into a page:
--   P-06  "Rates, tiers, credit rollover, service radius and base location
--          are settings, not hard-coded."
--   C4-11 "All rates and terms are read from settings, never typed into the
--          page."
-- Phase 1 printed them as literal text in src/app/page.tsx instead, so the
-- settings table promised a configurability the pages did not honour.
--
-- Launch values are Steve's, from the spec's own business-rule tables
-- (BR-01..BR-12) cross-checked against ~/projects/solvo/AGENTS.md. Money is
-- stored in whole euros because every published rate is a whole euro; if that
-- ever stops being true this becomes cents, not floats.

-- Membership (BR-01, BR-02, BR-05, BR-06)
INSERT INTO settings (key, value, description) VALUES
  ('membership_price_eur', '59',
   'BR-01 Essential membership, euros per month, IVA included'),
  ('membership_credit_eur', '30',
   'BR-02 labour credit included each month, euros'),
  ('credit_rollover_months', '3',
   'BR-05 months unused credit rolls over for'),
  ('minimum_term_months', '1',
   'BR-06 minimum membership term, months');

-- Service rates (BR-07, BR-08, BR-09, and the scheduled call-out from the
-- value-propositions document, which the home page already advertised)
INSERT INTO settings (key, value, description) VALUES
  ('rate_handyman_member', '30',
   'BR-07 handyman, members, euros per hour'),
  ('rate_handyman_nonmember', '35',
   'BR-07 handyman, non-members, euros per hour'),
  ('rate_trade_member', '54',
   'BR-08 plumbing and electrical, members (10% off), euros per hour'),
  ('rate_trade_nonmember', '60',
   'BR-08 plumbing and electrical, non-members, euros per hour'),
  ('rate_callout_nonmember', '40',
   'Scheduled call-out, non-members, euros. Waived for members (BR-04)'),
  ('rate_emergency_callout', '120',
   'BR-09 emergency call-out, euros, no discount or waiver'),
  ('rate_emergency_hourly', '60',
   'BR-09 emergency labour, euros per hour, no discount or waiver');

-- Tax position (C1-05, C4-05, and the standing header on both business-rule
-- tables: "All prices include IVA"). Stored rather than assumed, because a
-- business using this product under a different tax regime must be able to
-- say something else.
INSERT INTO settings (key, value, description) VALUES
  ('prices_include_vat', 'true',
   'C1-05 whether published prices are inclusive of IVA'),
  ('vat_label', '"IVA"',
   'What the local sales tax is called, for the price footnote');

-- Service area (C1-05, C4-09, BR-12). The sentence shown to a visitor is
-- derived from these two, never stored, so there is one source of truth
-- (house rule 8).
INSERT INTO settings (key, value, description) VALUES
  ('service_base', '"Ericeira"',
   'BR-12 base location the service radius is measured from'),
  ('service_radius_km', '15',
   'BR-12 service radius in kilometres');

-- Emergency definition (BR-10, BR-11), so the copy that promises a two-hour
-- target is not a literal either.
INSERT INTO settings (key, value, description) VALUES
  ('emergency_definition',
   '"active leaks, total power loss, and toilet or shower overflows"',
   'BR-10 what counts as an emergency'),
  ('emergency_response_hours', '2',
   'BR-11 response target in hours. A target, never a guarantee');

-- Enquiry job types (C6-03 "type of job"). Separate from job_types, which is
-- what a member may book: a non-member enquires about any trade, whereas
-- phase 1 only lets a member book a visit.
INSERT INTO settings (key, value, description) VALUES
  ('enquiry_job_types',
   '["Handyman","Plumbing","Electrical","Something else"]',
   'C6-03 the type-of-job list offered on the enquiry form');

-- C15-02 is a drop-down whose list the business sets. Phase 1 hard-coded
-- `seq === 1 ? "First visit" : "Visit"` and never read this row at all.
UPDATE settings
   SET value = '["First visit","Visit"]',
       description = 'C15-02 job types a member may book. One entry renders as fixed text, more than one as a drop-down',
       updated_at = unixepoch()
 WHERE key = 'job_types';
