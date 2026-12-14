import { apiRequest, apiWrite, uploadFile } from './api';
import type { TransitionStyle } from './transitions';

export interface MediaItem {
  id: string;
  type: 'image' | 'video' | 'menu';
  url: string;
  available?: boolean;
  name: string;
  size: number;
  position: number;
  active: boolean;
  slide_duration?: number; // Custom duration override (in seconds)
  created_at: string;
  localBlob?: Blob; // Dynamic blob for local fallback URL regeneration
  scale_mode?: 'cover' | 'contain' | 'stretch';
  brightness?: number;
  contrast?: number;
  grayscale?: number;
  blur?: number;
  rotation?: number;
  overlay_text?: string;
  overlay_text_color?: string;
  overlay_text_position?: 'top' | 'middle' | 'bottom';
  transition_style?: TransitionStyle;
  transition_duration?: number;
}

export interface Playlist {
  id: string;
  name: string;
  active: boolean;
  is_online: boolean;
  schedule_enabled: boolean;
  schedule_start_date?: string; // YYYY-MM-DD
  schedule_end_date?: string; // YYYY-MM-DD
  schedule_start_time?: string; // HH:MM
  schedule_end_time?: string; // HH:MM
  items: MediaItem[];
  created_at: string;
  transition_style?: TransitionStyle;
  transition_duration?: number;
}

export interface YouTubeItem {
  id: string;
  url: string;
  enabled: boolean;
  title?: string;
}

export interface YouTubePlaylist {
  id: string;
  name: string;
  active: boolean;
  items: YouTubeItem[];
  created_at: string;
}

export interface SignageSettings {
  youtube_url: string;
  youtube_enabled: boolean;
  qr_text: string;
  qr_enabled: boolean;
  qr_position: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
  qr_size: number;
  slide_duration: number;
  mute: boolean;
  player_rotation?: 0 | 90 | 270;
  youtube_active_id?: string;
  youtube_playlists?: string;
  youtube_loop?: boolean;
  youtube_paused?: boolean;
}

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'gif',
  'svg',
  'avif',
  'bmp',
  'ico',
]);

const SUPPORTED_VIDEO_EXTENSIONS = new Set([
  'mp4',
  'm4v',
  'mov',
  'webm',
  'ogv',
  'ogg',
  'mkv',
  'avi',
  'wmv',
  '3gp',
  '3g2',
  'mpeg',
  'mpg',
  'ts',
]);

function getFileExtension(filename: string): string {
  return filename.split('.').pop()?.toLowerCase().trim() || '';
}

export function inferMediaTypeFromFile(file: File | Blob, filename = ''): MediaItem['type'] | null {
  const mimeType = file.type?.toLowerCase() || '';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';

  const extension = getFileExtension(filename || ('name' in file ? String((file as File).name) : ''));
  if (SUPPORTED_IMAGE_EXTENSIONS.has(extension)) return 'image';
  if (SUPPORTED_VIDEO_EXTENSIONS.has(extension)) return 'video';

  return null;
}

export function isSupportedMediaFile(file: File): boolean {
  return inferMediaTypeFromFile(file) !== null;
}

const DEFAULT_SETTINGS: SignageSettings = {
  youtube_url: 'https://www.youtube.com/watch?v=5qap5aO4i9A', // Beautiful ambient chill music video as default
  youtube_enabled: false,
  qr_text: '',
  qr_enabled: false,
  qr_position: 'bottom-right',
  qr_size: 120,
  slide_duration: 8,
  mute: true,
  player_rotation: 90,
  youtube_active_id: '',
  youtube_playlists: '',
  youtube_loop: true,
  youtube_paused: false,
};

const CONTENT_UPDATE_CHANNEL = 'signage_content_updates';

function broadcastContentUpdate(type: 'settings' | 'playlists', payload: unknown): void {
  if (typeof window === 'undefined') return;

  const message = { type, payload, timestamp: Date.now() };
  window.dispatchEvent(new CustomEvent('signage-content-updated', { detail: message }));

  if ('BroadcastChannel' in window) {
    const channel = new window.BroadcastChannel(CONTENT_UPDATE_CHANNEL);
    channel.postMessage(message);
    channel.close();
  }
}

function readLocalSettingsSnapshot(): SignageSettings {
  return DEFAULT_SETTINGS;
}

function writeLocalSettingsSnapshot(_settings: SignageSettings): void {
  // Settings live in the backend DB only. No local copy.
}

// ----------------------------------------------------
// INDEXED DB IMPLEMENTATION FOR OFFLINE FILE STORAGE
// ----------------------------------------------------
const DB_NAME = 'SignageLocalDB';
const DB_VERSION = 1;

function getIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined') {
      reject('Window is undefined');
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('media_meta')) {
        db.createObjectStore('media_meta', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('media_files')) {
        db.createObjectStore('media_files', { keyPath: 'id' });
      }
    };
  });
}

// Helper to save binary file in IndexedDB
async function saveLocalFile(id: string, blob: Blob, filename: string): Promise<void> {
  const db = await getIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_files', 'readwrite');
    const store = tx.objectStore('media_files');
    const request = store.put({ id, blob, filename });
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// Helper to get binary file from IndexedDB
async function getLocalFile(id: string): Promise<Blob | null> {
  const db = await getIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_files', 'readonly');
    const store = tx.objectStore('media_files');
    const request = store.get(id);
    request.onsuccess = () => {
      resolve(request.result ? request.result.blob : null);
    };
    request.onerror = () => reject(request.error);
  });
}

// Helper to delete binary file from IndexedDB
async function deleteLocalFile(id: string): Promise<void> {
  const db = await getIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_files', 'readwrite');
    const store = tx.objectStore('media_files');
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// Helper to save metadata in IndexedDB
async function saveLocalMeta(meta: MediaItem | Omit<MediaItem, 'url'>): Promise<void> {
  const db = await getIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_meta', 'readwrite');
    const store = tx.objectStore('media_meta');
    const request = store.put(meta);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// Helper to get all metadata from IndexedDB
async function getLocalMetaList(): Promise<(MediaItem | Omit<MediaItem, 'url'>)[]> {
  const db = await getIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_meta', 'readonly');
    const store = tx.objectStore('media_meta');
    const request = store.getAll();
    request.onsuccess = () => {
      const list = request.result || [];
      // Sort by position
      list.sort((a, b) => a.position - b.position);
      resolve(list);
    };
    request.onerror = () => reject(request.error);
  });
}

// Helper to delete metadata from IndexedDB
async function deleteLocalMeta(id: string): Promise<void> {
  const db = await getIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('media_meta', 'readwrite');
    const store = tx.objectStore('media_meta');
    const request = store.delete(id);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

// Keep track of active Blob URLs to revoke them and avoid memory leaks
const activeBlobUrls = new Map<string, string>();

function makeBlobUrl(id: string, blob: Blob): string {
  if (activeBlobUrls.has(id)) {
    // Reuse existing Blob URL to prevent revoking URLs still in use by other components
    return activeBlobUrls.get(id)!;
  }
  const url = URL.createObjectURL(blob);
  activeBlobUrls.set(id, url);
  return url;
}

// ----------------------------------------------------
// DATA CONTROLLER (PHP API + INDEXEDDB CACHE)
// ----------------------------------------------------

export async function fetchSettings(): Promise<SignageSettings> {
  try {
    const published = await apiRequest<Partial<SignageSettings>>('settings');
    return { ...DEFAULT_SETTINGS, ...published };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let settingWrites: Promise<unknown> = Promise.resolve();

export async function updateSettings(patch: Partial<SignageSettings>): Promise<SignageSettings> {
  const write = settingWrites.then(async () => {
    const saved = await apiWrite<Partial<SignageSettings>>('settings', patch);
    const settings = { ...DEFAULT_SETTINGS, ...saved };
    writeLocalSettingsSnapshot(settings);
    broadcastContentUpdate('settings', settings);
    window.dispatchEvent(new CustomEvent('settings-synced', { detail: settings }));
    return settings;
  });
  settingWrites = write.catch(() => {});
  return write;
}

export async function fetchMedia(): Promise<MediaItem[]> {
  return apiRequest<MediaItem[]>('media').catch(() => []);
}

export function uploadMediaItem(file: File): Promise<MediaItem> {
  if (!isSupportedMediaFile(file)) return Promise.reject(new Error(`Unsupported media file: ${file.name}`));
  return uploadFile<MediaItem>('upload', file, file.name);
}

export async function deleteMediaItem(id: string) {
  await apiWrite('delete-media', { id });
  await Promise.allSettled([deleteLocalFile(id), deleteLocalMeta(id)]);
  const blobUrl = activeBlobUrls.get(id);
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  activeBlobUrls.delete(id);
}

const DEFAULT_PLAYLIST: Playlist = {
  id: 'default-playlist', name: 'Default Playlist', active: true, is_online: true,
  schedule_enabled: false, items: [], created_at: '2026-01-01T00:00:00Z', transition_style: 'fade-scale',
};

export async function fetchPlaylists(): Promise<Playlist[]> {
  try {
    const playlists = await apiRequest<Playlist[]>('playlists');
    if (playlists.length) return playlists;
    return [DEFAULT_PLAYLIST];
  } catch {
    return [DEFAULT_PLAYLIST];
  }
}

export async function syncScreenPlaylists(): Promise<Playlist[]> {
  return cachePlaylistsForLocalPlayback(await fetchPlaylists());
}

async function cachePlaylistsForLocalPlayback(playlists: Playlist[]): Promise<Playlist[]> {
  const priorityItemId = findPriorityPlaybackItemId(playlists);

  const localPlaylists = await Promise.all(playlists.map(async playlist => ({
    ...playlist,
    items: await Promise.all(playlist.items.map(async item => {
      return getCachedMediaForLocalPlayback(item);
    })),
  })));

  void cacheMediaForLocalPlaybackInBackground(playlists, priorityItemId);
  return localPlaylists;
}

function findPriorityPlaybackItemId(playlists: Playlist[]): string | undefined {
  const activePlaylist = resolveActivePlaylist(playlists);
  return activePlaylist?.items.find(item => item.active)?.id;
}

async function getCachedMediaForLocalPlayback(item: MediaItem): Promise<MediaItem> {
  const cachedBlob = await getLocalFile(item.id);
  if (!cachedBlob) {
    return item;
  }

  return {
    ...item,
    url: makeBlobUrl(item.id, cachedBlob),
    localBlob: cachedBlob,
  };
}

async function cacheMediaForLocalPlaybackInBackground(
  playlists: Playlist[],
  priorityItemId?: string
): Promise<void> {
  const allItems = playlists.flatMap(playlist => playlist.items);
  const priorityItem = priorityItemId
    ? allItems.find(item => item.id === priorityItemId)
    : undefined;
  const remainingItems = allItems.filter(item => item.id !== priorityItemId);

  if (priorityItem) {
    await cacheMediaForLocalPlayback(priorityItem);
  }

  await Promise.allSettled(remainingItems.map(cacheMediaForLocalPlayback));
}

async function cacheMediaForLocalPlayback(item: MediaItem): Promise<MediaItem> {
  const cachedItem = await getCachedMediaForLocalPlayback(item);
  if (cachedItem.localBlob) {
    return cachedItem;
  }

  if (!isDownloadableMediaUrl(item.url)) {
    return item;
  }

  try {
    const blob = await downloadMediaBlob(item.url);
    await saveLocalFile(item.id, blob, item.name);
    await saveLocalMeta(item);
    return {
      ...item,
      url: makeBlobUrl(item.id, blob),
      localBlob: blob,
    };
  } catch (error) {
    console.warn(`TV media cache failed for ${item.id}, using remote URL:`, error);
    return item;
  }
}

function isDownloadableMediaUrl(url: string): boolean {
  return url.startsWith('http://')
    || url.startsWith('https://')
    || url.startsWith('/');
}

async function downloadMediaBlob(url: string): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Media download failed with status ${response.status}.`);
    }

    return response.blob();
  } finally {
    clearTimeout(timeoutId);
  }
}

let playlistWrites: Promise<unknown> = Promise.resolve();

export async function savePlaylists(playlists: Playlist[]): Promise<Playlist[]> {
  const write = playlistWrites.then(async () => {
    window.dispatchEvent(new Event('playlists-syncing'));
    try {
      const outgoing = await Promise.all(playlists.map(async playlist => ({
        ...playlist,
        items: await Promise.all(playlist.items.map(async ({ localBlob, ...item }) => {
          if (!item.url.startsWith('blob:')) return item;
          const file = localBlob ?? await getLocalFile(item.id);
          if (!file) throw new Error(`Re-upload ${item.name} before publishing this playlist.`);
          const uploaded = await uploadFile<MediaItem>('upload', file, item.name);
          return { ...item, id: uploaded.id, url: uploaded.url };
        })),
      })));
      const saved = await apiWrite<Playlist[]>('playlists', outgoing);
      broadcastContentUpdate('playlists', saved);
      window.dispatchEvent(new CustomEvent('playlists-synced', { detail: { success: true, playlists: saved } }));
      return saved;
    } catch (failure) {
      window.dispatchEvent(new CustomEvent('playlists-synced', { detail: {
        success: false, error: failure instanceof Error ? failure.message : 'Could not save the playlist.',
      } }));
      throw failure;
    }
  });
  playlistWrites = write.catch(() => {});
  return write;
}

export async function deletePlaylistRecord(id: string) {
  await apiWrite('delete-playlist', { id });
}

export function resolveActivePlaylist(playlists: Playlist[]): Playlist | null {
  if (!playlists || playlists.length === 0) return null;

  // Deep clone to avoid mutating the original array (which causes React state corruption)
  const cloned: Playlist[] = playlists.map(p => ({
    ...p,
    items: p.items.map(item => ({ ...item })),
  }));

  const now = new Date(Date.now() + 330 * 60_000);
  
  // Format local date: YYYY-MM-DD
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const currentDateStr = `${year}-${month}-${day}`;

  // Format local time: HH:MM
  const hours = String(now.getUTCHours()).padStart(2, '0');
  const minutes = String(now.getUTCMinutes()).padStart(2, '0');
  const currentTimeStr = `${hours}:${minutes}`;

  // Reset online flags on cloned array only
  cloned.forEach(p => {
    p.is_online = false;
  });

  // 1. Try to find a scheduled playlist that is active and currently matches the schedule
  let onlinePlaylist: Playlist | null = null;

  for (const playlist of cloned) {
    if (!playlist.active) continue;

    if (playlist.schedule_enabled) {
      let dateMatch = true;
      let timeMatch = true;

      if (playlist.schedule_start_date && playlist.schedule_end_date) {
        dateMatch = currentDateStr >= playlist.schedule_start_date && 
                    currentDateStr <= playlist.schedule_end_date;
      }

      if (playlist.schedule_start_time && playlist.schedule_end_time) {
        timeMatch = currentTimeStr >= playlist.schedule_start_time && 
                    currentTimeStr <= playlist.schedule_end_time;
      }

      if (dateMatch && timeMatch) {
        playlist.is_online = true;
        if (!onlinePlaylist) {
          onlinePlaylist = playlist;
        }
      }
    }
  }

  // 2. If no playlist is online via scheduling, fallback to the first active manual playlist
  if (!onlinePlaylist) {
    const manualActive = cloned.find(p => p.active && !p.schedule_enabled);
    if (manualActive) {
      manualActive.is_online = true;
      onlinePlaylist = manualActive;
    }
  }

  // 3. Fallback to default playlist if nothing else resolved
  if (!onlinePlaylist) {
    const defaultPlay = cloned.find(p => p.id === 'default-playlist') || cloned[0];
    if (defaultPlay) {
      defaultPlay.is_online = true;
      onlinePlaylist = defaultPlay;
    }
  }

  return onlinePlaylist;
}
