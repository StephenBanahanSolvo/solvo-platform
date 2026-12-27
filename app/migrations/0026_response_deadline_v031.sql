-- Spec v0.31, BR-31 and BR-32: a proposal is answered 24 hours before the visit; for a
-- visit sooner than that the deadline defaults to the start and the office can change it.
-- The 96-hour and 6-hour rules are gone, so their settings go too (a setting nothing reads
-- looks configurable when it is not).
UPDATE settings SET value = '24' WHERE key = 'response_cutoff_hours';
DELETE FROM settings WHERE key IN ('response_deadline_hours', 'short_notice_response_hours');
