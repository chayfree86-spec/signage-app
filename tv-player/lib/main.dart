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
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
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

class _SignageAppState extends State<SignageApp> {
  static const _appsChannel = MethodChannel('com.chaychaupal.signage_player/apps');
  late final PlayerModel _model;
  int? _lastLaunchedCommandId;

  @override
  void initState() {
    super.initState();
    _model = PlayerModel(widget.repository);
    _model.addListener(_handleModelChange);
    unawaited(_model.start());
  }

  void _handleModelChange() {
    final command = _model.pendingAppLaunch;
    if (command == null || _lastLaunchedCommandId == command.id) return;
    _lastLaunchedCommandId = command.id;
    unawaited(
      _appsChannel
          .invokeMethod<bool>('launchApp', {'packageName': command.packageName})
          .catchError((Object _) => false),
    );
  }

  @override
  void dispose() {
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
        return Image.file(
          fallback,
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
      body: ListenableBuilder(listenable: _model, builder: (_, _) => _render()),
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
