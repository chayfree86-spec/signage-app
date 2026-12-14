import 'dart:convert';

typedef Json = Map<String, dynamic>;

Json object(Object? value) => value is Json ? value : const {};
List<Json> objects(Object? value) =>
    value is List ? value.whereType<Json>().toList() : const [];

List<Json> jsonList(Object? input) {
  if (input is! String || input.isEmpty) return objects(input);
  try {
    return objects(jsonDecode(input));
  } on FormatException {
    return const [];
  }
}

enum TrackKind { image, video, hls, youtube, menu }

class Track {
  const Track({
    required this.id,
    required this.title,
    required this.kind,
    required this.source,
    this.duration = 8,
    this.fit = 'cover',
    this.rotation = 0,
    this.overlay = '',
    this.transitionStyle = 'fade-scale',
    this.transitionDurationMs = 500,
  });

  final String id;
  final String title;
  final TrackKind kind;
  final String source;
  final int duration;
  final String fit;
  final double rotation;
  final String overlay;
  final String transitionStyle;
  final int transitionDurationMs;

  String get identity => '${kind.name}:$id:$source';
  bool get wide => kind == TrackKind.youtube || kind == TrackKind.hls;
}

class Pane {
  const Pane(
    this.region,
    this.tracks, {
    this.muted = true,
    this.paused = false,
    this.loop = true,
    this.selectedTrackId,
  });
  final String region;
  final List<Track> tracks;
  final bool muted;
  final bool paused;
  final bool loop;
  final String? selectedTrackId;
  bool get wide => tracks.isNotEmpty && tracks.first.wide;

  Track? adjacentTrack(int index, int step) {
    final target = index + step;
    if (tracks.length < 2) return null;
    if (!loop && (target < 0 || target >= tracks.length)) return null;
    return tracks[target % tracks.length];
  }
}

class TrackNavigation {
  const TrackNavigation(this.id, this.region, this.from, this.target);
  final int id;
  final String region;
  final String from;
  final String target;
}

class AppLaunchCommand {
  const AppLaunchCommand(this.id, this.packageName, this.appName);
  final int id;
  final String packageName;
  final String appName;
}

class ApkRelease {
  const ApkRelease(this.path, this.sha256, this.versionCode, this.versionName);
  final String path;
  final String sha256;
  final int versionCode;
  final String versionName;
}

class ScreenProgram {
  const ScreenProgram(this.revision, this.panes, {this.rescue = const []});
  final int? revision;
  final List<Pane> panes;
  final List<Track> rescue;
  bool get split => panes.length == 2;
}

class PublishedScreen {
  const PublishedScreen({
    required this.layout,
    required this.settings,
    required this.playlists,
    required this.assets,
    required this.origin,
  });

  final Json layout;
  final Json settings;
  final List<Json> playlists;
  final List<Json> assets;
  final Uri origin;

  Json get _config => object(layout['config']);
  Json get fallback => object(_config['fallback']);
  TrackNavigation? get navigation {
    final entry = object(_config['playerNavigation']);
    final id = entry['id'];
    final region = entry['region'];
    final from = entry['from'];
    final target = entry['target'];
    return id is int && region is String && from is String && target is String
        ? TrackNavigation(id, region, from, target)
        : null;
  }
  AppLaunchCommand? get appLaunch {
    final entry = object(_config['playerAppLaunch']);
    final id = entry['id'];
    final packageName = entry['packageName'];
    final appName = entry['appName'];
    return id is int && packageName is String && packageName.isNotEmpty
        ? AppLaunchCommand(id, packageName, appName is String ? appName : '')
        : null;
  }
  ApkRelease? get apkRelease {
    final entry = object(_config['playerApkRelease']);
    final path = entry['path'];
    final hash = entry['sha256'];
    final versionCode = entry['versionCode'];
    final versionName = entry['versionName'];
    return path is String &&
            path.isNotEmpty &&
            hash is String &&
            hash.isNotEmpty &&
            versionCode is int &&
            versionCode > 0
        ? ApkRelease(
            path,
            hash,
            versionCode,
            versionName is String ? versionName : '',
          )
        : null;
  }
  int? get playerVolume {
    final volume = _config['playerVolume'];
    return volume is int && volume >= 0 && volume <= 100 ? volume : null;
  }

  ScreenProgram resolve(DateTime now) {
    final slots = objects(_config['slots']);
    final timestamp = now.millisecondsSinceEpoch;
    final matching = slots
        .where(
          (slot) =>
              slot['start'] is num &&
              slot['end'] is num &&
              (slot['start'] as num) <= timestamp &&
              timestamp < (slot['end'] as num),
        )
        .firstOrNull;
    final selected = object(
      _config['override'] ?? matching?['layout'] ?? _config['defaultLayout'],
    );
    final revision = layout['revision'] as int?;
    final defaultShops = _shop(null, now);
    final mode = selected['mode'];
    if (mode == 'split') {
      var first = object(selected['topWindow']);
      var second = object(selected['bottomWindow']);
      final stream = object(selected['stream']);
      if (first.isEmpty && stream.isNotEmpty) {
        first = {'kind': 'stream', 'stream': stream};
      }
      if (first.isEmpty) first = {'kind': 'shop', 'shop': selected['shop']};
      if (second.isEmpty) second = {'kind': 'shop', 'shop': selected['shop']};
      final swap = selected['splitPosition'] == 'shop-top';
      final panes = [
        _pane(
          swap ? second : first,
          'top',
          selected,
          now,
          selected[swap ? 'bottomPaused' : 'topPaused'] == true,
        ),
        _pane(
          swap ? first : second,
          'bottom',
          selected,
          now,
          selected[swap ? 'topPaused' : 'bottomPaused'] == true,
        ),
      ];
      final shop = panes
          .where((pane) => !pane.wide && pane.tracks.isNotEmpty)
          .firstOrNull;
      return ScreenProgram(
        revision,
        panes,
        rescue: shop?.tracks ?? defaultShops,
      );
    }
    if (mode == 'live') {
      final track = _stream(object(selected['stream']));
      if (track != null) {
        final youtubePaused =
            track.kind == TrackKind.youtube && settings['youtube_paused'] == true;
        return ScreenProgram(revision, [
          Pane(
            'full',
            [track],
            muted: selected['audio'] != 'stream',
            paused: selected['topPaused'] == true || youtubePaused,
            loop:
                track.kind != TrackKind.youtube ||
                settings['youtube_loop'] != false,
          ),
        ], rescue: _shop(selected['shop'], now));
      }
    }
    if (selected.isEmpty && settings['youtube_enabled'] == true) {
      final tracks = _youtubeItems(settings['youtube_url']);
      if (tracks.isNotEmpty) {
        final youtubeActiveId = settings['youtube_active_id']?.toString();
        return ScreenProgram(revision, [
          Pane(
            'full',
            tracks,
            muted: settings['mute'] != false,
            paused: settings['youtube_paused'] == true,
            loop: settings['youtube_loop'] != false,
            selectedTrackId:
                youtubeActiveId != null && youtubeActiveId.isNotEmpty
                ? youtubeActiveId
                : null,
          ),
        ], rescue: defaultShops);
      }
    }
    return ScreenProgram(revision, [
      Pane(
        'full',
        selected.isEmpty ? defaultShops : _shop(selected['shop'], now),
        muted: selected.isEmpty
            ? settings['mute'] != false
            : selected['audio'] == 'muted',
        paused: selected['topPaused'] == true,
      ),
    ]);
  }

  Pane _pane(
    Json source,
    String region,
    Json selected,
    DateTime now,
    bool paused,
  ) {
    switch (source['kind']) {
      case 'youtube':
        final playlists = jsonList(settings['youtube_playlists']);
        final matching =
            playlists
                .where((p) => p['id'] == source['playlistId'])
                .firstOrNull ??
            playlists.firstOrNull;
        final youtubeActiveId = settings['youtube_active_id']?.toString();
        return Pane(
          region,
          _youtubeItems(matching?['items']),
          muted: selected['audio'] != 'stream',
          paused: paused || settings['youtube_paused'] == true,
          loop: settings['youtube_loop'] != false,
          selectedTrackId:
              youtubeActiveId != null && youtubeActiveId.isNotEmpty
              ? youtubeActiveId
              : null,
        );
      case 'stream':
        final track = _stream(object(source['stream']));
        return Pane(
          region,
          [?track],
          muted: selected['audio'] != 'stream',
          paused: paused,
        );
      default:
        return Pane(
          region,
          _shop(source['shop'], now, containImages: true),
          muted: selected['audio'] != 'shop',
          paused: paused,
        );
    }
  }

  Track? _stream(Json stream) {
    final raw = stream['value'];
    if (raw is! String) return null;
    if (stream['type'] == 'youtube') {
      final id = youtubeId(raw);
      return id == null
          ? null
          : Track(
              id: id,
              title: 'YouTube · $id',
              kind: TrackKind.youtube,
              source: id,
            );
    }
    final uri = Uri.tryParse(raw);
    if (stream['type'] != 'hls' ||
        uri?.scheme != 'https' ||
        uri!.host.isEmpty) {
      return null;
    }
    return Track(
      id: raw,
      title: 'HLS live stream',
      kind: TrackKind.hls,
      source: raw,
      fit: 'contain',
    );
  }

  List<Track> _youtubeItems(Object? raw) {
    var rows = jsonList(raw);
    if (rows.isEmpty && raw is String && youtubeId(raw) != null) {
      rows = [
        {'url': raw, 'enabled': true},
      ];
    }
    return [
      for (final row in rows)
        if (row['enabled'] == true)
          if (youtubeId(row['url']) case final String id)
            Track(
              id: row['id']?.toString() ?? id,
              title: row['title']?.toString() ?? 'YouTube · $id',
              kind: TrackKind.youtube,
              source: id,
            ),
    ];
  }

  List<Track> _shop(Object? source, DateTime now, {bool containImages = false}) {
    final choice = object(source);
    final selectedPlaylist = choice['kind'] == 'playlist'
        ? playlists
              .where((playlist) => playlist['id'] == choice['id'])
              .firstOrNull
        : _activePlaylist(now);
    final defaultTransitionStyle =
        selectedPlaylist?['transition_style']?.toString() ?? 'fade-scale';
    final defaultTransitionMs =
        (selectedPlaylist?['transition_duration'] as num?)
            ?.toInt()
            .clamp(200, 5000) ??
        500;
    final selected = choice['kind'] == 'asset'
        ? assets.where((asset) => asset['id'] == choice['id']).toList()
        : objects(selectedPlaylist?['items']);
    final output = <Track>[];
    for (final item in selected) {
      if (choice['kind'] != 'asset' && item['active'] != true) continue;
      final location = item['url'];
      if (location is! String || location.isEmpty) continue;
      final resolved = origin.resolve(location);
      if (!['https', 'http'].contains(resolved.scheme)) continue;
      final itemTransition = item['transition_style']?.toString();
      final itemDurationMs = (item['transition_duration'] as num?)
          ?.toInt()
          .clamp(200, 5000);
      final rawType = item['type']?.toString();
      final itemId = item['id']?.toString() ?? '';
      final kind = rawType == 'video'
          ? TrackKind.video
          : (rawType == 'menu' || itemId.startsWith('menu-'))
          ? TrackKind.menu
          : TrackKind.image;
      output.add(
        Track(
          id: item['id'].toString(),
          title: item['name']?.toString() ?? 'Shop media',
          kind: kind,
          source: resolved.toString(),
          duration:
              ((item['slide_duration'] ?? settings['slide_duration']) as num?)
                  ?.toInt()
                  .clamp(1, 86400) ??
              8,
          fit: containImages && kind == TrackKind.image
              ? 'contain'
              : item['scale_mode']?.toString() ?? 'cover',
          rotation: (item['rotation'] as num?)?.toDouble() ?? 0,
          overlay: item['overlay_text']?.toString() ?? '',
          transitionStyle:
              (itemTransition != null && itemTransition.isNotEmpty)
              ? itemTransition
              : defaultTransitionStyle,
          transitionDurationMs: itemDurationMs ?? defaultTransitionMs,
        ),
      );
    }
    return output;
  }

  Json? _activePlaylist(DateTime now) {
    final ist = now
        .toUtc()
        .add(const Duration(hours: 5, minutes: 30))
        .toIso8601String();
    final day = ist.substring(0, 10);
    final time = ist.substring(11, 16);
    bool includes(Object? from, Object? to, String value) =>
        from is! String ||
        from.isEmpty ||
        to is! String ||
        to.isEmpty ||
        (from.compareTo(value) <= 0 && to.compareTo(value) >= 0);
    return playlists
            .where(
              (p) =>
                  p['active'] == true &&
                  p['schedule_enabled'] == true &&
                  includes(
                    p['schedule_start_date'],
                    p['schedule_end_date'],
                    day,
                  ) &&
                  includes(
                    p['schedule_start_time'],
                    p['schedule_end_time'],
                    time,
                  ),
            )
            .firstOrNull ??
        playlists
            .where((p) => p['active'] == true && p['schedule_enabled'] != true)
            .firstOrNull ??
        playlists.where((p) => p['id'] == 'default-playlist').firstOrNull ??
        playlists.firstOrNull;
  }
}

String? youtubeId(Object? input) {
  if (input is! String) return null;
  final pattern = RegExp(r'^[A-Za-z0-9_-]{11}$');
  if (pattern.hasMatch(input)) return input;
  final url = Uri.tryParse(input);
  if (url == null || url.scheme != 'https') return null;
  final segments = url.pathSegments;
  final String? id;
  if (url.host == 'youtu.be') {
    id = segments.firstOrNull;
  } else if ([
    'youtube.com',
    'www.youtube.com',
    'm.youtube.com',
    'music.youtube.com',
  ].contains(url.host)) {
    id = url.path == '/watch'
        ? url.queryParameters['v']
        : segments.length == 2 &&
              ['live', 'embed', 'shorts', 'v'].contains(segments.first)
        ? segments.last
        : null;
  } else {
    return null;
  }
  return id != null && pattern.hasMatch(id) ? id : null;
}
