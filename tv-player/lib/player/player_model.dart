import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';

import '../data/screen_program.dart';
import '../data/screen_repository.dart';

class PlayerModel extends ChangeNotifier {
  PlayerModel(this._repository);
  final ScreenRepository _repository;

  PublishedScreen? _published;
  DateTime? _lastContact;
  DateTime? _lastReportAt;
  String? _lastReportSignature;
  Timer? _poller;
  Timer? _ticker;
  bool _polling = false;
  bool _reporting = false;
  bool _reportQueued = false;
  bool _disposed = false;
  String? _failedStream;
  final _tracks = <String, Json>{};

  File? fallback;
  bool online = false;
  ScreenProgram? program;
  int? appVersionCode;
  String? appVersionName;
  bool _launcherReady = false;
  List<String>? _installedApps;
  Json? _appLaunchResult;
  int? get publishedVolume => _published?.playerVolume;
  int get playerRotation {
    final value = _published?.settings['player_rotation'];
    return value == 0 || value == 90 || value == 270 ? value as int : 90;
  }

  AppLaunchCommand? get pendingAppLaunch => _published?.appLaunch;
  ApkRelease? get pendingApkRelease => _published?.apkRelease;
  void setAppVersion(int code, String name) {
    appVersionCode = code;
    appVersionName = name;
    notifyListeners();
  }

  void setLauncherReady(bool ready) {
    _launcherReady = ready;
    unawaited(_report());
  }

  void setInstalledApps(List<String> packages) {
    _installedApps = packages;
    unawaited(_report());
  }

  void setLaunchResult(int id, String status) {
    _appLaunchResult = {'id': id, 'status': status};
    unawaited(_report());
  }

  TrackNavigation? navigationFor(String region) {
    final command = _published?.navigation;
    return command?.region == region ? command : null;
  }

  Future<void> start() async {
    fallback = await _repository.cachedFallback().catchError(
      (Object _) => null,
    );
    if (_disposed) return;
    notifyListeners();
    unawaited(refresh());
    _poller = Timer.periodic(
      const Duration(seconds: 12),
      (_) => unawaited(refresh()),
    );
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) => _apply());
  }

  Future<void> refresh() async {
    if (_polling || _disposed) return;
    _polling = true;
    try {
      final updated = await _repository.fetch();
      if (_disposed) return;
      _published = updated;
      _lastContact = DateTime.now();
      _apply();
      try {
        fallback = await _repository.cacheFallback(updated.fallback);
      } catch (_) {
        // Keep the last verified image when an update fails.
      }
    } catch (_) {
      _apply();
    } finally {
      _polling = false;
      unawaited(_report());
    }
  }

  void _apply() {
    if (_disposed) return;
    final now = DateTime.now();
    online =
        _lastContact != null &&
        now.difference(_lastContact!) < const Duration(seconds: 35);
    final current = _published?.resolve(now);
    program = current != null && _programKey(current) == _failedStream
        ? ScreenProgram(current.revision, [
            Pane('full', current.rescue, paused: current.panes.first.paused),
          ])
        : current;
    notifyListeners();
  }

  String _programKey(ScreenProgram program) =>
      '${program.revision}:${program.panes.map((pane) => pane.tracks.map((track) => track.identity).join('|')).join(':')}';

  void streamUnavailable() {
    final current = program;
    if (current == null ||
        current.split ||
        !current.panes.any((pane) => pane.wide)) {
      return;
    }
    _failedStream = _programKey(current);
    _apply();
  }

  void updateTrack(String region, Json? track) {
    final previous = _tracks[region];
    if (track == null) {
      _tracks.remove(region);
    } else {
      _tracks[region] = {...track, 'region': region};
    }
    if ((previous?['kind'] == 'menu' || track?['kind'] == 'menu') &&
        (previous?['trackId'] != track?['trackId'] ||
            previous?['kind'] != track?['kind'] ||
            previous?['state'] != track?['state'] ||
            previous?['menuItem'] != track?['menuItem'])) {
      unawaited(_report());
    }
  }

  Future<void> _report() async {
    final current = program;
    if (!online || current == null || _disposed) return;
    if (_reporting) {
      _reportQueued = true;
      return;
    }
    final now = DateTime.now();
    final tracks = current.panes
        .map((pane) => _tracks[pane.region])
        .whereType<Json>()
        .toList();
    final trackSignature = jsonEncode([
      for (final track in tracks)
        [
          track['region'],
          track['trackId'],
          if (track['kind'] == 'menu') ...[track['state'], track['menuItem']],
        ],
    ]);
    final signature =
        '${current.revision}:$trackSignature:$_launcherReady:$_installedApps:$_appLaunchResult';
    final due =
        _lastReportAt == null ||
        now.difference(_lastReportAt!) >= const Duration(seconds: 24);
    if (!due && signature == _lastReportSignature) return;
    _reporting = true;
    try {
      await _repository.report({
        'source': 'android',
        if (appVersionCode != null) 'appVersionCode': appVersionCode,
        if (appVersionName != null) 'appVersionName': appVersionName,
        'launcherReady': _launcherReady,
        if (_installedApps != null) 'installedApps': _installedApps,
        if (_appLaunchResult != null) 'appLaunchResult': _appLaunchResult,
        'layout':
            current.panes.every((pane) => pane.tracks.isEmpty) &&
                fallback != null
            ? 'fallback'
            : current.split
            ? 'split'
            : 'full',
        'revision': current.revision,
        'tracks': tracks,
      });
      _lastReportAt = DateTime.now();
      _lastReportSignature = signature;
    } catch (_) {
      // Reporting does not control playback.
    } finally {
      _reporting = false;
      if (_reportQueued) {
        _reportQueued = false;
        unawaited(_report());
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _poller?.cancel();
    _ticker?.cancel();
    _repository.close();
    super.dispose();
  }
}
