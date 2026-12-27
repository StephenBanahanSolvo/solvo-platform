-- A6-22: the on-site report and office notes can be saved as a draft before the job is completed.
ALTER TABLE jobs ADD COLUMN report_draft TEXT;
ALTER TABLE jobs ADD COLUMN office_note_draft TEXT;
ALTER TABLE jobs ADD COLUMN draft_saved_at INTEGER;
