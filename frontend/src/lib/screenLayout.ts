import type { MediaItem, Playlist } from './db';

export type ShopSource = { kind: 'playlist' | 'asset'; id: string } | null;
export type StreamSource = { type: 'youtube' | 'hls'; value: string };
export type WindowSource =
  | { kind: 'youtube'; playlistId: string }
  | { kind: 'shop'; shop: ShopSource };
export type ScreenLayout = {
  mode: 'shop' | 'live' | 'split';
  shop: ShopSource;
  stream: StreamSource | null;
  audio: 'shop' | 'stream' | 'muted';
  splitPosition?: 'stream-top' | 'shop-top';
  topWindow?: WindowSource;
  bottomWindow?: WindowSource;
  topPaused?: boolean;
  bottomPaused?: boolean;
};
export type LayoutSlot = { id: string; start: number; end: number; layout: ScreenLayout };
export type FallbackImage = { path: string; sha256: string };
export type PlayerNavigation = { id: number; region: PlaybackRegion; from: string; target: string; expiresAt: number };
export type PlayerApkRelease = {
  path: string;
  sha256: string;
  sizeBytes: number;
  versionCode: number;
  versionName: string;
  uploadedAt: number;
};
export type LayoutConfig = {
  defaultLayout: ScreenLayout | null;
  override: ScreenLayout | null;
  slots: LayoutSlot[];
  fallback: FallbackImage | null;
  playerVolume?: number | null;
  playerNavigation?: PlayerNavigation | null;
  playerAppLaunch?: { id: number; packageName: string; appName: string; expiresAt: number };
  playerApkRelease?: PlayerApkRelease | null;
};

export const EMPTY_LAYOUT_CONFIG: LayoutConfig = {
  defaultLayout: null, override: null, slots: [], fallback: null,
};
export const SHOP_LAYOUT: ScreenLayout = { mode: 'shop', shop: null, stream: null, audio: 'shop' };
export const LAYOUT_LABELS = { shop: 'Full Screen', live: 'Full Screen · Live Stream', split: 'Split Screen' };

const istFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short',
});

export function formatIst(ms: number) {
  return istFormatter.format(ms);
}

export function parseIstDateTime(input: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) return NaN;
  const time = Date.parse(input + ':00+05:30');
  if (!Number.isFinite(time)) return NaN;
  const ist = new Date(time + 330 * 60_000).toISOString().slice(0, 16);
  return ist === input ? time : NaN;
}

export function getActiveLayout(config: LayoutConfig, time: number) {
  const scheduled = config.slots.find(slot => slot.start <= time && time < slot.end);
  const next = config.slots.flatMap(slot => [slot.start, slot.end])
    .filter(boundary => boundary > time).sort((a, b) => a - b)[0];
  if (config.override) return { layout: config.override, reason: 'Manual override', next: undefined };
  if (scheduled) return { layout: scheduled.layout, reason: 'Scheduled layout', next };
  return { layout: config.defaultLayout, reason: 'Default layout', next };
}

export type PlaybackRegion = 'top' | 'bottom' | 'full';

export function pauseKey(layout: ScreenLayout, region: PlaybackRegion): 'topPaused' | 'bottomPaused' {
  if (region === 'full') return 'topPaused';
  return (region === 'top') !== (layout.splitPosition === 'shop-top') ? 'topPaused' : 'bottomPaused';
}

export function navigationForRegion(config: LayoutConfig, region: PlaybackRegion): PlayerNavigation | null {
  const command = config.playerNavigation;
  if (!command || command.region !== region) return null;
  if (typeof command.id !== 'number' || typeof command.from !== 'string' || typeof command.target !== 'string') return null;
  if (typeof command.expiresAt === 'number' && command.expiresAt * 1000 < Date.now()) return null;
  return command;
}

export function setPublishedPause(config: LayoutConfig, time: number, region: PlaybackRegion, paused: boolean): LayoutConfig {
  const update = (layout: ScreenLayout): ScreenLayout => {
    if ((layout.mode === 'split') !== (region !== 'full')) throw new Error('The TV layout changed. Try again.');
    return { ...layout, [pauseKey(layout, region)]: paused };
  };
  if (config.override) return { ...config, override: update(config.override) };
  const slot = config.slots.find(item => item.start <= time && time < item.end);
  if (slot) return { ...config, slots: config.slots.map(item => item.id === slot.id ? { ...item, layout: update(item.layout) } : item) };
  if (!config.defaultLayout) throw new Error('Publish a TV layout before controlling playback.');
  return { ...config, defaultLayout: update(config.defaultLayout) };
}

export function playingPlaylistIds(layout: ScreenLayout | null, regions: PlaybackRegion[], activePlaylistId?: string): string[] {
  if (!layout) return [];
  return [...new Set(regions.flatMap(region => {
    if ((layout.mode === 'split') !== (region !== 'full')) return [];
    let shop = layout.shop;
    if (layout.mode === 'split') {
      const source = layout[pauseKey(layout, region) === 'topPaused' ? 'topWindow' : 'bottomWindow'];
      if (source?.kind === 'youtube') return [];
      if (source?.kind === 'shop') shop = source.shop;
      else if (layout.stream && region === (layout.splitPosition === 'shop-top' ? 'bottom' : 'top')) return [];
    } else if (layout.mode === 'live') return [];
    return shop?.kind === 'playlist' ? [shop.id] : !shop && activePlaylistId ? [activePlaylistId] : [];
  }))];
}

export function parseStream(type: StreamSource['type'], input: string): StreamSource | null {
  const value = input.trim();
  if (type === 'youtube' && /^[\w-]{11}$/.test(value)) return { type, value };
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || value.length > 2048) return null;
    if (type === 'hls') return { type, value: url.href };
    let id: string | null = null;
    if (url.hostname === 'youtu.be') id = url.pathname.split('/')[1];
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      if (url.pathname === '/watch') id = url.searchParams.get('v');
      else id = url.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]{11})\/?$/)?.[1] ?? null;
    }
    return id && /^[\w-]{11}$/.test(id) ? { type, value: id } : null;
  } catch {
    return null;
  }
}

export function addLayoutSlot(slots: LayoutSlot[], slot: LayoutSlot) {
  if (!Number.isFinite(slot.start) || !Number.isFinite(slot.end) || slot.end <= slot.start) {
    throw new Error('Choose a start and end time. End must be after start.');
  }
  if (slots.some(item => slot.start < item.end && item.start < slot.end)) {
    throw new Error('This slot overlaps an existing layout schedule.');
  }
  if (slots.length >= 100) throw new Error('The schedule can contain up to 100 slots.');
  return [...slots, slot].sort((a, b) => a.start - b.start);
}

export function selectShopMedia(
  shop: ShopSource,
  playlists: Playlist[],
  assets: MediaItem[],
  activeItems: MediaItem[],
) {
  if (!shop) return { items: activeItems, transition: undefined };
  if (shop.kind === 'playlist') {
    const playlist = playlists.find(item => item.id === shop.id);
    return { items: playlist?.items ?? [], transition: playlist?.transition_style };
  }
  const asset = assets.find(item => item.id === shop.id);
  return { items: asset ? [{ ...asset, active: true }] : [], transition: undefined };
}
