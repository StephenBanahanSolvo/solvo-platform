-- 0015 (spec v0.14, A2-17): an optional estimated materials cost on a
-- proposal, shown to the client. A placeholder until the materials database
-- (A2-07, stock) is built; the bill still uses the materials logged on site.
ALTER TABLE jobs ADD COLUMN materials_estimate_eur REAL;
