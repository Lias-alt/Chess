PRAGMA foreign_keys = ON;

DROP TABLE invite_reservations;

CREATE TRIGGER invites_require_email_binding_insert
BEFORE INSERT ON invites
WHEN NEW.intended_email_hash IS NULL OR length(NEW.intended_email_hash) <> 64 OR NEW.max_uses <> 1
BEGIN
  SELECT RAISE(ABORT, 'invites must be single-use and bound to an email');
END;

CREATE TRIGGER invites_require_email_binding_update
BEFORE UPDATE OF intended_email_hash, max_uses ON invites
WHEN NEW.intended_email_hash IS NULL OR length(NEW.intended_email_hash) <> 64 OR NEW.max_uses <> 1
BEGIN
  SELECT RAISE(ABORT, 'invites must be single-use and bound to an email');
END;
