import React, { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { 
  Tv, 
  Settings2, RotateCw, 
  Radio,
  FileImage,
  Images,
  MonitorSmartphone,
  Monitor,
  Menu,
  X
} from 'lucide-react';
import { 
  fetchSettings, 
  updateSettings, 
  fetchMedia, 
  MediaItem, 
  SignageSettings,
  Playlist,
  fetchPlaylists,
  savePlaylists,
  resolveActivePlaylist
} from '@/lib/db';
import AdminAccess from '@/components/AdminAccess';
import chaupalTvIcon from '@/assets/chaupal-tv-icon.png';

const PlaylistManager = lazy(() => import('@/components/PlaylistManager'));
const YouTubeControl = lazy(() => import('@/components/YouTubeControl'));
const GeneralSettings = lazy(() => import('@/components/GeneralSettings'));
const SignagePreview = lazy(() => import('@/components/SignagePreview'));
const ScreenLayoutControl = lazy(() => import('@/components/ScreenLayoutControl'));
const MediaLibrary = lazy(() => import('@/components/MediaLibrary'));
const TvAppLauncher = lazy(() => import('@/components/TvAppLauncher'));

function TabFallback() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="h-7 w-7 rounded-full border-2 border-yellow-500 border-t-transparent animate-spin" />
    </div>
  );
}

type AdminTab = 'library' | 'media' | 'youtube' | 'apps' | 'system' | 'preview';
const ADMIN_ACTIVE_TAB_STORAGE_KEY = 'signage_admin_active_tab';
const ADMIN_TABS: readonly AdminTab[] = ['library', 'media', 'youtube', 'apps', 'system', 'preview'];

function readStoredAdminTab(): AdminTab {
  if (typeof window === 'undefined') return 'preview';
  try {
    const saved = window.localStorage.getItem(ADMIN_ACTIVE_TAB_STORAGE_KEY);
    if (saved && (ADMIN_TABS as readonly string[]).includes(saved)) {
      return saved as AdminTab;
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
  return 'preview';
}

export default function AdminPage() {
  return <AdminAccess>{logout => <AdminDashboard logout={logout} />}</AdminAccess>;
}

function AdminDashboard({ logout }: { logout?: () => Promise<void> }) {
  const [loading, setLoading] = useState(true);
  const [settingsError, setSettingsError] = useState('');
  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [allUploadedMedia, setAllUploadedMedia] = useState<MediaItem[]>([]);
  const [settings, setSettings] = useState<SignageSettings | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>(readStoredAdminTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTransitionStyle, setActiveTransitionStyle] = useState<string>('fade-scale');

  useEffect(() => {
    try {
      window.localStorage.setItem(ADMIN_ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // Ignore storage access errors
    }
  }, [activeTab]);

  const applyResolvedPlaylistState = useCallback((nextPlaylists: Playlist[]) => {
    setPlaylists(nextPlaylists);

    const activePlay = resolveActivePlaylist(nextPlaylists);
    if (activePlay) {
      setMediaList(activePlay.items);
      setActiveTransitionStyle(activePlay.transition_style || 'fade-scale');
    } else {
      setMediaList([]);
      setActiveTransitionStyle('fade-scale');
    }
  }, []);

  const handleReloadUploadedMedia = useCallback(async () => {
    const list = await fetchMedia();
    setAllUploadedMedia(list);
  }, []);

  const loadSignageData = useCallback(async () => {
    try {
      setLoading(true);
      const [fetchedSettings, fetchedMedia, fetchedPlaylists] = await Promise.all([
        fetchSettings(), fetchMedia(), fetchPlaylists(),
      ]);
      setSettings(fetchedSettings);
      setAllUploadedMedia(fetchedMedia);
      applyResolvedPlaylistState(fetchedPlaylists);
    } catch (e) {
      console.error('Failed to load signage panel data:', e);
    } finally {
      setLoading(false);
    }
  }, [applyResolvedPlaylistState]);

  useEffect(() => {
    const initialLoadTimeout = setTimeout(() => void loadSignageData(), 0);
    return () => clearTimeout(initialLoadTimeout);
  }, [loadSignageData]);

  useEffect(() => {
    const handlePlaylistsSynced = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail || !Array.isArray(detail.playlists)) return;

      const syncedPlaylists = detail.playlists as Playlist[];
      applyResolvedPlaylistState(syncedPlaylists);
      void handleReloadUploadedMedia();
    };

    const handleSettingsSynced = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail) return;
      setSettings(detail as SignageSettings);
    };

    window.addEventListener('playlists-synced', handlePlaylistsSynced);
    window.addEventListener('settings-synced', handleSettingsSynced);

    return () => {
      window.removeEventListener('playlists-synced', handlePlaylistsSynced);
      window.removeEventListener('settings-synced', handleSettingsSynced);
    };
  }, [applyResolvedPlaylistState, handleReloadUploadedMedia]);

  useEffect(() => {
    if (activeTab === 'library' || activeTab === 'media') void handleReloadUploadedMedia();
  }, [activeTab, handleReloadUploadedMedia]);

  // ----------------------------------------------------
  // RUN REALTIME DATETIME PLAYLIST SCHEDULER TICKER LOOP
  // ----------------------------------------------------
  useEffect(() => {
    if (playlists.length === 0) return;

    const interval = setInterval(() => {
      const activePlay = resolveActivePlaylist(playlists);
      if (activePlay) {
        // Simple comparison of items count/order to prevent infinite react re-renders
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

  const handlePlaylistsChange = async (updatedPlaylists: Playlist[]) => {
    applyResolvedPlaylistState(updatedPlaylists);

    try {
      await savePlaylists(updatedPlaylists);
    } catch {
      // Keep the edited list available while the playlist panel shows the save error.
    }
  };

  const handleReloadPlaylists = async () => {
    const fetchedPlaylists = await fetchPlaylists();
    applyResolvedPlaylistState(fetchedPlaylists);
  };

  const handleSettingsUpdate = async (partialSettings: Partial<SignageSettings>) => {
    if (!settings) return;
    setSettingsError('');
    try {
      setSettings(await updateSettings(partialSettings));
    } catch (failure) {
      setSettingsError(failure instanceof Error ? failure.message : 'Could not save settings.');
    }
  };

  const triggerFullscreen = () => {
    setIsFullscreen(true);
  };

  const closeFullscreen = () => {
    setIsFullscreen(false);
  };

  if (new URLSearchParams(window.location.search).get('tv-preview') === '1') {
    return settings
      ? <ScreenLayoutControl playlists={playlists} assets={allUploadedMedia} activeItems={mediaList} settings={settings} visible fullPage />
      : <main role="status" className="grid min-h-[100dvh] place-items-center bg-zinc-950 text-white">Loading TV preview…</main>;
  }

  return (
    <div className="min-h-[100dvh] bg-black text-white relative overflow-x-clip flex flex-col font-sans">
      {/* Decorative ambient background glows */}
      <div className="glow-spot top-[-100px] left-[-100px]" />
      <div className="glow-spot bottom-[-150px] right-[-150px]" />

      {/* ----------------------------------------------------
          TOP HEADER SECTION
          ---------------------------------------------------- */}
      <header className="sticky top-0 z-30 border-b border-zinc-900 bg-black/80 backdrop-blur-md px-3 sm:px-4 md:px-6 lg:px-8 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2 shadow-md">
        {/* Title logo accent */}
        <div className="flex items-center gap-2.5 min-w-0">
          <img src={chaupalTvIcon} alt="Chay Chaupal TV" className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 rounded-xl shadow-lg shadow-yellow-500/10" />
          <div className="min-w-0">
            <h1 className="truncate text-sm sm:text-base md:text-lg font-bold tracking-tight text-white">
              Chay Signage TV
            </h1>
            <p className="text-[10px] text-zinc-500">Admin Panel</p>
          </div>
        </div>

        {logout && <button className="shrink-0 rounded-lg border border-zinc-700 px-2.5 py-1.5 sm:px-3 sm:py-2 text-xs sm:text-sm cursor-pointer hover:bg-zinc-900" onClick={() => void logout()}>Sign out</button>}
      </header>
      {settingsError && <p role="alert" className="mx-4 mt-4 rounded-lg border border-red-700 p-3 text-sm text-red-300">{settingsError}</p>}

      {/* ----------------------------------------------------
          MAIN TWO-COLUMN CONTROLLER FRAMEWORK
          ---------------------------------------------------- */}
      {loading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-3 z-10 py-24 select-none">
          <div className="w-10 h-10 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-zinc-400 font-medium">Loading admin panel, please wait...</p>
        </div>
      ) : (
        <main className="flex-1 w-full max-w-[1680px] mx-auto px-3 sm:px-4 md:px-6 lg:px-8 pt-4 pb-24 md:py-6 grid grid-cols-1 gap-4 sm:gap-6 z-10">
          
          {/* LEFT-SIDE ADMIN DASHBOARD CONTROLS (takes full width) */}
          <section className="w-full flex flex-col md:flex-row gap-5 items-start">
            
            {/* Desktop Left Sidebar Navigation (hidden on mobile; bottom bar handles mobile one-hand nav) */}
            <div className="hidden md:flex w-52 md:sticky md:top-[88px] shrink-0 flex-col gap-2.5 z-10">
              
              {/* Tab Button 1: Live TV Preview */}
              <button 
                onClick={() => setActiveTab('preview')}
                className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 md:gap-3 px-3.5 py-2.5 md:px-4 md:py-3.5 rounded-2xl border transition-all duration-300 cursor-pointer select-none text-left ${
                  activeTab === 'preview' 
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500 shadow-[0_0_15px_rgba(250,204,21,0.05)]' 
                    : 'bg-zinc-950/40 border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/30 hover:text-white hover:border-zinc-800'
                }`}
              >
                <Monitor size={16} className={activeTab === 'preview' ? 'text-yellow-500' : 'text-zinc-500'} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">Screen Layout</span>
              </button>

              <button
                onClick={() => setActiveTab('library')}
                className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 md:gap-3 px-3.5 py-2.5 md:px-4 md:py-3.5 rounded-2xl border cursor-pointer text-left
                  ${activeTab === 'library' ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500' : 'bg-zinc-950 border-zinc-900 text-zinc-400 hover:text-white'}`}
              >
                <Images size={16} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">Media Library</span>
              </button>

              {/* Tab Button 2: Media Upload & Playlist */}
              <button 
                onClick={() => setActiveTab('media')}
                className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 md:gap-3 px-3.5 py-2.5 md:px-4 md:py-3.5 rounded-2xl border transition-all duration-300 cursor-pointer select-none text-left ${
                  activeTab === 'media' 
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500 shadow-[0_0_15px_rgba(250,204,21,0.05)]' 
                    : 'bg-zinc-950/40 border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/30 hover:text-white hover:border-zinc-800'
                }`}
              >
                <FileImage size={16} className={activeTab === 'media' ? 'text-yellow-500' : 'text-zinc-500'} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">Playlist Manager</span>
              </button>

              {/* Tab Button 3: YouTube Live */}
              <button 
                onClick={() => setActiveTab('youtube')}
                className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 md:gap-3 px-3.5 py-2.5 md:px-4 md:py-3.5 rounded-2xl border transition-all duration-300 cursor-pointer select-none text-left ${
                  activeTab === 'youtube' 
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500 shadow-[0_0_15px_rgba(250,204,21,0.05)]' 
                    : 'bg-zinc-950/40 border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/30 hover:text-white hover:border-zinc-800'
                }`}
              >
                <Radio size={16} className={activeTab === 'youtube' ? 'text-yellow-500 animate-pulse' : 'text-zinc-500'} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">YouTube Live</span>
              </button>

              {/* Tab Button 4: TV App Launcher */}
              <button 
                onClick={() => setActiveTab('apps')}
                className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 md:gap-3 px-3.5 py-2.5 md:px-4 md:py-3.5 rounded-2xl border transition-all duration-300 cursor-pointer select-none text-left ${
                  activeTab === 'apps' 
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500 shadow-[0_0_15px_rgba(250,204,21,0.05)]' 
                    : 'bg-zinc-950/40 border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/30 hover:text-white hover:border-zinc-800'
                }`}
              >
                <MonitorSmartphone size={16} className={activeTab === 'apps' ? 'text-yellow-500' : 'text-zinc-500'} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">TV Apps</span>
              </button>

              {/* Tab Button 5: System Configurations */}
              <button 
                onClick={() => setActiveTab('system')}
                className={`w-auto md:w-full shrink-0 flex items-center gap-2.5 md:gap-3 px-3.5 py-2.5 md:px-4 md:py-3.5 rounded-2xl border transition-all duration-300 cursor-pointer select-none text-left ${
                  activeTab === 'system' 
                    ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500 shadow-[0_0_15px_rgba(250,204,21,0.05)]' 
                    : 'bg-zinc-950/40 border-zinc-900/60 text-zinc-400 hover:bg-zinc-900/30 hover:text-white hover:border-zinc-800'
                }`}
              >
                <Settings2 size={16} className={activeTab === 'system' ? 'text-yellow-500' : 'text-zinc-500'} />
                <span className="text-[11px] font-bold uppercase tracking-wider whitespace-nowrap">System Config</span>
              </button>
            </div>

            {/* Active Content Area (takes remaining width, expands dynamically with beautiful animations) */}
            <div className="flex-1 min-w-0 w-full z-10">
              <Suspense fallback={<TabFallback />}>
              {settings && (
                <div className={activeTab === 'preview' ? 'glass-panel rounded-2xl p-4 sm:p-6' : 'hidden'}>
                  <ScreenLayoutControl
                    playlists={playlists}
                    assets={allUploadedMedia}
                    activeItems={mediaList}
                    settings={settings}
                    visible={activeTab === 'preview'}
                  />
                </div>
              )}

              {activeTab === 'library' && (
                <div className="glass-panel rounded-2xl p-4 sm:p-6">
                  <MediaLibrary assets={allUploadedMedia} playlists={playlists} reload={async () => {
                    await Promise.all([handleReloadUploadedMedia(), handleReloadPlaylists()]);
                  }} />
                </div>
              )}

              {/* 2. MEDIA UPLOAD & PLAYLIST MANAGER CARD */}
              {activeTab === 'media' && (
                <div className="glass-panel shadow-xl rounded-3xl p-5 transition-all duration-300">
                  <div className="flex items-center gap-2 border-b border-zinc-900 pb-3 mb-4">
                    <FileImage size={18} className="text-yellow-500" />
                    <h2 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
                      Playlist Manager & Scheduler
                    </h2>
                    <button type="button" onClick={() => void handleReloadPlaylists()} aria-label="Refresh playlists" title="Refresh playlists" className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white focus-visible:outline-2 focus-visible:outline-yellow-400">
                      <RotateCw size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <PlaylistManager
                    playlists={playlists}
                    onPlaylistsChange={handlePlaylistsChange}
                    allUploadedMedia={allUploadedMedia}
                    onReloadUploadedMedia={handleReloadUploadedMedia}
                    onReloadPlaylists={handleReloadPlaylists}
                  />
                </div>
              )}

              {/* 3. YOUTUBE CONTROLLER CARD */}
              {activeTab === 'youtube' && (
                <div className="glass-panel shadow-xl rounded-3xl p-5 transition-all duration-300">
                  <div className="flex items-center gap-2 border-b border-zinc-900 pb-3 mb-4">
                    <Radio size={18} className="text-yellow-500 animate-pulse" />
                    <h2 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
                      YouTube Live Stream Controller
                    </h2>
                  </div>
                  {settings && (
                    <YouTubeControl
                      url={settings.youtube_url}
                      playlistsData={settings.youtube_playlists}
                      enabled={settings.youtube_enabled}
                      mute={settings.mute}
                      loop={settings.youtube_loop !== false}
                      onUpdate={handleSettingsUpdate}
                      slideDuration={settings.slide_duration}
                      activeId={settings.youtube_active_id}
                      paused={Boolean(settings.youtube_paused)}
                    />
                  )}
                </div>
              )}

              {/* 4. TV APP LAUNCHER CARD */}
              {activeTab === 'apps' && (
                <div className="glass-panel shadow-xl rounded-3xl p-5 transition-all duration-300">
                  <TvAppLauncher />
                </div>
              )}

              {/* 5. GENERAL OPTIONS & ADVANCED STORAGE CARD */}
              {activeTab === 'system' && (
                <div className="glass-panel shadow-xl rounded-3xl p-5 transition-all duration-300">
                  <div className="flex items-center gap-2 border-b border-zinc-900 pb-3 mb-4">
                    <Settings2 size={18} className="text-yellow-500" />
                    <h2 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
                      System Configurations
                    </h2>
                  </div>
                  {settings && (
                    <GeneralSettings
                      slideDuration={settings.slide_duration}
                      mute={settings.mute}
                      playerRotation={settings.player_rotation ?? 90}
                      onUpdate={handleSettingsUpdate}
                      onTriggerFullscreen={triggerFullscreen}
                    />
                  )}
                </div>
              )}
              </Suspense>
            </div>
          </section>
        </main>
      )}

      {/* Mobile Floating Center Hamburger Menu (One-Hand Operation) */}
      {!loading && (() => {
        const mobileTabs = [
          { id: 'preview', label: 'Screen Layout', Icon: Monitor },
          { id: 'library', label: 'Media Library', Icon: Images },
          { id: 'media', label: 'Playlist Manager', Icon: FileImage },
          { id: 'youtube', label: 'YouTube Live', Icon: Radio },
          { id: 'apps', label: 'TV Apps', Icon: MonitorSmartphone },
          { id: 'system', label: 'System Config', Icon: Settings2 },
        ] as const;
        const currentTab = mobileTabs.find(t => t.id === activeTab) ?? mobileTabs[0];

        return (
          <>
            {mobileMenuOpen && (
              <div
                className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] md:hidden"
                onClick={() => setMobileMenuOpen(false)}
              />
            )}

            {mobileMenuOpen && (
              <nav
                aria-label="Mobile navigation"
                className="fixed bottom-20 left-1/2 z-50 w-[calc(100%-2rem)] max-w-xs -translate-x-1/2 rounded-3xl border border-zinc-800 bg-zinc-950/95 p-2.5 shadow-2xl backdrop-blur-md md:hidden"
              >
                <div className="grid grid-cols-2 gap-1.5">
                  {mobileTabs.map(({ id, label, Icon }) => {
                    const active = activeTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveTab(id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-yellow-500/40 bg-yellow-500/10 text-yellow-400'
                            : 'border-zinc-900 bg-zinc-950 text-zinc-300 hover:text-white'
                        }`}
                      >
                        <Icon size={15} className="shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </nav>
            )}

            <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 pb-[env(safe-area-inset-bottom)] md:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(prev => !prev)}
                aria-expanded={mobileMenuOpen}
                aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                className="flex items-center gap-2.5 rounded-full border border-zinc-800 bg-zinc-950/95 px-4 py-2.5 text-xs font-bold text-white shadow-2xl shadow-black/80 backdrop-blur-md transition-transform active:scale-95 cursor-pointer"
              >
                {mobileMenuOpen ? (
                  <X size={16} className="text-yellow-400" />
                ) : (
                  <Menu size={16} className="text-yellow-400" />
                )}
                <span>{currentTab.label}</span>
              </button>
            </div>
          </>
        );
      })()}

      {/* Dynamic simulated fullscreen background layer */}
      {isFullscreen && settings && (
        <Suspense fallback={null}>
          <SignagePreview
            mediaList={mediaList}
            settings={{ ...settings, mute: true }}
            isFullscreen={isFullscreen}
            onCloseFullscreen={closeFullscreen}
            playbackRole="simulator"
            transitionStyle={activeTransitionStyle}
          />
        </Suspense>
      )}
    </div>
  );
}
