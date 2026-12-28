PRAGMA foreign_keys = ON;

CREATE TABLE content_sources (
  id TEXT PRIMARY KEY NOT NULL,
  source_name TEXT NOT NULL,
  source_url TEXT,
  author_or_holder TEXT NOT NULL,
  license_id TEXT NOT NULL,
  license_version TEXT,
  terms_url TEXT,
  attribution_text TEXT NOT NULL DEFAULT '',
  review_status TEXT NOT NULL CHECK (review_status IN ('pending', 'approved', 'rejected', 'disabled')),
  reviewed_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  reviewed_at INTEGER,
  content_hash TEXT,
  imported_at INTEGER NOT NULL,
  disabled_at INTEGER,
  replacement_source_id TEXT REFERENCES content_sources(id) ON DELETE SET NULL
);

CREATE TABLE puzzles (
  id TEXT PRIMARY KEY NOT NULL,
  source_id TEXT REFERENCES content_sources(id) ON DELETE RESTRICT,
  author_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  provenance_kind TEXT NOT NULL CHECK (provenance_kind IN ('original', 'licensed')),
  fen TEXT NOT NULL,
  solution_json TEXT NOT NULL CHECK (json_valid(solution_json)),
  themes_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(themes_json)),
  difficulty INTEGER NOT NULL CHECK (difficulty BETWEEN 0 AND 4000),
  explanation TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 0 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (provenance_kind <> 'licensed' OR source_id IS NOT NULL)
);
CREATE INDEX puzzles_active_difficulty_idx ON puzzles(active, difficulty);

CREATE TABLE puzzle_attempts (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL REFERENCES puzzles(id) ON DELETE RESTRICT,
  attempt_id TEXT NOT NULL,
  moves_json TEXT NOT NULL CHECK (json_valid(moves_json)),
  hints_used INTEGER NOT NULL DEFAULT 0 CHECK (hints_used >= 0),
  duration_ms INTEGER NOT NULL CHECK (duration_ms >= 0),
  outcome TEXT NOT NULL CHECK (outcome IN ('solved', 'failed', 'abandoned')),
  created_at INTEGER NOT NULL,
  UNIQUE(user_id, attempt_id)
);
CREATE INDEX puzzle_attempts_user_time_idx ON puzzle_attempts(user_id, created_at DESC);

CREATE TABLE lessons (
  id TEXT PRIMARY KEY NOT NULL,
  source_id TEXT REFERENCES content_sources(id) ON DELETE RESTRICT,
  author_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL CHECK (version > 0),
  content_json TEXT NOT NULL CHECK (json_valid(content_json)),
  visibility TEXT NOT NULL DEFAULT 'group' CHECK (visibility IN ('group', 'hidden')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'retired')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE(id, version)
);
CREATE INDEX lessons_status_updated_idx ON lessons(status, updated_at DESC);

CREATE TABLE lesson_progress (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  lesson_version INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('not_started', 'in_progress', 'completed')),
  current_step INTEGER NOT NULL DEFAULT 0 CHECK (current_step >= 0),
  score REAL,
  started_at INTEGER,
  completed_at INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, lesson_id),
  FOREIGN KEY(lesson_id, lesson_version) REFERENCES lessons(id, version)
);
CREATE INDEX lesson_progress_user_state_idx ON lesson_progress(user_id, state, updated_at);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY NOT NULL,
  created_at INTEGER NOT NULL,
  last_message_at INTEGER
);
CREATE TABLE conversation_members (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  muted_until INTEGER,
  last_read_message_id TEXT,
  PRIMARY KEY(conversation_id, user_id)
);
CREATE INDEX conversation_members_user_idx ON conversation_members(user_id, muted_until);

CREATE TABLE messages (
  id TEXT PRIMARY KEY NOT NULL,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  client_message_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  edited_at INTEGER,
  deleted_at INTEGER,
  purge_after INTEGER NOT NULL,
  UNIQUE(sender_id, client_message_id),
  CHECK (length(body) BETWEEN 1 AND 10000),
  CHECK (purge_after >= created_at)
);
CREATE INDEX messages_retention_idx ON messages(purge_after, deleted_at);
CREATE INDEX messages_conversation_idx ON messages(conversation_id, created_at, id);

CREATE TABLE report_evidence (
  id TEXT PRIMARY KEY NOT NULL,
  report_id TEXT NOT NULL REFERENCES game_reports(id) ON DELETE CASCADE,
  message_id TEXT,
  evidence_ciphertext TEXT NOT NULL,
  secured_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  accessed_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  accessed_at INTEGER,
  CHECK (expires_at > secured_at)
);
CREATE INDEX report_evidence_expiry_idx ON report_evidence(expires_at);

-- A conversation is private to its members; deleting an account removes its
-- message history rather than retaining a sender-less copy for other members.
CREATE TRIGGER delete_user_conversations_before_account
BEFORE DELETE ON app_users
BEGIN
  DELETE FROM conversations
  WHERE id IN (SELECT conversation_id FROM conversation_members WHERE user_id = OLD.id);
END;
