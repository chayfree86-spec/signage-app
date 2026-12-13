import { useEffect, useRef, useState } from 'react';
import YouTube, { type YouTubePlayer } from 'react-youtube';
import { Pause, Play } from 'lucide-react';
import type { MediaItem, SignageSettings, YouTubePlaylist } from '@/lib/db';
import { navigationForRegion, selectShopMedia, type LayoutConfig, type ScreenLayout, type StreamSource, type WindowSource } from '@/lib/screenLayout';
import { getYouTubeId } from './YouTubeControl';
import SignagePreview from './SignagePreview';
import { usePlaybackSample } from '@/lib/ScreenPlaybackStatus';

interface StreamProps {
  source: StreamSource;
  muted: boolean;
  onFailure: () => void;
  paused?: boolean;
  region?: 'top' | 'bottom' | 'full';
  navigation?: { id: number; from: string; target: string } | null;
  trackId?: string;
  previous?: string | null;
  next?: string | null;
}

function HlsPlayback({ source, muted, onFailure, region = 'full', trackId, previous, next }: StreamProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  usePlaybackSample(region, () => {
    const video = videoRef.current;
    return { title: 'HLS live stream', kind: 'hls' as const, media: source.value, fit: 'contain',
      trackId, previous: previous ?? null, next: next ?? null,
      seconds: video?.currentTime ?? 0,
      state: !video || video.readyState < 2 ? 'loading' : video.ended ? 'ended' : video.paused ? 'paused' : 'playing' };
  });

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let disposed = false;
    let disposePlayer = () => {};
    let stallTimer = 0;
    const watchStall = () => {
      window.clearTimeout(stallTimer);
      stallTimer = window.setTimeout(onFailure, 18_000);
    };
    const clearStall = () => window.clearTimeout(stallTimer);
    watchStall();
    video.addEventListener('playing', clearStall);
    video.addEventListener('waiting', watchStall);
    video.addEventListener('error', onFailure);
    const start = () => {
      void video.play().catch(() => {
        video.muted = true;
        return video.play();
      }).catch(onFailure);
    };

    void import('hls.js').then(({ default: Hls }) => {
      if (disposed) return;
      if (Hls.isSupported()) {
        const player = new Hls();
        disposePlayer = () => player.destroy();
        player.on(Hls.Events.ERROR, (_event, error) => { if (error.fatal && !disposed) onFailure(); });
        player.on(Hls.Events.MANIFEST_PARSED, start);
        player.loadSource(source.value);
        player.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = source.value;
        start();
      } else {
        onFailure();
      }
    }).catch(() => { if (!disposed) onFailure(); });

    return () => {
      disposed = true;
      clearStall();
      video.removeEventListener('playing', clearStall);
      video.removeEventListener('waiting', watchStall);
      video.removeEventListener('error', onFailure);
      disposePlayer();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [source.value, onFailure]);

  return <video ref={videoRef} className="h-full w-full object-contain" muted={muted} autoPlay playsInline controls onEnded={onFailure} aria-label="HLS live stream" />;
}

interface YouTubeCheckpoint {
  videoId: string;
  seconds: number;
}

function readYouTubeCheckpoint(key: string): YouTubeCheckpoint | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null');
    return value && typeof value.videoId === 'string' && Number.isFinite(value.seconds) && value.seconds >= 0
      ? value : null;
  } catch {
    return null;
  }
}

function saveYouTubeCheckpoint(key: string, value: YouTubeCheckpoint | null) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value));
    else sessionStorage.removeItem(key);
  } catch {
    // Playback remains available when browser storage is disabled.
  }
}

interface YouTubeStreamProps extends StreamProps {
  onEnded?: (player: YouTubePlayer) => void;
  onStarted?: () => void;
  loop?: boolean;
  resumeKey: string;
  title?: string;
}

function YouTubePlayback({ source, muted, onFailure, paused = false, onEnded, onStarted, loop = true, resumeKey, title, region = 'full', trackId, previous, next, navigation }: YouTubeStreamProps) {
  const playerRef = useRef<YouTubePlayer | null>(null);
  const [initialVideo] = useState(() => {
    const checkpoint = readYouTubeCheckpoint(resumeKey);
    return { id: source.value, seconds: checkpoint?.videoId === source.value ? Math.floor(checkpoint.seconds) : 0 };
  });
  const initialId = initialVideo.id;
  const loadedId = useRef(initialId);
  const timeoutRef = useRef<number>(0);
  const playingId = useRef<string | null>(null);
  const failureRef = useRef(onFailure);
  failureRef.current = onFailure;
  const lastNavigationIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!navigation || navigation.id === lastNavigationIdRef.current) return;
    lastNavigationIdRef.current = navigation.id;
    // Queue owner applies navigation; acknowledge only its selected target.
    if ((trackId ?? source.value) !== navigation.target) {
      lastNavigationIdRef.current = null;
    }
  }, [navigation, source.value, trackId]);
  usePlaybackSample(region, async () => {
    const player = playerRef.current;
    const label = title || `YouTube · ${source.value}`;
    if (!player) return { title: label, kind: 'youtube' as const, media: source.value, trackId, previous: previous ?? null, next: next ?? null, navigationId: lastNavigationIdRef.current, seconds: 0, state: 'loading' as const };
    const [state, seconds] = await Promise.all([player.getPlayerState(), player.getCurrentTime()]);
    return { title: label, kind: 'youtube' as const, media: source.value, trackId, previous: previous ?? null, next: next ?? null, navigationId: lastNavigationIdRef.current, seconds: Number.isFinite(seconds) ? seconds : 0,
      state: state === 1 ? 'playing' as const : state === 2 ? 'paused' as const : state === 0 ? 'ended' as const : 'loading' as const };
  });


  useEffect(() => {
    if (!paused) timeoutRef.current = window.setTimeout(() => failureRef.current(), 22_000);
    return () => window.clearTimeout(timeoutRef.current);
  }, [source.value, paused]);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (loadedId.current !== source.value) {
      loadedId.current = source.value;
      player.mute();
      const checkpoint = readYouTubeCheckpoint(resumeKey);
      const request = { videoId: source.value, startSeconds: checkpoint?.videoId === source.value ? checkpoint.seconds : 0 };
      if (paused) player.cueVideoById(request);
      else player.loadVideoById(request);
    } else if (paused) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
  }, [source.value, paused, resumeKey]);

  useEffect(() => {
    let disposed = false;
    const savePosition = async () => {
      const player = playerRef.current;
      if (!player || playingId.current !== source.value) return;
      try {
        const seconds = await player.getCurrentTime();
        if (!disposed && playingId.current === source.value && seconds > 0) {
          saveYouTubeCheckpoint(resumeKey, { videoId: source.value, seconds });
        }
      } catch {
        // The player can be between tracks or closing.
      }
    };
    const timer = window.setInterval(() => void savePosition(), 1000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [resumeKey, source.value]);

  useEffect(() => {
    if (muted) playerRef.current?.mute();
    else playerRef.current?.unMute();
  }, [muted]);

  return (
    <YouTube
      videoId={initialId}
      className="h-full w-full"
      iframeClassName="block h-full w-full border-0"
      opts={{ width: '100%', height: '100%', playerVars: { playsinline: 1, controls: 1, origin: window.location.origin, start: initialVideo.seconds } }}
      onReady={({ target }) => {
        playerRef.current = target;
        target.mute();
        if (source.value !== loadedId.current) {
          loadedId.current = source.value;
          const checkpoint = readYouTubeCheckpoint(resumeKey);
          const request = { videoId: source.value, startSeconds: checkpoint?.videoId === source.value ? checkpoint.seconds : 0 };
          if (paused) target.cueVideoById(request);
          else target.loadVideoById(request);
        } else if (!paused) {
          target.playVideo();
        }
      }}
      onPlay={() => {
        playingId.current = source.value;
        window.clearTimeout(timeoutRef.current);
        if (!muted) playerRef.current?.unMute();
        onStarted?.();
      }}
      onError={() => {
        playingId.current = null;
        saveYouTubeCheckpoint(resumeKey, null);
        window.clearTimeout(timeoutRef.current);
        failureRef.current();
      }}
      onEnd={({ target }) => {
        playingId.current = null;
        saveYouTubeCheckpoint(resumeKey, null);
        window.clearTimeout(timeoutRef.current);
        if (onEnded) onEnded(target);
        else if (loop && !paused) {
          target.seekTo(0, true);
          target.playVideo();
        }
      }}
    />
  );
}

interface LayoutPlaybackProps {
  layout: ScreenLayout;
  media: MediaItem[];
  settings: SignageSettings;
  transition?: string;
  muted?: boolean;
  fallbackUrl?: string | null;
  playlists?: import('@/lib/db').Playlist[];
  assets?: MediaItem[];
  activeItems?: MediaItem[];
  topPaused?: boolean;
  bottomPaused?: boolean;
  showWindowControls?: boolean;
  layoutConfig?: LayoutConfig | null;
}

function parseYouTubePlaylists(raw?: string): YouTubePlaylist[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function YouTubePlaylistPlayback({ playlistId, position, region, settings, muted, paused, onFailure, navigation }: { playlistId: string; position: string; region: 'top' | 'bottom'; settings: SignageSettings; muted: boolean; paused: boolean; onFailure: () => void; navigation?: { id: number; from: string; target: string } | null }) {
  const playlists = parseYouTubePlaylists(settings.youtube_playlists);
  const playlist = playlists.find(item => item.id === playlistId) ?? playlists[0];
  const tracks = (playlist?.items ?? []).flatMap(item => {
    const id = item.enabled ? getYouTubeId(item.url) : null;
    return id ? [{ id, title: item.title }] : [];
  });
  const videoIds = tracks.map(track => track.id);
  const resumeKey = `signage-youtube:${window.location.pathname}:${position}:${playlistId}`;
  const restoredIndex = () => Math.max(0, videoIds.indexOf(readYouTubeCheckpoint(resumeKey)?.videoId ?? ''));
  const [index, setIndex] = useState(restoredIndex);
  const consecutiveFailures = useRef(0);
  const seenQueue = videoIds.join(',');
  useEffect(() => {
    setIndex(restoredIndex());
    consecutiveFailures.current = 0;
  }, [seenQueue, resumeKey]);

  const activeIndex = index % Math.max(videoIds.length, 1);
  const videoId = videoIds[activeIndex];
  const lastNavigationIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (!navigation || navigation.id === lastNavigationIdRef.current) return;
    lastNavigationIdRef.current = navigation.id;
    if (!videoId || videoId !== navigation.from) return;
    const targetIndex = videoIds.indexOf(navigation.target);
    if (targetIndex < 0 || targetIndex === activeIndex) return;
    saveYouTubeCheckpoint(resumeKey, { videoId: navigation.target, seconds: 0 });
    setIndex(targetIndex);
  }, [navigation, videoId, videoIds, activeIndex, resumeKey]);
  if (!videoId) {
    return <div className="grid h-full place-items-center bg-zinc-950 p-4 text-center text-xs text-zinc-500">No YouTube videos in this playlist.</div>;
  }
  const previousId = videoIds.length > 1 ? videoIds[(activeIndex - 1 + videoIds.length) % videoIds.length] : null;
  const nextId = videoIds.length > 1 ? videoIds[(activeIndex + 1) % videoIds.length] : null;

  return (
    <YouTubePlayback
      source={{ type: 'youtube', value: videoId }}
      resumeKey={resumeKey}
      title={tracks[activeIndex]?.title}
      region={region}
      muted={muted}
      paused={paused}
      trackId={videoId}
      previous={previousId}
      next={nextId}
      navigation={navigation}
      onStarted={() => { consecutiveFailures.current = 0; }}
      onEnded={player => {
        if (paused || (activeIndex === videoIds.length - 1 && settings.youtube_loop === false)) return;
        const nextIndex = (activeIndex + 1) % videoIds.length;
        if (videoIds[nextIndex] === videoId) {
          player.seekTo(0, true);
          player.playVideo();
        }
        saveYouTubeCheckpoint(resumeKey, { videoId: videoIds[nextIndex], seconds: 0 });
        setIndex(nextIndex);
      }}
      onFailure={() => {
        const loop = settings.youtube_loop !== false;
        let next = activeIndex + 1;
        while (next < activeIndex + videoIds.length && (loop || next < videoIds.length)
          && videoIds[next % videoIds.length] === videoId) next += 1;
        consecutiveFailures.current += next - activeIndex;
        if (consecutiveFailures.current >= videoIds.length || (!loop && next >= videoIds.length)) onFailure();
        else setIndex(next % videoIds.length);
      }}
    />
  );
}

export default function LayoutPlayback(props: LayoutPlaybackProps) {
  const { layout } = props;
  const stream = layout.mode !== 'shop' ? layout.stream : null;
  const streamKey = stream ? `${stream.type}:${stream.value}` : null;
  const windowKey = [
    layout.topWindow?.kind ?? '',
    layout.topWindow?.kind === 'youtube' ? layout.topWindow.playlistId : layout.topWindow?.shop?.id ?? '',
    layout.bottomWindow?.kind ?? '',
    layout.bottomWindow?.kind === 'youtube' ? layout.bottomWindow.playlistId : layout.bottomWindow?.shop?.id ?? '',
  ].join(':');
  return <LayoutRun key={`${streamKey}:${windowKey}`} {...props} stream={stream} />;
}

function LayoutRun({ layout, stream, media, settings, transition, muted, fallbackUrl, playlists = [], assets = [], activeItems = [], topPaused: topPausedProp, bottomPaused: bottomPausedProp, showWindowControls = true, layoutConfig }: LayoutPlaybackProps & { stream: StreamSource | null }) {
  const [failed, setFailed] = useState(false);
  const onFailure = useRef(() => setFailed(true)).current;
  const [topPausedState, setTopPausedState] = useState(false);
  const [bottomPausedState, setBottomPausedState] = useState(false);
  const topPaused = topPausedProp ?? layout.topPaused ?? topPausedState;
  const bottomPaused = bottomPausedProp ?? layout.bottomPaused ?? bottomPausedState;
  const setTopPaused = (updater: (value: boolean) => boolean) => setTopPausedState(updater);
  const setBottomPaused = (updater: (value: boolean) => boolean) => setBottomPausedState(updater);

  const pauseButton = (paused: boolean, onToggle: () => void, label: string) => (
    <button
      type="button"
      onClick={onToggle}
      aria-label={paused ? `Play ${label}` : `Pause ${label}`}
      title={paused ? `Play ${label}` : `Pause ${label}`}
      className="absolute right-2 top-2 z-20 grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-zinc-700 bg-black/70 text-white backdrop-blur transition-all hover:border-yellow-500/50 hover:text-yellow-400"
    >
      {paused ? <Play size={14} /> : <Pause size={14} />}
    </button>
  );

  const renderWindow = (source: WindowSource | undefined, position: 'top' | 'bottom') => {
    if (!source) return null;
    const region = layout.splitPosition === 'shop-top' ? (position === 'top' ? 'bottom' : 'top') : position;
    const paused = position === 'top' ? topPaused : bottomPaused;
    const toggle = position === 'top' ? () => setTopPaused(value => !value) : () => setBottomPaused(value => !value);
    if (source.kind === 'youtube') {
      const windowMuted = Boolean(muted) || layout.audio !== 'stream';
      return (
        <div className="relative aspect-video min-h-[200px] w-full shrink-0 overflow-hidden bg-black" aria-label={`${position} window YouTube`}>
          <YouTubePlaylistPlayback region={region} position={position} playlistId={source.playlistId} settings={settings} muted={windowMuted} paused={paused} onFailure={onFailure} navigation={layoutConfig ? navigationForRegion(layoutConfig, region) : null} />
          {showWindowControls && pauseButton(paused, toggle, `${position} window`)}
        </div>
      );
    }
    const shop = selectShopMedia(source.shop, playlists, assets, activeItems.length ? activeItems : media);
    const shopMuted = Boolean(muted) || layout.audio === 'muted' || (layout.audio === 'stream' && layout.mode === 'split');
    return (
      <div className="relative min-h-0 flex-1 overflow-hidden" aria-label={`${position} window shop media`}>
        {failed && !shop.items.some(item => item.active) && fallbackUrl
          ? <img src={fallbackUrl} alt="Offline fallback" className="h-full w-full object-contain" />
          : <SignagePreview
              embedded
              mediaList={shop.items}
              settings={{ ...settings, youtube_enabled: false, mute: Boolean(shopMuted) }}
              isFullscreen={false}
              onCloseFullscreen={() => {}}
              transitionStyle={shop.transition ?? transition}
              paused={paused}
              reportRegion={region}
              navigation={layoutConfig ? navigationForRegion(layoutConfig, region) : null}
            />}
        {showWindowControls && pauseButton(paused, toggle, `${position} window`)}
      </div>
    );
  };

  if (layout.mode === 'split' && (layout.topWindow || layout.bottomWindow)) {
    const top = layout.topWindow ?? { kind: 'shop', shop: layout.shop } as WindowSource;
    const bottom = layout.bottomWindow ?? { kind: 'shop', shop: layout.shop } as WindowSource;
    const shopFirst = layout.splitPosition === 'shop-top';
    return (
      <div className="flex h-full w-full flex-col overflow-hidden bg-black" aria-label="Split screen">
        {shopFirst ? <>{renderWindow(bottom, 'bottom')}{renderWindow(top, 'top')}</> : <>{renderWindow(top, 'top')}{renderWindow(bottom, 'bottom')}</>}
      </div>
    );
  }

  const showStream = Boolean(stream) && !failed;
  const showShop = !showStream || layout.mode === 'split';
  const streamMuted = muted || layout.audio !== 'stream';
  const shopMuted = muted || (showStream ? layout.audio !== 'shop' : layout.audio === 'muted');
  const shopFirst = layout.mode === 'split' && layout.splitPosition === 'shop-top';

  const streamRegion = layout.mode === 'split' ? (shopFirst ? 'bottom' : 'top') : 'full';
  const shopRegion = layout.mode === 'split' && showStream ? (shopFirst ? 'top' : 'bottom') : 'full';
  const streamPane = showStream && stream && (
    <div className={layout.mode === 'split'
      ? 'aspect-video min-h-[200px] w-full shrink-0 overflow-hidden bg-black'
      : 'flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black'}>
      <div className={layout.mode === 'split' ? 'h-full w-full' : 'aspect-video max-h-full min-h-[200px] w-full'}>
        {stream.type === 'youtube'
          ? <YouTubePlayback source={stream} region={streamRegion} resumeKey={`signage-youtube:${window.location.pathname}:full:${stream.value}`} muted={Boolean(streamMuted)} onFailure={onFailure} loop={settings.youtube_loop !== false} />
          : <HlsPlayback source={stream} region={streamRegion} muted={Boolean(streamMuted)} onFailure={onFailure} />}
      </div>
    </div>
  );

  const shopPane = showShop && (
    <div className="relative min-h-0 flex-1 overflow-hidden" aria-label="Shop media">
      {failed && !media.some(item => item.active) && fallbackUrl
        ? <img src={fallbackUrl} alt="Offline fallback" className="h-full w-full object-contain" />
        : <SignagePreview
            embedded
            mediaList={media}
            settings={{ ...settings, youtube_enabled: false, mute: Boolean(shopMuted) }}
            isFullscreen={false}
            onCloseFullscreen={() => {}}
            transitionStyle={transition}
            reportRegion={shopRegion}
            paused={Boolean(layout.topPaused)}
            navigation={layoutConfig ? navigationForRegion(layoutConfig, shopRegion) : null}
          />}
    </div>
  );

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-black" aria-label={showStream && showShop ? 'Split screen' : 'Full screen'}>
      {shopFirst ? <>{shopPane}{streamPane}</> : <>{streamPane}{shopPane}</>}
    </div>
  );
}
