<?php
declare(strict_types=1);

/**
 * Relational data layer.
 *
 * Same JSON contract as the frontend expects, backed by normalized tables:
 * system_config, media_library, playlist_manager, playlist_items,
 * screen_layout, screen_layout_slots, screen_layout_meta.
 *
 * Legacy signage_state JSON is only read as a fallback during migration.
 */

function relDb(): PDO
{
    static $db;
    if ($db instanceof PDO) return $db;
    $dsn = 'mysql:host=' . config('DB_HOST', 'localhost') . ';port=' . config('DB_PORT', '3306')
        . ';dbname=' . config('DB_NAME') . ';charset=utf8mb4';
    $db = new PDO($dsn, config('DB_USER'), config('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    $db->exec("SET time_zone = '+00:00'");
    return $db;
}

function relTableExists(string $table): bool
{
    static $cache = [];
    if (isset($cache[$table])) return $cache[$table];
    $stmt = relDb()->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
    $stmt->execute([$table]);
    return $cache[$table] = (int) $stmt->fetchColumn() > 0;
}

function relSettingsRow(): ?array
{
    if (!relTableExists('system_config')) return null;
    $row = relDb()->query('SELECT * FROM system_config ORDER BY id ASC LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function relYouTubeRow(): ?array
{
    if (!relTableExists('youtube_live')) return null;
    $row = relDb()->query('SELECT * FROM youtube_live ORDER BY id ASC LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function relSettingsJson(): array
{
    $row = relSettingsRow();
    $yt = relYouTubeRow();
    if (!$row && !$yt) return [];
    $row = $row ?: [];
    $yt = $yt ?: [];
    return [
        'youtube_url' => (string) ($yt['youtube_url'] ?? ''),
        'youtube_enabled' => (bool) ($yt['youtube_enabled'] ?? false),
        'qr_text' => $row['qr_text'] ?? '',
        'qr_enabled' => (bool) ($row['qr_enabled'] ?? false),
        'qr_position' => $row['qr_position'] ?? 'bottom-right',
        'qr_size' => (int) ($row['qr_size'] ?? 120),
        'slide_duration' => (int) ($row['slide_duration'] ?? 8),
        'mute' => (bool) ($row['mute'] ?? true),
        'player_rotation' => (int) ($row['player_rotation'] ?? 90),
        'youtube_active_id' => $yt['youtube_active_id'] ?? '',
        'youtube_playlists' => $yt['youtube_playlists'] ?? '',
        'youtube_loop' => (bool) ($yt['youtube_loop'] ?? true),
        'youtube_paused' => (bool) ($yt['youtube_paused'] ?? false),
    ];
}

function relMediaRecord(array $row): array
{
    return [
        'id' => $row['public_id'],
        'name' => $row['name'],
        'type' => $row['kind'],
        'url' => mediaUrl($row['filename']),
        'available' => mediaFileAvailable($row['filename']),
        'size' => (int) $row['size_bytes'],
        'position' => (int) $row['position'],
        'active' => true,
        'created_at' => gmdate(DATE_ATOM, strtotime($row['created_at'])),
    ];
}

function relMediaList(): array
{
    if (!relTableExists('media_library')) return [];
    $rows = relDb()->query('SELECT * FROM media_library ORDER BY position, created_at, id')->fetchAll(PDO::FETCH_ASSOC);
    return array_map('relMediaRecord', $rows);
}

function relMediaByPublicId(string $publicId): ?array
{
    if (!relTableExists('media_library')) return null;
    $stmt = relDb()->prepare('SELECT * FROM media_library WHERE public_id = ?');
    $stmt->execute([$publicId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function relPlaylistItem(array $row): array
{
    $item = [
        'id' => $row['public_id'],
        'type' => $row['type'],
        'url' => $row['url'],
        'name' => $row['name'],
        'size' => (int) $row['size_bytes'],
        'position' => (int) $row['position'],
        'active' => (bool) $row['active'],
        'created_at' => gmdate(DATE_ATOM, strtotime($row['created_at'])),
    ];
    if ($row['slide_duration'] !== null) $item['slide_duration'] = (int) $row['slide_duration'];
    if ($row['scale_mode'] !== null) $item['scale_mode'] = $row['scale_mode'];
    if ($row['brightness'] !== null) $item['brightness'] = (int) $row['brightness'];
    if ($row['contrast'] !== null) $item['contrast'] = (int) $row['contrast'];
    if ($row['grayscale'] !== null) $item['grayscale'] = (int) $row['grayscale'];
    if ($row['blur'] !== null) $item['blur'] = (int) $row['blur'];
    if ($row['rotation'] !== null) $item['rotation'] = (int) $row['rotation'];
    if ($row['overlay_text'] !== null) $item['overlay_text'] = $row['overlay_text'];
    if ($row['overlay_text_color'] !== null) $item['overlay_text_color'] = $row['overlay_text_color'];
    if ($row['overlay_text_position'] !== null) $item['overlay_text_position'] = $row['overlay_text_position'];
    if (($row['transition_style'] ?? null) !== null) $item['transition_style'] = $row['transition_style'];
    if (($row['transition_duration'] ?? null) !== null) $item['transition_duration'] = (int) $row['transition_duration'];
    return $item;
}

function relPlaylistsJson(): array
{
    if (!relTableExists('playlist_manager')) return [];
    $pdo = relDb();
    $playlists = $pdo->query('SELECT * FROM playlist_manager ORDER BY position, id')->fetchAll(PDO::FETCH_ASSOC);
    if (!$playlists) return [];

    $itemStmt = $pdo->prepare('SELECT * FROM playlist_items WHERE playlist_id = ? ORDER BY position, id');
    $out = [];
    foreach ($playlists as $playlist) {
        $itemStmt->execute([(int) $playlist['id']]);
        $items = array_map('relPlaylistItem', $itemStmt->fetchAll(PDO::FETCH_ASSOC));
        $entry = [
            'id' => $playlist['public_id'],
            'name' => $playlist['name'],
            'active' => (bool) $playlist['active'],
            'is_online' => (bool) $playlist['is_online'],
            'schedule_enabled' => (bool) $playlist['schedule_enabled'],
            'items' => $items,
            'created_at' => gmdate(DATE_ATOM, strtotime($playlist['created_at'])),
            'transition_style' => $playlist['transition_style'],
            'transition_duration' => isset($playlist['transition_duration']) ? (int) $playlist['transition_duration'] : 500,
        ];
        if ($playlist['schedule_start_date'] !== null) $entry['schedule_start_date'] = $playlist['schedule_start_date'];
        if ($playlist['schedule_end_date'] !== null) $entry['schedule_end_date'] = $playlist['schedule_end_date'];
        if ($playlist['schedule_start_time'] !== null) $entry['schedule_start_time'] = substr((string) $playlist['schedule_start_time'], 0, 5);
        if ($playlist['schedule_end_time'] !== null) $entry['schedule_end_time'] = substr((string) $playlist['schedule_end_time'], 0, 5);
        $out[] = $entry;
    }
    return $out;
}

function relWindowSource(array $row, string $prefix): ?array
{
    $kind = $row[$prefix . '_window_kind'] ?? null;
    if ($kind === null) return null;
    if ($kind === 'youtube') {
        return ['kind' => 'youtube', 'playlistId' => $row[$prefix . '_window_ref'] ?? ''];
    }
    $shop = null;
    if (($row[$prefix . '_shop_kind'] ?? null) !== null && ($row[$prefix . '_shop_id'] ?? null) !== null) {
        $shop = ['kind' => $row[$prefix . '_shop_kind'], 'id' => $row[$prefix . '_shop_id']];
    }
    return ['kind' => 'shop', 'shop' => $shop];
}

function relLayoutEntry(array $row): array
{
    $entry = [
        'mode' => $row['mode'],
        'shop' => null,
        'stream' => null,
        'audio' => $row['audio'],
    ];
    if ($row['shop_kind'] !== null && $row['shop_public_id'] !== null) {
        $entry['shop'] = ['kind' => $row['shop_kind'], 'id' => $row['shop_public_id']];
    }
    if ($row['stream_type'] !== null && $row['stream_value'] !== null) {
        $entry['stream'] = ['type' => $row['stream_type'], 'value' => $row['stream_value']];
    }
    if ($row['split_position'] !== null) $entry['splitPosition'] = $row['split_position'];
    if (!empty($row['top_paused'])) $entry['topPaused'] = true;
    if (!empty($row['bottom_paused'])) $entry['bottomPaused'] = true;
    $top = relWindowSource($row, 'top');
    if ($top !== null) $entry['topWindow'] = $top;
    $bottom = relWindowSource($row, 'bottom');
    if ($bottom !== null) $entry['bottomWindow'] = $bottom;
    return $entry;
}

function relLayoutConfig(): array
{
    $config = ['defaultLayout' => null, 'override' => null, 'slots' => [], 'fallback' => null];
    if (!relTableExists('screen_layout')) return $config;

    $pdo = relDb();
    foreach ($pdo->query('SELECT * FROM screen_layout')->fetchAll(PDO::FETCH_ASSOC) as $row) {
        if ($row['kind'] === 'default') $config['defaultLayout'] = relLayoutEntry($row);
        if ($row['kind'] === 'override') $config['override'] = relLayoutEntry($row);
    }

    if (relTableExists('screen_layout_slots')) {
        $slots = $pdo->query('SELECT * FROM screen_layout_slots ORDER BY start_at, id')->fetchAll(PDO::FETCH_ASSOC);
        foreach ($slots as $slot) {
            $config['slots'][] = [
                'id' => $slot['public_id'],
                'start' => (int) $slot['start_at'],
                'end' => (int) $slot['end_at'],
                'layout' => relLayoutEntry($slot),
            ];
        }
    }

    if (relTableExists('screen_layout_meta')) {
        $meta = $pdo->query('SELECT * FROM screen_layout_meta ORDER BY id ASC LIMIT 1')->fetch(PDO::FETCH_ASSOC);
        $config['playerVolume'] = isset($meta['player_volume']) ? (int) $meta['player_volume'] : null;
        $navigation = isset($meta['player_navigation']) ? json_decode($meta['player_navigation'], true) : null;
        if (($navigation['expiresAt'] ?? 0) > time()) $config['playerNavigation'] = $navigation;
        $appLaunch = isset($meta['player_app_launch']) ? json_decode($meta['player_app_launch'], true) : null;
        if (($appLaunch['expiresAt'] ?? 0) > time()) $config['playerAppLaunch'] = $appLaunch;
        $apkRelease = isset($meta['player_apk_release']) ? json_decode($meta['player_apk_release'], true) : null;
        if (is_array($apkRelease) && !empty($apkRelease['path']) && !empty($apkRelease['versionCode'])) {
            $config['playerApkRelease'] = $apkRelease;
        }
        if ($meta && $meta['fallback_path'] !== null) {
            $config['fallback'] = ['path' => $meta['fallback_path'], 'sha256' => $meta['fallback_sha256']];
        }
    }
    return $config;
}

function relLayoutRevision(): int
{
    if (!relTableExists('screen_layout_meta')) return 0;
    $row = relDb()->query('SELECT revision FROM screen_layout_meta ORDER BY id ASC LIMIT 1')->fetch(PDO::FETCH_ASSOC);
    return $row ? (int) $row['revision'] : 0;
}

function relNavigatePlayer(string $region, string $direction, int $expectedRevision): array
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $meta = $pdo->query('SELECT id, revision FROM screen_layout_meta ORDER BY id ASC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
        if (!$meta || (int) $meta['revision'] !== $expectedRevision) {
            $pdo->rollBack();
            fail(409, 'The TV layout changed. Try again.');
        }
        $row = $pdo->query('SELECT report FROM screen_playback WHERE id = 1
            AND updated_at > UTC_TIMESTAMP() - INTERVAL 35 SECOND')->fetch(PDO::FETCH_ASSOC);
        $report = $row ? json_decode($row['report'], true, 512, JSON_THROW_ON_ERROR) : null;
        $track = null;
        if (($report['revision'] ?? null) === $expectedRevision) {
            foreach ($report['tracks'] as $sample) {
                if ($sample['region'] === $region) $track = $sample;
            }
        }
        $target = $track[$direction] ?? null;
        $from = $track['trackId'] ?? null;
        if (!validId($from) || !validId($target) || $from === $target) {
            $pdo->rollBack();
            fail(409, 'That track is unavailable. Wait for the TV to report its playlist.');
        }
        $command = [
            'id' => $expectedRevision + 1, 'region' => $region,
            'from' => $from, 'target' => $target, 'expiresAt' => time() + 18,
        ];
        $pdo->prepare('UPDATE screen_layout_meta SET revision = revision + 1, player_navigation = ? WHERE id = ?')
            ->execute([json_encode($command, JSON_THROW_ON_ERROR), (int) $meta['id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    return relLayoutRow();
}

function relLaunchPlayerApp(string $packageName, string $appName = ''): array
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $status = $pdo->query('SELECT report FROM screen_playback WHERE id = 1
            AND updated_at > UTC_TIMESTAMP() - INTERVAL 35 SECOND')->fetchColumn();
        $player = $status === false ? [] : json_decode($status, true, 512, JSON_THROW_ON_ERROR);
        if (($player['source'] ?? null) !== 'android') $player = [];
        if (($player['launcherReady'] ?? false) !== true) {
            $pdo->rollBack();
            fail(409, 'Open Chay Signage TV on the television before launching an app.');
        }
        if (isset($player['installedApps']) && !in_array($packageName, $player['installedApps'], true)) {
            $pdo->rollBack();
            fail(409, 'This app is not installed on the television.');
        }
        $meta = $pdo->query('SELECT id, revision FROM screen_layout_meta ORDER BY id ASC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
        if (!$meta) {
            $pdo->prepare('INSERT INTO screen_layout_meta (revision) VALUES (0)')->execute();
            $meta = $pdo->query('SELECT id, revision FROM screen_layout_meta ORDER BY id ASC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
        }
        $nextRevision = ((int) $meta['revision']) + 1;
        $command = [
            'id' => $nextRevision,
            'packageName' => $packageName,
            'appName' => $appName,
            'expiresAt' => time() + 20,
        ];
        $pdo->prepare('UPDATE screen_layout_meta SET revision = revision + 1, player_app_launch = ? WHERE id = ?')
            ->execute([json_encode($command, JSON_THROW_ON_ERROR), (int) $meta['id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    return relLayoutRow();
}

function relSavePlayerApkRelease(array $release): array
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $meta = $pdo->query('SELECT id FROM screen_layout_meta ORDER BY id ASC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
        if (!$meta) {
            $pdo->prepare('INSERT INTO screen_layout_meta (revision) VALUES (0)')->execute();
            $meta = $pdo->query('SELECT id FROM screen_layout_meta ORDER BY id ASC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
        }
        $pdo->prepare('UPDATE screen_layout_meta SET revision = revision + 1, player_apk_release = ? WHERE id = ?')
            ->execute([json_encode($release, JSON_THROW_ON_ERROR), (int) $meta['id']]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
    return relLayoutRow();
}

function relLayoutRow(): array
{
    return [
        'config' => relLayoutConfig(),
        'revision' => relLayoutRevision(),
        'updated_at' => gmdate(DATE_ATOM, time()),
    ];
}

function relSaveSettings(array $patch): array
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $row = relSettingsRow();
        if (!$row) {
            $pdo->prepare('INSERT INTO system_config (qr_text) VALUES (?)')->execute([null]);
            $row = relSettingsRow();
        }
        $yt = relYouTubeRow();
        if (!$yt) {
            $pdo->prepare('INSERT INTO youtube_live (youtube_url) VALUES (?)')->execute(['']);
            $yt = relYouTubeRow();
        }
        $current = relSettingsJson();
        $merged = array_replace($current, $patch);

        $pdo->prepare('UPDATE system_config SET
            qr_text = ?, qr_enabled = ?, qr_position = ?,
            qr_size = ?, slide_duration = ?, mute = ?, player_rotation = ?
            WHERE id = ?')
            ->execute([
                $merged['qr_text'] ?? null,
                !empty($merged['qr_enabled']) ? 1 : 0,
                in_array($merged['qr_position'] ?? '', ['top-left', 'top-right', 'bottom-left', 'bottom-right'], true) ? $merged['qr_position'] : 'bottom-right',
                (int) ($merged['qr_size'] ?? 120),
                (int) ($merged['slide_duration'] ?? 8),
                !empty($merged['mute']) ? 1 : 0,
                in_array((int) ($merged['player_rotation'] ?? 90), [0, 90, 270], true) ? (int) $merged['player_rotation'] : 90,
                (int) $row['id'],
            ]);

        $pdo->prepare('UPDATE youtube_live SET
            youtube_url = ?, youtube_enabled = ?, youtube_active_id = ?, youtube_playlists = ?, youtube_loop = ?, youtube_paused = ?
            WHERE id = ?')
            ->execute([
                (string) ($merged['youtube_url'] ?? ''),
                !empty($merged['youtube_enabled']) ? 1 : 0,
                $merged['youtube_active_id'] ?? null,
                $merged['youtube_playlists'] ?? null,
                ($merged['youtube_loop'] ?? true) ? 1 : 0,
                !empty($merged['youtube_paused']) ? 1 : 0,
                (int) $yt['id'],
            ]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return relSettingsJson();
}

function relSavePlaylists(array $playlists): array
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $pdo->exec('DELETE FROM playlist_items');
        $pdo->exec('DELETE FROM playlist_manager');

        $playlistStmt = $pdo->prepare('INSERT INTO playlist_manager
            (public_id, name, active, is_online, schedule_enabled, schedule_start_date, schedule_end_date, schedule_start_time, schedule_end_time, transition_style, transition_duration, position)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $itemStmt = $pdo->prepare('INSERT INTO playlist_items
            (playlist_id, media_id, public_id, type, url, name, size_bytes, position, active, slide_duration, scale_mode, brightness, contrast, grayscale, blur, rotation, overlay_text, overlay_text_color, overlay_text_position, transition_style, transition_duration)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $transitions = [
            'fade-scale', 'fade', 'slide-left', 'slide-right', 'slide-up', 'slide-down',
            'zoom', 'zoom-out', 'ken-burns', 'rotate', 'flip-x', 'flip-y',
            'blur-fade', 'wipe-left', 'wipe-right', 'wipe-up', 'wipe-down',
            'bounce-in', 'swing-in', 'curtain', 'none',
        ];
        $pos = 0;
        foreach ($playlists as $playlist) {
            $playlistStmt->execute([
                (string) ($playlist['id'] ?? ''),
                (string) ($playlist['name'] ?? 'Playlist'),
                !empty($playlist['active']) ? 1 : 0,
                !empty($playlist['is_online']) ? 1 : 0,
                !empty($playlist['schedule_enabled']) ? 1 : 0,
                $playlist['schedule_start_date'] ?? null,
                $playlist['schedule_end_date'] ?? null,
                $playlist['schedule_start_time'] ?? null,
                $playlist['schedule_end_time'] ?? null,
                in_array($playlist['transition_style'] ?? '', $transitions, true) ? $playlist['transition_style'] : 'fade-scale',
                isset($playlist['transition_duration']) ? max(200, min(5000, (int) $playlist['transition_duration'])) : 500,
                $pos++,
            ]);
            $playlistId = (int) $pdo->lastInsertId();
            $itemPos = 0;
            foreach (($playlist['items'] ?? []) as $item) {
                $publicId = (string) ($item['id'] ?? '');
                $media = $publicId !== '' ? relMediaByPublicId($publicId) : null;
                $itemStmt->execute([
                    $playlistId,
                    $media ? (int) $media['id'] : null,
                    $publicId,
                    in_array($item['type'] ?? 'image', ['image', 'video', 'menu'], true) ? $item['type'] : 'image',
                    (string) ($item['url'] ?? ''),
                    (string) ($item['name'] ?? ''),
                    (int) ($item['size'] ?? 0),
                    (int) ($item['position'] ?? $itemPos++),
                    ($item['active'] ?? true) ? 1 : 0,
                    isset($item['slide_duration']) ? (int) $item['slide_duration'] : null,
                    $item['scale_mode'] ?? null,
                    isset($item['brightness']) ? (int) $item['brightness'] : null,
                    isset($item['contrast']) ? (int) $item['contrast'] : null,
                    isset($item['grayscale']) ? (int) $item['grayscale'] : null,
                    isset($item['blur']) ? (int) $item['blur'] : null,
                    isset($item['rotation']) ? (int) $item['rotation'] : null,
                    $item['overlay_text'] ?? null,
                    $item['overlay_text_color'] ?? null,
                    $item['overlay_text_position'] ?? null,
                    in_array($item['transition_style'] ?? '', $transitions, true) ? $item['transition_style'] : null,
                    isset($item['transition_duration']) ? max(200, min(5000, (int) $item['transition_duration'])) : null,
                ]);
            }
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return relPlaylistsJson();
}

function relSaveLayout(array $layout, int $expectedRevision): array
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $meta = $pdo->query('SELECT * FROM screen_layout_meta ORDER BY id ASC LIMIT 1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
        if (!$meta) {
            $pdo->prepare('INSERT INTO screen_layout_meta (revision) VALUES (0)')->execute();
            $meta = $pdo->query('SELECT * FROM screen_layout_meta ORDER BY id ASC LIMIT 1')->fetch(PDO::FETCH_ASSOC);
        }
        if ((int) $meta['revision'] !== $expectedRevision) {
            $pdo->rollBack();
            fail(409, 'The layout changed elsewhere. Refresh and try again.');
        }

        $pdo->exec('DELETE FROM screen_layout');
        $pdo->exec('DELETE FROM screen_layout_slots');

        $windowCols = static function (?array $window): array {
            if (!$window) return [null, null, null, null];
            if (($window['kind'] ?? null) === 'youtube') {
                return ['youtube', $window['playlistId'] ?? null, null, null];
            }
            $shop = $window['shop'] ?? null;
            return ['shop', null, $shop['kind'] ?? null, $shop['id'] ?? null];
        };

        $layoutStmt = $pdo->prepare('INSERT INTO screen_layout (kind, mode, shop_kind, shop_public_id, stream_type, stream_value, audio, split_position, top_window_kind, top_window_ref, top_shop_kind, top_shop_id, bottom_window_kind, bottom_window_ref, bottom_shop_kind, bottom_shop_id, top_paused, bottom_paused)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $insertLayout = function (string $kind, ?array $entry) use ($layoutStmt, $windowCols) {
            if (!$entry) return;
            $top = $windowCols($entry['topWindow'] ?? null);
            $bottom = $windowCols($entry['bottomWindow'] ?? null);
            $layoutStmt->execute([
                $kind,
                $entry['mode'] ?? 'shop',
                $entry['shop']['kind'] ?? null,
                $entry['shop']['id'] ?? null,
                $entry['stream']['type'] ?? null,
                $entry['stream']['value'] ?? null,
                $entry['audio'] ?? 'shop',
                $entry['splitPosition'] ?? null,
                ...$top,
                ...$bottom,
                !empty($entry['topPaused']) ? 1 : 0,
                !empty($entry['bottomPaused']) ? 1 : 0,
            ]);
        };
        $insertLayout('default', $layout['defaultLayout'] ?? null);
        $insertLayout('override', $layout['override'] ?? null);

        $slotStmt = $pdo->prepare('INSERT INTO screen_layout_slots
            (public_id, start_at, end_at, mode, shop_kind, shop_public_id, stream_type, stream_value, audio, split_position, position, top_window_kind, top_window_ref, top_shop_kind, top_shop_id, bottom_window_kind, bottom_window_ref, bottom_shop_kind, bottom_shop_id, top_paused, bottom_paused)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $slotPos = 0;
        foreach (($layout['slots'] ?? []) as $slot) {
            $entry = $slot['layout'] ?? [];
            $top = $windowCols($entry['topWindow'] ?? null);
            $bottom = $windowCols($entry['bottomWindow'] ?? null);
            $slotStmt->execute([
                (string) ($slot['id'] ?? ''),
                (int) ($slot['start'] ?? 0),
                (int) ($slot['end'] ?? 0),
                $entry['mode'] ?? 'shop',
                $entry['shop']['kind'] ?? null,
                $entry['shop']['id'] ?? null,
                $entry['stream']['type'] ?? null,
                $entry['stream']['value'] ?? null,
                $entry['audio'] ?? 'shop',
                $entry['splitPosition'] ?? null,
                $slotPos++,
                ...$top,
                ...$bottom,
                !empty($entry['topPaused']) ? 1 : 0,
                !empty($entry['bottomPaused']) ? 1 : 0,
            ]);
        }

        $fallback = $layout['fallback'] ?? null;
        $pdo->prepare('UPDATE screen_layout_meta SET revision = revision + 1, fallback_path = ?, fallback_sha256 = ?, player_volume = ? WHERE id = ?')
            ->execute([
                $fallback['path'] ?? null,
                $fallback['sha256'] ?? null,
                array_key_exists('playerVolume', $layout) ? $layout['playerVolume'] : $meta['player_volume'],
                (int) $meta['id'],
            ]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
    return relLayoutRow();
}

function relDeleteMedia(string $publicId): void
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM playlist_items WHERE public_id = ?')->execute([$publicId]);
        $pdo->prepare('DELETE FROM media_library WHERE public_id = ?')->execute([$publicId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function relDeletePlaylist(string $publicId): void
{
    $pdo = relDb();
    $pdo->beginTransaction();
    try {
        $pdo->prepare('DELETE FROM playlist_manager WHERE public_id = ?')->execute([$publicId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

function relLayoutReferences(string $kind, string $publicId): bool
{
    $config = relLayoutConfig();
    $layouts = array_merge([$config['defaultLayout'], $config['override']], array_column($config['slots'], 'layout'));
    foreach ($layouts as $entry) {
        foreach ([$entry['shop'] ?? null, $entry['topWindow']['shop'] ?? null, $entry['bottomWindow']['shop'] ?? null] as $source) {
            if (($source['kind'] ?? null) === $kind && ($source['id'] ?? null) === $publicId) return true;
        }
    }
    return false;
}

function relUpsertMedia(array $data): array
{
    $pdo = relDb();
    $stmt = $pdo->prepare('INSERT INTO media_library (public_id, filename, name, kind, size_bytes, position)
        VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE name = VALUES(name), kind = VALUES(kind), size_bytes = VALUES(size_bytes)');
    $stmt->execute([
        $data['public_id'],
        $data['filename'],
        $data['name'],
        $data['kind'],
        $data['size_bytes'],
        $data['position'] ?? 0,
    ]);
    $row = relMediaByPublicId($data['public_id']);
    return relMediaRecord($row);
}
