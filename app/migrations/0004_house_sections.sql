-- PD-001: a house profile is organised by section (Upstairs, Downstairs
-- bathroom, Bathroom 2 ...), each with its own notes and its own media.

CREATE TABLE sections (
  id          TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  notes       TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_sections_property ON sections(property_id, sort_order);

-- ON DELETE SET NULL, not CASCADE: removing a room must never be a way to
-- destroy photographs. Media falls back to Unsorted instead.
ALTER TABLE media ADD COLUMN section_id TEXT REFERENCES sections(id) ON DELETE SET NULL;
CREATE INDEX idx_media_section ON media(section_id);
