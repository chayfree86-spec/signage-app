<?php

declare(strict_types=1);

/**
 * Extracts versionCode and versionName directly from an Android APK's binary AndroidManifest.xml.
 *
 * @return array{versionCode: int, versionName: string}|null
 */
function readApkManifestVersion(string $apkPath): ?array
{
    if (!class_exists('ZipArchive')) {
        return null;
    }
    $zip = new ZipArchive();
    if ($zip->open($apkPath) !== true) {
        return null;
    }
    $xml = $zip->getFromName('AndroidManifest.xml');
    $zip->close();
    if (!is_string($xml) || strlen($xml) < 16) {
        return null;
    }

    $len = strlen($xml);
    $u16 = static fn(int $offset): int => unpack('v', substr($xml, $offset, 2))[1];
    $u32 = static fn(int $offset): int => unpack('V', substr($xml, $offset, 4))[1];

    // Binary XML root chunk type is 0x0003.
    if ($u16(0) !== 0x0003) {
        return null;
    }

    $pos = $u16(2); // skip root header
    $strings = [];
    $resourceIds = [];
    $versionCode = null;
    $versionName = null;

    while ($pos + 8 <= $len) {
        $chunkType = $u16($pos);
        $headerSize = $u16($pos + 2);
        $chunkSize = $u32($pos + 4);
        if ($chunkSize < 8 || $pos + $chunkSize > $len) {
            break;
        }

        if ($chunkType === 0x0001 && $headerSize >= 28) {
            // StringPool
            $stringCount = $u32($pos + 8);
            $flags = $u32($pos + 16);
            $stringsStart = $pos + $u32($pos + 20);
            $isUtf8 = ($flags & 0x0100) !== 0;
            $offsetsPos = $pos + $headerSize;

            for ($i = 0; $i < $stringCount; $i++) {
                $strOffset = $stringsStart + $u32($offsetsPos + $i * 4);
                if ($strOffset >= $pos + $chunkSize) {
                    $strings[] = '';
                    continue;
                }
                if ($isUtf8) {
                    $p = $strOffset;
                    $charLen = ord($xml[$p++]);
                    if (($charLen & 0x80) !== 0) {
                        $p++;
                    }
                    $byteLen = ord($xml[$p++]);
                    if (($byteLen & 0x80) !== 0) {
                        $byteLen = (($byteLen & 0x7F) << 8) | ord($xml[$p++]);
                    }
                    $strings[] = substr($xml, $p, $byteLen);
                } else {
                    $charLen = $u16($strOffset);
                    $p = $strOffset + 2;
                    if (($charLen & 0x8000) !== 0) {
                        $charLen = (($charLen & 0x7FFF) << 16) | $u16($p);
                        $p += 2;
                    }
                    $raw = substr($xml, $p, $charLen * 2);
                    $strings[] = function_exists('mb_convert_encoding')
                        ? mb_convert_encoding($raw, 'UTF-8', 'UTF-16LE')
                        : iconv('UTF-16LE', 'UTF-8//IGNORE', $raw);
                }
            }
        } elseif ($chunkType === 0x0180) {
            // XML ResourceMap
            $count = intdiv($chunkSize - $headerSize, 4);
            for ($i = 0; $i < $count; $i++) {
                $resourceIds[] = $u32($pos + $headerSize + $i * 4);
            }
        } elseif ($chunkType === 0x0102 && $pos + 36 <= $len) {
            // XML StartElement
            $nameIdx = $u32($pos + 20);
            $elemName = $strings[$nameIdx] ?? '';
            if ($elemName === 'manifest') {
                $attrStart = $u16($pos + 24);
                $attrSize = $u16($pos + 26);
                $attrCount = $u16($pos + 28);
                $attrBase = $pos + 16 + $attrStart;

                for ($i = 0; $i < $attrCount; $i++) {
                    $a = $attrBase + $i * $attrSize;
                    if ($a + 20 > $pos + $chunkSize) {
                        break;
                    }
                    $attrNameIdx = $u32($a + 4);
                    $rawValueIdx = $u32($a + 8);
                    $valType = ord($xml[$a + 15]);
                    $valData = $u32($a + 16);

                    $resId = $resourceIds[$attrNameIdx] ?? 0;
                    $attrName = $strings[$attrNameIdx] ?? '';

                    // 0x0101021b = android:versionCode
                    if ($resId === 0x0101021b || $attrName === 'versionCode') {
                        if ($valType === 0x10 || $valType === 0x11) {
                            $versionCode = $valData;
                        }
                    }
                    // 0x0101021c = android:versionName
                    if ($resId === 0x0101021c || $attrName === 'versionName') {
                        if ($valType === 0x03 && isset($strings[$valData])) {
                            $versionName = $strings[$valData];
                        } elseif ($rawValueIdx !== 0xFFFFFFFF && isset($strings[$rawValueIdx])) {
                            $versionName = $strings[$rawValueIdx];
                        }
                    }
                }
                break;
            }
        }

        $pos += $chunkSize;
    }

    if ($versionCode === null || $versionCode < 1 || $versionName === null || $versionName === '') {
        return null;
    }

    return [
        'versionCode' => $versionCode,
        'versionName' => substr(trim($versionName), 0, 40),
    ];
}
