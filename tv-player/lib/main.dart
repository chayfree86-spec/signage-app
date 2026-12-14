import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

import 'data/screen_program.dart';
import 'data/screen_repository.dart';
import 'player/playback_pane.dart';
import 'player/player_model.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  PaintingBinding.instance.imageCache.maximumSizeBytes = 24 * 1024 * 1024;
  await SystemChrome.setPreferredOrientations([
    DeviceOrientation.landscapeLeft,
    DeviceOrientation.landscapeRight,
  ]);
  await SystemChrome.setEnabledSystemUIMode(SystemUiMode.immersiveSticky);
  const server = String.fromEnvironment(
    'SIGNAGE_SERVER_URL',
    defaultValue: 'https://tv.chaychaupal.com',
  );
  runApp(
    SignageApp(repository: ScreenRepository(Uri.parse(server), http.Client())),
  );
}

class SignageApp extends StatefulWidget {
  const SignageApp({super.key, required this.repository});
  final ScreenRepository repository;
  @override
  State<SignageApp> createState() => _SignageAppState();
}

class _SignageAppState extends State<SignageApp> with WidgetsBindingObserver {
  static const _appsChannel = MethodChannel('com.chaychaupal.signage_player/apps');
  static const _updaterChannel = MethodChannel('com.chaychaupal.signage_player/updater');
  late final PlayerModel _model;
  int? _lastLaunchedCommandId;
  int? _attemptedUpdateVersionCode;
  bool _updatingApk = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _model = PlayerModel(widget.repository);
    _model.addListener(_handleModelChange);
    unawaited(_loadAppVersion());
    didChangeAppLifecycleState(
      WidgetsBinding.instance.lifecycleState ?? AppLifecycleState.detached,
    );
    unawaited(_model.start());
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final ready = state == AppLifecycleState.resumed;
    _model.setLauncherReady(ready);
    if (ready) unawaited(_scanApps());
  }

  Future<void> _scanApps() async {
    try {
      final packages = await _appsChannel.invokeListMethod<String>(
        'getInstalledApps',
      );
      if (mounted && packages != null) _model.setInstalledApps(packages);
    } catch (_) {
      // The launcher list is optional on platforms without the Android channel.
    }
  }

  Future<void> _loadAppVersion() async {
    try {
      final info = await _updaterChannel.invokeMapMethod<String, dynamic>('getAppInfo');
      final code = info?['versionCode'];
      final name = info?['versionName'];
      if (code is int && name is String && mounted) {
        _model.setAppVersion(code, name);
      }
    } catch (_) {
      // Ignore on unsupported platforms.
    }
  }

  void _handleModelChange() {
    final command = _model.pendingAppLaunch;
    if (_model.online &&
        command != null &&
        _lastLaunchedCommandId != command.id) {
      _lastLaunchedCommandId = command.id;
      unawaited(_launch(command));
    }

    final release = _model.pendingApkRelease;
    final currentCode = _model.appVersionCode;
    if (release != null &&
        currentCode != null &&
        release.versionCode > currentCode &&
        !_updatingApk &&
        _attemptedUpdateVersionCode != release.versionCode) {
      _attemptedUpdateVersionCode = release.versionCode;
      unawaited(_runOtaUpdate(release));
    }
  }

  Future<void> _launch(AppLaunchCommand command) async {
    var status = 'failed';
    try {
      status =
          await _appsChannel.invokeMethod<String>('launchApp', {
            'packageName': command.packageName,
          }) ??
          status;
    } catch (_) {
      // Send the failure result through the normal TV status report.
    }
    if (mounted) _model.setLaunchResult(command.id, status);
  }

  Future<void> _runOtaUpdate(ApkRelease release) async {
    _updatingApk = true;
    try {
      final apkFile = await widget.repository.downloadApk(release);
      if (apkFile == null) return;
      await _updaterChannel.invokeMethod<bool>('installApk', {'path': apkFile.path});
    } catch (_) {
      // Next poll or app restart will retry if needed.
    } finally {
      _updatingApk = false;
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _model.removeListener(_handleModelChange);
    _model.dispose();
    super.dispose();
  }

  Widget _pane(Pane pane) => PlaybackPane(
    key: ValueKey(pane.region),
    pane: pane,
    navigation: _model.navigationFor(pane.region),
    volume: _model.publishedVolume ?? 100,
    onSample: (sample) => _model.updateTrack(pane.region, sample),
    onStreamUnavailable: _model.streamUnavailable,
  );

  Widget _render() {
    final program = _model.program;
    if (!_model.online ||
        program == null ||
        program.panes.every((pane) => pane.tracks.isEmpty)) {
      final fallback = _model.fallback;
      if (fallback != null) {
        return Image(
          image: tvImageProvider(context, FileImage(fallback)),
          fit: BoxFit.contain,
          width: double.infinity,
          height: double.infinity,
          gaplessPlayback: true,
          errorBuilder: (_, _, _) => const _Standby(),
        );
      }
      return const _Standby();
    }
    if (!program.split) return _pane(program.panes.first);
    return LayoutBuilder(
      builder: (context, constraints) {
        final wideHeight = (constraints.maxWidth * 9 / 16)
            .clamp(0.0, constraints.maxHeight / 2)
            .toDouble();
        return Column(
          children: [
            for (final pane in program.panes)
              if (pane.wide &&
                  program.panes.where((item) => item.wide).length == 1)
                SizedBox(
                  key: ValueKey(pane.region),
                  height: wideHeight,
                  width: double.infinity,
                  child: _pane(pane),
                )
              else
                Expanded(
                  key: ValueKey(pane.region),
                  child: SizedBox(width: double.infinity, child: _pane(pane)),
                ),
          ],
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Chay Signage TV',
    debugShowCheckedModeBanner: false,
    theme: ThemeData.dark(),
    home: Scaffold(
      backgroundColor: Colors.black,
      body: ListenableBuilder(
        listenable: _model,
        builder: (_, _) => RotatedBox(
          quarterTurns: _model.playerRotation == 270
              ? 3
              : _model.playerRotation == 0
              ? 0
              : 1,
          child: Stack(
            fit: StackFit.expand,
            children: [
              _render(),
              if (_model.appVersionName != null)
                Positioned(
                  right: 10,
                  bottom: 8,
                  child: IgnorePointer(
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.black54,
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        child: Text(
                          'v${_model.appVersionName}+${_model.appVersionCode ?? ''}',
                          style: const TextStyle(
                            color: Colors.white60,
                            fontSize: 10,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _Standby extends StatelessWidget {
  const _Standby();

  @override
  Widget build(BuildContext context) => Center(
    child: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Image.asset('assets/chaupal-tv-icon.png', width: 72, height: 72, semanticLabel: 'Chay Chaupal TV'),
        SizedBox(height: 20),
        Text(
          'Chay Signage TV',
          style: TextStyle(
            color: Colors.white,
            fontSize: 20,
            fontWeight: FontWeight.w600,
          ),
        ),
        SizedBox(height: 8),
        Text(
          'Waiting for screen content',
          style: TextStyle(color: Colors.white60, fontSize: 12),
        ),
      ],
    ),
  );
}
