ALTER TABLE playlist_items MODIFY COLUMN type ENUM('image','video','menu') NOT NULL DEFAULT 'image';
