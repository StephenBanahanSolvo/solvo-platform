-- C5-11, C13-10: optional Portuguese tax number (NIF) for receipts.
ALTER TABLE users ADD COLUMN nif TEXT;
-- C17-05: the client's own estimate of how long the job takes, in minutes (NULL = not sure).
ALTER TABLE jobs ADD COLUMN client_estimate_min INTEGER;
