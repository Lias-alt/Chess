PRAGMA foreign_keys = ON;

-- A short-lived reservation prevents concurrent use. The invite's `uses`
-- counter changes only after Better Auth has created the account successfully.
CREATE TABLE invite_reservations (
  invite_id TEXT PRIMARY KEY NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
  claim_id TEXT NOT NULL UNIQUE,
  email_hash TEXT NOT NULL UNIQUE,
  uses_at_claim INTEGER NOT NULL CHECK (uses_at_claim >= 0),
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK (expires_at > created_at)
);
CREATE INDEX invite_reservations_expiry_idx ON invite_reservations(expires_at);
