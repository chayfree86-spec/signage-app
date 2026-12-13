<?php
declare(strict_types=1);

/**
 * Auto-migration runner.
 *
 * Usage:
 *   php backend/database/migrate.php
 *
 * - Creates migrations table if missing.
 * - Runs pending .sql files from database/migrations in filename order.
 * - Each file runs in its own transaction where possible (DDL auto-commits in MySQL).
 * - Records applied migrations so re-runs are no-ops.
 * - After schema migrations, imports legacy JSON state (signage_state) into
 *   relational tables when they are empty. Safe to re-run.
 */

$configPath = getenv('SIGNAGE_ENV_FILE') ?: dirname(__DIR__) . '/.env';
$fileConfig = is_readable($configPath) ? parse_ini_file($configPath, false, INI_SCANNER_RAW) : [];

function migConfig(string $name, string $default = ''): string
{
    global $fileConfig;
    $env = getenv($name);
    return $env !== false ? $env : (string) ($fileConfig[$name] ?? $default);
}

function migDb(): PDO
{
    $dsn = 'mysql:host=' . migConfig('DB_HOST', 'localhost') . ';port=' . migConfig('DB_PORT', '3306')
        . ';dbname=' . migConfig('DB_NAME') . ';charset=utf8mb4';
    return new PDO($dsn, migConfig('DB_USER'), migConfig('DB_PASSWORD'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function migTableExists(PDO $pdo, string $table): bool
{
    $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?');
    $stmt->execute([$table]);
    return (int) $stmt->fetchColumn() > 0;
}

function migRunSqlFile(PDO $pdo, string $path): void
{
    $sql = file_get_contents($path);
    if ($sql === false) throw new RuntimeException("Cannot read {$path}");
    // Strip comment lines, split on semicolons at end of line.
    $lines = [];
    foreach (explode("\n", $sql) as $line) {
        $trimmed = ltrim($line);
        if (str_starts_with($trimmed, '--')) continue;
        $lines[] = $line;
    }
    $body = implode("\n", $lines);
    $statements = array_filter(array_map('trim', explode(';', $body)), fn($s) => $s !== '');
    foreach ($statements as $statement) {
        $pdo->exec($statement);
    }
}

function migImportLegacy(PDO $pdo): void
{
    if (!migTableExists($pdo, 'signage_state')) {
        echo "No legacy signage_state table, skipping JSON import.\n";
        return;
    }

    $hasSettings = (int) $pdo->query('SELECT COUNT(*) FROM system_config')->fetchColumn() > 0;
    $hasPlaylists = (int) $pdo->query('SELECT COUNT(*) FROM playlist_manager')->fetchColumn() > 0;
    $hasMedia = (int) $pdo->query('SELECT COUNT(*) FROM media_library')->fetchColumn() > 0;
    $hasLayoutMeta = (int) $pdo->query('SELECT COUNT(*) FROM screen_layout_meta')->fetchColumn() > 0;

    if ($hasSettings && $hasPlaylists && $hasMedia && $hasLayoutMeta) {
        echo "Relational tables already populated, skipping JSON import.\n";
        return;
    }

    $row = $pdo->query('SELECT settings, playlists, layout, layout_revision FROM signage_state WHERE id = 1')->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        echo "Legacy state row missing, skipping JSON import.\n";
        return;
    }

    $settings = json_decode((string) $row['settings'], true) ?: [];
    $playlists = json_decode((string) $row['playlists'], true) ?: [];
    $layout = json_decode((string) $row['layout'], true) ?: [];
    $revision = (int) ($row['layout_revision'] ?? 0);

    $pdo->beginTransaction();
    try {
        if (!$hasSettings) {
            $pdo->prepare('INSERT INTO system_config
                (qr_text, qr_enabled, qr_position, qr_size, slide_duration, mute)
                VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([
                    $settings['qr_text'] ?? null,
                    !empty($settings['qr_enabled']) ? 1 : 0,
                    in_array($settings['qr_position'] ?? '', ['top-left', 'top-right', 'bottom-left', 'bottom-right'], true) ? $settings['qr_position'] : 'bottom-right',
                    (int) ($settings['qr_size'] ?? 120),
                    (int) ($settings['slide_duration'] ?? 8),
                    !empty($settings['mute']) ? 1 : 0,
                ]);
            $pdo->prepare('INSERT INTO youtube_live
                (youtube_url, youtube_enabled, youtube_active_id, youtube_playlists, youtube_loop)
                VALUES (?, ?, ?, ?, ?)')
                ->execute([
                    (string) ($settings['youtube_url'] ?? ''),
                    !empty($settings['youtube_enabled']) ? 1 : 0,
                    $settings['youtube_active_id'] ?? null,
                    $settings['youtube_playlists'] ?? null,
                    ($settings['youtube_loop'] ?? true) ? 1 : 0,
                ]);
            echo "Imported settings.\n";
        }

        // Media first so playlist items can reference media_id.
        $mediaIdByPublic = [];
        if (!$hasMedia) {
            $existing = $pdo->query('SELECT id, public_id FROM media_library')->fetchAll(PDO::FETCH_ASSOC);
            foreach ($existing as $m) $mediaIdByPublic[$m['public_id']] = (int) $m['id'];

            $stmt = $pdo->prepare('INSERT IGNORE INTO media_library (public_id, filename, name, kind, size_bytes, position)
                VALUES (?, ?, ?, ?, ?, ?)');
            foreach ($playlists as $playlist) {
                foreach (($playlist['items'] ?? []) as $item) {
                    $publicId = (string) ($item['id'] ?? '');
                    if ($publicId === '' || isset($mediaIdByPublic[$publicId])) continue;
                    $url = (string) ($item['url'] ?? '');
                    if (!preg_match('/[?&]name=([^&]+)/', $url, $m)) continue;
                    $filename = urldecode($m[1]);
                    $kind = ($item['type'] ?? 'image') === 'video' ? 'video' : 'image';
                    $stmt->execute([$publicId, $filename, (string) ($item['name'] ?? $filename), $kind, (int) ($item['size'] ?? 0), (int) ($item['position'] ?? 0)]);
                    $mediaIdByPublic[$publicId] = (int) $pdo->lastInsertId();
                }
            }
            echo "Imported media.\n";
        }

        if (!$hasPlaylists) {
            $playlistStmt = $pdo->prepare('INSERT INTO playlist_manager
                (public_id, name, active, is_online, schedule_enabled, schedule_start_date, schedule_end_date, schedule_start_time, schedule_end_time, transition_style, position)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $itemStmt = $pdo->prepare('INSERT INTO playlist_items
                (playlist_id, media_id, public_id, type, url, name, size_bytes, position, active, slide_duration, scale_mode, brightness, contrast, grayscale, blur, rotation, overlay_text, overlay_text_color, overlay_text_position)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $transitions = ['fade-scale', 'fade', 'slide-left', 'slide-right', 'slide-up', 'zoom', 'rotate'];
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
                    $pos++,
                ]);
                $playlistId = (int) $pdo->lastInsertId();
                $itemPos = 0;
                foreach (($playlist['items'] ?? []) as $item) {
                    $publicId = (string) ($item['id'] ?? '');
                    $itemStmt->execute([
                        $playlistId,
                        $mediaIdByPublic[$publicId] ?? null,
                        $publicId,
                        ($item['type'] ?? 'image') === 'video' ? 'video' : 'image',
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
                    ]);
                }
            }
            echo "Imported playlists.\n";
        }

        if (!$hasLayoutMeta) {
            $pdo->prepare('INSERT INTO screen_layout_meta (revision, fallback_path, fallback_sha256) VALUES (?, ?, ?)')
                ->execute([
                    $revision,
                    $layout['fallback']['path'] ?? null,
                    $layout['fallback']['sha256'] ?? null,
                ]);

            $layoutStmt = $pdo->prepare('INSERT INTO screen_layout (kind, mode, shop_kind, shop_public_id, stream_type, stream_value, audio, split_position)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $insertLayout = function (string $kind, ?array $entry) use ($layoutStmt) {
                if (!$entry) return;
                $layoutStmt->execute([
                    $kind,
                    $entry['mode'] ?? 'shop',
                    $entry['shop']['kind'] ?? null,
                    $entry['shop']['id'] ?? null,
                    $entry['stream']['type'] ?? null,
                    $entry['stream']['value'] ?? null,
                    $entry['audio'] ?? 'shop',
                    $entry['splitPosition'] ?? null,
                ]);
            };
            $insertLayout('default', $layout['defaultLayout'] ?? null);
            $insertLayout('override', $layout['override'] ?? null);

            $slotStmt = $pdo->prepare('INSERT INTO screen_layout_slots
                (public_id, start_at, end_at, mode, shop_kind, shop_public_id, stream_type, stream_value, audio, split_position, position)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $slotPos = 0;
            foreach (($layout['slots'] ?? []) as $slot) {
                $entry = $slot['layout'] ?? [];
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
                ]);
            }
            echo "Imported layout.\n";
        }

        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}

try {
    $pdo = migDb();
    $pdo->exec("CREATE TABLE IF NOT EXISTS migrations (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        migration VARCHAR(255) NOT NULL,
        applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_migration (migration)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");

    $applied = $pdo->query('SELECT migration FROM migrations')->fetchAll(PDO::FETCH_COLUMN);
    $appliedSet = array_flip($applied);

    $dir = __DIR__ . '/migrations';
    $files = glob($dir . '/*.sql') ?: [];
    sort($files);

    foreach ($files as $file) {
        $name = basename($file);
        if (isset($appliedSet[$name])) {
            echo "Skip {$name} (already applied)\n";
            continue;
        }
        echo "Apply {$name} ... ";
        migRunSqlFile($pdo, $file);
        $pdo->prepare('INSERT INTO migrations (migration) VALUES (?)')->execute([$name]);
        echo "done\n";
    }

    migImportLegacy($pdo);
    echo "Migrations complete.\n";
} catch (Throwable $e) {
    fwrite(STDERR, 'Migration failed: ' . $e->getMessage() . "\n");
    exit(1);
}
