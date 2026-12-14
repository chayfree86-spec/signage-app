<?php
declare(strict_types=1);

require __DIR__ . '/layout.php';
require __DIR__ . '/relational.php';
require __DIR__ . '/device_auth.php';
require dirname(__DIR__) . '/database/schema_migrations.php';
date_default_timezone_set('UTC');
ini_set('display_errors', '0');

$configPath = getenv('SIGNAGE_ENV_FILE') ?: '';
if ($configPath === '' || !is_readable($configPath)) {
    foreach ([
        dirname(__DIR__, 4) . '/backend/.env',
        dirname(__DIR__, 3) . '/backend/.env',
        dirname(__DIR__) . '/.env',
        dirname(__DIR__, 4) . '/signage.env',
    ] as $candidate) {
        if (is_readable($candidate)) {
            $configPath = $candidate;
            break;
        }
    }
}
$fileConfig = ($configPath !== '' && is_readable($configPath)) ? parse_ini_file($configPath, false, INI_SCANNER_RAW) : [];
function config(string $name, string $default = ''): string
{
    global $fileConfig;
    $env = getenv($name);
    return $env !== false ? $env : (string) ($fileConfig[$name] ?? $default);
}

function respond(mixed $data, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($data, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function fail(int $status, string $message): never
{
    respond(['error' => $message], $status);
}

function readJson(): array
{
    $raw = file_get_contents('php://input', false, null, 0, 2 * 1024 * 1024 + 1);
    if ($raw === false || strlen($raw) > 2 * 1024 * 1024) fail(413, 'Request is too large.');
    $data = json_decode($raw, true);
    if (!is_array($data)) fail(400, 'Send a valid JSON object or array.');
    return $data;
}

function tvAppPackages(): array
{
    return [
        'com.chaychaupal.signage_player', 'com.netflix.ninja', 'com.jio.tv', 'in.startv.hotstar',
        'com.amazon.amazonvideo.livingroom', 'com.sonyliv', 'com.graymatrix.did', 'com.google.android.youtube.tv',
    ];
}

function db(): PDO
{
    return relDb();
}

function startSession(): void
{
    session_name('signage_admin');
    session_start([
        'use_strict_mode' => 1, 'use_only_cookies' => 1, 'cookie_httponly' => 1,
        'cookie_secure' => config('SESSION_SECURE', '1') === '1', 'cookie_samesite' => 'Strict',
    ]);
    if (isset($_SESSION['expires']) && $_SESSION['expires'] < time()) $_SESSION = [];
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function requireToken(): void
{
    if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) fail(403, 'Session expired. Refresh and sign in again.');
}

function localDevelopment(): bool
{
    return PHP_SAPI === 'cli-server'
        && config('LOCAL_NO_LOGIN', '0') === '1'
        && in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true)
        && preg_match('/^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/D', $_SERVER['HTTP_HOST'] ?? '') === 1;
}

function sessionData(): array
{
    return ['email' => $_SESSION['email'] ?? null, 'csrf' => $_SESSION['csrf'], 'local' => localDevelopment()];
}

function login(array $payload): array
{
    $email = config('ADMIN_EMAIL');
    $hash = config('ADMIN_PASSWORD_HASH');
    if ($email === '' || $hash === '') fail(503, 'Set the admin account in the backend environment file.');
    $client = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? 'unknown');
    $window = intdiv(time(), 60);
    $pdo = db();
    $pdo->beginTransaction();
    $query = $pdo->prepare('INSERT INTO login_rate (client_hash, window_start, attempts) VALUES (?, ?, 1)
        ON DUPLICATE KEY UPDATE attempts = IF(window_start = ?, attempts + 1, 1), window_start = ?');
    $query->execute([$client, $window, $window, $window]);
    $query = $pdo->prepare('SELECT attempts FROM login_rate WHERE client_hash = ?');
    $query->execute([$client]);
    $attempts = (int) $query->fetchColumn();
    $pdo->commit();
    if ($attempts > 10) fail(429, 'Too many attempts. Try again in a minute.');
    $password = $payload['password'] ?? '';
    $suppliedEmail = $payload['email'] ?? '';
    if (!is_string($password) || strlen($password) > 1024 || !password_verify($password, $hash)
        || !is_string($suppliedEmail) || strcasecmp(trim($suppliedEmail), $email) !== 0) fail(401, 'Invalid email or password.');
    session_regenerate_id(true);
    $_SESSION = ['email' => $email, 'expires' => time() + 8 * 3600, 'csrf' => bin2hex(random_bytes(32))];
    return sessionData();
}

function state(bool $lock = false): array
{
    // Legacy JSON state is kept only as a migration fallback.
    if (!relTableExists('signage_state')) fail(503, 'Initialize the MySQL schema first.');
    $row = db()->query('SELECT * FROM signage_state WHERE id = 1' . ($lock ? ' FOR UPDATE' : ''))->fetch(PDO::FETCH_ASSOC);
    if (!$row) fail(503, 'Initialize the MySQL schema first.');
    return $row;
}

function layoutRow(): array
{
    return relLayoutRow();
}

function uploadDir(): string
{
    return rtrim(config('UPLOAD_DIR') ?: (dirname(__DIR__) . '/storage'), '/');
}

function mediaUrl(string $name): string
{
    return '/api/index.php?action=file&name=' . rawurlencode($name);
}

function screenBundleCachePath(): string
{
    return uploadDir() . '/screen-bundle-cache.json';
}

function invalidateScreenBundleCache(): void
{
    $path = screenBundleCachePath();
    if (is_file($path)) {
        @unlink($path);
    }
}

function readScreenBundle(): array
{
    $path = screenBundleCachePath();
    $now = time();
    if (is_file($path) && ($now - (int) @filemtime($path)) < 60) {
        $raw = @file_get_contents($path);
        if (is_string($raw) && $raw !== '') {
            $cached = json_decode($raw, true);
            if (is_array($cached) && isset($cached['layout']['config'])
                && ($cached['layout']['revision'] ?? null) === relLayoutRevision()) {
                $config = &$cached['layout']['config'];
                if (isset($config['playerNavigation']['expiresAt']) && (int) $config['playerNavigation']['expiresAt'] <= $now) {
                    unset($config['playerNavigation']);
                }
                if (isset($config['playerAppLaunch']['expiresAt']) && (int) $config['playerAppLaunch']['expiresAt'] <= $now) {
                    unset($config['playerAppLaunch']);
                }
                return $cached;
            }
        }
    }
    $bundle = [
        'layout' => layoutRow(),
        'settings' => relSettingsJson(),
        'playlists' => relPlaylistsJson(),
        'media' => relMediaList(),
    ];
    $dir = uploadDir();
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    if (is_dir($dir)) {
        @file_put_contents($path, json_encode($bundle, JSON_UNESCAPED_SLASHES), LOCK_EX);
    }
    return $bundle;
}

function mediaRecord(array $row): array
{
    return [
        'id' => $row['id'], 'name' => $row['name'], 'type' => $row['kind'], 'url' => mediaUrl($row['filename']),
        'size' => (int) $row['size_bytes'], 'position' => (int) $row['position'],
        'active' => true, 'created_at' => gmdate(DATE_ATOM, strtotime($row['created_at'])),
    ];
}

const MIME_EXTENSIONS = [
    'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif',
    'video/mp4' => 'mp4', 'video/webm' => 'webm', 'video/quicktime' => 'mov',
];

const MEDIA_FILENAME_PATTERN = '/^[a-f0-9]{64}\.(jpg|png|webp|gif|mp4|webm|mov)$/D';

function mediaFileAvailable(string $name): bool
{
    if (!preg_match(MEDIA_FILENAME_PATTERN, $name)) return false;
    $path = uploadDir() . '/' . $name;
    return is_file($path) && is_readable($path);
}

function withMediaWriteLock(callable $write): mixed
{
    $pdo = db();
    $key = hash('sha256', 'signage-media:' . config('DB_NAME'));
    $lock = $pdo->prepare('SELECT GET_LOCK(?, 10)');
    $lock->execute([$key]);
    if ((int) $lock->fetchColumn() !== 1) {
        throw new RuntimeException('The media library is busy.');
    }
    try {
        return $write();
    } finally {
        $pdo->prepare('SELECT RELEASE_LOCK(?)')->execute([$key]);
    }
}

function upload(bool $fallback): array
{
    $file = $_FILES['file'] ?? null;
    $limit = ($fallback ? 5 : 100) * 1024 * 1024;
    if (!$file || $file['error'] !== UPLOAD_ERR_OK || $file['size'] < 1 || $file['size'] > $limit) {
        fail(413, $fallback ? 'Upload a fallback image up to 5 MB.' : 'Upload media within the server upload limit (up to 100 MB).');
    }
    $tmp = $file['tmp_name'];
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($tmp);
    $ext = MIME_EXTENSIONS[$mime] ?? null;
    if (!$ext || ($fallback && !in_array($ext, ['jpg', 'png', 'webp'], true))) fail(415, 'Unsupported media format.');
    $kind = str_starts_with($mime, 'image/') ? 'image' : 'video';
    if ($kind === 'image' && !getimagesize($tmp)) fail(415, 'Invalid image.');
    $hash = hash_file('sha256', $tmp);
    $name = ($fallback ? 'fallback-' : '') . $hash . '.' . $ext;
    $dir = uploadDir();
    if (!is_dir($dir) && !@mkdir($dir, 0750, true) && !is_dir($dir)) fail(503, 'The upload directory is unavailable.');
    $destination = $dir . '/' . $name;
    if ($fallback) {
        if (!is_file($destination) && !move_uploaded_file($tmp, $destination)) fail(503, 'Could not store this file.');
        return ['path' => $name, 'sha256' => $hash];
    }
    return withMediaWriteLock(function () use ($tmp, $destination, $hash, $name, $file, $kind): array {
        $stored = !is_file($destination);
        if ($stored && !move_uploaded_file($tmp, $destination)) {
            throw new RuntimeException('Could not store this file.');
        }
        try {
            return relUpsertMedia([
                'public_id' => 'sha256-' . $hash,
                'filename' => $name,
                'name' => substr(basename($file['name']), 0, 240),
                'kind' => $kind,
                'size_bytes' => $file['size'],
                'position' => 0,
            ]);
        } catch (Throwable $error) {
            if ($stored) @unlink($destination);
            throw $error;
        }
    });
}

function deleteMedia(string $publicId): bool
{
    return withMediaWriteLock(function () use ($publicId): bool {
        $media = relMediaByPublicId($publicId);
        $publicId = $media['public_id'] ?? $publicId;
        if (relLayoutReferences('asset', $publicId)) return false;

        $dir = uploadDir();
        // Keep a retryable, non-servable copy until the database transaction commits.
        $pending = $dir . '/.delete-' . hash('sha256', strtolower($publicId));
        $path = null;
        if ($media !== null) {
            if (!preg_match(MEDIA_FILENAME_PATTERN, $media['filename'])) {
                throw new RuntimeException('The media record has an invalid filename.');
            }
            $path = $dir . '/' . $media['filename'];
            if (file_exists($path) || is_link($path)) {
                if ((!is_file($path) && !is_link($path)) || !@rename($path, $pending)) {
                    throw new RuntimeException('Could not remove the media file from storage.');
                }
            }
        }

        try {
            relDeleteMedia($publicId);
        } catch (Throwable $error) {
            if ($path !== null && (is_file($pending) || is_link($pending)) && !@rename($pending, $path)) {
                error_log('Could not restore the media file after a failed database delete.');
            }
            throw $error;
        }
        invalidateScreenBundleCache();
        if ((is_file($pending) || is_link($pending)) && !@unlink($pending)) {
            throw new RuntimeException('Could not finish removing the media file from storage.');
        }
        return true;
    });
}

require_once __DIR__ . '/apk_manifest.php';

function apkUpload(): array
{
    $file = $_FILES['file'] ?? null;
    $limit = 120 * 1024 * 1024;
    if (!$file || $file['error'] !== UPLOAD_ERR_OK || $file['size'] < 1 || $file['size'] > $limit) {
        fail(413, 'Upload an Android APK up to 120 MB.');
    }
    $originalName = strtolower((string) ($file['name'] ?? ''));
    if (!str_ends_with($originalName, '.apk')) {
        fail(415, 'Choose a valid .apk file.');
    }
    $tmp = $file['tmp_name'];
    $fh = fopen($tmp, 'rb');
    $header = $fh ? fread($fh, 4) : '';
    if ($fh) fclose($fh);
    if ($header !== "\x50\x4b\x03\x04") {
        fail(415, 'Invalid APK archive.');
    }
    $manifest = readApkManifestVersion($tmp);
    if ($manifest === null) {
        fail(422, 'Could not read versionCode and versionName from this APK.');
    }
    $versionCode = $manifest['versionCode'];
    $versionName = $manifest['versionName'];
    $hash = hash_file('sha256', $tmp);
    $name = 'apk-' . $hash . '.apk';
    $dir = uploadDir();
    if (!is_dir($dir) && !mkdir($dir, 0750, true) && !is_dir($dir)) fail(503, 'The upload directory is unavailable.');
    $destination = $dir . '/' . $name;
    if (!is_file($destination) && !move_uploaded_file($tmp, $destination)) fail(503, 'Could not store this APK file.');
    if (!schemaMigrationObjectExists(db(), ['column', 'screen_layout_meta', 'player_apk_release'])) {
        applySchemaMigrations(db());
    }
    return relSavePlayerApkRelease([
        'path' => $name,
        'sha256' => $hash,
        'sizeBytes' => (int) $file['size'],
        'versionCode' => (int) $versionCode,
        'versionName' => $versionName,
        'uploadedAt' => time(),
    ]);
}

function sendFile(string $name, string $method): never
{
    if (!preg_match('/^(?:fallback-|apk-)?[a-f0-9]{64}\.(jpg|png|webp|gif|mp4|webm|mov|apk)$/D', $name, $parts)) fail(404, 'File not found.');
    $path = uploadDir() . '/' . $name;
    $handle = is_file($path) ? @fopen($path, 'rb') : false;
    if ($handle === false) fail(404, 'File not found.');
    $stat = fstat($handle);
    if ($stat === false) fail(404, 'File not found.');
    $size = $stat['size'];
    $start = 0;
    $end = $size - 1;
    header('Accept-Ranges: bytes');
    if (preg_match(MEDIA_FILENAME_PATTERN, $name)) {
        $etag = '"' . $name . '"';
        header('Cache-Control: private, no-cache');
        header('ETag: ' . $etag);
        foreach (explode(',', $_SERVER['HTTP_IF_NONE_MATCH'] ?? '') as $candidate) {
            $candidate = trim($candidate);
            if (in_array($candidate, ['*', $etag, 'W/' . $etag], true)) {
                http_response_code(304);
                exit;
            }
        }
    } else {
        header('Cache-Control: public, max-age=31536000, immutable');
    }
    $contentType = $parts[1] === 'apk'
        ? 'application/vnd.android.package-archive'
        : array_search($parts[1], MIME_EXTENSIONS, true);
    header('Content-Type: ' . $contentType);
    if ($parts[1] === 'apk') {
        header('Content-Disposition: attachment; filename="chay-signage-tv.apk"');
    }
    header('X-Content-Type-Options: nosniff');
    $range = $_SERVER['HTTP_RANGE'] ?? '';
    if ($range !== '') {
        if (preg_match('/^bytes=(\d*)-(\d*)$/D', $range, $match) && ($match[1] !== '' || $match[2] !== '')) {
            $start = $match[1] !== '' ? (int) $match[1] : max(0, $size - (int) $match[2]);
            $end = $match[1] !== '' && $match[2] !== '' ? min($end, (int) $match[2]) : $end;
        } else {
            $start = $size;
        }
        if ($start > $end) {
            header('Content-Range: bytes */' . $size);
            http_response_code(416);
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $start-$end/$size");
    }
    header('Content-Length: ' . ($end - $start + 1));
    if ($method === 'HEAD') exit;
    fseek($handle, $start);
    while (!feof($handle) && $start <= $end && !connection_aborted()) {
        $chunk = fread($handle, min(65536, $end - $start + 1));
        if ($chunk === false || $chunk === '') break;
        echo $chunk;
        $start += strlen($chunk);
    }
    fclose($handle);
    exit;
}

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $action = $_GET['action'] ?? '';
    if ($action === 'migration-status' && $method === 'POST') {
        $revision = schemaMigrationRevision();
        $expected = $_GET['revision'] ?? '';
        if (!is_string($expected) || !hash_equals($revision, $expected)) {
            fail(409, 'The requested migration release is not deployed.');
        }
        applySchemaMigrations(db());
        respond(['revision' => $revision, 'migrated' => true]);
    }
    if ($action === 'file' && in_array($method, ['GET', 'HEAD'], true)) sendFile((string) ($_GET['name'] ?? ''), $method);

    if ($action === 'screen-playback') {
        if ($method === 'GET') {
            if (!localDevelopment()) {
                startSession();
                if (!isset($_SESSION['email'])) fail(401, 'Sign in to view TV playback.');
                session_write_close();
            }
            $row = db()->query('SELECT report, TIMESTAMPDIFF(SECOND, updated_at, UTC_TIMESTAMP()) AS age
                FROM screen_playback WHERE id = 1')->fetch(PDO::FETCH_ASSOC);
            respond(['report' => $row ? json_decode($row['report'], true, 512, JSON_THROW_ON_ERROR) : null,
                'age' => $row ? (int) $row['age'] : null]);
        }
        if ($method !== 'POST') fail(405, 'Method not allowed.');
        $token = trim((string) ($_SERVER['HTTP_X_SIGNAGE_DEVICE'] ?? ''));
        $deviceAuthorized = canReportPlayback($token, trim(config('TV_DEVICE_TOKEN_HASH')), config('SIGNAGE_OTA_TOKEN'));
        if (!localDevelopment() && !$deviceAuthorized) {
            fail(403, 'This player is not registered to report playback.');
        }
        $report = readJson();
        $tracks = $report['tracks'] ?? null;
        if (!is_array($tracks) || !array_is_list($tracks) || count($tracks) > 2
            || !in_array($report['layout'] ?? null, ['split', 'full', 'fallback'], true)) {
            fail(422, 'Invalid playback report.');
        }
        foreach ($tracks as $track) {
            if (!is_array($track)
                || !in_array($track['region'] ?? null, ['top', 'bottom', 'full'], true)
                || !in_array($track['state'] ?? null, ['loading', 'playing', 'paused', 'ended'], true)
                || !is_string($track['title'] ?? null) || strlen($track['title']) > 1000
                || (isset($track['kind']) && !in_array($track['kind'], ['youtube', 'image', 'video', 'hls', 'menu'], true))
                || (isset($track['media']) && (!is_string($track['media']) || strlen($track['media']) > 2048))
                || (isset($track['trackId']) && $track['trackId'] !== null && !validId($track['trackId']))
                || (isset($track['previous']) && $track['previous'] !== null && !validId($track['previous']))
                || (isset($track['next']) && $track['next'] !== null && !validId($track['next']))
                || (isset($track['navigationId']) && (!is_int($track['navigationId']) || $track['navigationId'] < 0))
                || !is_numeric($track['seconds'] ?? null) || $track['seconds'] < 0) {
                fail(422, 'Invalid playback item.');
            }
            if (array_key_exists('menuItem', $track)) {
                $item = $track['menuItem'];
                if (($track['kind'] ?? null) !== 'menu' || !is_array($item) || count($item) !== 5
                    || !is_int($item['id'] ?? null)
                    || !is_string($item['name'] ?? null) || $item['name'] === '' || strlen($item['name']) > 512
                    || (!is_int($item['price'] ?? null) && !is_float($item['price'] ?? null))
                    || !is_finite($item['price'])
                    || !is_string($item['categoryName'] ?? null) || strlen($item['categoryName']) > 512
                    || !is_string($item['imageUrl'] ?? null) || strlen($item['imageUrl']) > 2048
                    || ($item['imageUrl'] !== '' && !in_array(parse_url($item['imageUrl'], PHP_URL_SCHEME), ['https', 'http'], true))) {
                    fail(422, 'Invalid playback menu item.');
                }
            }
        }
        if (isset($report['launcherReady']) && !is_bool($report['launcherReady'])) fail(422, 'Invalid TV launcher status.');
        if (isset($report['installedApps'])) {
            $apps = $report['installedApps'];
            if (!is_array($apps) || !array_is_list($apps) || count($apps) > count(tvAppPackages())) fail(422, 'Invalid installed apps.');
            foreach ($apps as $app) {
                if (!in_array($app, tvAppPackages(), true)) fail(422, 'Invalid installed TV app.');
            }
        }
        if (isset($report['appLaunchResult'])) {
            $result = $report['appLaunchResult'];
            if (!is_array($result) || !is_int($result['id'] ?? null) || $result['id'] < 0
                || !in_array($result['status'] ?? null, ['opened', 'missing', 'not_ready', 'failed'], true)) {
                fail(422, 'Invalid TV app launch result.');
            }
        }
        $report['source'] = ($report['source'] ?? null) === 'android' ? 'android' : 'web';
        $payload = json_encode($report, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (strlen($payload) > 12288) fail(422, 'Invalid playback report size.');
        $keepAndroid = "JSON_UNQUOTE(JSON_EXTRACT(report, '$.source')) = 'android'
            AND ? = 'web' AND updated_at > UTC_TIMESTAMP() - INTERVAL 12 SECOND";
        db()->prepare("INSERT INTO screen_playback (id, report, updated_at) VALUES (1, ?, UTC_TIMESTAMP())
            ON DUPLICATE KEY UPDATE
            report = IF($keepAndroid, report, ?),
            updated_at = IF($keepAndroid, updated_at, UTC_TIMESTAMP())")
            ->execute([$payload, $report['source'], $payload, $report['source']]);
        respond(['ok' => true]);
    }

    if ($method === 'GET') {
        if ($action === 'screen-bundle') respond(readScreenBundle());
        if ($action === 'layout') respond(layoutRow());
        if ($action === 'settings') respond(relSettingsJson());
        if ($action === 'playlists') respond(relPlaylistsJson());
        if ($action === 'media') respond(relMediaList());
        if ($action === 'session') {
            startSession();
            respond(sessionData());
        }
        fail(404, 'Unknown endpoint.');
    }
    if ($method !== 'POST') fail(405, 'Method not allowed.');
    if (!in_array($action, ['login', 'logout'], true)) {
        invalidateScreenBundleCache();
    }
    if ($action === 'apk-upload') {
        $otaToken = config('SIGNAGE_OTA_TOKEN');
        $providedToken = (string) ($_SERVER['HTTP_X_OTA_TOKEN'] ?? '');
        if ($otaToken !== '' && $providedToken !== '' && hash_equals($otaToken, $providedToken)) {
            respond(apkUpload(), 201);
        }
    }
    startSession();
    requireToken();
    if ($action === 'login') respond(login(readJson()));
    if (!isset($_SESSION['email']) && !localDevelopment()) fail(401, 'Sign in to change the TV configuration.');
    if ($action === 'logout') {
        $_SESSION = ['csrf' => bin2hex(random_bytes(32))];
        session_regenerate_id(true);
        respond(sessionData());
    }
    session_write_close();

    if ($action === 'upload' || $action === 'fallback-upload') respond(upload($action === 'fallback-upload'), 201);
    if ($action === 'apk-upload') respond(apkUpload(), 201);

    $body = readJson();
    if ($action === 'screen-navigation') {
        $region = $body['region'] ?? null;
        $direction = $body['direction'] ?? null;
        $revision = $body['revision'] ?? null;
        if (!in_array($region, ['top', 'bottom', 'full'], true)
            || !in_array($direction, ['previous', 'next'], true)
            || !is_int($revision) || $revision < 0) {
            fail(422, 'Invalid TV navigation command.');
        }
        if (!schemaMigrationObjectExists(db(), ['column', 'screen_layout_meta', 'player_navigation'])) {
            applySchemaMigrations(db());
        }
        $layout = relNavigatePlayer($region, $direction, $revision);
        invalidateScreenBundleCache();
        respond($layout);
    }
    if ($action === 'screen-launch-app') {
        $packageName = trim((string) ($body['packageName'] ?? ''));
        $appName = trim((string) ($body['appName'] ?? ''));
        if (!in_array($packageName, tvAppPackages(), true)) {
            fail(422, 'Invalid TV app package name.');
        }
        if (!schemaMigrationObjectExists(db(), ['column', 'screen_layout_meta', 'player_app_launch'])) {
            applySchemaMigrations(db());
        }
        $layout = relLaunchPlayerApp($packageName, $appName);
        invalidateScreenBundleCache();
        respond($layout);
    }
    if ($action === 'layout') {
        $layout = $body['config'] ?? null;
        $revision = $body['revision'] ?? null;
        if (!is_int($revision) || $revision < 0 || !validLayoutConfig($layout)) fail(422, 'Invalid screen layout or schedule.');
        if (isset($layout['fallback']) && !is_file(uploadDir() . '/' . $layout['fallback']['path'])) fail(422, 'Upload the fallback image first.');
        $publishedPlaylists = relPlaylistsJson();
        $layouts = array_merge([$layout['defaultLayout'], $layout['override']], array_column($layout['slots'], 'layout'));
        foreach ($layouts as $entry) {
            $source = $entry['shop'] ?? null;
            if (!$source) continue;
            if ($source['kind'] === 'asset') {
                $exists = relMediaByPublicId((string) $source['id']) !== null;
            } else {
                $exists = $source['id'] === 'default-playlist' || in_array($source['id'], array_column($publishedPlaylists, 'id'), true);
            }
            if (!$exists) {
                fail(422, 'One of the selected media sources is missing. Select a published asset or playlist.');
            }
        }
        if (!schemaMigrationObjectExists(db(), ['column', 'screen_layout_meta', 'player_volume'])) {
            applySchemaMigrations(db());
        }
        respond(relSaveLayout($layout, $revision));
    }
    if ($action === 'settings') {
        if (!schemaMigrationObjectExists(db(), ['column', 'system_config', 'player_rotation'])
            || !schemaMigrationObjectExists(db(), ['column', 'youtube_live', 'youtube_paused'])) {
            applySchemaMigrations(db());
        }
        $allowed = array_fill_keys(['youtube_url', 'youtube_enabled', 'qr_text', 'qr_enabled', 'qr_position', 'qr_size',
            'slide_duration', 'mute', 'player_rotation', 'youtube_active_id', 'youtube_playlists', 'youtube_loop', 'youtube_paused'], true);
        $patch = array_intersect_key($body, $allowed);
        respond(relSaveSettings($patch));
    }
    if ($action === 'playlists') {
        if (!array_is_list($body) || count($body) > 250) fail(422, 'Invalid playlist list.');
        $hasMenu = false;
        foreach ($body as $playlist) {
            if (!is_array($playlist) || !validId($playlist['id'] ?? null) || !is_array($playlist['items'] ?? null)) fail(422, 'Invalid playlist.');
            foreach ($playlist['items'] as $item) {
                if (($item['type'] ?? '') === 'menu') {
                    $hasMenu = true;
                    $url = $item['url'] ?? '';
                    if (!is_string($url) || !preg_match('/^https:\/\/\S+$/i', $url)) {
                        fail(422, 'Menu item requires a valid https:// API URL.');
                    }
                }
            }
        }
        if ($hasMenu) {
            applySchemaMigrations(db());
        }
        respond(relSavePlaylists($body));
    }
    if ($action === 'delete-media' || $action === 'delete-playlist') {
        $id = $body['id'] ?? null;
        if (!validId($id)) fail(422, 'Invalid item ID.');
        $kind = $action === 'delete-media' ? 'asset' : 'playlist';
        if ($kind === 'asset' ? !deleteMedia($id) : relLayoutReferences($kind, $id)) {
            fail(409, 'This item is referenced in a published screen layout. Change that layout before deleting.');
        }
        if ($kind === 'playlist') relDeletePlaylist($id);
        respond(['ok' => true]);
    }
    fail(404, 'Unknown endpoint.');
} catch (Throwable $error) {
    error_log('Signage API: ' . $error->getMessage());
    fail(503, 'The signage backend is temporarily unavailable.');
}
