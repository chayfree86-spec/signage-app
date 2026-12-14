import React, { useCallback, useEffect, useRef, useState } from 'react';
import { 
  fetchSettings,
  fetchMedia, 
  syncScreenPlaylists,
  resolveActivePlaylist,
  MediaItem,
  SignageSettings,
  Playlist
} from '@/lib/db';
import SignagePreview from '@/components/SignagePreview';
import { getActiveLayout, selectShopMedia } from '@/lib/screenLayout';
import { useCachedFallback } from '@/lib/useCachedFallback';
import { usePublishedLayout } from '@/lib/usePublishedLayout';
import LayoutPlayback from '@/components/LayoutPlayback';
import { ScreenPlaybackReporter } from '@/lib/ScreenPlaybackStatus';

const FALLBACK_SETTINGS: SignageSettings = {
  youtube_url: '',
  youtube_enabled: false,
  qr_text: '',
  qr_enabled: false,
  qr_position: 'bottom-right',
  qr_size: 120,
  slide_duration: 8,
  mute: true,
  youtube_active_id: '',
  youtube_playlists: '',
  youtube_loop: true,
  youtube_paused: false,
};

export default function ScreenPage() {
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [settings, setSettings] = useState<SignageSettings>(FALLBACK_SETTINGS);
  const [activeTransitionStyle, setActiveTransitionStyle] = useState<string>('fade-scale');
  const isLoadingRef = useRef(false);
  const { published, status: layoutStatus } = usePublishedLayout({ offlineCache: true });
  const [now, setNow] = useState(Date.now);
  const [assets, setAssets] = useState<MediaItem[]>([]);
  const layout = published ? getActiveLayout(published.config, now).layout : null;
  const assetId = layout?.shop?.kind === 'asset' ? layout.shop.id : null;
  const fallbackUrl = useCachedFallback(published?.config.fallback ?? null, layoutStatus === 'ready');

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!assetId) return;
    let disposed = false;
    const reload = async () => {
      const items = await fetchMedia();
      if (!disposed) setAssets(items.filter(item => item.id === assetId));
    };
    void reload();
    const timer = window.setInterval(reload, 5000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [assetId]);

  const loadSignageData = useCallback(async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;

    try {
      const fetchedSettings = await fetchSettings();
      setSettings(fetchedSettings);

      const fetchedPlaylists = await loadScreenPlaylistsWithTimeout();
      setPlaylists(fetchedPlaylists);

      const activePlay = resolveActivePlaylist(fetchedPlaylists);
      if (activePlay) {
        setMediaList(activePlay.items);
        setActiveTransitionStyle(activePlay.transition_style || 'fade-scale');
      } else {
        setMediaList([]);
        setActiveTransitionStyle('fade-scale');
      }
    } catch (e) {
      console.error('Failed to load signage panel data:', e);
    } finally {
      isLoadingRef.current = false;
    }
  }, []);

  const loadScreenPlaylistsWithTimeout = useCallback(async (): Promise<Playlist[]> => {
    const timeoutResult = new Promise<Playlist[]>((resolve) => {
      setTimeout(() => resolve(readCachedPlaylists()), 4000);
    });

    return Promise.race([
      syncScreenPlaylists(),
      timeoutResult,
    ]);
  }, []);

  const readCachedPlaylists = useCallback((): Playlist[] => {
    return [{
      id: 'default-playlist',
      name: 'Default Playlist',
      active: true,
      is_online: true,
      schedule_enabled: false,
      items: [],
      created_at: new Date().toISOString(),
      transition_style: 'fade-scale',
    }];
  }, []);

  useEffect(() => {
    const initialLoadTimeout = setTimeout(() => {
      loadSignageData();
    }, 0);

    // Poll the database/local storage every 3 seconds to get updates in real-time
    const pollInterval = setInterval(() => {
      loadSignageData();
    }, 3000);

    // Sync across tabs using localStorage storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'signage_settings' || e.key === 'signage_playlists') {
        loadSignageData();
      }
    };

    const handleBackgroundSync = () => {
      loadSignageData();
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('settings-synced', handleBackgroundSync);
    window.addEventListener('playlists-synced', handleBackgroundSync);
    window.addEventListener('signage-content-updated', handleBackgroundSync);

    let contentChannel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      contentChannel = new window.BroadcastChannel('signage_content_updates');
      contentChannel.addEventListener('message', handleBackgroundSync);
    }

    const handleResume = () => {
      loadSignageData();
    };

    window.addEventListener('focus', handleResume);
    window.addEventListener('online', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    return () => {
      clearTimeout(initialLoadTimeout);
      clearInterval(pollInterval);
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('settings-synced', handleBackgroundSync);
      window.removeEventListener('playlists-synced', handleBackgroundSync);
      window.removeEventListener('signage-content-updated', handleBackgroundSync);
      if (contentChannel) {
        contentChannel.removeEventListener('message', handleBackgroundSync);
        contentChannel.close();
      }

    };
  }, [loadSignageData]);

  // Run Realtime Datetime Playlist Scheduler Ticker Loop (every second)
  useEffect(() => {
    if (playlists.length === 0) return;

    const interval = setInterval(() => {
      const activePlay = resolveActivePlaylist(playlists);
      if (activePlay) {
        const sameItems = mediaList.length === activePlay.items.length && 
                          mediaList.every((item, i) => item.id === activePlay.items[i]?.id && item.active === activePlay.items[i]?.active && item.slide_duration === activePlay.items[i]?.slide_duration);
        if (!sameItems) {
          setMediaList(activePlay.items);
        }

        // Dynamic synchronization of transition style
        const currentTransition = activePlay.transition_style || 'fade-scale';
        if (activeTransitionStyle !== currentTransition) {
          setActiveTransitionStyle(currentTransition);
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [playlists, mediaList, activeTransitionStyle]);

  const fallbackActive = layoutStatus === 'disconnected' && !!fallbackUrl;
  const reportedLayout = fallbackActive ? 'fallback' : layout?.mode === 'split' ? 'split' : 'full';
  const shop = layout ? selectShopMedia(layout.shop, playlists, assets, mediaList) : null;

  return (
    <ScreenPlaybackReporter layout={reportedLayout} revision={published?.revision ?? null}>
      {fallbackActive ? (
        <div data-connection="disconnected" className="fixed inset-0 bg-black">
          <img className="h-full w-full object-contain" src={fallbackUrl ?? undefined} alt="Offline fallback" />
        </div>
      ) : layout && shop ? (
        <div data-connection={layoutStatus} className="fixed inset-0 bg-black">
          <LayoutPlayback layout={layout} media={shop.items} settings={settings}
            transition={shop.transition ?? activeTransitionStyle} fallbackUrl={fallbackUrl}
            playlists={playlists} assets={assets} activeItems={mediaList} layoutConfig={published?.config} />
        </div>
      ) : (
        <SignagePreview mediaList={mediaList} settings={settings} isFullscreen={false}
          onCloseFullscreen={() => {}} pureScreenMode playbackRole="screen" transitionStyle={activeTransitionStyle} />
      )}
    </ScreenPlaybackReporter>
  );
}
