-- C10-06: a new document type, "How to guide" (how_to). SQLite cannot alter a
-- CHECK, so documents is rebuilt. document_versions references documents with
-- ON DELETE CASCADE, so it is copied aside and dropped first: dropping
-- documents while it still pointed there would delete every version.
CREATE TABLE document_versions_keep AS SELECT * FROM document_versions;
DROP TABLE document_versions;

CREATE TABLE documents_new (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id    TEXT REFERENCES properties(id) ON DELETE SET NULL,
  job_id         TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  type           TEXT NOT NULL CHECK (type IN ('quote','floor_plan','troubleshooting','how_to','warranty','manual','resource','other')),
  title          TEXT NOT NULL,
  caption        TEXT,
  client_visible INTEGER NOT NULL DEFAULT 1,
  important      INTEGER NOT NULL DEFAULT 0,
  resource_id    TEXT REFERENCES resources(id) ON DELETE CASCADE,
  added_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  added_by_staff INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  url            TEXT
);
INSERT INTO documents_new (id, user_id, property_id, job_id, type, title, caption, client_visible, important,
  resource_id, added_by, added_by_staff, created_at, updated_at, url)
  SELECT id, user_id, property_id, job_id, type, title, caption, client_visible, important,
  resource_id, added_by, added_by_staff, created_at, updated_at, url FROM documents;
DROP TABLE documents;
ALTER TABLE documents_new RENAME TO documents;
CREATE INDEX idx_documents_user ON documents(user_id, created_at);
CREATE INDEX idx_documents_job ON documents(job_id);
CREATE UNIQUE INDEX idx_documents_saved ON documents(user_id, resource_id) WHERE resource_id IS NOT NULL;

CREATE TABLE document_versions (
  id          TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  media_id    TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
  version     INTEGER NOT NULL,
  added_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (document_id, version)
);
INSERT INTO document_versions SELECT id, document_id, media_id, version, added_by, created_at FROM document_versions_keep;
DROP TABLE document_versions_keep;
CREATE INDEX idx_docver_media ON document_versions(media_id);
