-- 0014: round 2 (spec v0.13). Storage tiers, Important flag, documents,
-- the Resources library and the Services catalogue.

-- BR-21: members 2 GB (client_quota_bytes, unchanged), free accounts 500 MB,
-- 50 MB per document.
INSERT OR IGNORE INTO settings (key, value, description) VALUES
  ('client_quota_free_bytes', '524288000', 'BR-21 storage allowance for a free account, bytes'),
  ('document_max_mb', '50', 'BR-21 largest single document, megabytes'),
  ('service_member_discount_pct', '5', 'BR-51 member discount on services, percent');

-- A6-11: Important items cannot be deleted until an Owner or Office unflags them.
ALTER TABLE media ADD COLUMN important INTEGER NOT NULL DEFAULT 0;

-- C21, A12: Steve's library. The file is a media row (kind 'document' or
-- 'photo') with no property; anyone signed in may open a published one.
CREATE TABLE resources (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT,
  category    TEXT,
  media_id    TEXT REFERENCES media(id) ON DELETE SET NULL,
  published   INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

-- C10-06..08, A4-12, A2-14: a client's documents. Each version is a media row;
-- the newest version is the one shown. Job reports are not stored: they are
-- derived from released jobs (C14-12). A saved resource has resource_id and
-- no versions of its own (C21-03).
CREATE TABLE documents (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id    TEXT REFERENCES properties(id) ON DELETE SET NULL,
  job_id         TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  type           TEXT NOT NULL CHECK (type IN ('quote','floor_plan','troubleshooting','warranty','manual','resource','other')),
  title          TEXT NOT NULL,
  caption        TEXT,
  client_visible INTEGER NOT NULL DEFAULT 1,
  important      INTEGER NOT NULL DEFAULT 0,
  resource_id    TEXT REFERENCES resources(id) ON DELETE CASCADE,
  added_by       TEXT REFERENCES users(id) ON DELETE SET NULL,
  added_by_staff INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at     INTEGER NOT NULL DEFAULT (unixepoch())
);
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
CREATE INDEX idx_docver_media ON document_versions(media_id);

-- C22, A13: the services catalogue. Prices are per service; the member
-- discount is the setting above.
CREATE TABLE services (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT,
  included    TEXT,
  price_eur   REAL,
  price_from  INTEGER NOT NULL DEFAULT 0,
  needs_visit INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

-- A2-15: a request made from a service remembers which.
ALTER TABLE jobs ADD COLUMN service_id TEXT REFERENCES services(id) ON DELETE SET NULL;
