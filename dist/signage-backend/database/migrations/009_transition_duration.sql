ALTER TABLE playlist_manager ADD COLUMN transition_duration INT UNSIGNED NOT NULL DEFAULT 500;
ALTER TABLE playlist_items ADD COLUMN transition_duration INT UNSIGNED NULL;
