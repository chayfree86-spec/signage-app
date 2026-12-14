import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import YouTube, { type YouTubePlayer } from 'react-youtube';
import type { PlaybackReport, PlaybackTrack } from '@/lib/ScreenPlaybackStatus';
import type { PlaybackRegion } from '@/lib/screenLayout';

function targetSeconds(track: PlaybackTrack, sampledAt: number) {
  return track.seconds + (track.state === 'playing' ? Math.max(0, Date.now() - sampledAt) / 1000 : 0);
}

function YoutubeMirror({ track, sampledAt }: { track: PlaybackTrack; sampledAt: number }) {
  const [player, setPlayer] = useState<YouTubePlayer | null>(null);
  const opts = useMemo(() => ({
    width: '100%', height: '100%',
    playerVars: { controls: 0 as const, playsinline: 1 as const, disablekb: 1 as const },
  }), []);
  useEffect(() => {
    if (!player || track.state === 'loading') return;
    let active = true;
    void Promise.all([player.getCurrentTime(), player.getPlayerState()]).then(([seconds, state]) => {
      if (!active) return;
      const target = targetSeconds(track, sampledAt);
      if (Math.abs(seconds - target) > (track.state === 'playing' ? 2 : 0.5)) void player.seekTo(target, true);
      if (track.state === 'playing' && state !== 1) void player.playVideo();
      if (track.state !== 'playing' && state === 1) void player.pauseVideo();
    }).catch(() => {});
    return () => { active = false; };
  }, [player, sampledAt, track]);
  return <YouTube
    videoId={track.media}
    opts={opts}
    className="pointer-events-none h-full w-full"
    iframeClassName="h-full w-full"
    onReady={event => {
      void event.target.mute();
      if (track.state === 'paused' || track.state === 'ended') {
        void event.target.cueVideoById({ videoId: track.media, startSeconds: track.seconds });
      }
      setPlayer(event.target);
    }}
  />;
}

function VideoMirror({ track, sampledAt, url, style }: {
  track: PlaybackTrack; sampledAt: number; url: string; style: CSSProperties;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (track.kind !== 'hls' || video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = url;
      return;
    }
    let disposed = false;
    let release: (() => void) | undefined;
    void import('hls.js').then(({ default: Hls }) => {
      if (disposed || !Hls.isSupported()) return;
      const stream = new Hls();
      release = () => stream.destroy();
      stream.loadSource(url);
      stream.attachMedia(video);
    }).catch(() => {});
    return () => { disposed = true; release?.(); };
  }, [track.kind, url]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const update = () => {
      if (track.kind !== 'hls' && video.readyState > 0) {
        const target = Math.min(video.duration || Infinity, targetSeconds(track, sampledAt));
        if (Math.abs(video.currentTime - target) > (track.state === 'playing' ? 2 : 0.5)) video.currentTime = target;
      }
      if (track.state === 'playing' && video.paused) void video.play().catch(() => {});
      if (track.state !== 'playing') video.pause();
    };
    video.addEventListener('loadedmetadata', update);
    update();
    return () => video.removeEventListener('loadedmetadata', update);
  }, [track, sampledAt]);
  return <video ref={ref} muted playsInline preload="auto" className="h-full w-full" style={style} />;
}

function mediaUrl(track: PlaybackTrack): string | null {
  if (!track.media) return null;
  try {
    const url = new URL(track.media, window.location.origin);
    if (url.username || url.password) return null;
    if (track.kind === 'hls') return url.protocol === 'https:' ? url.href : null;
    if (url.pathname === '/api/index.php' && url.searchParams.get('action') === 'file' && url.searchParams.has('name')) {
      return new URL(url.pathname + url.search, window.location.origin).href;
    }
    return url.origin === window.location.origin ? url.href : null;
  } catch {
    return null;
  }
}

type PreviewImage = { url: string; title: string; style: CSSProperties };

function ImageMirror({ url, title, style }: PreviewImage) {
  const [visible, setVisible] = useState<PreviewImage | null>(null);
  const incoming = { url, title, style };
  const images = visible && visible.url !== url ? [visible, incoming] : [incoming];
  return <div className="relative h-full w-full">
    {images.map(image => <img
      key={image.url}
      className="absolute inset-0 h-full w-full"
      style={{ ...image.style, visibility: image.url === visible?.url ? 'visible' : 'hidden' }}
      src={image.url}
      alt={image.title}
      onLoad={() => {
        if (image.url === url) setVisible(incoming);
      }}
    />)}
  </div>;
}

export default function TvPlaybackPreview({ report, sampledAt, fallbackUrl, split, controls }: {
  report: PlaybackReport | null; sampledAt: number; fallbackUrl: string | null;
  split: boolean; controls: (region: PlaybackRegion) => ReactNode;
}) {
  if (report?.layout === 'fallback' && fallbackUrl) {
    return <img className="h-full w-full object-contain" src={fallbackUrl} alt="TV offline fallback" />;
  }
  const regions: PlaybackRegion[] = (report ? report.layout === 'split' : split) ? ['top', 'bottom'] : ['full'];
  const wide = (kind?: string) => kind === 'youtube' || kind === 'hls';
  const singleWide = report?.tracks.filter(track => wide(track.kind)).length === 1;
  return <div className="flex h-full flex-col overflow-hidden bg-black">
    {regions.map(region => {
      const track = report?.tracks.find(item => item.region === region);
      const fixedHeight = regions.length === 2 && singleWide && wide(track?.kind);
      const url = track && mediaUrl(track);
      const style: CSSProperties = {
        objectFit: track?.fit === 'contain' ? 'contain' : track?.fit === 'stretch' ? 'fill' : 'cover',
        transform: track?.rotation ? `rotate(${track.rotation}deg)` : undefined,
      };
      const youtube = track?.kind === 'youtube' && /^[\w-]{11}$/.test(track.media ?? '');
      return <section key={region} className={`flex min-h-0 w-full flex-col ${fixedHeight ? 'shrink-0' : 'flex-1'} ${regions.length === 2 && region === 'top' ? 'border-b border-zinc-800' : ''}`}>
        <div className={`min-h-0 overflow-hidden ${fixedHeight ? 'aspect-video' : 'flex-1'}`}>
        {track && youtube && <div className="flex h-full items-center"><div className="aspect-video w-full"><YoutubeMirror key={track.media} track={track} sampledAt={sampledAt} /></div></div>}
        {track?.kind === 'image' && url && <ImageMirror url={url} title={track.title} style={style} />}
        {track && (track.kind === 'video' || track.kind === 'hls') && url && <VideoMirror key={url} track={track} sampledAt={sampledAt} url={url} style={style} />}
        {track?.kind === 'menu' && (
          <div className="grid h-full place-items-center bg-gradient-to-br from-amber-950/60 via-zinc-950 to-black p-4 text-center">
            <div className="space-y-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-yellow-400">Live Website Menu</p>
              <p className="text-xs font-semibold text-white">{track.title}</p>
            </div>
          </div>
        )}
          {(!track || (!youtube && !url && track.kind !== 'menu')) && <div className="grid h-full place-items-center p-3 text-xs text-zinc-400">{track?.title ?? 'Waiting for TV playback'}</div>}
        </div>
        {controls(region)}
      </section>;
    })}
  </div>;
}
