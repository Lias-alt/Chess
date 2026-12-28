ALTER TABLE games ADD COLUMN room_sequence INTEGER NOT NULL DEFAULT -1 CHECK (room_sequence >= -1);
