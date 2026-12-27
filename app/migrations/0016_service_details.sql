-- 0016 (spec v0.15, C22-04, A13-02): an optional full write-up per service,
-- in markdown, shown on its own page at /services/<id>.
ALTER TABLE services ADD COLUMN details TEXT;
