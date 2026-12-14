import { createPortal } from 'react-dom';
import { cloneElement, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { CalendarClock, ChevronDown, Image, LayoutTemplate, Pause, Play, RefreshCw, SkipBack, SkipForward } from 'lucide-react';
import type { MediaItem, Playlist, SignageSettings } from '@/lib/db';
import {
  addLayoutSlot, EMPTY_LAYOUT_CONFIG, formatIst, getActiveLayout, LAYOUT_LABELS, parseIstDateTime,
  parseStream, pauseKey, selectShopMedia, setPublishedPause, SHOP_LAYOUT,
  type LayoutConfig, type PlaybackRegion, type ScreenLayout, type ShopSource, type StreamSource, type WindowSource,
} from '@/lib/screenLayout';
import type { YouTubePlaylist } from '@/lib/db';
import { fallbackImageUrl, navigatePlayer, publishLayout, uploadFallbackImage } from '@/lib/screenLayoutStore';
import { usePublishedLayout } from '@/lib/usePublishedLayout';
import LayoutPlayback from './LayoutPlayback';
import { ScreenNowPlaying, TV_PLAYBACK_FRESH_MS, useTVPlayback } from '@/lib/ScreenPlaybackStatus';
import TvPlaybackPreview from './TvPlaybackPreview';
import LayoutCardPicker from './LayoutCardPicker';
import { ThemedDateTimePicker, ThemedFileButton, ThemedSelect, ThemedSlider } from './ThemedControls';

const field = 'min-w-0 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus-visible:outline-2 focus-visible:outline-yellow-400';
const secondary = 'rounded-lg border border-zinc-700 px-3.5 py-2.5 text-sm font-semibold hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-yellow-400 disabled:opacity-40';
const primary = 'flex items-center justify-center gap-2 rounded-lg bg-yellow-400 px-4 py-2.5 text-sm font-bold text-black hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-yellow-200 disabled:opacity-40';

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="grid gap-1.5 text-sm text-zinc-300"><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>;
}

function WindowPicker({
  title,
  value,
  playlists,
  assets,
  youtubePlaylists,
  onChange,
}: {
  title: string;
  value: WindowSource;
  playlists: Playlist[];
  assets: MediaItem[];
  youtubePlaylists: YouTubePlaylist[];
  onChange: (source: WindowSource) => void;
}) {
  const shopValue = value.kind === 'shop' && value.shop ? `${value.shop.kind}:${value.shop.id}` : '';
  return (
    <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-950/50 p-3">
      <p className="text-xs font-bold uppercase tracking-wider text-zinc-300">{title}</p>
      <div role="radiogroup" aria-label={`${title} source`} className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1">
        {([
          { value: 'youtube', label: 'YouTube' },
          { value: 'shop', label: 'Shop photo/video' },
        ] as const).map(option => {
          const active = value.kind === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option.value === 'youtube'
                ? { kind: 'youtube', playlistId: youtubePlaylists[0]?.id ?? '' }
                : { kind: 'shop', shop: null })}
              className={`cursor-pointer rounded-lg px-2 py-2 text-xs font-bold transition-all ${
                active ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {value.kind === 'youtube' ? (
        <ThemedSelect
          value={value.playlistId}
          label={`${title} YouTube playlist`}
          options={youtubePlaylists.length
            ? youtubePlaylists.map(item => ({ value: item.id, label: item.name }))
            : [{ value: '', label: 'No YouTube playlist yet' }]}
          onChange={playlistId => onChange({ kind: 'youtube', playlistId })}
        />
      ) : (
        <ThemedSelect
          value={shopValue}
          label={`${title} shop media`}
          options={[
            { value: '', label: 'Active shop playlist' },
            ...playlists.map(item => ({ value: `playlist:${item.id}`, label: item.name, group: 'Playlists' })),
            ...assets.map(item => ({ value: `asset:${item.id}`, label: item.name, group: 'Media library' })),
          ]}
          onChange={next => {
            const split = next.indexOf(':');
            const selection: ShopSource = split < 0 ? null : { kind: next.slice(0, split) as 'asset' | 'playlist', id: next.slice(split + 1) };
            onChange({ kind: 'shop', shop: selection });
          }}
        />
      )}
    </div>
  );
}

interface Props {
  playlists: Playlist[];
  assets: MediaItem[];
  activeItems: MediaItem[];
  settings: SignageSettings;
  visible: boolean;
  fullPage?: boolean;
}

export default function ScreenLayoutControl({ playlists, assets, activeItems, settings, visible, fullPage = false }: Props) {
  const { published, status, error, accept, refresh } = usePublishedLayout();
  const config = published?.config ?? EMPTY_LAYOUT_CONFIG;
  const [draft, setDraft] = useState<ScreenLayout>(SHOP_LAYOUT);
  const [volumeDraft, setVolumeDraft] = useState<number | null>(null);
  const [streamType, setStreamType] = useState<StreamSource['type']>('youtube');
  const [sourceInput, setSourceInput] = useState('');
  const youtubePlaylists: YouTubePlaylist[] = (() => {
    try {
      const raw = settings.youtube_playlists;
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();
  const defaultTop: WindowSource = { kind: 'youtube', playlistId: youtubePlaylists[0]?.id ?? '' };
  const defaultBottom: WindowSource = { kind: 'shop', shop: null };
  const [startInput, setStartInput] = useState('');
  const [endInput, setEndInput] = useState('');
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [draftPreview, setDraftPreview] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showFallback, setShowFallback] = useState(false);
  const [playbackCommand, setPlaybackCommand] = useState<{ revision: number; region: PlaybackRegion; paused: boolean } | null>(null);
  const [navigation, setNavigation] = useState<{ id: number; region: PlaybackRegion; sentAt: number } | null>(null);
  const reading = useTVPlayback(visible);
  const report = reading && now - reading.sampledAt < TV_PLAYBACK_FRESH_MS ? reading.report : null;
  const canPublish = Boolean(published && status === 'ready');
  const pendingDisabled = !canPublish || busy;
  const playerVolume = volumeDraft ?? config.playerVolume ?? 100;
  const scheduled = getActiveLayout(config, now);
  const liveLayout = scheduled.layout;
  const awaitingTV = playbackCommand && (!report || report.revision === null || report.revision < playbackCommand.revision ||
    (report.revision === playbackCommand.revision && !report.tracks.some(track => track.region === playbackCommand.region &&
      (playbackCommand.paused ? track.state === 'paused' : track.state === 'playing'))));
  const awaitingNavigation = navigation && now - navigation.sentAt < 18000 &&
    !report?.tracks.some(track => track.region === navigation.region && track.navigationId === navigation.id);
  const draftStream = draft.mode === 'shop' ? null : parseStream(streamType, sourceInput);
  const shop = selectShopMedia(draft.shop, playlists, assets, activeItems);
  const fallbackUrl = fallbackImageUrl(config.fallback);

  // Sync editor draft from the published layout only on first load.
  // After Apply the draft already matches the server, so re-syncing would
  // remount the preview and make the whole UI flash.
  const syncedRevisionRef = useRef<number | null>(null);
  useEffect(() => {
    if (!published) return;
    if (syncedRevisionRef.current !== null) return;
    syncedRevisionRef.current = published.revision;
    const active = getActiveLayout(published.config, Date.now()).layout;
    const source = active ?? published.config.defaultLayout ?? published.config.override;
    if (source) {
      setDraft(source);
      setStreamType(source.stream?.type ?? 'youtube');
      setSourceInput(source.stream?.value ?? '');
    }
  }, [published]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!image) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const perform = async (action: () => Promise<void>, success: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice({ text: success });
    } catch (failure) {
      setNotice({ text: failure instanceof Error ? failure.message : 'The request failed. Try again.', error: true });
    } finally {
      setBusy(false);
    }
  };

  const mutate = (change: (current: LayoutConfig) => LayoutConfig | Promise<LayoutConfig>, message: string, onSuccess?: (revision: number) => void) => {
    if (!published || !canPublish || busy) return;
    void perform(async () => {
      const next = await change(published.config);
      const row = await publishLayout(next, published);
      accept(row);
      onSuccess?.(row.revision);
    }, message);
  };

  const playerControls = (region: PlaybackRegion) => {
    if (!liveLayout || (liveLayout.mode === 'split') !== (region !== 'full')) return null;
    const paused = Boolean(liveLayout[pauseKey(liveLayout, region)]);
    const label = region === 'full' ? 'screen' : region;
    const track = report?.tracks.find(item => item.region === region);
    const canNavigate = !pendingDisabled && !awaitingNavigation && report?.revision === published?.revision;
    const button = 'grid h-8 w-10 place-items-center rounded-md border border-zinc-700 text-white hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-yellow-400 disabled:opacity-35';
    const navigate = (direction: 'previous' | 'next') => {
      if (!published || !canNavigate || !track?.[direction]) return;
      void perform(async () => {
        const row = await navigatePlayer(region, direction, published.revision);
        accept(row);
        setNavigation({ id: row.revision, region, sentAt: Date.now() });
      }, 'Track change sent to the TV.');
    };
    return (
      <div role="group" aria-label={`Playback controls for ${label}`} className="flex shrink-0 items-center justify-center gap-2 border-y border-zinc-800 bg-zinc-950 px-2 py-1.5">
        <button type="button" className={button} disabled={!canNavigate || !track?.previous} aria-label={`Previous track on ${label}`} title="Previous track" onClick={() => navigate('previous')}><SkipBack size={15} /></button>
        <button type="button" className={button} disabled={pendingDisabled} aria-label={`${paused ? 'Play' : 'Pause'} ${label}`} title={paused ? 'Play' : 'Pause'}
          onClick={() => mutate(
            current => setPublishedPause(current, Date.now(), region, !paused),
            paused ? 'Play command sent to the TV.' : 'Pause command sent to the TV.',
            revision => setPlaybackCommand({ revision, region, paused: !paused }),
          )}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
        <button type="button" className={button} disabled={!canNavigate || !track?.next} aria-label={`Next track on ${label}`} title="Next track" onClick={() => navigate('next')}><SkipForward size={15} /></button>
      </div>
    );
  };

  function validatedDraft(publishedLayout?: ScreenLayout | null): ScreenLayout {
    const pause = (region: PlaybackRegion) => publishedLayout &&
      (publishedLayout.mode === 'split') === (region !== 'full')
      ? publishedLayout[pauseKey(publishedLayout, region)]
      : undefined;
    const checkShop = (shop: ShopSource, label: string) => {
      if (shop?.kind === 'playlist' && !playlists.some(item => item.id === shop.id)) {
        throw new Error(`Select an available shop playlist for ${label}.`);
      }
      if (shop?.kind === 'asset' && !assets.some(item => item.id === shop.id && /^(https?:\/\/|\/api\/)/.test(item.url))) {
        throw new Error(`Choose an uploaded server asset for ${label}. A local-only file is unavailable on the TV.`);
      }
    };
    const checkWindow = (window: WindowSource | undefined, label: string) => {
      if (!window) return;
      if (window.kind === 'youtube' && !window.playlistId) {
        throw new Error(`Create a YouTube playlist first, then select it for ${label}.`);
      }
      if (window.kind === 'shop') checkShop(window.shop, label);
    };

    if (draft.mode === 'split') {
      checkWindow(draft.topWindow ?? defaultTop, 'the top window');
      checkWindow(draft.bottomWindow ?? defaultBottom, 'the bottom window');
      return {
        ...draft,
        topWindow: draft.topWindow ?? defaultTop,
        bottomWindow: draft.bottomWindow ?? defaultBottom,
        stream: null,
        topPaused: pause(draft.splitPosition === 'shop-top' ? 'bottom' : 'top'),
        bottomPaused: pause(draft.splitPosition === 'shop-top' ? 'top' : 'bottom'),
      };
    }
    if (draft.mode !== 'shop' && !draftStream) throw new Error('Enter a valid YouTube video or HTTPS HLS URL.');
    checkShop(draft.shop, 'shop media');
    return { ...draft, stream: draftStream, topPaused: pause('full'), bottomPaused: undefined };
  }

  function copyLayout(layout: ScreenLayout) {
    setDraft(layout);
    setStreamType(layout.stream?.type ?? 'youtube');
    setSourceInput(layout.stream?.value ?? '');
  }

  if (fullPage) return (
    <main className="flex h-[100dvh] flex-col bg-zinc-950 text-white">
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-4 py-2">
        <h1 className="text-sm font-semibold">Live TV Preview</h1>
        <a href="/" className={secondary}>Back to admin</a>
      </header>
      <div className="flex min-h-0 flex-1 justify-center overflow-hidden">
        <div className="h-full max-w-full" style={{ aspectRatio: '9 / 16' }}>
          <TvPlaybackPreview report={report} sampledAt={reading?.sampledAt ?? 0} fallbackUrl={fallbackUrl} split={liveLayout?.mode === 'split'} controls={playerControls} />
        </div>
      </div>
      {(error || notice || awaitingTV || awaitingNavigation) && <p role={notice?.error || error ? 'alert' : 'status'} className="shrink-0 px-4 py-2 text-center text-xs text-zinc-300">{error || notice?.text || 'Waiting for TV confirmation'}</p>}
    </main>
  );

  return (
    <div className="w-full">
      {error && <p role="alert" className="mb-3 text-xs text-amber-300">{error}</p>}

      <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="order-2 lg:order-1 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-900 pb-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <LayoutTemplate size={16} className="text-yellow-400" />
              <h2 className="text-sm font-semibold text-white">Screen Layout</h2>
              <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 text-[11px] text-zinc-400">
                <span className="font-medium text-zinc-200">{scheduled.layout ? LAYOUT_LABELS[scheduled.layout.mode] : 'Existing settings'}</span>
                {' · '}
                {scheduled.reason}
                {scheduled.next ? ` · Next ${formatIst(scheduled.next)}` : ''}
                {' · '}Rev {published?.revision ?? '–'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white disabled:opacity-40 cursor-pointer transition-colors"
                disabled={!scheduled.layout}
                onClick={() => {
                  if (scheduled.layout) copyLayout(scheduled.layout);
                }}
              >
                Copy
              </button>
              <button
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white cursor-pointer transition-colors"
                onClick={refresh}
              >
                <RefreshCw size={12} className="mr-1 inline" />Refresh
              </button>
              <a
                href="?tv-preview=1"
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
              >
                Open TV Screen
              </a>
            </div>
          </div>

          {visible && <ScreenNowPlaying revision={published?.revision} report={report} />}

          <div className="space-y-4 rounded-2xl border border-zinc-900 bg-zinc-950/40 p-4">
            <div className="grid gap-1.5 text-xs font-medium text-zinc-400">
              <span id="layout-picker-label">Layout</span>
              <LayoutCardPicker
                value={draft.mode}
                onChange={mode => setDraft(current => ({ ...current, mode, audio: mode === 'shop' ? 'shop' : 'stream' }))}
              />
            </div>

            {draft.mode === 'split' && (
              <div className="grid gap-3 xl:grid-cols-2">
                <WindowPicker
                  title="Top window"
                  value={draft.topWindow ?? defaultTop}
                  playlists={playlists}
                  assets={assets}
                  youtubePlaylists={youtubePlaylists}
                  onChange={source => setDraft(current => ({ ...current, topWindow: source }))}
                />
                <WindowPicker
                  title="Bottom window"
                  value={draft.bottomWindow ?? defaultBottom}
                  playlists={playlists}
                  assets={assets}
                  youtubePlaylists={youtubePlaylists}
                  onChange={source => setDraft(current => ({ ...current, bottomWindow: source }))}
                />
              </div>
            )}

            {draft.mode === 'live' && (
              <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
                <div className="grid gap-1.5 text-xs font-medium text-zinc-400">
                  <span>Stream source</span>
                  <div role="radiogroup" aria-label="Stream source" className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1">
                    {([
                      { value: 'youtube', label: 'YouTube' },
                      { value: 'hls', label: 'HLS' },
                    ] as const).map(option => {
                      const active = streamType === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => {
                            setStreamType(option.value);
                            setSourceInput('');
                          }}
                          className={`cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold transition-all ${
                            active ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <Field label={streamType === 'youtube' ? 'YouTube link or video ID' : 'HLS manifest URL'}>
                  <input
                  className={field}
                  type="url"
                  inputMode="url"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={sourceInput}
                  onChange={event => setSourceInput(event.target.value)}
                  placeholder={streamType === 'youtube' ? 'https://www.youtube.com/live/…' : 'https://your-stream.example/live.m3u8'}
                />
                </Field>
              </div>
            )}

            {draft.mode === 'split' && (
              <div className="grid gap-1.5 text-xs font-medium text-zinc-400">
                <span>Screen position</span>
                <div role="radiogroup" aria-label="Screen position" className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1">
                  {([
                    { value: 'stream-top', label: 'Stream on top' },
                    { value: 'shop-top', label: 'Shop on top' },
                  ] as const).map(option => {
                    const active = (draft.splitPosition ?? 'stream-top') === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDraft(current => ({ ...current, splitPosition: option.value }))}
                        className={`cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold transition-all ${
                          active ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-3 xl:grid-cols-2">
              <Field label="Shop media">
                <ThemedSelect
                  value={draft.shop ? `${draft.shop.kind}:${draft.shop.id}` : ''}
                  label="Shop media"
                  options={[
                    { value: '', label: 'Active shop playlist' },
                    ...playlists.map(item => ({ value: `playlist:${item.id}`, label: item.name, group: 'Playlists' })),
                    ...assets.map(item => ({ value: `asset:${item.id}`, label: item.name, group: 'Media library' })),
                  ]}
                  onChange={value => {
                    const split = value.indexOf(':');
                    const selection: ShopSource = split < 0 ? null : { kind: value.slice(0, split) as 'asset' | 'playlist', id: value.slice(split + 1) };
                    setDraft(current => ({ ...current, shop: selection }));
                  }}
                />
              </Field>

              <div className="grid gap-1.5 text-xs font-medium text-zinc-400">
                <span>Audio</span>
                <div role="radiogroup" aria-label="Audio" className={`grid gap-1 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1 ${draft.mode === 'split' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {([
                    ...(draft.mode === 'split' ? [{ value: 'stream', label: 'Stream' }] : []),
                    { value: 'shop', label: 'Shop' },
                    { value: 'muted', label: 'Muted' },
                  ] as const).map(option => {
                    const active = draft.audio === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setDraft(current => ({ ...current, audio: option.value as ScreenLayout['audio'] }))}
                        className={`cursor-pointer rounded-lg px-2 py-1.5 text-xs font-semibold transition-all ${
                          active ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="min-w-0 w-full flex-1">
                <Field label={`TV player volume · ${playerVolume}%`}>
                  <div className={pendingDisabled ? 'pointer-events-none opacity-50' : ''}>
                    <ThemedSlider
                      value={playerVolume}
                      min={0}
                      max={100}
                      onChange={setVolumeDraft}
                      label="TV player volume"
                    />
                  </div>
                </Field>
              </div>
              <button
                type="button"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-900 disabled:opacity-40 cursor-pointer transition-colors"
                disabled={pendingDisabled}
                onClick={() => mutate(
                  current => ({ ...current, playerVolume }),
                  'TV player volume published.',
                  () => setVolumeDraft(null),
                )}
              >
                Apply Volume
              </button>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-zinc-900 pt-3">
              <button type="button" className={`${primary} flex-1 sm:flex-none aria-disabled:opacity-40`} aria-disabled={pendingDisabled} onClick={() => mutate(current => ({ ...current, override: validatedDraft(getActiveLayout(current, Date.now()).layout) }), 'Manual layout published.')}>Apply Now</button>
              <button className={`${secondary} flex-1 sm:flex-none`} disabled={pendingDisabled} onClick={() => mutate(current => ({ ...current, defaultLayout: validatedDraft() }), 'Default layout published.')}>Set as Default</button>
              <button className={`${secondary} w-full sm:w-auto`} disabled={pendingDisabled || !config.override} onClick={() => mutate(current => ({ ...current, override: null }), 'Schedule resumed.')}>Resume Schedule</button>
            </div>
          </div>

          <section className="rounded-2xl border border-zinc-900 bg-zinc-950/30" aria-label="Layout schedule">
            <button
              type="button"
              onClick={() => setShowSchedule(prev => !prev)}
              aria-expanded={showSchedule}
              className="flex w-full items-center justify-between px-4 py-3 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <CalendarClock size={15} className="text-yellow-400" />
                Layout Schedule
                <span className="rounded-full border border-zinc-800 px-2 py-0.5 text-[10px] font-normal text-zinc-400">
                  {config.slots.length} · IST
                </span>
              </span>
              <ChevronDown size={15} className={`text-zinc-500 transition-transform ${showSchedule ? 'rotate-180' : ''}`} />
            </button>
            {showSchedule && (
              <div className="space-y-3 border-t border-zinc-900 p-4">
                <div className="grid items-end gap-3 xl:grid-cols-[1fr_1fr_auto]">
                  <Field label="Starts"><ThemedDateTimePicker value={startInput} onChange={setStartInput} label="Schedule starts" /></Field>
                  <Field label="Ends"><ThemedDateTimePicker value={endInput} onChange={setEndInput} label="Schedule ends" /></Field>
                  <button className={primary} disabled={pendingDisabled} onClick={() => mutate(current => ({
                    ...current,
                    slots: addLayoutSlot(current.slots, {
                      id: crypto.randomUUID(), start: parseIstDateTime(startInput), end: parseIstDateTime(endInput), layout: validatedDraft(),
                    }),
                  }), 'Layout schedule published.')}>Schedule Layout</button>
                </div>
                {config.slots.length === 0 && <p className="text-xs text-zinc-500">No layout slots scheduled.</p>}
                <ul className="divide-y divide-zinc-900">
                  {config.slots.map(slot => (
                    <li key={slot.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                      <div><p className="font-semibold text-zinc-200">{LAYOUT_LABELS[slot.layout.mode]}</p><p className="text-zinc-500">{formatIst(slot.start)} to {formatIst(slot.end)} IST</p></div>
                      <button className={secondary} disabled={pendingDisabled} onClick={() => mutate(current => ({ ...current, slots: current.slots.filter(item => item.id !== slot.id) }), 'Schedule slot removed.')}>Remove</button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-900 bg-zinc-950/30" aria-label="Offline fallback image">
            <button
              type="button"
              onClick={() => setShowFallback(prev => !prev)}
              aria-expanded={showFallback}
              className="flex w-full items-center justify-between px-4 py-3 text-left cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <Image size={15} className="text-yellow-400" />
                Offline Fallback Image
              </span>
              <ChevronDown size={15} className={`text-zinc-500 transition-transform ${showFallback ? 'rotate-180' : ''}`} />
            </button>
            {showFallback && (
              <div className="space-y-3 border-t border-zinc-900 p-4">
                <p className="text-xs text-zinc-400">Publish a portrait image for a server outage. Device download confirmation requires the TV app.</p>
                {(imagePreview || fallbackUrl) && <img src={imagePreview || fallbackUrl!} alt={imagePreview ? 'Draft fallback image' : 'Published fallback image'} className="h-36 max-w-full rounded-lg border border-zinc-800 bg-black object-contain" />}
                <div className="flex flex-wrap items-end gap-3">
                  <Field label="JPG, PNG or WebP · up to 5 MB">
                    <ThemedFileButton
                      onFiles={files => setImage(files[0] ?? null)}
                      accept="image/jpeg,image/png,image/webp"
                      label={image ? image.name : 'Choose fallback image'}
                    />
                  </Field>
                  <button className={primary} disabled={pendingDisabled || !image} onClick={() => {
                    if (image) mutate(async current => ({ ...current, fallback: await uploadFallbackImage(image) }), 'Fallback image published to the server.');
                  }}>Publish Fallback Image</button>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="order-1 lg:order-2 mx-auto w-full max-w-[260px] sm:max-w-[300px] lg:mx-0 lg:w-full lg:max-w-none lg:sticky lg:top-20 lg:h-[calc(100dvh-6.5rem)]">
          <div className="flex flex-col rounded-2xl border border-zinc-900 bg-zinc-950/50 p-3 lg:h-full">
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-zinc-200">{draftPreview ? 'Layout Preview' : 'Live TV Preview'}</h3>
              <button type="button" className="rounded-md border border-zinc-800 px-2 py-1 text-[11px] text-zinc-300 hover:bg-zinc-900 cursor-pointer" onClick={() => setDraftPreview(value => !value)}>
                {draftPreview ? 'Show live TV' : 'Show draft'}
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <div className="w-full overflow-hidden rounded-xl border border-zinc-800 bg-black lg:h-full lg:w-auto lg:max-w-full" style={{ aspectRatio: '9 / 16' }}>
                {visible && (draftPreview
                  ? <LayoutPlayback layout={{ ...draft, stream: draftStream, topPaused: false, bottomPaused: false }} media={shop.items} settings={settings} transition={shop.transition} muted fallbackUrl={fallbackUrl} playlists={playlists} assets={assets} activeItems={activeItems} showWindowControls={false} />
                  : <TvPlaybackPreview report={report} sampledAt={reading?.sampledAt ?? 0} fallbackUrl={fallbackUrl} split={!report ? draft.mode === 'split' : liveLayout?.mode === 'split'} controls={playerControls} />)}
              </div>
            </div>
            {!draftPreview && (awaitingTV || awaitingNavigation) && <p role="status" className="mt-2 shrink-0 text-[11px] text-zinc-500">Waiting for TV confirmation</p>}
          </div>
        </div>
      </div>
      {notice && createPortal(
        <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center">
          <p role={notice.error ? 'alert' : 'status'} className={`max-w-lg rounded-lg border px-4 py-3 text-sm shadow-lg ${notice.error ? 'border-red-700 bg-red-950 text-red-100' : 'border-green-700 bg-green-950 text-green-100'}`}>{notice.text}</p>
        </div>,
        document.body,
      )}
    </div>
  );
}
