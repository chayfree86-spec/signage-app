-- 002: per-window sources for split layouts.
-- Each window can be a YouTube playlist or a shop playlist/asset.

ALTER TABLE screen_layout ADD COLUMN top_window_kind ENUM('youtube','shop') NULL;
ALTER TABLE screen_layout ADD COLUMN top_window_ref VARCHAR(160) NULL;
ALTER TABLE screen_layout ADD COLUMN top_shop_kind ENUM('asset','playlist') NULL;
ALTER TABLE screen_layout ADD COLUMN top_shop_id VARCHAR(160) NULL;
ALTER TABLE screen_layout ADD COLUMN bottom_window_kind ENUM('youtube','shop') NULL;
ALTER TABLE screen_layout ADD COLUMN bottom_window_ref VARCHAR(160) NULL;
ALTER TABLE screen_layout ADD COLUMN bottom_shop_kind ENUM('asset','playlist') NULL;
ALTER TABLE screen_layout ADD COLUMN bottom_shop_id VARCHAR(160) NULL;

ALTER TABLE screen_layout_slots ADD COLUMN top_window_kind ENUM('youtube','shop') NULL;
ALTER TABLE screen_layout_slots ADD COLUMN top_window_ref VARCHAR(160) NULL;
ALTER TABLE screen_layout_slots ADD COLUMN top_shop_kind ENUM('asset','playlist') NULL;
ALTER TABLE screen_layout_slots ADD COLUMN top_shop_id VARCHAR(160) NULL;
ALTER TABLE screen_layout_slots ADD COLUMN bottom_window_kind ENUM('youtube','shop') NULL;
ALTER TABLE screen_layout_slots ADD COLUMN bottom_window_ref VARCHAR(160) NULL;
ALTER TABLE screen_layout_slots ADD COLUMN bottom_shop_kind ENUM('asset','playlist') NULL;
ALTER TABLE screen_layout_slots ADD COLUMN bottom_shop_id VARCHAR(160) NULL;
