-- Solvo phase 1 schema. See ~/projects/solvo/app-mvp.md section 5.
-- Every table: id TEXT PK (ULID), created_at, updated_at (unix seconds).

CREATE TABLE settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,            -- JSON
  description TEXT,
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE users (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  name            TEXT,
  phone           TEXT,
  role            TEXT NOT NULL DEFAULT 'client' CHECK(role IN ('client','admin')),
  is_member       INTEGER NOT NULL DEFAULT 0,
  member_since    INTEGER,
  client_seq      INTEGER UNIQUE,
  client_code     TEXT UNIQUE,
  email_verified_at INTEGER,
  consent_at      INTEGER,
  consent_version TEXT,
  failed_logins   INTEGER NOT NULL DEFAULT 0,
  locked_until    INTEGER,
  signup_step     INTEGER NOT NULL DEFAULT 0,
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_users_email ON users(email);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  user_agent TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE email_tokens (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK(kind IN ('verify','reset')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE properties (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label        TEXT NOT NULL DEFAULT 'Home',
  address_text TEXT,
  postcode     TEXT,
  lat          REAL,
  lng          REAL,
  type         TEXT CHECK(type IN ('apartment','house','other') OR type IS NULL),
  year_built   INTEGER,
  area_m2      INTEGER,
  bedrooms     INTEGER,
  bathrooms    INTEGER,
  floors       INTEGER,
  has_garden   INTEGER,
  has_pool     INTEGER,
  heating      TEXT,
  water_heater TEXT,
  notes        TEXT,
  access_notes TEXT,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_properties_user ON properties(user_id);

CREATE TABLE issues (
  id          TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  description TEXT,
  severity    TEXT,
  status      TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_issues_property ON issues(property_id);

CREATE TABLE enquiries (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  phone           TEXT,
  email           TEXT NOT NULL,
  job_type        TEXT,
  address_text    TEXT,
  urgency         TEXT NOT NULL DEFAULT 'routine' CHECK(urgency IN ('routine','emergency')),
  description     TEXT,
  preferred_times TEXT,
  consent_at      INTEGER,
  status          TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','handled')),
  handled_at      INTEGER,
  converted_user_id TEXT REFERENCES users(id),
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_enquiries_status ON enquiries(status);

CREATE TABLE jobs (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  property_id     TEXT REFERENCES properties(id) ON DELETE SET NULL,
  job_seq         INTEGER NOT NULL,
  name            TEXT NOT NULL,
  type            TEXT NOT NULL DEFAULT 'First visit',
  status          TEXT NOT NULL DEFAULT 'Requested'
                  CHECK(status IN ('Requested','Confirmed','In progress','Completed','Cancelled')),
  requested_start INTEGER,
  confirmed_start INTEGER,
  duration_min    INTEGER,
  client_note     TEXT,
  access_override TEXT,
  client_home     INTEGER,
  admin_note      TEXT,
  confirmed_at    INTEGER,
  cancelled_at    INTEGER,
  cancelled_by    TEXT,
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(user_id, job_seq)
);
CREATE INDEX idx_jobs_status ON jobs(status);
CREATE INDEX idx_jobs_confirmed_start ON jobs(confirmed_start);

CREATE TABLE job_events (
  id          TEXT PRIMARY KEY,
  job_id      TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  by_user_id  TEXT REFERENCES users(id),
  note        TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_job_events_job ON job_events(job_id);

CREATE TABLE media (
  id            TEXT PRIMARY KEY,
  owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  property_id   TEXT REFERENCES properties(id) ON DELETE CASCADE,
  issue_id      TEXT REFERENCES issues(id) ON DELETE CASCADE,
  job_id        TEXT REFERENCES jobs(id) ON DELETE CASCADE,
  enquiry_id    TEXT REFERENCES enquiries(id) ON DELETE CASCADE,
  r2_key        TEXT NOT NULL UNIQUE,
  kind          TEXT NOT NULL CHECK(kind IN ('photo','video','audio')),
  mime          TEXT NOT NULL,
  bytes         INTEGER,
  width         INTEGER,
  height        INTEGER,
  duration_s    REAL,
  caption       TEXT,
  upload_state  TEXT NOT NULL DEFAULT 'pending' CHECK(upload_state IN ('pending','complete','failed')),
  completed_at  INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_media_owner ON media(owner_user_id, upload_state);
CREATE INDEX idx_media_property ON media(property_id);

CREATE TABLE availability_rules (
  id         TEXT PRIMARY KEY,
  weekday    INTEGER NOT NULL CHECK(weekday BETWEEN 0 AND 6),
  start_time TEXT NOT NULL,
  end_time   TEXT NOT NULL,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE availability_blocks (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,
  start_time TEXT,
  end_time   TEXT,
  reason     TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_blocks_date ON availability_blocks(date);

CREATE TABLE email_log (
  id         TEXT PRIMARY KEY,
  to_addr    TEXT NOT NULL,
  template   TEXT NOT NULL,
  related_id TEXT,
  message_id TEXT,
  sent_at    INTEGER,
  error      TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_email_log_related ON email_log(template, related_id);

-- Settings (Steve's launch values; loosen by UPDATE, not by code change).
INSERT INTO settings (key, value, description) VALUES
  ('slot_minutes',        '60',                    'Length of a bookable slot in minutes'),
  ('video_max_seconds',   '60',                    'Max video length a client may upload'),
  ('client_quota_bytes',  '2147483648',            'Per-client storage quota (2 GB)'),
  ('timezone',            '"Europe/Lisbon"',       'Business timezone'),
  ('business_name',       '"Solvo Home Services"', 'Trading name'),
  ('job_types',           '["First visit"]',       'Bookable job types in phase 1'),
  ('admin_email',         '"office@example.com"', 'Where admin notifications go - change to Steve at handover'),
  ('whatsapp_number',     '""',                    'WhatsApp contact, blank until Steve confirms');

-- Steve's default working week: Mon-Fri 09:00-18:00 (placeholder; editable in admin).
INSERT INTO availability_rules (id, weekday, start_time, end_time, active) VALUES
  ('rule_mon', 1, '09:00', '18:00', 1),
  ('rule_tue', 2, '09:00', '18:00', 1),
  ('rule_wed', 3, '09:00', '18:00', 1),
  ('rule_thu', 4, '09:00', '18:00', 1),
  ('rule_fri', 5, '09:00', '18:00', 1);
