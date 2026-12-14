import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:signage_player/data/screen_program.dart';
import 'package:signage_player/data/screen_repository.dart';
import 'package:signage_player/player/playback_pane.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('TV images keep their aspect ratio within the decode limit', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(3840, 2160);
    addTearDown(tester.view.resetPhysicalSize);
    late ResizeImage resized;
    await tester.pumpWidget(
      Builder(
        builder: (context) {
          resized = tvImageProvider(
            context,
            const AssetImage('photo.png'),
          ) as ResizeImage;
          return const SizedBox.shrink();
        },
      ),
    );
    expect(resized.width, 1920);
    expect(resized.height, 1920);
    expect(resized.policy, ResizeImagePolicy.fit);
    expect(resized.allowUpscaling, isFalse);
  });

  test('publishes only a verified APK from the streamed download', () async {
    const channel = MethodChannel('plugins.flutter.io/path_provider');
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    final folder = await Directory.systemTemp.createTemp('signage-ota-test-');
    addTearDown(() async {
      messenger.setMockMethodCallHandler(channel, null);
      await folder.delete(recursive: true);
    });
    messenger.setMockMethodCallHandler(channel, (call) async {
      expect(call.method, 'getApplicationSupportDirectory');
      return folder.path;
    });
    const bytes = [1, 2, 3, 4];
    final client = MockClient.streaming((request, _) async {
      expect(request.url.queryParameters['action'], 'file');
      return http.StreamedResponse(
        Stream.fromIterable([bytes.take(2).toList(), bytes.skip(2).toList()]),
        200,
      );
    });
    final repository = ScreenRepository(
      Uri.parse('https://example.test'),
      client,
    );
    addTearDown(repository.close);

    final verified = await repository.downloadApk(
      ApkRelease('update.apk', sha256.convert(bytes).toString(), 2, '0.1.0'),
    );
    expect(await verified?.readAsBytes(), bytes);
    expect(
      await repository.downloadApk(
        ApkRelease('update.apk', 'wrong', 3, '0.1.0'),
      ),
      isNull,
    );
    expect(
      await folder.list().map((entry) => entry.uri.pathSegments.last).toList(),
      ['ota-update-2.apk'],
    );
  });
}
