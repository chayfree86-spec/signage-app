import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

import '../data/screen_program.dart';
import 'menu_board.dart';

ImageProvider<Object> tvImageProvider(
  BuildContext context,
  ImageProvider<Object> source,
) {
  final display = View.of(context).physicalSize;
  final maxSide = display.longestSide.round().clamp(1, 1920);
  return ResizeImage(
    source,
    width: maxSide,
    height: maxSide,
    policy: ResizeImagePolicy.fit,
  );
}

class PlaybackPane extends StatefulWidget {
  const PlaybackPane({
    super.key,
    required this.pane,
    this.navigation,
    required this.volume,
    required this.onSample,
    required this.onStreamUnavailable,
  });
  final Pane pane;
  final TrackNavigation? navigation;
  final int volume;
  final ValueChanged<Json?> onSample;
  final VoidCallback onStreamUnavailable;

  @override
  State<PlaybackPane> createState() => _PlaybackPaneState();
}

class _PlaybackPaneState extends State<PlaybackPane> {
  final _imageClock = Stopwatch();
  final _loadingClock = Stopwatch();
  VideoPlayerController? _video;
  YoutubePlayerController? _youtube;
  StreamSubscription<YoutubePlayerValue>? _youtubeEvents;
  Timer? _ticker;
  Timer? _retryTimer;
  int _index = 0;
  int _generation = 0;
  int _failures = 0;
  int? _lastNavigationId;
  bool _advanced = false;
  bool _ended = false;
  bool _imageReady = false;
  bool _statusPending = false;
  bool _unavailable = false;
  bool _youtubeHasPlayed = false;
  String _youtubeState = 'loading';
  Track? _displayedImage;
  Json? _menuItem;
  Track? get _track => widget.pane.tracks.elementAtOrNull(_index);

  @override
  void initState() {
    super.initState();
    final selectedId = widget.pane.selectedTrackId;
    if (selectedId != null) {
      final initial = widget.pane.tracks.indexWhere(
        (track) => track.id == selectedId,
      );
      if (initial >= 0) _index = initial;
    }
    _startTrack();
    _ticker = Timer.periodic(const Duration(milliseconds: 500), (_) => _tick());
  }

  @override
  void didUpdateWidget(covariant PlaybackPane oldWidget) {
    super.didUpdateWidget(oldWidget);
    final current = _track;
    if (_imageReady && current?.identity == _displayedImage?.identity) {
      _displayedImage = current;
    }
    final selectedChanged =
        widget.pane.selectedTrackId != oldWidget.pane.selectedTrackId &&
        widget.pane.selectedTrackId != null;
    if (!_sameQueue(oldWidget.pane.tracks, widget.pane.tracks)) {
      _lastNavigationId = widget.navigation?.id ?? _lastNavigationId;
      final selectedIndex = selectedChanged
          ? widget.pane.tracks.indexWhere(
              (track) => track.id == widget.pane.selectedTrackId,
            )
          : -1;
      final previous = oldWidget.pane.tracks.elementAtOrNull(_index)?.identity;
      final next = selectedIndex >= 0
          ? selectedIndex
          : widget.pane.tracks.indexWhere(
              (track) => track.identity == previous,
            );
      _index = next < 0 ? 0 : next;
      _failures = 0;
      _startTrack();
    } else if (selectedChanged && _applySelectedTrack()) {
      return;
    } else if (_applyNavigation()) {
      return;
    } else if (_unavailable && oldWidget.pane.paused && !widget.pane.paused) {
      _retrySource();
    } else if (oldWidget.pane.paused != widget.pane.paused ||
        oldWidget.pane.muted != widget.pane.muted) {
      unawaited(_applySettings());
    } else if (oldWidget.volume != widget.volume) {
      unawaited(_applyVolume());
    }
  }

  bool _applySelectedTrack() {
    final targetId = widget.pane.selectedTrackId;
    if (targetId == null) return false;
    final next = widget.pane.tracks.indexWhere((track) => track.id == targetId);
    if (next < 0 || next == _index) return false;
    _index = next;
    _failures = 0;
    _startTrack();
    return true;
  }

  bool _applyNavigation() {
    final command = widget.navigation;
    if (command == null || command.id == _lastNavigationId) return false;
    _lastNavigationId = command.id;
    if (_track?.id != command.from) return false;
    final next = widget.pane.tracks.indexWhere(
      (track) => track.id == command.target,
    );
    if (next < 0 || next == _index) return false;
    _index = next;
    _failures = 0;
    _startTrack();
    return true;
  }

  bool _sameQueue(List<Track> first, List<Track> second) {
    if (first.length != second.length) return false;
    for (var index = 0; index < first.length; index++) {
      if (first[index].identity != second[index].identity) return false;
    }
    return true;
  }

  void _startTrack() {
    _retryTimer?.cancel();
    final generation = ++_generation;
    _menuItem = null;
    _advanced = false;
    _ended = false;
    _unavailable = false;
    _imageReady = false;
    _youtubeHasPlayed = false;
    _youtubeState = 'loading';
    _loadingClock
      ..reset()
      ..start();
    _imageClock
      ..stop()
      ..reset();
    final track = _track;
    if (track?.kind != TrackKind.image) _displayedImage = null;
    if (_displayedImage == null) {
      widget.onSample(
        track == null
            ? null
            : {..._trackReport(track), 'seconds': 0, 'state': 'loading'},
      );
    }
    final previousVideo = _video;
    _video = null;
    if (previousVideo != null) unawaited(previousVideo.dispose());

    if (track?.kind == TrackKind.youtube) {
      final youtubeTrack = track!;
      if (_youtube != null) {
        unawaited(_startYoutube(youtubeTrack, generation));
        return;
      }
      final player = YoutubePlayerController(
        params: const YoutubePlayerParams(
          mute: true,
          showControls: false,
          pointerEvents: PointerEvents.none,
          showFullscreenButton: false,
          enableCaption: false,
        ),
      );
      _youtube = player;
      _youtubeEvents = player.stream.listen((event) {
        if (!mounted || _youtube != player) return;
        if (event.hasError) {
          debugPrint('Signage YouTube ${_track?.source}: ${event.error.name}');
          _move(failure: true);
          return;
        }
        if (event.playerState == PlayerState.ended && !_youtubeHasPlayed) {
          return;
        }
        final nextState = switch (event.playerState) {
          PlayerState.playing => 'playing',
          PlayerState.paused => 'paused',
          PlayerState.ended => 'ended',
          _ => 'loading',
        };
        if (nextState != _youtubeState) {
          _youtubeState = nextState;
          if (nextState == 'loading' && !widget.pane.paused) {
            _loadingClock
              ..reset()
              ..start();
          } else {
            _loadingClock.stop();
          }
          if (nextState == 'playing') {
            _youtubeHasPlayed = true;
            _failures = 0;
            unawaited(_applyVolume());
          }
        }
        if (event.playerState == PlayerState.ended && !widget.pane.paused) {
          _move();
        }
      });
      unawaited(_initializeYoutube(player, youtubeTrack, generation));
      return;
    }

    _closeYoutube();
    if (track?.kind == TrackKind.menu) {
      _imageReady = true;
      _loadingClock.stop();
      if (!widget.pane.paused) _imageClock.start();
      if (mounted) setState(() {});
    } else if (track?.kind == TrackKind.image) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && generation == _generation) {
          unawaited(_prepareImage(track!, generation));
        }
      });
    } else if (track?.kind == TrackKind.video || track?.kind == TrackKind.hls) {
      final player = VideoPlayerController.networkUrl(
        Uri.parse(track!.source),
        formatHint: track.kind == TrackKind.hls ? VideoFormat.hls : null,
      );
      _video = player;
      player.addListener(() {
        if (!mounted || generation != _generation) return;
        if (player.value.hasError) {
          _move(failure: true);
        } else if (player.value.isCompleted && !widget.pane.paused) {
          _move();
        }
      });
      unawaited(_initializeVideo(player, generation));
    }
  }

  Future<void> _prepareImage(Track track, int generation) async {
    var failed = false;
    try {
      await precacheImage(
        tvImageProvider(context, NetworkImage(track.source)),
        context,
        onError: (_, _) => failed = true,
      ).timeout(const Duration(seconds: 15));
    } on TimeoutException {
      failed = true;
    }
    if (!mounted || generation != _generation) return;
    if (failed) {
      _move(failure: true);
      return;
    }
    setState(() {
      _displayedImage = track;
      _imageReady = true;
      _failures = 0;
      if (!widget.pane.paused) _imageClock.start();
    });
    unawaited(_tick());
  }

  Future<void> _initializeYoutube(
    YoutubePlayerController player,
    Track track,
    int generation,
  ) async {
    try {
      await player.webViewController.setBackgroundColor(Colors.black);
      if (!mounted || _youtube != player) return;
      await player.initWithParams(params: player.params);
      if (!mounted || generation != _generation) return;
      await _startYoutube(track, generation);
    } catch (_) {
      if (mounted && _youtube == player) _move(failure: true);
    }
  }

  Future<void> _startYoutube(Track track, int generation) async {
    final player = _youtube!;
    try {
      await player.mute();
      if (!mounted || generation != _generation) return;
      // Controller updates can otherwise repeat the previous track's end event.
      player.update(playerState: PlayerState.unknown, error: YoutubeError.none);
      if (widget.pane.paused) {
        await player.cueVideoById(videoId: track.source);
      } else {
        await player.loadVideoById(videoId: track.source);
      }
    } catch (_) {
      if (mounted && generation == _generation) _move(failure: true);
    }
  }

  Future<void> _initializeVideo(
    VideoPlayerController player,
    int generation,
  ) async {
    try {
      await player.initialize().timeout(const Duration(seconds: 15));
      if (!mounted || generation != _generation) return;
      _failures = 0;
      await _applySettings();
      if (mounted && generation == _generation) setState(() {});
    } catch (_) {
      if (mounted && generation == _generation) _move(failure: true);
    }
  }

  Future<void> _applySettings() async {
    if (_imageReady && !widget.pane.paused) {
      _imageClock.start();
    } else {
      _imageClock.stop();
    }
    final video = _video;
    final youtube = _youtube;
    try {
      await _applyVolume();
      if (video?.value.isInitialized == true) {
        if (widget.pane.paused) {
          await video!.pause();
        } else if (!_ended) {
          await video!.play();
        }
      }
      if (youtube != null) {
        if (widget.pane.paused) {
          _loadingClock.stop();
        } else if (_youtubeState == 'loading') {
          _loadingClock.start();
        }
        if (widget.pane.paused) {
          await youtube.pauseVideo();
        } else if (!_ended) {
          await youtube.playVideo();
        }
      }
    } catch (_) {
      // The controller can be disposed when a published source changes.
    }
  }

  Future<void> _applyVolume() async {
    final generation = _generation;
    final video = _video;
    final youtube = _youtube;
    try {
      if (video?.value.isInitialized == true) {
        await video!.setVolume(widget.pane.muted ? 0 : widget.volume / 100);
      }
      if (youtube == null) return;
      if (widget.pane.muted ||
          widget.volume == 0 ||
          _youtubeState != 'playing') {
        await youtube.mute();
      } else {
        await youtube.setVolume(widget.volume);
        if (mounted &&
            generation == _generation &&
            !widget.pane.muted &&
            widget.volume > 0 &&
            _youtubeState == 'playing') {
          await youtube.unMute();
        }
      }
    } catch (_) {
      // The controller can be disposed when a published source changes.
    }
  }

  void _move({bool failure = false}) {
    if (_advanced || _track == null) return;
    _advanced = true;
    final generation = _generation;
    // Image decode errors can be reported during a build.
    scheduleMicrotask(() {
      if (!mounted || generation != _generation) return;
      if (failure) _failures++;
      final next = _index + 1;
      final count = widget.pane.tracks.length;
      if (_failures >= count) {
        setState(() => _unavailable = true);
        if (_track?.wide == true) {
          widget.onStreamUnavailable();
          _retryTimer = Timer(const Duration(seconds: 15), () {
            if (!mounted || generation != _generation || widget.pane.paused) {
              return;
            }
            setState(_retrySource);
          });
        }
      } else if (next >= count && !widget.pane.loop) {
        setState(() => _ended = true);
      } else {
        setState(() {
          _index = next % count;
          _startTrack();
        });
      }
    });
  }

  void _retrySource() {
    _closeYoutube();
    _index = 0;
    _failures = 0;
    _startTrack();
  }

  Future<void> _tick() async {
    final track = _track;
    if (_statusPending || track == null) return;
    final generation = _generation;
    if (_unavailable) {
      if (_displayedImage == null) widget.onSample(null);
      return;
    }
    if (_displayedImage != null && !_imageReady) return;
    if (track.kind == TrackKind.youtube &&
        _youtubeState == 'loading' &&
        !widget.pane.paused &&
        _loadingClock.elapsed > const Duration(seconds: 60)) {
      debugPrint('Signage YouTube ${track.source}: playback did not start.');
      _move(failure: true);
      return;
    }
    if ((track.kind == TrackKind.image || track.kind == TrackKind.menu) &&
        _imageClock.elapsed.inSeconds >= track.duration) {
      if (widget.pane.tracks.length > 1) {
        _move();
      } else {
        _imageClock.reset();
      }
    }
    _statusPending = true;
    try {
      final video = _video;
      final youtube = _youtube;
      final seconds = youtube != null && _youtubeState != 'loading'
          ? await youtube.currentTime.timeout(const Duration(seconds: 1))
          : video?.value.position.inMilliseconds != null
          ? video!.value.position.inMilliseconds / 1000
          : _imageClock.elapsed.inMilliseconds / 1000;
      if (!mounted || generation != _generation) return;
      final state = _ended
          ? 'ended'
          : widget.pane.paused
          ? 'paused'
          : youtube != null
          ? _youtubeState
          : video != null
          ? (video.value.isPlaying ? 'playing' : 'loading')
          : _imageReady
          ? 'playing'
          : 'loading';
      widget.onSample({
        ..._trackReport(track),
        'seconds': seconds.isFinite ? seconds : 0,
        'state': state,
      });
    } catch (_) {
      // Timing is sampled again at the next tick.
    } finally {
      _statusPending = false;
    }
  }

  Json _trackReport(Track track) => {
    'title': track.title,
    'kind': track.kind.name,
    'media': track.source,
    if (track.kind == TrackKind.menu && _menuItem != null) 'menuItem': _menuItem,
    'fit': track.fit,
    'rotation': track.rotation,
    if (track.id.length <= 160) 'trackId': track.id,
    'previous': widget.pane.adjacentTrack(_index, -1)?.id,
    'next': widget.pane.adjacentTrack(_index, 1)?.id,
    'navigationId': _lastNavigationId,
  };

  void _closeYoutube() {
    unawaited(_youtubeEvents?.cancel());
    _youtubeEvents = null;
    final player = _youtube;
    _youtube = null;
    if (player != null) unawaited(player.close());
  }

  @override
  void dispose() {
    _generation++;
    _ticker?.cancel();
    _retryTimer?.cancel();
    _closeYoutube();
    final video = _video;
    if (video != null) unawaited(video.dispose());
    widget.onSample(null);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final track = _track?.kind == TrackKind.image ? _displayedImage : _track;
    if (_unavailable && track?.wide == true) {
      return const ColoredBox(
        color: Colors.black,
        child: Center(
          child: Text(
            'Video unavailable. Retrying…',
            style: TextStyle(color: Colors.white70),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }
    if (track == null || (_unavailable && _displayedImage == null)) {
      return const ColoredBox(color: Colors.black);
    }
    final fit = switch (track.fit) {
      'contain' => BoxFit.contain,
      'stretch' => BoxFit.fill,
      _ => BoxFit.cover,
    };
    final youtube = _youtube;
    if (youtube != null) {
      return Center(
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: WebViewWidget.fromPlatformCreationParams(
            key: ObjectKey(youtube),
            // Keep video compositing in the native Android view hierarchy.
            params: AndroidWebViewWidgetCreationParams(
              controller: youtube.webViewController.platform,
              displayWithHybridComposition: true,
            ),
          ),
        ),
      );
    }
    final video = _video;
    final generation = _generation;
    final Widget media = switch (track.kind) {
      TrackKind.menu => MenuBoardWidget(
        key: ValueKey(generation),
        apiBaseUrl: track.source,
        title: track.title,
        paused: widget.pane.paused,
        onItemChanged: (item) {
          if (generation != _generation) return;
          _menuItem = item == null
              ? null
              : {
                  'id': item.id,
                  'name': item.name,
                  'price': item.price,
                  'categoryName': item.categoryName,
                  'imageUrl': item.imageUrl,
                };
        },
        transitionStyle: track.transitionStyle,
        transitionDurationMs: track.transitionDurationMs,
        transitionBuilder: (child, animation) =>
            buildSignageSlideTransition(child, animation, track.transitionStyle),
      ),
      TrackKind.image => Image(
        image: tvImageProvider(context, NetworkImage(track.source)),
        fit: fit,
        errorBuilder: (context, error, stack) {
          if (generation == _generation && _imageReady) _move(failure: true);
          return const SizedBox.expand();
        },
      ),
      _ when video?.value.isInitialized == true => FittedBox(
        key: ValueKey('video:${track.identity}'),
        fit: fit,
        clipBehavior: Clip.hardEdge,
        child: SizedBox(
          width: video!.value.size.width,
          height: video.value.size.height,
          child: VideoPlayer(video),
        ),
      ),
      _ => const SizedBox.expand(),
    };
    final transitionDuration = track.transitionStyle == 'none'
        ? Duration.zero
        : Duration(milliseconds: track.transitionDurationMs);
    return Stack(
      fit: StackFit.expand,
      children: [
        ClipRect(
          child: AnimatedSwitcher(
            duration: transitionDuration,
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeInCubic,
            transitionBuilder: (child, animation) => buildSignageSlideTransition(
              child,
              child.key is _ImageSlideKey
                  ? _ImageEntranceAnimation(animation)
                  : animation,
              track.transitionStyle,
            ),
            child: SizedBox.expand(
              key: track.kind == TrackKind.image
                  ? _ImageSlideKey(track.identity)
                  : ValueKey(track.identity),
              child: Transform.rotate(
                angle: track.rotation * math.pi / 180,
                child: media,
              ),
            ),
          ),
        ),
        if (track.overlay.isNotEmpty)
          Align(
            alignment: Alignment.bottomCenter,
            child: ColoredBox(
              color: Colors.black54,
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Text(
                  track.overlay,
                  textAlign: TextAlign.center,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

}

Widget buildSignageSlideTransition(
  Widget child,
  Animation<double> animation,
  String style,
) {
    switch (style) {
      case 'none':
        return child;
      case 'fade':
        return FadeTransition(opacity: animation, child: child);
      case 'slide-left':
        return SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(1, 0),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        );
      case 'slide-right':
        return SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(-1, 0),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        );
      case 'slide-up':
        return SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, 1),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        );
      case 'slide-down':
        return SlideTransition(
          position: Tween<Offset>(
            begin: const Offset(0, -1),
            end: Offset.zero,
          ).animate(animation),
          child: child,
        );
      case 'zoom':
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: Tween<double>(begin: 0.88, end: 1).animate(animation),
            child: child,
          ),
        );
      case 'zoom-out':
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: Tween<double>(begin: 1.14, end: 1).animate(animation),
            child: child,
          ),
        );
      case 'ken-burns':
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: Tween<double>(begin: 1.0, end: 1.06).animate(animation),
            child: child,
          ),
        );
      case 'rotate':
        return FadeTransition(
          opacity: animation,
          child: RotationTransition(
            turns: Tween<double>(begin: -0.04, end: 0).animate(animation),
            child: ScaleTransition(
              scale: Tween<double>(begin: 0.78, end: 1).animate(animation),
              child: child,
            ),
          ),
        );
      case 'flip-x':
        return AnimatedBuilder(
          animation: animation,
          child: child,
          builder: (context, content) {
            final angle = (1 - animation.value) * math.pi / 2;
            return Opacity(
              opacity: animation.value,
              child: Transform(
                alignment: Alignment.center,
                transform: Matrix4.identity()
                  ..setEntry(3, 2, 0.001)
                  ..rotateX(angle),
                child: content,
              ),
            );
          },
        );
      case 'flip-y':
        return AnimatedBuilder(
          animation: animation,
          child: child,
          builder: (context, content) {
            final angle = (1 - animation.value) * math.pi / 2;
            return Opacity(
              opacity: animation.value,
              child: Transform(
                alignment: Alignment.center,
                transform: Matrix4.identity()
                  ..setEntry(3, 2, 0.001)
                  ..rotateY(angle),
                child: content,
              ),
            );
          },
        );
      case 'blur-fade':
        return AnimatedBuilder(
          animation: animation,
          child: child,
          builder: (context, content) {
            final sigma = (1 - animation.value) * 8;
            return Opacity(
              opacity: animation.value,
              child: ImageFiltered(
                imageFilter: ImageFilter.blur(sigmaX: sigma, sigmaY: sigma),
                child: content,
              ),
            );
          },
        );
      case 'bounce-in':
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: CurvedAnimation(parent: animation, curve: Curves.elasticOut),
            child: child,
          ),
        );
      case 'swing-in':
        return FadeTransition(
          opacity: animation,
          child: SlideTransition(
            position: Tween<Offset>(
              begin: const Offset(0, -0.18),
              end: Offset.zero,
            ).animate(animation),
            child: RotationTransition(
              turns: Tween<double>(begin: -0.02, end: 0).animate(animation),
              child: child,
            ),
          ),
        );
      case 'wipe-left':
      case 'wipe-right':
      case 'wipe-up':
      case 'wipe-down':
      case 'curtain':
        return ClipRect(
          child: Align(
            alignment: switch (style) {
              'wipe-left' => Alignment.centerRight,
              'wipe-right' => Alignment.centerLeft,
              'wipe-up' => Alignment.bottomCenter,
              'wipe-down' => Alignment.topCenter,
              _ => Alignment.center,
            },
            widthFactor:
                (style == 'wipe-left' ||
                    style == 'wipe-right' ||
                    style == 'curtain')
                ? animation.value.clamp(0.01, 1.0)
                : 1,
            heightFactor: (style == 'wipe-up' || style == 'wipe-down')
                ? animation.value.clamp(0.01, 1.0)
                : 1,
            child: child,
          ),
        );
      case 'fade-scale':
      default:
        return FadeTransition(
          opacity: animation,
          child: ScaleTransition(
            scale: Tween<double>(begin: 0.95, end: 1).animate(animation),
            child: child,
          ),
        );
    }
}

class _ImageSlideKey extends ValueKey<String> {
  const _ImageSlideKey(super.value);
}

class _ImageEntranceAnimation extends Animation<double>
    with AnimationWithParentMixin<double> {
  _ImageEntranceAnimation(this.parent);

  @override
  final Animation<double> parent;

  // Keep the outgoing photo opaque behind the incoming transition.
  @override
  double get value =>
      parent.status == AnimationStatus.reverse ? 1 : parent.value;
}
