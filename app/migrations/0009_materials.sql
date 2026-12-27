-- 0009: materials on a job (A6-06, A6-07, BR-35, BR-36). Implementation plan
-- stage 5. One-off purchases only for the MVP; materials from stock (A11) are
-- Phase 2 and will add a stock_item_id here.
--
-- Cost is recorded exactly as entered and the price is derived from it
-- (cost x (1 + margin)), never stored, so changing a margin re-prices the line
-- and nothing can drift. BR-36 (cost with or without IVA) is the accountant's
-- call; until it is made the screen asks for costs to be entered the same way
-- every time, which is the rule's actual requirement.
CREATE TABLE job_materials (
  id               TEXT PRIMARY KEY,
  job_id           TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  description      TEXT NOT NULL,
  quantity         REAL NOT NULL DEFAULT 1,
  unit_cost_eur    REAL NOT NULL,
  margin_pct       REAL NOT NULL,
  receipt_media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
  created_by       TEXT,
  created_at       INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at       INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_materials_job ON job_materials(job_id);
