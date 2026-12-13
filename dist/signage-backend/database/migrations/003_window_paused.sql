-- 003: per-window paused state, synced from admin to TV screen.

ALTER TABLE screen_layout ADD COLUMN top_paused TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE screen_layout ADD COLUMN bottom_paused TINYINT(1) NOT NULL DEFAULT 0;

ALTER TABLE screen_layout_slots ADD COLUMN top_paused TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE screen_layout_slots ADD COLUMN bottom_paused TINYINT(1) NOT NULL DEFAULT 0;
