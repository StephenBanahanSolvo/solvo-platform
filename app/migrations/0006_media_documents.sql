-- PDFs on product-development threads (2026-10-05). media.kind gains
-- 'document'. SQLite cannot alter a CHECK constraint, so the table is
-- rebuilt; every column added by 0003 and 0004 is carried across.
-- Nothing references media, so no child table needs touching.
PRAGMA defer_foreign_keys = true;

CREATE TABLE media_new (
  id            TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  property_id   TEXT REFERENCES properties(id) ON DELETE CASCADE,
  issue_id      TEXT REFERENCES issues(id) ON DELETE CASCADE,
  job_id        TEXT REFERENCES jobs(id) ON DELETE CASCADE,
  enquiry_id    TEXT REFERENCES enquiries(id) ON DELETE CASCADE,
  r2_key        TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL CHECK(kind IN ('photo','video','audio','document')),
  mime          TEXT NOT NULL,
  bytes         INTEGER,
  width         INTEGER,
  height        INTEGER,
  duration_s    REAL,
  caption       TEXT,
  upload_state  TEXT NOT NULL DEFAULT 'pending' CHECK(upload_state IN ('pending','complete','failed')),
  completed_at  INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  thread_id     TEXT REFERENCES threads(id) ON DELETE CASCADE,
  message_id    TEXT REFERENCES thread_messages(id) ON DELETE CASCADE,
  section_id    TEXT REFERENCES sections(id) ON DELETE SET NULL
);

INSERT INTO media_new
  (id, owner_user_id, property_id, issue_id, job_id, enquiry_id, r2_key, kind,
   mime, bytes, width, height, duration_s, caption, upload_state, completed_at,
   created_at, updated_at, thread_id, message_id, section_id)
SELECT
   id, owner_user_id, property_id, issue_id, job_id, enquiry_id, r2_key, kind,
   mime, bytes, width, height, duration_s, caption, upload_state, completed_at,
   created_at, updated_at, thread_id, message_id, section_id
FROM media;

DROP TABLE media;
ALTER TABLE media_new RENAME TO media;

CREATE INDEX idx_media_owner ON media(owner_user_id, upload_state);
CREATE INDEX idx_media_property ON media(property_id);
CREATE INDEX idx_media_message ON media(message_id);
CREATE INDEX idx_media_section ON media(section_id);
