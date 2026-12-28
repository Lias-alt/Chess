PRAGMA foreign_keys = ON;

CREATE TABLE app_users (
  id TEXT PRIMARY KEY NOT NULL,
  auth_user_id TEXT UNIQUE,
  handle TEXT NOT NULL,
  normalized_handle TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled', 'deletion_pending', 'deleted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  CHECK (length(handle) BETWEEN 1 AND 32)
);
CREATE INDEX app_users_status_created_idx ON app_users(status, created_at);

CREATE TABLE profiles (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  avatar_key TEXT,
  bio TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'de',
  visibility TEXT NOT NULL DEFAULT 'group' CHECK (visibility IN ('group', 'hidden')),
  show_presence INTEGER NOT NULL DEFAULT 0 CHECK (show_presence IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE user_settings (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),
  schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version > 0),
  updated_at INTEGER NOT NULL
);

CREATE TABLE invites (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  intended_email_hash TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  uses INTEGER NOT NULL DEFAULT 0 CHECK (uses >= 0 AND uses <= max_uses),
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX invites_validity_idx ON invites(expires_at, revoked_at);

CREATE TABLE friendship_requests (
  id TEXT PRIMARY KEY NOT NULL,
  requester_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  addressee_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX friendship_requests_one_pending_pair_idx
  ON friendship_requests(requester_id, addressee_id) WHERE status = 'pending';
CREATE INDEX friendship_requests_incoming_idx ON friendship_requests(addressee_id, status, created_at);
CREATE INDEX friendship_requests_outgoing_idx ON friendship_requests(requester_id, status, created_at);

CREATE TABLE friendships (
  user_low TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  user_high TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_low, user_high),
  CHECK (user_low < user_high)
);
CREATE INDEX friendships_high_idx ON friendships(user_high, user_low);

CREATE TABLE blocks (
  blocker_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  reason_code TEXT,
  PRIMARY KEY(blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX blocks_reverse_idx ON blocks(blocked_id, blocker_id);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload_json)),
  idempotency_key TEXT,
  created_at INTEGER NOT NULL,
  read_at INTEGER,
  expires_at INTEGER,
  UNIQUE(user_id, idempotency_key)
);
CREATE INDEX notifications_inbox_idx ON notifications(user_id, read_at, created_at DESC);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  subject_type TEXT NOT NULL,
  subject_id TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at INTEGER NOT NULL
);
CREATE INDEX audit_events_created_idx ON audit_events(created_at);
