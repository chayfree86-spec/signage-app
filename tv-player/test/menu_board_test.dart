import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:signage_player/data/screen_program.dart';
import 'package:signage_player/data/screen_repository.dart';
import 'package:signage_player/player/menu_board.dart';
import 'package:signage_player/player/player_model.dart';

void main() {
  test('A changed menu item is reported without waiting for a layout poll', () async {
    final reports = <Json>[];
    final client = MockClient((request) async {
      if (request.method == 'POST') {
        reports.add(object(jsonDecode(request.body)));
        return http.Response('{}', 200);
      }
      return http.Response('{"layout":{"revision":10,"config":{}}}', 200);
    });
    final model = PlayerModel(ScreenRepository(Uri.parse('http://localhost'), client));
    addTearDown(model.dispose);
    await model.refresh();

    void showItem(Json item, int seconds) {
      model.updateTrack('full', {
        'trackId': 'menu-live',
        'kind': 'menu',
        'state': 'playing',
        'seconds': seconds,
        'menuItem': item,
      });
    }

    final first = {'id': 1, 'name': 'Masala Chai', 'price': 20, 'categoryName': 'Breakfast', 'imageUrl': ''};
    final second = {...first, 'id': 2, 'name': 'Bun Maska', 'price': 40};
    showItem(first, 0);
    await Future<void>.delayed(Duration.zero);
    showItem(first, 1);
    showItem(second, 6);
    await Future<void>.delayed(Duration.zero);

    expect(
      reports.expand((report) => objects(report['tracks'])).map((track) => track['menuItem']),
      [first, second],
    );
  });

  test('PublishedScreen resolves menu- prefixed item even if type is image', () {
    final screen = PublishedScreen(
      origin: Uri.parse('https://tv.chaychaupal.com'),
      layout: {
        'revision': 10,
        'config': {
          'override': {
            'mode': 'shop',
            'shop': {'kind': 'playlist', 'id': 'p1'},
          },
        },
      },
      settings: const {},
      assets: const [],
      playlists: const [
        {
          'id': 'p1',
          'active': true,
          'items': [
            {
              'id': 'menu-aabe86e4-c894-4989-8761-7c9ee20567fa',
              'type': 'image',
              'url': 'https://posapi-v2.chaychaupal.com/api',
              'name': 'Chay Chaupal Live Menu',
              'active': true,
              'slide_duration': 25,
            },
          ],
        },
      ],
    );

    final program = screen.resolve(DateTime(2026, 12, 14, 19, 0));
    expect(program.panes.length, 1);
    expect(program.panes.first.tracks.length, 1);
    expect(program.panes.first.tracks.first.kind, TrackKind.menu);
    expect(program.panes.first.tracks.first.duration, 25);
  });

  test('MenuBoardWidget prefers 9:16 image_mobile and falls back to 16:9', () {
    final parsed = parseMenuBoardItems(
      origin: 'https://posapi-v2.chaychaupal.com',
      catDecoded: {
        'data': [
          {'id': 1, 'name': 'Breakfast'},
        ],
      },
      itemDecoded: {
        'data': [
          {
            'id': 1,
            'name': 'Masala Chai',
            'price': '20.00',
            'category_id': 1,
            'is_available': 1,
            'image_mobile': '/public/uploads/portrait.webp',
            'image_website': '/public/uploads/landscape.webp',
          },
          {
            'id': 2,
            'name': 'Bun Maska',
            'price': '40.00',
            'category_id': 1,
            'is_available': 1,
            'image_mobile': null,
            'image_website': '/public/uploads/bun_16_9.webp',
          },
          {
            'id': 3,
            'name': 'Extra Pav',
            'price': '10.00',
            'category_id': 1,
            'is_available': 1,
            'image': '["/public/uploads/pav.webp"]',
            'image_mobile': '',
            'image_website': '',
          },
        ],
      },
    );

    expect(parsed.length, 3);
    expect(parsed[0].imageUrl, 'https://posapi-v2.chaychaupal.com/public/uploads/portrait.webp');
    expect(parsed[0].isPortraitImage, true);
    expect(parsed[1].imageUrl, 'https://posapi-v2.chaychaupal.com/public/uploads/bun_16_9.webp');
    expect(parsed[1].isPortraitImage, false);
    expect(parsed[2].imageUrl, 'https://posapi-v2.chaychaupal.com/public/uploads/pav.webp');
    expect(parsed[2].isPortraitImage, false);
  });
}
