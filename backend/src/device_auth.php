<?php
declare(strict_types=1);

function otaPlaybackCredential(#[SensitiveParameter] string $otaToken): string
{
    $otaToken = trim($otaToken);
    return $otaToken === ''
        ? ''
        : bin2hex(hash_hkdf('sha256', $otaToken, 32, 'chay-signage/tv-playback/report/v1'));
}

function canReportPlayback(
    #[SensitiveParameter] string $token,
    string $registeredDigest,
    #[SensitiveParameter] string $otaToken,
): bool {
    if ($token === '') return false;
    if ($registeredDigest !== '' && hash_equals($registeredDigest, hash('sha256', $token))) return true;
    $otaCredential = otaPlaybackCredential($otaToken);
    return $otaCredential !== '' && hash_equals($otaCredential, $token);
}
