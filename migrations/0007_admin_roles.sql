PRAGMA foreign_keys = ON;

ALTER TABLE app_users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'
  CHECK (role IN ('member', 'admin'));

CREATE TABLE admin_bootstrap_state (
  singleton INTEGER PRIMARY KEY NOT NULL CHECK (singleton = 1),
  consumed_at INTEGER,
  consumed_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  bootstrap_invite_id TEXT UNIQUE,
  bootstrap_invite_issued_at INTEGER
);
INSERT INTO admin_bootstrap_state (singleton) VALUES (1);

-- Security-sensitive mutations are recorded without storing credentials or PII.
CREATE INDEX audit_events_actor_time_idx ON audit_events(actor_id, created_at DESC);
