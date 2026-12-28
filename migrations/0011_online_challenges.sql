PRAGMA foreign_keys = ON;

CREATE TABLE online_challenges (
  id TEXT PRIMARY KEY NOT NULL,
  challenger_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  opponent_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('bullet', 'blitz', 'rapid', 'classical', 'custom')),
  base_ms INTEGER NOT NULL CHECK (base_ms BETWEEN 30000 AND 10800000),
  increment_ms INTEGER NOT NULL CHECK (increment_ms BETWEEN 0 AND 60000),
  requested_color TEXT NOT NULL CHECK (requested_color IN ('w', 'b', 'random')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  game_id TEXT REFERENCES games(id) ON DELETE SET NULL,
  rematch_of_game_id TEXT REFERENCES games(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  responded_at INTEGER,
  CHECK (challenger_id <> opponent_id),
  CHECK (expires_at > created_at)
);
CREATE INDEX online_challenges_opponent_idx ON online_challenges(opponent_id, status, expires_at);
CREATE INDEX online_challenges_challenger_idx ON online_challenges(challenger_id, status, expires_at);
CREATE INDEX online_challenges_game_idx ON online_challenges(game_id);
