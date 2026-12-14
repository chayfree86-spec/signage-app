-- Signage relational schema (menu-named tables, autoincrement ids).
-- Run migrations instead for upgrades: php backend/database/migrate.php

CREATE TABLE IF NOT EXISTS system_config (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    qr_text TEXT NULL,
    qr_enabled TINYINT(1) NOT NULL DEFAULT 0,
    qr_position ENUM('top-left','top-right','bottom-left','bottom-right') NOT NULL DEFAULT 'bottom-right',
    qr_size INT UNSIGNED NOT NULL DEFAULT 120,
    slide_duration INT UNSIGNED NOT NULL DEFAULT 8,
    mute TINYINT(1) NOT NULL DEFAULT 1,
    player_rotation SMALLINT UNSIGNED NOT NULL DEFAULT 90,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS youtube_live (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    youtube_url VARCHAR(2048) NOT NULL DEFAULT '',
    youtube_enabled TINYINT(1) NOT NULL DEFAULT 0,
    youtube_active_id VARCHAR(160) NULL,
    youtube_playlists TEXT NULL,
    youtube_loop TINYINT(1) NOT NULL DEFAULT 1,
    youtube_paused TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS media_library (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id VARCHAR(160) NOT NULL,
    filename VARCHAR(80) NOT NULL,
    name VARCHAR(255) NOT NULL,
    kind ENUM('image','video') NOT NULL,
    size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
    position INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_media_public_id (public_id),
    UNIQUE KEY uq_media_filename (filename),
    KEY idx_media_position (position, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS playlist_manager (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id VARCHAR(160) NOT NULL,
    name VARCHAR(255) NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    is_online TINYINT(1) NOT NULL DEFAULT 0,
    schedule_enabled TINYINT(1) NOT NULL DEFAULT 0,
    schedule_start_date DATE NULL,
    schedule_end_date DATE NULL,
    schedule_start_time TIME NULL,
    schedule_end_time TIME NULL,
    transition_style VARCHAR(40) NOT NULL DEFAULT 'fade-scale',
    transition_duration INT UNSIGNED NOT NULL DEFAULT 500,
    position INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_playlist_public_id (public_id),
    KEY idx_playlist_position (position)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS playlist_items (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    playlist_id INT UNSIGNED NOT NULL,
    media_id INT UNSIGNED NULL,
    public_id VARCHAR(160) NOT NULL,
    type ENUM('image','video','menu') NOT NULL DEFAULT 'image',
    url VARCHAR(2048) NOT NULL DEFAULT '',
    name VARCHAR(255) NOT NULL DEFAULT '',
    size_bytes BIGINT UNSIGNED NOT NULL DEFAULT 0,
    position INT NOT NULL DEFAULT 0,
    active TINYINT(1) NOT NULL DEFAULT 1,
    slide_duration INT UNSIGNED NULL,
    scale_mode ENUM('cover','contain','stretch') NULL,
    brightness INT NULL,
    contrast INT NULL,
    grayscale INT NULL,
    blur INT NULL,
    rotation INT NULL,
    overlay_text VARCHAR(500) NULL,
    overlay_text_color VARCHAR(32) NULL,
    overlay_text_position ENUM('top','middle','bottom') NULL,
    transition_style VARCHAR(40) NULL,
    transition_duration INT UNSIGNED NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_item_playlist (playlist_id, position),
    KEY idx_item_media (media_id),
    CONSTRAINT fk_item_playlist FOREIGN KEY (playlist_id) REFERENCES playlist_manager (id) ON DELETE CASCADE,
    CONSTRAINT fk_item_media FOREIGN KEY (media_id) REFERENCES media_library (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS screen_layout (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    kind ENUM('default','override') NOT NULL,
    mode ENUM('shop','live','split') NOT NULL DEFAULT 'shop',
    shop_kind ENUM('asset','playlist') NULL,
    shop_public_id VARCHAR(160) NULL,
    stream_type ENUM('youtube','hls') NULL,
    stream_value VARCHAR(2048) NULL,
    audio ENUM('shop','stream','muted') NOT NULL DEFAULT 'shop',
    split_position ENUM('stream-top','shop-top') NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_layout_kind (kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS screen_layout_slots (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id VARCHAR(160) NOT NULL,
    start_at BIGINT UNSIGNED NOT NULL,
    end_at BIGINT UNSIGNED NOT NULL,
    mode ENUM('shop','live','split') NOT NULL DEFAULT 'shop',
    shop_kind ENUM('asset','playlist') NULL,
    shop_public_id VARCHAR(160) NULL,
    stream_type ENUM('youtube','hls') NULL,
    stream_value VARCHAR(2048) NULL,
    audio ENUM('shop','stream','muted') NOT NULL DEFAULT 'shop',
    split_position ENUM('stream-top','shop-top') NULL,
    position INT NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_slot_public_id (public_id),
    KEY idx_slot_range (start_at, end_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS screen_layout_meta (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    revision INT UNSIGNED NOT NULL DEFAULT 0,
    fallback_path VARCHAR(80) NULL,
    fallback_sha256 CHAR(64) NULL,
    player_app_launch JSON NULL,
    player_apk_release JSON NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS login_rate (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    client_hash CHAR(64) NOT NULL,
    window_start BIGINT UNSIGNED NOT NULL,
    attempts INT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uq_login_client_window (client_hash, window_start)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS screen_playback (
    id TINYINT UNSIGNED PRIMARY KEY,
    report JSON NOT NULL,
    updated_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
