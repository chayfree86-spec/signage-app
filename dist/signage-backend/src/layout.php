<?php
declare(strict_types=1);

function validId(mixed $value): bool
{
    return is_string($value) && $value !== '' && strlen($value) <= 160;
}

function validWindowSource(mixed $window): bool
{
    if ($window === null) return true;
    if (!is_array($window)) return false;
    $kind = $window['kind'] ?? null;
    if ($kind === 'youtube') return validId($window['playlistId'] ?? null);
    if ($kind === 'shop') {
        $shop = $window['shop'] ?? null;
        if ($shop === null) return true;
        return is_array($shop) && in_array($shop['kind'] ?? null, ['asset', 'playlist'], true)
            && validId($shop['id'] ?? null);
    }
    return false;
}

function validLayout(mixed $layout): bool
{
    if (!is_array($layout)
        || !in_array($layout['mode'] ?? null, ['shop', 'live', 'split'], true)
        || !in_array($layout['audio'] ?? null, ['shop', 'stream', 'muted'], true)) return false;
    $splitPosition = $layout['splitPosition'] ?? null;
    if ($splitPosition !== null && !in_array($splitPosition, ['stream-top', 'shop-top'], true)) return false;
    foreach (['topPaused', 'bottomPaused'] as $pausedKey) {
        if (isset($layout[$pausedKey]) && !is_bool($layout[$pausedKey])) return false;
    }
    if (!validWindowSource($layout['topWindow'] ?? null) || !validWindowSource($layout['bottomWindow'] ?? null)) return false;
    $shop = $layout['shop'] ?? null;
    if ($shop !== null && (!is_array($shop) || !in_array($shop['kind'] ?? null, ['asset', 'playlist'], true)
        || !validId($shop['id'] ?? null))) return false;
    if ($layout['mode'] === 'shop') return true;
    // Window-based layouts carry their own sources; stream is legacy fallback.
    if (isset($layout['topWindow']) || isset($layout['bottomWindow'])) return true;
    $stream = $layout['stream'] ?? [];
    $value = $stream['value'] ?? null;
    if (!is_string($value) || strlen($value) > 2048) return false;
    if (($stream['type'] ?? null) === 'youtube') return (bool) preg_match('/^[A-Za-z0-9_-]{11}$/D', $value);
    if (($stream['type'] ?? null) !== 'hls') return false;
    $url = parse_url($value);
    return filter_var($value, FILTER_VALIDATE_URL) !== false && ($url['scheme'] ?? '') === 'https'
        && !isset($url['user']) && !isset($url['pass']);
}

function validLayoutConfig(mixed $config): bool
{
    if (!is_array($config) || !isset($config['slots']) || !is_array($config['slots'])
        || !array_is_list($config['slots']) || count($config['slots']) > 100) return false;
    $volume = $config['playerVolume'] ?? null;
    if ($volume !== null && (!is_int($volume) || $volume < 0 || $volume > 100)) return false;
    foreach (['defaultLayout', 'override'] as $key) {
        if (!array_key_exists($key, $config) || ($config[$key] !== null && !validLayout($config[$key]))) return false;
    }
    $fallback = $config['fallback'] ?? null;
    if ($fallback !== null) {
        $hash = $fallback['sha256'] ?? null;
        $path = $fallback['path'] ?? null;
        if (!is_string($hash) || !preg_match('/^[a-f0-9]{64}$/D', $hash)
            || !is_string($path) || !preg_match('/^fallback-' . $hash . '\.(jpg|png|webp)$/D', $path)) return false;
    }
    $slots = $config['slots'];
    $seen = [];
    foreach ($slots as $slot) {
        $id = $slot['id'] ?? null;
        $start = $slot['start'] ?? null;
        $end = $slot['end'] ?? null;
        if (!is_string($id) || !preg_match('/^[a-f0-9-]{36}$/D', $id) || isset($seen[$id])
            || !is_int($start) || !is_int($end) || $start < 0 || $end > 253402300799999
            || $start >= $end || $start % 60000 || $end % 60000 || !validLayout($slot['layout'] ?? null)) return false;
        $seen[$id] = true;
    }
    usort($slots, fn($a, $b) => $a['start'] <=> $b['start']);
    $lastEnd = 0;
    foreach ($slots as $slot) {
        if ($slot['start'] < $lastEnd) return false;
        $lastEnd = $slot['end'];
    }
    return true;
}
