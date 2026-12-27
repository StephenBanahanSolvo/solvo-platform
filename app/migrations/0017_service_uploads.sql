-- C22-07, A13-03: a service can ask the client for files on the request.
ALTER TABLE services ADD COLUMN upload_prompt TEXT;
ALTER TABLE services ADD COLUMN upload_required INTEGER NOT NULL DEFAULT 0;
ALTER TABLE services ADD COLUMN upload_type TEXT NOT NULL DEFAULT 'other';
