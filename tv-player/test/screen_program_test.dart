import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:signage_player/data/screen_program.dart';
import 'package:signage_player/data/screen_repository.dart';
import 'package:signage_player/player/player_model.dart';

void main() {
  final instant = DateTime.utc(2026, 12, 13, 18, 30);
  final media = {
    'id': 'shop',
    'url': '/api/banner.png',
    'active': true,
    'name': 'Shop banner',
    'type': 'image',
  };
  final shop = {
    'mode': 'shop',
    'shop': {'kind': 'asset', 'id': 'shop'},
  };
  final split = {
    'mode': 'split',
    'audio': 'stream',
    'splitPosition': 'shop-top',
    'topPaused': true,
    'topWindow': {'kind': 'youtube', 'playlistId': 'channel'},
    'bottomWindow': {
      'kind': 'shop',
      'shop': {'kind': 'asset', 'id': 'shop'},
    },
  };

  PublishedScreen build({
    Json? override,
    List<Json> slots = const [],
    Json asset = const {},
  }) => PublishedScreen(
    layout: {
      'revision': 8,
      'config': {'defaultLayout': shop, 'override': override, 'slots': slots},
    },
    settings: {
      'youtube_loop': false,
      'youtube_playlists':
          '[{"id":"channel","items":['
          '{"id":"one","url":"https://www.youtube.com/live/abcdefghijk","enabled":true},'
          '{"id":"two","url":"https://youtu.be/bbbbbbbbbbb","enabled":false},'
          '{"id":"three","url":"https://youtu.be/ccccccccccc","enabled":true}]}]',
    },
    playlists: const [],
    assets: [{...media, ...asset}],
    origin: Uri.parse('https://tv.example'),
  );

  test('split panes contain photos and preserve the configured video fit', () {
    final image = build(override: split, asset: {'scale_mode': 'cover'});
    expect(image.resolve(instant).panes.first.tracks.single.fit, 'contain');
    expect(build().resolve(instant).panes.single.tracks.single.fit, 'cover');
    final video = build(
      override: split,
      asset: {'type': 'video', 'scale_mode': 'stretch'},
    );
    expect(video.resolve(instant).panes.first.tracks.single.fit, 'stretch');
  });

  test(
    'manual split preserves visual ordering, pause, and enabled track order',
    () {
      final current = build(override: split).resolve(instant);
      expect(current.split, true);
      expect(current.revision, 8);
      final top = current.panes.first;
      expect(top.region, 'top');
      expect(top.tracks.single.source, 'https://tv.example/api/banner.png');
      expect(top.muted, true);
      final bottom = current.panes.last;
      expect(bottom.region, 'bottom');
      expect(bottom.paused, true);
      expect(bottom.muted, false);
      expect(bottom.loop, false);
      expect(bottom.tracks.map((track) => track.source), [
        'abcdefghijk',
        'ccccccccccc',
      ]);
      expect(current.rescue.single.title, 'Shop banner');
    },
  );

  test(
    'schedule ends exactly at its published end and returns to full screen',
    () {
      final start = instant.millisecondsSinceEpoch;
      final end = start + 60000;
      final config = build(
        slots: [
          {'start': start, 'end': end, 'layout': split},
        ],
      );
      expect(
        config.resolve(instant.subtract(const Duration(seconds: 1))).split,
        false,
      );
      expect(config.resolve(instant).split, true);
      expect(
        config.resolve(instant.add(const Duration(minutes: 1))).split,
        false,
      );
      expect(
        build(
          override: shop,
          slots: [
            {'start': start, 'end': end, 'layout': split},
          ],
        ).resolve(instant).split,
        false,
      );
    },
  );
  test('a failed video does not replace the published split layout', () async {
    final model = PlayerModel(_FixtureRepository(build(override: split)));
    addTearDown(model.dispose);
    await model.refresh();
    expect(model.program?.split, true);
    model.streamUnavailable();
    expect(model.program?.split, true);
    expect(model.program?.panes.first.tracks.single.title, 'Shop banner');
    expect(model.program?.panes.last.tracks.first.kind, TrackKind.youtube);
  });

  test('full-screen pause applies to both shop and live stream', () {
    for (final layout in [
      {...shop, 'topPaused': true},
      {
        'mode': 'live',
        'audio': 'stream',
        'stream': {'type': 'youtube', 'value': 'abcdefghijk'},
        'topPaused': true,
      },
    ]) {
      final pane = build(override: layout).resolve(instant).panes.single;
      expect(pane.region, 'full');
      expect(pane.paused, true);
      expect(pane.tracks, isNotEmpty);
    }
  });
}

class _FixtureRepository extends ScreenRepository {
  _FixtureRepository(this.screen) : super(screen.origin, http.Client());
  final PublishedScreen screen;

  @override
  Future<PublishedScreen> fetch() async => screen;

  @override
  Future<Never?> cacheFallback(Json fallback) async => null;
}
