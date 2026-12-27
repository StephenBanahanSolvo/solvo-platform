-- 0013: J-07, Declined merged into Cancelled with a reason and an initiator.
-- jobs.cancelled_by stays the user id (NULL for the system); cancel_initiator
-- says which side started it: client, office or system.
ALTER TABLE jobs ADD COLUMN cancel_initiator TEXT;

-- Any job still Declined becomes Cancelled. The status CHECK keeps 'Declined'
-- so older rows can never fail it; no code writes it any more.
UPDATE jobs
   SET cancel_initiator = CASE WHEN cancelled_by IS NULL THEN 'system' ELSE 'client' END,
       cancel_reason = COALESCE(cancel_reason, CASE WHEN cancelled_by IS NULL THEN 'Proposal expired' ELSE 'Proposal declined' END),
       cancelled_at = COALESCE(cancelled_at, updated_at),
       status = 'Cancelled'
 WHERE status = 'Declined';

-- Cancellations made before this had no reason recorded.
UPDATE jobs SET cancel_reason = 'Cancelled before work started' WHERE status = 'Cancelled' AND cancel_reason IS NULL;
UPDATE jobs SET cancel_initiator = 'office'
 WHERE status = 'Cancelled' AND cancel_initiator IS NULL
   AND cancelled_by IN (SELECT id FROM users WHERE role = 'admin');
UPDATE jobs SET cancel_initiator = 'client' WHERE status = 'Cancelled' AND cancel_initiator IS NULL AND cancelled_by IS NOT NULL;
UPDATE jobs SET cancel_initiator = 'system' WHERE status = 'Cancelled' AND cancel_initiator IS NULL;
