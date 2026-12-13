<?php
declare(strict_types=1);

$backend = getenv('SIGNAGE_BACKEND_DIR') ?: dirname(__DIR__) . '/signage-backend';
if (!is_file($backend . '/src/api.php')) {
    $backend = dirname(__DIR__, 2) . '/signage-backend';
}
if (!is_file($backend . '/src/api.php')) {
    http_response_code(503);
    header('Content-Type: application/json');
    echo '{"error":"Signage backend is not configured."}';
    exit;
}
require $backend . '/src/api.php';
