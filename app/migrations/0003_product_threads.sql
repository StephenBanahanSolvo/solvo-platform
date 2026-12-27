-- Product development: admins raise change/feature requests as threads, and
-- whoever picks the work up replies in the same thread until the requester
-- accepts what is proposed.

CREATE TABLE threads (
  id             TEXT PRIMARY KEY,
  ref            TEXT NOT NULL UNIQUE,        -- 'PD-001', shown to people
  title          TEXT NOT NULL,
  kind           TEXT NOT NULL DEFAULT 'feature'
                 CHECK(kind IN ('feature','change','bug','question')),
  status         TEXT NOT NULL DEFAULT 'Open'
                 CHECK(status IN ('Open','In progress','Proposed','Accepted','Declined','Done')),
  priority       TEXT NOT NULL DEFAULT 'Normal'
                 CHECK(priority IN ('Low','Normal','High')),
  opened_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  -- Denormalised so a thread still reads correctly if an account is removed.
  opened_by_name TEXT,
  closed_at      INTEGER,
  last_post_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  created_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at     INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_threads_status ON threads(status, last_post_at DESC);

CREATE TABLE thread_messages (
  id           TEXT PRIMARY KEY,
  thread_id    TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  -- Posts made from the terminal have no user row behind them; the label is
  -- how a reader tells "Sam in the browser" from "the dev session".
  author_name  TEXT NOT NULL,
  author_kind  TEXT NOT NULL DEFAULT 'admin'
                 CHECK(author_kind IN ('admin','dev','system')),
  body         TEXT NOT NULL,                -- markdown
  -- A message that carries a proposal is what the requester accepts or
  -- declines. Keeps "we discussed it" separate from "this is the spec".
  is_proposal  INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_thread_messages ON thread_messages(thread_id, created_at);

-- Attachments reuse the media table and its R2 plumbing.
ALTER TABLE media ADD COLUMN thread_id TEXT REFERENCES threads(id) ON DELETE CASCADE;
ALTER TABLE media ADD COLUMN message_id TEXT REFERENCES thread_messages(id) ON DELETE CASCADE;
CREATE INDEX idx_media_message ON media(message_id);
