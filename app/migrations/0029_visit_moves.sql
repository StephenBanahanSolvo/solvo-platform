-- A2-24, C14-20: a visit moved by the office waits for the client as a
-- 'proposed' job_visits row that names what it replaces: another job_visits
-- id, or 'first' for the first visit, which lives on the job row. The visit
-- it replaces stays booked until the client answers.
ALTER TABLE job_visits ADD COLUMN replaces TEXT;
