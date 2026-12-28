PRAGMA foreign_keys = ON;

CREATE TABLE variant_rulesets (
  variant_id TEXT NOT NULL,
  ruleset_version INTEGER NOT NULL CHECK (ruleset_version > 0),
  display_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'retired')),
  notation_profile TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(variant_id, ruleset_version)
);
INSERT INTO variant_rulesets VALUES ('standard', 1, 'Standard chess', 'active', 'san', 0);

CREATE TABLE time_control_configs (
  config_id TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  label TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('bullet', 'blitz', 'rapid', 'classical', 'custom')),
  base_ms INTEGER NOT NULL CHECK (base_ms BETWEEN 30000 AND 10800000),
  increment_ms INTEGER NOT NULL CHECK (increment_ms BETWEEN 0 AND 60000),
  rated_allowed INTEGER NOT NULL CHECK (rated_allowed IN (0, 1)),
  casual_allowed INTEGER NOT NULL CHECK (casual_allowed IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(config_id, version),
  CHECK (rated_allowed = 1 OR casual_allowed = 1)
);
CREATE INDEX time_control_active_idx ON time_control_configs(active, category);

CREATE TABLE games (
  id TEXT PRIMARY KEY NOT NULL,
  white_user_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  black_user_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  mode TEXT NOT NULL CHECK (mode IN ('human', 'bot')),
  variant_id TEXT NOT NULL DEFAULT 'standard',
  ruleset_version INTEGER NOT NULL DEFAULT 1,
  rated INTEGER NOT NULL DEFAULT 0 CHECK (rated IN (0, 1)),
  config_id TEXT,
  config_version INTEGER,
  rating_pool TEXT CHECK (rating_pool IS NULL OR rating_pool IN ('bullet', 'blitz', 'rapid', 'classical')),
  base_ms INTEGER NOT NULL CHECK (base_ms BETWEEN 30000 AND 10800000),
  increment_ms INTEGER NOT NULL CHECK (increment_ms BETWEEN 0 AND 60000),
  initial_fen TEXT NOT NULL,
  final_fen TEXT,
  pgn_text TEXT,
  room_id TEXT UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('created', 'active', 'finished', 'aborted', 'invalid')),
  result TEXT CHECK (result IS NULL OR result IN ('white_win', 'black_win', 'draw')),
  termination TEXT,
  started_at INTEGER,
  ended_at INTEGER,
  archived_at INTEGER,
  created_at INTEGER NOT NULL,
  CHECK (black_user_id IS NULL OR white_user_id IS NULL OR black_user_id <> white_user_id),
  FOREIGN KEY(variant_id, ruleset_version) REFERENCES variant_rulesets(variant_id, ruleset_version),
  FOREIGN KEY(config_id, config_version) REFERENCES time_control_configs(config_id, version),
  CHECK ((status = 'finished' AND result IS NOT NULL AND ended_at IS NOT NULL) OR status <> 'finished')
);
CREATE INDEX games_white_history_idx ON games(white_user_id, created_at DESC);
CREATE INDEX games_black_history_idx ON games(black_user_id, created_at DESC);
CREATE INDEX games_status_idx ON games(status, created_at);

CREATE TABLE game_shares (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  shared_by TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER,
  scope TEXT NOT NULL CHECK (scope = 'invited_group')
);
CREATE INDEX game_shares_game_idx ON game_shares(game_id, revoked_at);

CREATE TABLE game_events (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  event_id TEXT NOT NULL,
  actor_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  server_time INTEGER NOT NULL,
  PRIMARY KEY(game_id, sequence),
  UNIQUE(game_id, event_id)
);
CREATE INDEX game_events_type_time_idx ON game_events(event_type, server_time);

CREATE TABLE rating_pools (
  user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  pool_key TEXT NOT NULL CHECK (pool_key IN ('bullet', 'blitz', 'rapid', 'classical')),
  rating REAL NOT NULL CHECK (rating >= 0),
  deviation REAL NOT NULL CHECK (deviation >= 0),
  volatility REAL NOT NULL CHECK (volatility > 0),
  games_count INTEGER NOT NULL DEFAULT 0 CHECK (games_count >= 0),
  last_rated_at INTEGER,
  provisional INTEGER NOT NULL DEFAULT 1 CHECK (provisional IN (0, 1)),
  algorithm_version TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, pool_key)
);

CREATE TABLE rating_events (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE RESTRICT,
  user_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  pool_key TEXT NOT NULL CHECK (pool_key IN ('bullet', 'blitz', 'rapid', 'classical')),
  before_rating REAL NOT NULL,
  after_rating REAL NOT NULL,
  before_deviation REAL NOT NULL,
  after_deviation REAL NOT NULL,
  before_volatility REAL NOT NULL,
  after_volatility REAL NOT NULL,
  algorithm_version TEXT NOT NULL,
  config_version TEXT NOT NULL,
  event_kind TEXT NOT NULL CHECK (event_kind IN ('result', 'correction')),
  correction_of TEXT REFERENCES rating_events(id) ON DELETE RESTRICT,
  created_at INTEGER NOT NULL,
  UNIQUE(game_id, user_id, pool_key, event_kind)
);
CREATE INDEX rating_events_user_history_idx ON rating_events(user_id, pool_key, created_at);

CREATE TABLE game_reports (
  id TEXT PRIMARY KEY NOT NULL,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at INTEGER NOT NULL,
  resolved_by TEXT REFERENCES app_users(id) ON DELETE SET NULL,
  resolution TEXT,
  UNIQUE(game_id, reporter_id, category)
);
CREATE INDEX game_reports_queue_idx ON game_reports(status, created_at);
