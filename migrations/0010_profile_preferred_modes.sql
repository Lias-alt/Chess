ALTER TABLE profiles ADD COLUMN preferred_modes_json TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(preferred_modes_json) AND json_type(preferred_modes_json) = 'array');
