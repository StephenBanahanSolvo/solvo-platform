-- C10-09: a document can be a web link (https only) instead of a file.
ALTER TABLE documents ADD COLUMN url TEXT;

-- A2-22, A2-23, C14-19, C14-20, BR-58: jobs over several visits.
-- job_visits (0019) holds every visit after the first; the first stays on the job row.
-- status: 'booked' (agreed: on site, or approved by the client) or 'proposed'
-- (held as tentative until the client answers).
ALTER TABLE job_visits ADD COLUMN status TEXT NOT NULL DEFAULT 'booked';
-- More visits proposed on a booked job wait for an answer together (A2-23).
ALTER TABLE jobs ADD COLUMN visits_proposed_at INTEGER;
ALTER TABLE jobs ADD COLUMN visits_deadline INTEGER;
ALTER TABLE jobs ADD COLUMN visits_note TEXT;
ALTER TABLE jobs ADD COLUMN visits_changes_note TEXT;
ALTER TABLE jobs ADD COLUMN visits_changes_at INTEGER;
-- A2-23: lines for extra work proposed with more visits; billed only once the client approves.
ALTER TABLE job_lines ADD COLUMN pending INTEGER NOT NULL DEFAULT 0;
