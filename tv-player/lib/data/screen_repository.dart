import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';

import 'screen_program.dart';

class ScreenRepository {
  ScreenRepository(this.origin, this._client);
  final Uri origin;
  final http.Client _client;
  static const _deviceToken = String.fromEnvironment('SIGNAGE_DEVICE_TOKEN');
  int? _lastReportStatus;

  Uri _endpoint(String action, [Map<String, String> extra = const {}]) => origin
      .resolve('/api/index.php')
      .replace(queryParameters: {'action': action, ...extra});

  Future<Object?> _get(String action) async {
    final response = await _client
        .get(_endpoint(action))
        .timeout(const Duration(seconds: 7));
    if (response.statusCode != 200) {
      throw HttpException('Signage API: ${response.statusCode}');
    }
    return jsonDecode(utf8.decode(response.bodyBytes));
  }

  Future<PublishedScreen> fetch() async {
    final bundle = object(await _get('screen-bundle'));
    final layout = object(bundle['layout']);
    if (layout['config'] is! Json) {
      throw const FormatException('Invalid published screen');
    }
    return PublishedScreen(
      layout: layout,
      settings: object(bundle['settings']),
      playlists: objects(bundle['playlists']),
      assets: objects(bundle['media']),
      origin: origin,
    );
  }

  Future<File> _file(String name) async {
    final directory = await getApplicationSupportDirectory();
    return File('${directory.path}/$name');
  }

  Future<File?> cachedFallback() async {
    final file = await _file('offline-image');
    return await file.exists() ? file : null;
  }

  Future<File?> downloadApk(ApkRelease release) async {
    const maxApkBytes = 120 * 1024 * 1024;
    final file = await _file('ota-update-${release.versionCode}.apk');
    final pending = File('${file.path}.part');
    final request = http.Request(
      'GET',
      _endpoint('file', {'name': release.path}),
    );
    final response = await _client
        .send(request)
        .timeout(const Duration(seconds: 15));
    if (response.statusCode != 200 ||
        (response.contentLength ?? 0) > maxApkBytes) {
      await response.stream.listen(null).cancel();
      return null;
    }
    try {
      var received = 0;
      final bytes = response.stream.timeout(const Duration(seconds: 20)).map((
        chunk,
      ) {
        received += chunk.length;
        if (received > maxApkBytes) {
          throw const FormatException('APK download is too large.');
        }
        return chunk;
      });
      final output = pending.openWrite();
      try {
        await output.addStream(bytes);
      } finally {
        await output.close();
      }
      if (received == 0 ||
          (await sha256.bind(pending.openRead()).first).toString() !=
              release.sha256) {
        return null;
      }
      return await pending.rename(file.path);
    } finally {
      if (await pending.exists()) await pending.delete();
    }
  }

  Future<File?> cacheFallback(Json fallback) async {
    final name = fallback['path'];
    final hash = fallback['sha256'];
    if (name is! String ||
        hash is! String ||
        !RegExp(r'^[a-f0-9]{64}$').hasMatch(hash) ||
        !RegExp('^fallback-$hash[.](jpg|png|webp)\$').hasMatch(name)) {
      return cachedFallback();
    }
    final marker = await _file('offline-image-version');
    final current = await cachedFallback();
    if (current != null &&
        await marker.exists() &&
        await marker.readAsString() == hash) {
      return current;
    }
    final request = http.Request('GET', _endpoint('file', {'name': name}))
      ..followRedirects = false;
    final response = await _client
        .send(request)
        .timeout(const Duration(seconds: 10));
    if (response.statusCode != 200) {
      throw const HttpException('Fallback download failed.');
    }
    final buffer = BytesBuilder(copy: false);
    await for (final chunk in response.stream.timeout(
      const Duration(seconds: 8),
    )) {
      if (buffer.length + chunk.length > 5 * 1024 * 1024) {
        throw const FormatException('Fallback image is too large.');
      }
      buffer.add(chunk);
    }
    final bytes = buffer.takeBytes();
    if (sha256.convert(bytes).toString() != hash) {
      throw const FormatException('Fallback hash mismatch.');
    }
    final descriptor = await ui.ImmutableBuffer.fromUint8List(bytes);
    try {
      final image = await ui.ImageDescriptor.encoded(descriptor);
      image.dispose();
    } finally {
      descriptor.dispose();
    }
    final pending = await _file('offline-image.pending');
    await pending.writeAsBytes(bytes, flush: true);
    final file = await _file('offline-image');
    await pending.rename(file.path);
    await marker.writeAsString(hash, flush: true);
    return file;
  }

  Future<void> report(Json body) async {
    if (_deviceToken.isEmpty &&
        !['localhost', '127.0.0.1', '::1'].contains(origin.host)) {
      throw const HttpException('TV playback reporting credential is missing.');
    }
    final response = await _client
        .post(
          _endpoint('screen-playback'),
          headers: {
            'Content-Type': 'application/json',
            if (_deviceToken.isNotEmpty) 'X-Signage-Device': _deviceToken,
          },
          body: jsonEncode(body),
        )
        .timeout(const Duration(seconds: 4));
    if (_lastReportStatus != response.statusCode) {
      _lastReportStatus = response.statusCode;
      debugPrint('Signage playback report: HTTP ${response.statusCode}');
    }
    if (response.statusCode != 200) {
      throw HttpException(
        'Playback reporting failed: HTTP ${response.statusCode}',
      );
    }
  }

  void close() => _client.close();
}
