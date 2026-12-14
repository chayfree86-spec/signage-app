import React, { useState, useRef, DragEvent, useEffect } from 'react';
import { 
  Plus, 
  Trash2, 
  Edit2, 
  Calendar, 
  Clock, 
  ChevronLeft, 
  Check, 
  GripVertical, 
  Image as ImageIcon, 
  Film, 
  Eye, 
  EyeOff, 
  Loader2, 
  AlertCircle,
  Play,
  RotateCw,
  FolderOpen,
  Lock,
  X,
  ChevronDown,
  Layers,
  Power,
  Radio,
  Upload,
  UtensilsCrossed
} from 'lucide-react';
import { 
  DndContext, 
  closestCenter, 
  KeyboardSensor, 
  PointerSensor, 
  useSensor, 
  useSensors, 
  DragEndEvent 
} from '@dnd-kit/core';
import { 
  arrayMove, 
  SortableContext, 
  sortableKeyboardCoordinates, 
  verticalListSortingStrategy,
  rectSortingStrategy,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { MediaItem, Playlist, uploadMediaItem, deleteMediaItem, deletePlaylistRecord, isSupportedMediaFile, resolveActivePlaylist } from '@/lib/db';
import { TRANSITION_LIBRARY, type TransitionStyle } from '@/lib/transitions';
import { usePublishedLayout } from '@/lib/usePublishedLayout';
import { useTVPlayback } from '@/lib/ScreenPlaybackStatus';
import { getActiveLayout, playingPlaylistIds } from '@/lib/screenLayout';
import { ThemedCalendar, ThemedCheckbox, ThemedFileButton, ThemedSlider, ThemedTimePicker } from './ThemedControls';
import TransitionEffectPicker from './TransitionEffectPicker';

interface PlaylistManagerProps {
  playlists: Playlist[];
  onPlaylistsChange: (playlists: Playlist[]) => void;
  allUploadedMedia: MediaItem[];
  onReloadUploadedMedia: () => Promise<void>;
  onReloadPlaylists: () => Promise<void>;
}

// ----------------------------------------------------
// INDIVIDUAL SORTABLE MEDIA CARD (INSIDE PLAYLIST)
// ----------------------------------------------------
interface SortablePlaylistMediaCardProps {
  item: MediaItem;
  onDeleteItem: (id: string) => void;
  onToggleActiveItem: (id: string, active: boolean) => void;
  onEditDuration: (item: MediaItem) => void;
  isSelected: boolean;
  onToggleSelect: (id: string, selected: boolean) => void;
  onEditImage: (item: MediaItem) => void;
  isPlaying?: boolean;
  progressPercent?: number;
}

function IconTip({
  label,
  children,
  align = 'center',
}: {
  label: string;
  children: React.ReactNode;
  align?: 'left' | 'center' | 'right';
}) {
  const pos =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';
  return (
    <div className="relative inline-flex group/tip">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute top-full mt-1.5 z-50 whitespace-nowrap rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-medium text-zinc-200 shadow-xl opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100 ${pos}`}
      >
        {label}
      </span>
    </div>
  );
}

function formatDurationBadge(seconds?: number): string {
  const s = seconds || 8;
  if (s >= 60 && s % 60 === 0) return `${s / 60}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${s}s`;
}

function shortTransitionLabel(id: string): string {
  const found = TRANSITION_LIBRARY.find(t => t.id === id);
  return found ? found.label.replace(' (Default)', '') : id;
}

function SortablePlaylistMediaCard({
  item,
  onDeleteItem,
  onToggleActiveItem,
  onEditDuration,
  isSelected,
  onToggleSelect,
  onEditImage,
  isPlaying = false,
  progressPercent = 0,
}: SortablePlaylistMediaCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : 1,
    opacity: isDragging ? 0.6 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative flex w-full sm:w-40 shrink-0 flex-col gap-2 p-2.5 rounded-2xl transition-all select-none overflow-hidden ${
        isPlaying
          ? 'bg-yellow-500/5 border border-yellow-500/50 ring-1 ring-yellow-500/20'
          : item.active 
            ? 'bg-zinc-950/70 border border-zinc-800/90 hover:border-zinc-700' 
            : 'bg-zinc-950/30 border border-zinc-900 opacity-55 hover:opacity-80'
      }`}
    >
      {/* Top Clip Toolbar: Drag, Checkbox, Eye, Delete */}
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <IconTip label="Drag to reorder" align="left">
            <div 
              {...attributes} 
              {...listeners} 
              className="cursor-grab active:cursor-grabbing p-1 text-zinc-500 hover:text-yellow-400 transition-colors"
            >
              <GripVertical size={13} />
            </div>
          </IconTip>
          <IconTip label={isSelected ? 'Deselect' : 'Select'} align="left">
            <div onClick={(e) => e.stopPropagation()}>
              <ThemedCheckbox
                checked={isSelected}
                onChange={checked => onToggleSelect(item.id, checked)}
                label={`Select ${item.name}`}
              />
            </div>
          </IconTip>
        </div>

        <div className="flex items-center gap-1">
          <IconTip label={item.active ? 'Hide clip' : 'Show clip'} align="right">
            <button
              type="button"
              onClick={() => onToggleActiveItem(item.id, !item.active)}
              aria-label={item.active ? 'Hide clip' : 'Show clip'}
              className={`p-1 rounded-lg border transition-colors cursor-pointer ${
                item.active 
                  ? 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:text-white' 
                  : 'bg-zinc-950 border-zinc-900 text-zinc-600 hover:text-zinc-300'
              }`}
            >
              {item.active ? <Eye size={11} /> : <EyeOff size={11} />}
            </button>
          </IconTip>
          <IconTip label="Remove clip" align="right">
            <button
              type="button"
              onClick={() => onDeleteItem(item.id)}
              aria-label="Remove clip"
              className="p-1 rounded-lg border border-red-900/30 bg-red-950/20 text-red-400 hover:bg-red-500 hover:text-black transition-colors cursor-pointer"
            >
              <Trash2 size={11} />
            </button>
          </IconTip>
        </div>
      </div>

      {/* Clip Thumbnail */}
      <div 
        onClick={() => onEditImage(item)}
        className={`relative h-32 sm:h-24 w-full bg-black rounded-xl overflow-hidden border flex items-center justify-center cursor-pointer hover:border-yellow-500/60 transition-all group/thumb ${
          isPlaying ? 'border-yellow-500' : 'border-zinc-800'
        }`}
      >
        {item.type === 'video' ? (
          <>
            <video src={item.url} className="w-full h-full object-cover" muted />
            <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
              <Film size={14} className="text-yellow-400" />
            </div>
          </>
        ) : item.type === 'menu' || item.id.startsWith('menu-') ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-amber-950/60 via-zinc-950 to-black p-2 text-center">
            <UtensilsCrossed size={16} className="text-yellow-400" />
            <span className="text-[8px] font-bold uppercase tracking-wider text-yellow-300">Live Menu</span>
          </div>
        ) : (
          <img src={item.url} alt={item.name} loading="lazy" decoding="async" className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform" />
        )}
        {isPlaying && (
          <div className="absolute top-1 left-1 z-10 px-1.5 py-0.5 rounded bg-emerald-500/90 text-[7px] font-black text-white tracking-widest uppercase flex items-center gap-0.5">
            <span className="w-1 h-1 rounded-full bg-white animate-ping" />
            LIVE
          </div>
        )}
      </div>

      {/* Clip Name & Clickable Duration */}
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <p className="text-[11px] font-medium text-zinc-200 truncate">{item.name}</p>
        {item.type === 'video' ? (
          <span className="shrink-0 rounded-md border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 text-[9px] font-medium text-zinc-400">
            Video
          </span>
        ) : (
          <IconTip label="Change hold duration" align="right">
            <button
              type="button"
              onClick={() => onEditDuration(item)}
              className="shrink-0 inline-flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900/80 px-1.5 py-0.5 text-[10px] font-mono font-semibold text-yellow-400 hover:border-yellow-500/50 hover:bg-yellow-500/10 cursor-pointer transition-colors"
            >
              <Clock size={9} />
              {formatDurationBadge(item.slide_duration)}
            </button>
          </IconTip>
        )}
      </div>

      {/* Progress Bar */}
      {isPlaying && (
        <div className="absolute bottom-0 inset-x-0 h-0.5 bg-zinc-950/60 z-20">
          <div 
            className="h-full bg-gradient-to-r from-yellow-500 to-amber-500 transition-all duration-200 ease-linear"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      )}
    </div>
  );
}

interface PlaylistCardProps {
  playlist: Playlist;
  isLive: boolean;
  onSelect: () => void;
  onToggleActive: (active: boolean) => void;
  onDelete?: () => void;
}

const PlaylistCard: React.FC<PlaylistCardProps> = ({
  playlist,
  isLive,
  onSelect,
  onToggleActive,
  onDelete
}) => {
  const slideshowItems = playlist.items.filter(item => item.active && (item.type === 'image' || item.type === 'video' || item.type === 'menu' || item.id.startsWith('menu-')));
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (slideshowItems.length <= 1) return;
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % slideshowItems.length);
    }, 3000); // Cycle every 3 seconds for direct visual slide feedback!
    return () => clearInterval(interval);
  }, [slideshowItems.length]);

  return (
    <div
      tabIndex={0}
      role="group"
      aria-label={`Playlist ${playlist.name}`}
      onKeyDown={event => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onSelect();
        }
      }}
      onClick={onSelect}
      className={`group glass-panel min-w-0 rounded-2xl p-4 border transition-colors flex flex-col justify-between h-full min-h-[260px] cursor-pointer hover:border-yellow-500/30 focus-visible:outline-2 focus-visible:outline-yellow-400 ${
        isLive 
          ? 'border-yellow-500/35 shadow-[0_0_20px_rgba(250,204,21,0.04)] bg-zinc-900/55' 
          : 'border-zinc-900 hover:border-zinc-800 hover:bg-zinc-900/10'
      }`}
    >
      <div className="flex flex-col gap-3 min-h-0">
        {/* Aspect Ratio Box with Auto Image Slide */}
        <div className="relative overflow-hidden aspect-[9/16] rounded-xl border border-zinc-950/60 bg-zinc-950/80 group-hover:border-zinc-800/80 transition-colors shrink-0">
          {slideshowItems.length > 0 ? (
            slideshowItems.map((item, idx) => (
              item.type === 'video' ? (
                <video
                  key={item.id}
                  src={item.url}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 group-hover:scale-105 transition-transform duration-700 ${
                    idx === currentIndex ? 'opacity-100' : 'opacity-0'
                  }`}
                  muted
                  autoPlay
                  loop
                  playsInline
                />
              ) : item.type === 'menu' || item.id.startsWith('menu-') ? (
                <div
                  key={item.id}
                  className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-amber-950/70 via-zinc-950 to-black p-3 text-center transition-opacity duration-1000 ${
                    idx === currentIndex ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  <UtensilsCrossed size={22} className="text-yellow-400" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-yellow-300">Live Menu</span>
                </div>
              ) : (
                <img
                  key={item.id}
                  src={item.url}
                  alt={item.name}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 group-hover:scale-105 transition-transform duration-700 ${
                    idx === currentIndex ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              )
            ))
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-gradient-to-br from-zinc-950 to-zinc-900/50 text-zinc-650 p-2 select-none">
              <ImageIcon size={14} className="text-zinc-850 mb-0.5" />
              <span className="text-[7.5px] uppercase font-bold tracking-wider text-zinc-650">No active files</span>
            </div>
          )}

          {/* Dot progress indicator */}
          {slideshowItems.length > 1 && (
            <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex gap-0.5 z-10">
              {slideshowItems.map((_, idx) => (
                <div
                  key={idx}
                  className={`w-1 h-1 rounded-full transition-all duration-300 ${
                    idx === currentIndex ? 'bg-yellow-500 w-2.5' : 'bg-zinc-850'
                  }`}
                />
              ))}
            </div>
          )}

        </div>

        {/* Info */}
        <div className="space-y-2.5 min-h-0">
          <div className="flex items-start justify-between gap-2">
            <h3 
              className="font-bold text-white text-[12px] whitespace-normal break-words uppercase tracking-wider group-hover:text-yellow-400 transition-colors flex-1 text-left"
              title={playlist.name}
            >
              {playlist.name}
            </h3>
          </div>

          {/* Scheduling status summary text */}
          <div className="flex items-center gap-2 text-[9px] text-zinc-400 bg-zinc-950/40 px-2.5 py-1.5 rounded-xl border border-zinc-900/50 font-medium">
            <Calendar size={11} className="text-zinc-550 shrink-0" />
            <span className="truncate">
              {playlist.schedule_enabled ? (
                <>
                  {playlist.schedule_start_date} to {playlist.schedule_end_date}
                  {playlist.schedule_start_time && ` (${playlist.schedule_start_time}-${playlist.schedule_end_time})`}
                </>
              ) : (
                'No schedule'
              )}
            </span>
          </div>
        </div>
      </div>

      {/* Footer Action Links */}
      <div className="flex items-center gap-2 pt-2.5 border-t border-zinc-900/40 mt-1 text-[10px]">
        <span className="flex shrink-0 items-center gap-1 text-zinc-300" title={`${playlist.items.length} files`}>
          <Film size={13} aria-hidden="true" />
          <span>{playlist.items.length}</span>
          <span className="sr-only">files</span>
        </span>
        <button type="button" onClick={event => { event.stopPropagation(); onToggleActive(!playlist.active); }} aria-pressed={playlist.active}
          aria-label={playlist.active ? 'Deactivate playlist' : 'Activate playlist'} title={playlist.active ? 'Deactivate playlist' : 'Activate playlist'}
          className={`flex min-h-8 shrink-0 items-center gap-1 rounded-md px-1 focus-visible:outline-2 focus-visible:outline-yellow-400 ${playlist.active ? 'text-emerald-400 hover:bg-emerald-950' : 'text-red-400 hover:bg-red-950'}`}>
          <Power size={13} aria-hidden="true" />{playlist.active ? 'Active' : 'Inactive'}
        </button>
        {isLive && <span className="flex shrink-0 items-center gap-1 text-emerald-400" title="Playing on TV"><Radio size={13} aria-hidden="true" />Live</span>}
        <span className="flex-1" />
        {onDelete ? (
          <button
            onClick={(e) => {
              e.stopPropagation(); // Prevent opening editor!
              onDelete();
            }}
            className="p-1.5 text-zinc-500 hover:text-red-500 rounded-lg hover:bg-red-500/10 transition-all cursor-pointer"
            title="Delete playlist"
          >
            <Trash2 size={11.5} />
          </button>
        ) : (
          <div 
            className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-zinc-950/40 border border-zinc-900/50 text-zinc-500 select-none"
            title="System Default Playlist (Cannot be deleted)"
          >
            <Lock size={9} className="text-zinc-500 shrink-0" />
            <span className="text-[7.5px] font-black uppercase tracking-wider">Locked</span>
          </div>
        )}
      </div>
    </div>
  );
};


// ----------------------------------------------------
// MAIN PLAYLIST MANAGER BOARD COMPONENT
// ----------------------------------------------------
export default function PlaylistManager({
  playlists,
  onPlaylistsChange,
  allUploadedMedia,
  onReloadUploadedMedia,
  onReloadPlaylists
}: PlaylistManagerProps) {
  const { published } = usePublishedLayout();
  const reading = useTVPlayback(true);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const report = reading && now - reading.sampledAt < 12000 ? reading.report : null;
  const livePlaylistIds = published && report?.revision === published.revision && report.layout !== 'fallback'
    ? playingPlaylistIds(getActiveLayout(published.config, now).layout,
      report.tracks.filter(track => track.state === 'playing' && (track.kind === 'image' || track.kind === 'video')).map(track => track.region),
      resolveActivePlaylist(playlists)?.id)
    : [];
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem('signage_pm_selected_playlist_id') || null;
    } catch {
      return null;
    }
  });
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  useEffect(() => {
    try {
      if (selectedPlaylistId) {
        window.localStorage.setItem('signage_pm_selected_playlist_id', selectedPlaylistId);
      } else {
        window.localStorage.removeItem('signage_pm_selected_playlist_id');
      }
    } catch {
      // Ignore storage access errors
    }
  }, [selectedPlaylistId]);

  useEffect(() => {
    if (selectedPlaylistId && playlists.length > 0 && !playlists.some(p => p.id === selectedPlaylistId)) {
      setSelectedPlaylistId(null);
    }
  }, [playlists, selectedPlaylistId]);
  
  // Custom Confirmation Dialog State
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void | Promise<void>;
  } | null>(null);

  // Per-cut transition editor & per-slide duration editor modals
  const [cutEditor, setCutEditor] = useState<{
    itemId: string;
    prevUrl: string;
    nextUrl: string;
    style: TransitionStyle;
    durationMs: number;
  } | null>(null);
  const [durationEditor, setDurationEditor] = useState<{
    itemId: string;
    name: string;
    seconds: number;
  } | null>(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showDefaultTransitionModal, setShowDefaultTransitionModal] = useState(false);
  
  // Custom media visual editor modal state
  const [editingItem, setEditingItem] = useState<MediaItem | null>(null);
  const [showAddMenuModal, setShowAddMenuModal] = useState(false);
  const [menuApiUrl, setMenuApiUrl] = useState('https://posapi-v2.chaychaupal.com/api');
  const [menuTitle, setMenuTitle] = useState('Chay Chaupal Live Menu');
  const [menuDuration, setMenuDuration] = useState('25');

  const [syncState, setSyncState] = useState<'synced' | 'syncing' | 'error' | 'idle'>('idle');
  const [syncMessage, setSyncMessage] = useState('');

  // Signage player status sync state
  const [playingState, setPlayingState] = useState<{ itemId: string | null; progress: number }>({ itemId: null, progress: 0 });

  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
    const channel = new window.BroadcastChannel('signage_play_status');
    let timeoutId: NodeJS.Timeout | null = null;

    const handleMessage = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object') {
        setPlayingState({
          itemId: e.data.itemId || null,
          progress: e.data.progress || 0
        });

        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = setTimeout(() => {
          setPlayingState({ itemId: null, progress: 0 });
        }, 1500);
      }
    };
    channel.addEventListener('message', handleMessage);
    return () => {
      channel.removeEventListener('message', handleMessage);
      if (timeoutId) clearTimeout(timeoutId);
      channel.close();
    };
  }, []);

  useEffect(() => {
    const syncing = () => { setSyncState('syncing'); setSyncMessage(''); };
    const synced = (event: Event) => {
      const result = (event as CustomEvent).detail;
      setSyncState(result?.success ? 'synced' : 'error');
      setSyncMessage(result?.error || '');
    };
    window.addEventListener('playlists-syncing', syncing);
    window.addEventListener('playlists-synced', synced);
    return () => {
      window.removeEventListener('playlists-syncing', syncing);
      window.removeEventListener('playlists-synced', synced);
    };
  }, []);

  // Clear selection state when switching playlists
  useEffect(() => {
    setSelectedItemIds([]);
  }, [selectedPlaylistId]);
  
  // Creation States
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // File Upload states
  const [isUploading, setIsUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);
  const dragCounterRef = useRef(0);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Selector Drawer states (to add existing files)
  const [showMediaSelector, setShowMediaSelector] = useState(false);

  // Find currently managed playlist
  const managedPlaylist = playlists.find(p => p.id === selectedPlaylistId);

  // Helper function to update fields on local editingItem state
  const updateEditingField = (key: keyof MediaItem, value: any) => {
    if (!editingItem) return;
    setEditingItem({
      ...editingItem,
      [key]: value
    });
  };

  // Save the edited visual values back to the playlist database state
  const handleSaveMediaEdits = (updatedItem: MediaItem) => {
    if (!selectedPlaylistId || !managedPlaylist) return;

    const updatedItems = managedPlaylist.items.map(it => {
      if (it.id === updatedItem.id) {
        return updatedItem;
      }
      return it;
    });

    const updatedPlaylists = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return {
          ...p,
          items: updatedItems
        };
      }
      return p;
    });

    onPlaylistsChange(updatedPlaylists);
    setEditingItem(null);
  };

  const handleAddMenuItem = () => {
    if (!selectedPlaylistId || !managedPlaylist) return;
    const cleanUrl = menuApiUrl.trim().replace(/\/+$/, '');
    if (!/^https:\/\/\S+$/i.test(cleanUrl)) {
      setErrorMsg('Please enter a valid https:// menu API URL.');
      return;
    }
    const newItem: MediaItem = {
      id: `menu-${crypto.randomUUID()}`,
      type: 'menu',
      url: cleanUrl,
      name: menuTitle.trim() || 'Live Website Menu',
      size: 0,
      position: managedPlaylist.items.length,
      active: true,
      slide_duration: Math.max(5, Math.min(86400, Number(menuDuration) || 25)),
      created_at: new Date().toISOString(),
    };
    const updatedPlaylists = playlists.map(p => (
      p.id === selectedPlaylistId ? { ...p, items: [...p.items, newItem] } : p
    ));
    onPlaylistsChange(updatedPlaylists);
    setShowAddMenuModal(false);
    setErrorMsg('');
  };

  // Helper for computing image styles in modal preview
  const getEditingMediaStyle = (): React.CSSProperties => {
    if (!editingItem) return {};
    const filters = [];
    if (editingItem.brightness !== undefined) filters.push(`brightness(${editingItem.brightness}%)`);
    if (editingItem.contrast !== undefined) filters.push(`contrast(${editingItem.contrast}%)`);
    if (editingItem.grayscale !== undefined) filters.push(`grayscale(${editingItem.grayscale}%)`);
    if (editingItem.blur !== undefined) filters.push(`blur(${editingItem.blur}px)`);

    const transform = editingItem.rotation ? `rotate(${editingItem.rotation}deg)` : '';

    return {
      filter: filters.join(' ') || undefined,
      transform: transform || undefined,
      transition: 'filter 0.2s ease, transform 0.2s ease',
    };
  };

  const getEditingScaleModeClass = () => {
    if (!editingItem) return '';
    switch (editingItem.scale_mode) {
      case 'contain':
        return 'object-contain';
      case 'stretch':
        return 'object-fill';
      case 'cover':
      default:
        return 'object-cover';
    }
  };

  const getEditingOverlayPositionClass = () => {
    if (!editingItem) return '';
    switch (editingItem.overlay_text_position) {
      case 'top':
        return 'top-6 left-1/2 -translate-x-1/2';
      case 'middle':
        return 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2';
      case 'bottom':
      default:
        return 'bottom-6 left-1/2 -translate-x-1/2';
    }
  };

  const getEditingOverlayTextColorClass = () => {
    if (!editingItem) return '';
    switch (editingItem.overlay_text_color) {
      case 'yellow':
        return 'text-yellow-400 border-yellow-500/30 bg-black/85';
      case 'green':
        return 'text-emerald-400 border-emerald-500/30 bg-black/85';
      case 'red':
        return 'text-red-400 border-red-500/30 bg-black/85';
      case 'cyan':
        return 'text-cyan-400 border-cyan-500/30 bg-black/85';
      case 'white':
      default:
        return 'text-white border-zinc-800 bg-black/80';
    }
  };

  const durationOptions = [
    { value: 3, label: '3 Seconds (Fast)' },
    { value: 5, label: '5 Seconds' },
    { value: 8, label: '8 Seconds (Default)' },
    { value: 10, label: '10 Seconds' },
    { value: 15, label: '15 Seconds' },
    { value: 20, label: '20 Seconds' },
    { value: 30, label: '30 Seconds (Slower)' },
    { value: 45, label: '45 Seconds' },
    { value: 60, label: '60 Seconds (Slow)' }
  ];

  // Setup sensors for DND list
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // ----------------------------------------------------
  // PLAYLIST CRUD ACTIONS
  // ----------------------------------------------------
  const handleCreatePlaylist = () => {
    if (!newPlaylistName.trim()) return;

    const newPlay: Playlist = {
      id: `playlist-${crypto.randomUUID()}`,
      name: newPlaylistName.trim(),
      active: true,
      is_online: false,
      schedule_enabled: false,
      items: [],
      created_at: new Date().toISOString(),
    };

    const updated = [...playlists, newPlay];
    onPlaylistsChange(updated);
    setNewPlaylistName('');
    setShowCreateForm(false);
    setSelectedPlaylistId(newPlay.id);
  };

  const handleDeletePlaylist = async (id: string) => {
    if (id === 'default-playlist') {
      alert('Cannot delete the Default Playlist');
      return;
    }
    try {
      await deletePlaylistRecord(id);
      await onReloadPlaylists?.();
    } catch (error) {
      setSyncState('error');
      setSyncMessage(error instanceof Error ? error.message : 'Could not delete the playlist.');
      return;
    }
    if (selectedPlaylistId === id) {
      setSelectedPlaylistId(null);
    }
  };

  const handleToggleSelectItem = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedItemIds(prev => [...prev, id]);
    } else {
      setSelectedItemIds(prev => prev.filter(item => item !== id));
    }
  };

  const handleDeleteSelectedItems = () => {
    if (!selectedPlaylistId || selectedItemIds.length === 0) return;

    setConfirmModal({
      isOpen: true,
      title: "Remove Selected Items",
      message: `Are you sure you want to delete the ${selectedItemIds.length} selected item(s) from the playlist queue?`,
      onConfirm: () => {
        const updated = playlists.map(p => {
          if (p.id === selectedPlaylistId) {
            return {
              ...p,
              items: p.items.filter(item => !selectedItemIds.includes(item.id))
            };
          }
          return p;
        });
        onPlaylistsChange(updated);
        setSelectedItemIds([]);
      }
    });
  };

  const handleDeleteAssetGlobally = async (assetId: string) => {
    setConfirmModal({
      isOpen: true,
      title: "Delete Media Asset Globally",
      message: "Are you sure you want to permanently delete this media file from the entire Asset Library? This will also remove it from all playlists!",
      onConfirm: async () => {
        try {
          await deleteMediaItem(assetId);
          
          await Promise.all([onReloadUploadedMedia(), onReloadPlaylists?.()]);
        } catch (e) {
          setSyncState('error');
          setSyncMessage(e instanceof Error ? e.message : 'Could not delete this media.');
          throw e;
        }
      }
    });
  };

  const handleTogglePlaylistActive = (id: string, active: boolean) => {
    const updated = playlists.map(p => {
      if (p.id === id) {
        return { ...p, active };
      }
      // Exclusive manual fallback: If we activate a manual fallback playlist,
      // let's deactivate all other manual playlists so that ONLY the selected one plays live online!
      if (active && !p.schedule_enabled) {
        return { ...p, active: false };
      }
      return p;
    });
    onPlaylistsChange(updated);
  };

  // ----------------------------------------------------
  // DATED SCHEDULING FORM CHANGE
  // ----------------------------------------------------
  const handleUpdateSchedule = (fields: Partial<Playlist>) => {
    if (!selectedPlaylistId) return;

    const updated = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return { ...p, ...fields };
      }
      return p;
    });
    onPlaylistsChange(updated);
  };

  // ----------------------------------------------------
  // INDIVIDUAL MEDIA ITEMS CRUD
  // ----------------------------------------------------
  const handleDeleteItem = (itemId: string) => {
    if (!selectedPlaylistId) return;

    const updated = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return {
          ...p,
          items: p.items.filter(item => item.id !== itemId)
        };
      }
      return p;
    });
    onPlaylistsChange(updated);
  };

  const handleToggleActiveItem = (itemId: string, active: boolean) => {
    if (!selectedPlaylistId) return;

    const updated = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return {
          ...p,
          items: p.items.map(item => {
            if (item.id === itemId) {
              return { ...item, active };
            }
            return item;
          })
        };
      }
      return p;
    });
    onPlaylistsChange(updated);
  };

  const handleUpdateItemDetails = (itemId: string, name: string, slideDuration: number) => {
    if (!selectedPlaylistId) return;

    const updated = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return {
          ...p,
          items: p.items.map(item => {
            if (item.id === itemId) {
              return { ...item, name, slide_duration: slideDuration };
            }
            return item;
          })
        };
      }
      return p;
    });
    onPlaylistsChange(updated);
  };

  const handleApplyCutTransition = (itemId: string, style: TransitionStyle, durationMs: number) => {
    if (!selectedPlaylistId) return;
    const updated = playlists.map(p => {
      if (p.id !== selectedPlaylistId) return p;
      return {
        ...p,
        items: p.items.map(item => (item.id === itemId ? { ...item, transition_style: style, transition_duration: durationMs } : item)),
      };
    });
    onPlaylistsChange(updated);
  };

  const handleApplyAllTransitions = (style: TransitionStyle, durationMs: number) => {
    if (!selectedPlaylistId) return;
    const updated = playlists.map(p => {
      if (p.id !== selectedPlaylistId) return p;
      return {
        ...p,
        transition_style: style,
        transition_duration: durationMs,
        items: p.items.map(item => ({ ...item, transition_style: undefined, transition_duration: undefined })),
      };
    });
    onPlaylistsChange(updated);
  };

  const handleReplacePlaylistItem = (newAsset: MediaItem) => {
    if (!selectedPlaylistId || !managedPlaylist || !editingItem) return;

    const updatedItems = managedPlaylist.items.map(it => {
      if (it.id === editingItem.id) {
        return {
          ...newAsset,
          position: it.position,
          slide_duration: it.slide_duration || newAsset.slide_duration || 8
        };
      }
      return it;
    });

    const updatedPlaylists = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return {
          ...p,
          items: updatedItems
        };
      }
      return p;
    });

    onPlaylistsChange(updatedPlaylists);
    setEditingItem(null);
  };

  const replaceWithFiles = async (files: File[]) => {
    if (!selectedPlaylistId || !managedPlaylist || !editingItem || files.length === 0) return;

    setIsUploading(true);
    setErrorMsg('');
    try {
      const file = files[0];
      const newMedia = await uploadMediaItem(file);
      await onReloadUploadedMedia();
      handleReplacePlaylistItem(newMedia);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error replacing with uploaded file');
    } finally {
      setIsUploading(false);
    }
  };

  // Drag End handler for sorting inside playlist
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || !selectedPlaylistId || !managedPlaylist) return;

    if (active.id !== over.id) {
      const oldIndex = managedPlaylist.items.findIndex(item => item.id === active.id);
      const newIndex = managedPlaylist.items.findIndex(item => item.id === over.id);

      const reorderedItems = arrayMove(managedPlaylist.items, oldIndex, newIndex).map((item, idx) => ({
        ...item,
        position: idx
      }));

      const updated = playlists.map(p => {
        if (p.id === selectedPlaylistId) {
          return { ...p, items: reorderedItems };
        }
        return p;
      });

      onPlaylistsChange(updated);
    }
  };

  // ----------------------------------------------------
  // BINARY MEDIA UPLOAD ACTIONS (DIRECT TO PLAYLIST)
  // ----------------------------------------------------
  const processFiles = async (files: File[] | FileList) => {
    if (!selectedPlaylistId || !managedPlaylist) return;
    const list = Array.from(files);

    setIsUploading(true);
    setErrorMsg('');

    try {
      const newUploadedItems: MediaItem[] = [];
      const queuedIds = new Set(managedPlaylist.items.map(item => item.id));

      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        
        if (!isSupportedMediaFile(file)) {
          throw new Error(`Unsupported file type: ${file.name}`);
        }

        // Upload and use the server media record
        const media = await uploadMediaItem(file);
        if (!queuedIds.has(media.id)) {
          newUploadedItems.push(media);
          queuedIds.add(media.id);
        }
      }

      if (newUploadedItems.length === 0) {
        setErrorMsg('Selected file is already in this playlist.');
        return;
      }

      // Append items to the currently managed playlist
      const remappedList = [...managedPlaylist.items, ...newUploadedItems].map((item, index) => ({
        ...item,
        position: index
      }));

      const updated = playlists.map(p => {
        if (p.id === selectedPlaylistId) {
          return { ...p, items: remappedList };
        }
        return p;
      });

      onPlaylistsChange(updated);
      await onReloadUploadedMedia();
    } catch (err: any) {
      setErrorMsg(err.message || 'Error uploading files');
    } finally {
      setIsUploading(false);
    }
  };

  // File picker selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
  };

  // Drag drop events
  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current++;
    setIsDraggingOver(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current--;
    if (dragCounterRef.current === 0) {
      setIsDraggingOver(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    dragCounterRef.current = 0;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  // ----------------------------------------------------
  // ATTACH EXISTING UPLOADED ASSETS
  // ----------------------------------------------------
  const handleSelectExistingAsset = (asset: MediaItem) => {
    if (!selectedPlaylistId || !managedPlaylist) return;

    // Check if asset already linked in playlist
    if (managedPlaylist.items.some(item => item.id === asset.id)) {
      alert('This file is already in your playlist');
      return;
    }

    const linkedAsset = {
      ...asset,
      position: managedPlaylist.items.length
    };

    const updated = playlists.map(p => {
      if (p.id === selectedPlaylistId) {
        return {
          ...p,
          items: [...p.items, linkedAsset]
        };
      }
      return p;
    });

    onPlaylistsChange(updated);
  };

  return (
    <div className="w-full flex flex-col gap-5">
      
      {syncState === 'error' && syncMessage && <p role="alert" className="rounded-lg border border-red-800 bg-red-950 p-3 text-sm text-red-100">{syncMessage}</p>}
      {/* ----------------------------------------------------
          STATE 1: MAIN PLAYLISTS OVERVIEW
          ---------------------------------------------------- */}
      {!selectedPlaylistId ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="mr-auto flex min-w-0 flex-wrap items-center gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                  {playlists.length} playlists
                </span>
                <p className="text-sm text-zinc-400">Click any playlist to edit its photos, videos, and schedule.</p>
              </div>

              {syncState !== 'idle' && (
                <span role="status" className="text-xs text-zinc-400">{syncState === 'syncing' ? 'Saving…' : syncState === 'synced' ? 'Saved to server' : 'Save failed'}</span>
              )}
            </div>
            
            <button
              onClick={() => setShowCreateForm(!showCreateForm)}
              className="flex items-center gap-1.5 px-3 py-2 bg-yellow-500/10 hover:bg-yellow-500 hover:text-black border border-yellow-500/20 text-yellow-500 text-xs font-bold rounded-xl transition-all cursor-pointer"
            >
              <Plus size={14} />
              <span>Create Playlist</span>
            </button>
          </div>

          {/* Inline Create Form popup */}
          {showCreateForm && (
            <div className="glass-panel border-yellow-500/20 p-4 rounded-2xl flex flex-col md:flex-row gap-3.5 items-end">
              <div className="flex-1 flex flex-col gap-1.5 w-full">
                <label className="text-[10px] font-bold tracking-wider text-zinc-400 uppercase select-none">
                  Playlist Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Promo Weekend Loop, Festive Ambience"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleCreatePlaylist();
                    }
                  }}
                  className="bg-zinc-950 border border-zinc-900 rounded-xl px-3.5 py-2.5 outline-none focus:border-yellow-500/50 transition-all text-xs text-white"
                />
              </div>
              <div className="flex gap-2 w-full md:w-auto shrink-0">
                <button
                  onClick={handleCreatePlaylist}
                  disabled={!newPlaylistName.trim()}
                  className="flex-1 md:flex-none px-4 py-2.5 rounded-xl bg-yellow-500 text-black hover:bg-yellow-400 disabled:bg-zinc-900 disabled:text-zinc-600 disabled:border-zinc-850 border border-yellow-500 text-xs font-bold cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  Create
                </button>
                <button
                  onClick={() => setShowCreateForm(false)}
                  className="flex-1 md:flex-none px-4 py-2.5 rounded-xl border border-zinc-900 text-zinc-450 hover:bg-zinc-900/50 text-xs font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* List of Playlists */}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-4 items-stretch">
            {playlists.map((playlist) => (
              <PlaylistCard
                key={playlist.id}
                playlist={playlist}
                isLive={livePlaylistIds.includes(playlist.id)}
                onSelect={() => setSelectedPlaylistId(playlist.id)}
                onToggleActive={(active) => handleTogglePlaylistActive(playlist.id, active)}
                onDelete={playlist.id !== 'default-playlist' ? () => handleDeletePlaylist(playlist.id) : undefined}
              />
            ))}
          </div>
        </div>
      ) : (
        
        // ----------------------------------------------------
        // STATE 2: DETAILED PLAYLIST EDITING VIEW
        // ----------------------------------------------------
        <div className="space-y-4">
          
          {/* Top Video Mixing Studio Toolbar */}
          <div className="sticky top-[60px] sm:top-[68px] z-20 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 border-b border-zinc-900 bg-black/90 backdrop-blur-md py-2.5 sm:py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <IconTip label="Back to playlists" align="left">
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistId(null)}
                  aria-label="Back to playlists"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors cursor-pointer"
                >
                  <ChevronLeft size={16} />
                </button>
              </IconTip>

              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={managedPlaylist?.name || ''}
                  onChange={(e) => {
                    if (!managedPlaylist) return;
                    const updatedName = e.target.value;
                    const updated = playlists.map(p => {
                      if (p.id === managedPlaylist.id) {
                        return { ...p, name: updatedName };
                      }
                      return p;
                    });
                    onPlaylistsChange(updated);
                  }}
                  className="min-w-0 bg-transparent border-b border-transparent hover:border-zinc-800 focus:border-yellow-500/50 outline-none text-white text-sm font-bold uppercase tracking-wide px-1 py-0.5"
                />

                {managedPlaylist && livePlaylistIds.includes(managedPlaylist.id) && (
                  <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-900/50 status-pulse shrink-0">
                    <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                    Live
                  </span>
                )}

                <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[10px] font-mono text-zinc-400">
                  {managedPlaylist?.items.length || 0} clips · {formatDurationBadge(
                    (managedPlaylist?.items || []).reduce((acc, it) => acc + (it.type === 'image' ? (it.slide_duration || 8) : 0), 0)
                  )}
                </span>

                {syncState !== 'idle' && (
                  <span role="status" className="text-[11px] text-zinc-500">{syncState === 'syncing' ? 'Saving…' : syncState === 'synced' ? 'Saved' : 'Save failed'}</span>
                )}
              </div>
            </div>

            {/* All Studio Action Icon Buttons with Custom Tooltips */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <IconTip label={`Select all (${selectedItemIds.length}/${managedPlaylist?.items.length || 0})`}>
                <div className="grid h-9 w-9 place-items-center rounded-xl border border-zinc-800 bg-zinc-950">
                  <ThemedCheckbox
                    checked={Boolean(managedPlaylist && managedPlaylist.items.length > 0 && selectedItemIds.length === managedPlaylist.items.length)}
                    onChange={checked => {
                      if (checked && managedPlaylist) {
                        setSelectedItemIds(managedPlaylist.items.map(it => it.id));
                      } else {
                        setSelectedItemIds([]);
                      }
                    }}
                    label="Select all playlist media"
                  />
                </div>
              </IconTip>

              {selectedItemIds.length > 0 && (
                <IconTip label={`Delete ${selectedItemIds.length} selected`}>
                  <button
                    type="button"
                    onClick={handleDeleteSelectedItems}
                    aria-label="Delete selected clips"
                    className="grid h-9 w-9 place-items-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-black transition-colors cursor-pointer"
                  >
                    <Trash2 size={15} />
                  </button>
                </IconTip>
              )}

              <IconTip label="Add from media library">
                <button
                  type="button"
                  onClick={() => setShowMediaSelector(true)}
                  aria-label="Add from media library"
                  className="grid h-9 w-9 place-items-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white transition-colors cursor-pointer"
                >
                  <FolderOpen size={15} />
                </button>
              </IconTip>

              <IconTip label="Add live website menu">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setShowAddMenuModal(true);
                  }}
                  aria-label="Add live website menu"
                  className="grid h-9 w-9 place-items-center rounded-xl border border-zinc-800 bg-zinc-950 text-yellow-400 hover:border-yellow-500/40 hover:bg-yellow-500/10 transition-colors cursor-pointer"
                >
                  <UtensilsCrossed size={15} />
                </button>
              </IconTip>

              <IconTip label={isUploading ? 'Uploading files…' : 'Upload photos or videos'}>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => filePickerRef.current?.click()}
                  aria-label="Upload photos or videos"
                  className="grid h-9 w-9 place-items-center rounded-xl bg-yellow-400 text-black hover:bg-yellow-300 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isUploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
                </button>
              </IconTip>

              <IconTip label={managedPlaylist?.schedule_enabled ? 'Schedule active — click to edit' : 'Schedule play dates & hours'}>
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(true)}
                  aria-label="Schedule play dates and hours"
                  className={`relative grid h-9 w-9 place-items-center rounded-xl border transition-colors cursor-pointer ${
                    managedPlaylist?.schedule_enabled
                      ? 'border-yellow-500/40 bg-yellow-500/10 text-yellow-400'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-white'
                  }`}
                >
                  <Calendar size={15} />
                  {managedPlaylist?.schedule_enabled && (
                    <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-yellow-400" />
                  )}
                </button>
              </IconTip>

              <IconTip label="Default transition for all cuts">
                <button
                  type="button"
                  onClick={() => setShowDefaultTransitionModal(true)}
                  aria-label="Default transition for all cuts"
                  className="grid h-9 w-9 place-items-center rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-yellow-500/40 hover:text-yellow-400 transition-colors cursor-pointer"
                >
                  <Layers size={15} />
                </button>
              </IconTip>

              <IconTip label={managedPlaylist?.active ? 'Playlist active — click to pause' : 'Playlist paused — click to activate'}>
                <button
                  type="button"
                  onClick={() => {
                    if (managedPlaylist) {
                      handleTogglePlaylistActive(managedPlaylist.id, !managedPlaylist.active);
                    }
                  }}
                  aria-label={managedPlaylist?.active ? 'Pause playlist' : 'Activate playlist'}
                  className={`grid h-9 w-9 place-items-center rounded-xl border cursor-pointer transition-colors ${
                    managedPlaylist?.active 
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20' 
                      : 'bg-zinc-950 border-zinc-800 text-zinc-500 hover:text-white'
                  }`}
                >
                  <Power size={15} />
                </button>
              </IconTip>

              {managedPlaylist?.id !== 'default-playlist' && (
                <IconTip label="Delete this playlist" align="right">
                  <button
                    type="button"
                    onClick={() => {
                      if (managedPlaylist) {
                        setConfirmModal({
                          isOpen: true,
                          title: "Delete Playlist",
                          message: `Are you sure you want to delete "${managedPlaylist.name}"? This action cannot be undone.`,
                          onConfirm: () => {
                            handleDeletePlaylist(managedPlaylist.id);
                          }
                        });
                      }
                    }}
                    aria-label="Delete playlist"
                    className="grid h-9 w-9 place-items-center rounded-xl border border-red-900/30 bg-red-950/20 text-red-400 hover:bg-red-500 hover:text-black hover:border-red-500 cursor-pointer transition-colors"
                  >
                    <Trash2 size={15} />
                  </button>
                </IconTip>
              )}
            </div>
          </div>

          <input
            ref={filePickerRef}
            type="file"
            multiple
            accept="image/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.svg,.avif,.bmp,.ico,.mp4,.m4v,.mov,.webm,.ogv,.ogg,.mkv,.avi,.wmv,.3gp,.3g2,.mpeg,.mpg,.ts"
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={event => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (files.length) void processFiles(files);
            }}
          />

          {errorMsg && (
            <div className="flex gap-2.5 p-3 rounded-2xl bg-red-950/20 border border-red-900/30 text-red-400 text-xs font-semibold">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Full-Width Video Mixing Timeline Track (Drag & Drop supported) */}
          <div
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
              isDraggingOver
                ? 'border-yellow-500 bg-yellow-500/5'
                : 'border-zinc-900 bg-zinc-950/40'
            }`}
          >
            {/* Timeline Ruler Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-900/80 pb-2 text-[11px] text-zinc-500">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-yellow-400" />
                <span className="font-semibold text-zinc-300">Timeline</span>
                <span className="text-zinc-600">·</span>
                <span>Default cut: <strong className="text-zinc-300">{shortTransitionLabel(managedPlaylist?.transition_style || 'fade-scale')}</strong></span>
              </div>
              <span>Drag clips to reorder · Click cut box for effect · Click time for hold duration</span>
            </div>

            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={managedPlaylist?.items || []}
                strategy={rectSortingStrategy}
              >
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch gap-y-2 sm:gap-x-1.5 sm:gap-y-4 pt-1">
                  {(() => {
                    let elapsed = 0;
                    const items = managedPlaylist?.items || [];
                    return items.map((item, idx) => {
                      const startLabel = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
                      if (item.type === 'image' || item.type === 'menu' || item.id.startsWith('menu-')) elapsed += item.slide_duration || 8;
                      const nextItem = items.length > 1 ? items[(idx + 1) % items.length] : null;
                      const cutStyle = (nextItem?.transition_style || managedPlaylist?.transition_style || 'fade-scale') as TransitionStyle;
                      const cutDurationMs = nextItem?.transition_duration ?? managedPlaylist?.transition_duration ?? 500;
                      const hasCustomCut = Boolean(nextItem?.transition_style || nextItem?.transition_duration);

                      return (
                        <React.Fragment key={item.id}>
                          <div className="flex flex-col gap-1 w-full sm:w-auto shrink-0">
                            <span className="px-1 font-mono text-[9px] text-zinc-500">{startLabel}</span>
                            <SortablePlaylistMediaCard
                              item={item}
                              onDeleteItem={handleDeleteItem}
                              onToggleActiveItem={handleToggleActiveItem}
                              onEditDuration={target => setDurationEditor({
                                itemId: target.id,
                                name: target.name,
                                seconds: target.slide_duration || 8,
                              })}
                              isSelected={selectedItemIds.includes(item.id)}
                              onToggleSelect={handleToggleSelectItem}
                              onEditImage={setEditingItem}
                              isPlaying={playingState.itemId === item.id}
                              progressPercent={playingState.progress}
                            />
                          </div>

                          {nextItem && (
                            <div className="flex items-center justify-center sm:pt-4 shrink-0">
                              <IconTip label={`${idx === items.length - 1 ? 'Loop cut' : 'Cut effect'}: ${shortTransitionLabel(cutStyle)} (${(cutDurationMs / 1000).toFixed(1)}s)`}>
                                <button
                                  type="button"
                                  onClick={() => setCutEditor({
                                    itemId: nextItem.id,
                                    prevUrl: item.type === 'image' ? item.url : '',
                                    nextUrl: nextItem.type === 'image' ? nextItem.url : '',
                                    style: cutStyle,
                                    durationMs: cutDurationMs,
                                  })}
                                  aria-label={`Set transition effect (${shortTransitionLabel(cutStyle)})`}
                                  className="group/cut flex flex-row sm:flex-col items-center justify-center gap-2 sm:gap-1 rounded-xl border border-zinc-900 sm:border-0 bg-zinc-950/60 sm:bg-transparent px-3 py-1.5 sm:px-0.5 sm:py-0 cursor-pointer"
                                >
                                  <div className={`flex h-7 w-7 sm:h-9 sm:w-9 items-center justify-center rounded-lg sm:rounded-xl border transition-colors ${
                                    hasCustomCut
                                      ? 'border-yellow-500/50 bg-yellow-500/15 text-yellow-400'
                                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 group-hover/cut:border-yellow-500/50 group-hover/cut:text-yellow-400'
                                  }`}>
                                    <Layers size={14} />
                                  </div>
                                  <span className="sm:max-w-[58px] truncate rounded bg-zinc-950 px-1 py-0.5 text-[10px] sm:text-[9px] font-medium text-zinc-300 sm:text-zinc-400 group-hover/cut:text-yellow-300">
                                    {shortTransitionLabel(cutStyle)}
                                  </span>
                                  <span className="text-[10px] sm:text-[8px] font-mono text-zinc-500 sm:text-zinc-600">{(cutDurationMs / 1000).toFixed(1)}s</span>
                                </button>
                              </IconTip>
                            </div>
                          )}
                        </React.Fragment>
                      );
                    });
                  })()}

                  {/* Add Placeholder Tile at End of Timeline */}
                  <div className="flex flex-col gap-1 w-full sm:w-auto shrink-0">
                    <span className="px-1 font-mono text-[9px] text-zinc-600">+ Add</span>
                    <IconTip label="Click or drop files to add to timeline" align="right">
                      <button
                        type="button"
                        onClick={() => filePickerRef.current?.click()}
                        disabled={isUploading}
                        aria-label="Add media to timeline"
                        className="flex h-full min-h-[84px] sm:min-h-[170px] w-full sm:w-40 shrink-0 flex-row sm:flex-col items-center justify-center gap-3 sm:gap-2 rounded-2xl border border-dashed border-zinc-800 bg-zinc-950/30 text-zinc-400 hover:border-yellow-500/50 hover:bg-yellow-500/5 hover:text-yellow-400 transition-colors cursor-pointer"
                      >
                        {isUploading ? (
                          <Loader2 size={18} className="animate-spin text-yellow-400" />
                        ) : (
                          <span className="grid h-9 w-9 place-items-center rounded-xl border border-zinc-800 bg-zinc-900/70">
                            <Plus size={16} />
                          </span>
                        )}
                        <span className="text-xs sm:text-[11px] font-semibold">Add Media</span>
                        <span className="hidden sm:inline text-[9px] text-zinc-600">Drop or click</span>
                      </button>
                    </IconTip>
                  </div>
                </div>
              </SortableContext>
            </DndContext>
          </div>

          {/* Uploaded Media Selector Drawer Overlay Modal */}
          {showMediaSelector && (
            <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
              <div className="glass-panel w-full max-w-xl max-h-[80vh] flex flex-col p-6 rounded-3xl border border-zinc-900/80 shadow-2xl">
                <div className="flex items-center justify-between border-b border-zinc-900 pb-3.5 mb-4 shrink-0">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
                      Asset Library
                    </span>
                    <h3 className="font-extrabold text-white text-sm uppercase tracking-wider">
                      Attach Existing Media
                    </h3>
                  </div>
                  
                  <button
                    onClick={() => setShowMediaSelector(false)}
                    className="px-3.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-900 text-zinc-400 hover:text-white text-xs font-bold transition-all cursor-pointer"
                  >
                    Close
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2 pr-1.5 scrollbar-thin">
                  {allUploadedMedia.length === 0 ? (
                    <div className="py-12 text-center text-zinc-500 text-xs select-none">
                      No files uploaded yet. Upload files first!
                    </div>
                  ) : (
                    allUploadedMedia.map((asset) => {
                      const isAlreadyLinked = managedPlaylist?.items.some(it => it.id === asset.id);
                      return (
                        <div
                          key={asset.id}
                          className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all ${
                            isAlreadyLinked 
                              ? 'bg-zinc-950/50 border-zinc-900 opacity-40' 
                              : 'bg-zinc-900/30 border-zinc-850/80 hover:border-yellow-500/20 hover:bg-zinc-900/50'
                          }`}
                        >
                          <div className="relative w-12 h-12 bg-black rounded-lg overflow-hidden shrink-0 border border-zinc-950">
                            {asset.type === 'video' ? (
                              <video src={asset.url} className="w-full h-full object-cover" muted />
                            ) : (
                              <img src={asset.url} alt={asset.name} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-zinc-200 truncate">{asset.name}</p>
                            <p className="text-[10px] text-zinc-500 uppercase tracking-widest mt-0.5">
                              {asset.type} • {asset.size > 0 ? `${(asset.size / (1024 * 1024)).toFixed(2)} MB` : 'N/A'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => handleSelectExistingAsset(asset)}
                              disabled={isAlreadyLinked}
                              className={`px-3 py-1.5 rounded-xl border text-[10px] font-extrabold uppercase tracking-widest cursor-pointer transition-colors ${
                                isAlreadyLinked 
                                  ? 'bg-zinc-950 border-zinc-950 text-zinc-650' 
                                  : 'bg-yellow-500/10 border-yellow-500/30 text-yellow-500 hover:bg-yellow-500 hover:text-black'
                              }`}
                            >
                              {isAlreadyLinked ? 'Added' : 'Select'}
                            </button>
                            
                            <button
                              onClick={() => handleDeleteAssetGlobally(asset.id)}
                              className="p-1.5 rounded-xl bg-red-950/20 border border-red-900/30 text-red-500 hover:bg-red-500 hover:text-black hover:border-red-500 transition-all cursor-pointer"
                              aria-label="Delete permanently from Library"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Schedule Modal */}
      {showScheduleModal && managedPlaylist && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setShowScheduleModal(false)}
        >
          <div
            className="glass-panel w-full max-w-md rounded-3xl border border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                <Calendar size={16} className="text-yellow-400" />
                <h3 className="text-sm font-bold text-white">Schedule (Optional)</h3>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={managedPlaylist.schedule_enabled || false}
                  onChange={(e) => handleUpdateSchedule({ schedule_enabled: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-8 h-4.5 bg-zinc-950 border border-zinc-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:bg-yellow-500 after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-zinc-600 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-yellow-500/10 peer-checked:border-yellow-500/30" />
              </label>
            </div>

            {managedPlaylist.schedule_enabled ? (
              <div className="space-y-3">
                <div className="space-y-2 rounded-xl bg-zinc-950/50 border border-zinc-900 p-3">
                  <span className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">Play Dates</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-zinc-500">Start Date</label>
                      <ThemedCalendar
                        value={managedPlaylist.schedule_start_date || ''}
                        onChange={value => handleUpdateSchedule({ schedule_start_date: value })}
                        label="Schedule start date"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-zinc-500">End Date</label>
                      <ThemedCalendar
                        value={managedPlaylist.schedule_end_date || ''}
                        onChange={value => handleUpdateSchedule({ schedule_end_date: value })}
                        label="Schedule end date"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl bg-zinc-950/50 border border-zinc-900 p-3">
                  <span className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider">Play Hours</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-zinc-500">From Time</label>
                      <ThemedTimePicker
                        value={managedPlaylist.schedule_start_time || ''}
                        onChange={value => handleUpdateSchedule({ schedule_start_time: value })}
                        label="Schedule start time"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[10px] text-zinc-500">To Time</label>
                      <ThemedTimePicker
                        value={managedPlaylist.schedule_end_time || ''}
                        onChange={value => handleUpdateSchedule({ schedule_end_time: value })}
                        label="Schedule end time"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-zinc-400 py-2">
                Off — plays anytime as default. Toggle on above to set active dates and hours.
              </p>
            )}

            <div className="flex justify-end border-t border-zinc-900 pt-3">
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="px-4 py-2 rounded-xl bg-yellow-400 text-xs font-bold text-black hover:bg-yellow-300 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Live Website Menu Modal */}
      {showAddMenuModal && managedPlaylist && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setShowAddMenuModal(false)}
        >
          <div
            className="glass-panel w-full max-w-md rounded-3xl border border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                <UtensilsCrossed size={16} className="text-yellow-400" />
                <h3 className="text-sm font-bold text-white">Add Live Website Menu</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMenuModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">Title</label>
                <input
                  type="text"
                  value={menuTitle}
                  onChange={e => setMenuTitle(e.target.value)}
                  placeholder="Chay Chaupal Live Menu"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-yellow-500/50"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">POS / Website Menu API URL</label>
                <input
                  type="url"
                  value={menuApiUrl}
                  onChange={e => setMenuApiUrl(e.target.value)}
                  placeholder="https://posapi-v2.chaychaupal.com/api"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-yellow-500/50"
                />
                <p className="mt-1 text-[10px] text-zinc-500">
                  TV Player automatically picks 9:16 portrait image first and falls back to 16:9 image.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-400">Slide Duration (seconds)</label>
                <input
                  type="number"
                  min={5}
                  max={86400}
                  value={menuDuration}
                  onChange={e => setMenuDuration(e.target.value)}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-yellow-500/50"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-zinc-900 pt-3">
              <button
                type="button"
                onClick={() => setShowAddMenuModal(false)}
                className="px-4 py-2 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddMenuItem}
                className="px-4 py-2 rounded-xl bg-yellow-400 text-xs font-bold text-black hover:bg-yellow-300 cursor-pointer"
              >
                Add to Playlist
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Default Transition Modal */}
      {showDefaultTransitionModal && managedPlaylist && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setShowDefaultTransitionModal(false)}
        >
          <div
            className="glass-panel w-full max-w-md rounded-3xl border border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                <Layers size={16} className="text-yellow-400" />
                <h3 className="text-sm font-bold text-white">Default Slide Animation</h3>
              </div>
              <span className="text-[11px] text-zinc-500">Hover to preview</span>
            </div>

            <TransitionEffectPicker
              value={managedPlaylist.transition_style || 'fade-scale'}
              durationMs={managedPlaylist.transition_duration ?? 500}
              playlistImageUrls={managedPlaylist.items
                .filter(item => item.type === 'image' && item.url)
                .map(item => item.url)}
              onChange={style => handleApplyAllTransitions(style, managedPlaylist.transition_duration ?? 500)}
              onDurationChange={ms => handleApplyAllTransitions(managedPlaylist.transition_style || 'fade-scale', ms)}
            />

            <div className="flex justify-end border-t border-zinc-900 pt-3">
              <button
                type="button"
                onClick={() => setShowDefaultTransitionModal(false)}
                className="px-4 py-2 rounded-xl bg-yellow-400 text-xs font-bold text-black hover:bg-yellow-300 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cut Transition Effect Modal */}
      {cutEditor && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setCutEditor(null)}
        >
          <div
            className="glass-panel w-full max-w-md rounded-3xl border border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
              <div className="flex items-center gap-2">
                <Layers size={16} className="text-yellow-400" />
                <h3 className="text-sm font-bold text-white">Cut Transition Effect</h3>
              </div>
              <span className="text-[11px] text-zinc-500">Hover to preview</span>
            </div>

            <TransitionEffectPicker
              value={cutEditor.style}
              durationMs={cutEditor.durationMs}
              playlistImageUrls={[cutEditor.prevUrl, cutEditor.nextUrl].filter(Boolean)}
              onChange={style => setCutEditor(prev => (prev ? { ...prev, style } : null))}
              onDurationChange={durationMs => setCutEditor(prev => (prev ? { ...prev, durationMs } : null))}
            />

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-900 pt-3">
              <button
                type="button"
                onClick={() => setCutEditor(null)}
                className="px-3.5 py-2 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleApplyAllTransitions(cutEditor.style, cutEditor.durationMs);
                  setCutEditor(null);
                }}
                className="px-3.5 py-2 rounded-xl border border-yellow-500/40 bg-yellow-500/10 text-xs font-semibold text-yellow-400 hover:bg-yellow-500 hover:text-black cursor-pointer transition-colors"
              >
                Apply to All Cuts
              </button>
              <button
                type="button"
                onClick={() => {
                  handleApplyCutTransition(cutEditor.itemId, cutEditor.style, cutEditor.durationMs);
                  setCutEditor(null);
                }}
                className="px-4 py-2 rounded-xl bg-yellow-400 text-xs font-bold text-black hover:bg-yellow-300 cursor-pointer transition-colors"
              >
                Apply to This Cut
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide Hold Duration Modal */}
      {durationEditor && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setDurationEditor(null)}
        >
          <div
            className="glass-panel w-full max-w-sm rounded-3xl border border-zinc-800 p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="border-b border-zinc-900 pb-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Clock size={16} className="text-yellow-400" />
                Slide Hold Duration
              </h3>
              <p className="mt-0.5 truncate text-[11px] text-zinc-500">{durationEditor.name}</p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {[5, 10, 15, 20, 30, 45, 60, 120].map(sec => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationEditor(prev => (prev ? { ...prev, seconds: sec } : null))}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      durationEditor.seconds === sec
                        ? 'border-yellow-500 bg-yellow-400 text-black'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    {formatDurationBadge(sec)}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs text-zinc-400 shrink-0">Custom (seconds):</label>
                <input
                  type="number"
                  min={1}
                  max={3600}
                  value={durationEditor.seconds}
                  onChange={e => {
                    const val = Math.max(1, Math.min(3600, Number(e.target.value) || 1));
                    setDurationEditor(prev => (prev ? { ...prev, seconds: val } : null));
                  }}
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-mono text-white outline-none focus:border-yellow-500/50"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-900 pt-3">
              <button
                type="button"
                onClick={() => setDurationEditor(null)}
                className="px-3.5 py-2 rounded-xl border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  handleUpdateItemDetails(durationEditor.itemId, durationEditor.name, durationEditor.seconds);
                  setDurationEditor(null);
                }}
                className="px-4 py-2 rounded-xl bg-yellow-400 text-xs font-bold text-black hover:bg-yellow-300 cursor-pointer transition-colors"
              >
                Save Duration
              </button>
            </div>
          </div>
        </div>
      )}      {/* ----------------------------------------------------
          REPLACE MEDIA ITEM MODAL (THUMBNAIL CLICK)
          ---------------------------------------------------- */}
      {editingItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-6 bg-black/80 backdrop-blur-md">
          {/* Modal Card */}
          <div className="relative w-full max-w-4xl bg-zinc-900 border border-zinc-800 rounded-3xl overflow-hidden shadow-[0_24px_50px_rgba(0,0,0,0.8)] flex flex-col md:flex-row max-h-[90vh] md:max-h-[85vh] animate-scaleUp">
            
            {/* Left Column: Current Media Details & Upload New Option */}
            <div className="w-full md:w-1/2 bg-black flex flex-col justify-between relative border-r border-zinc-850 p-6 min-h-[300px] md:min-h-[450px]">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-yellow-500 mb-2 block">
                  Current Playback Item
                </span>
                <h3 className="font-extrabold text-white text-lg uppercase tracking-wider mb-4">
                  Selected Item Info
                </h3>

                {/* Preview Canvas Container */}
                <div className="w-full h-48 relative overflow-hidden flex items-center justify-center rounded-2xl bg-zinc-950 border border-zinc-900 mb-4 group/preview">
                  {editingItem.type === 'video' ? (
                    <video
                      src={editingItem.url}
                      className="w-full h-full object-cover"
                      muted
                      autoPlay
                      loop
                      playsInline
                    />
                  ) : (
                    <img
                      src={editingItem.url}
                      alt={editingItem.name}
                      className="w-full h-full object-cover"
                    />
                  )}
                  
                  <div className="absolute inset-0 bg-black/40 flex items-end p-3">
                    <span className="px-2 py-0.5 rounded bg-yellow-500 text-black text-[9px] font-black uppercase tracking-wider">
                      {editingItem.type}
                    </span>
                  </div>
                </div>

                {/* Details list */}
                <div className="space-y-2 bg-zinc-950/80 p-3.5 rounded-2xl border border-zinc-900">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-500 font-medium">Name:</span>
                    <span className="text-zinc-200 font-bold truncate max-w-[200px]" title={editingItem.name}>
                      {editingItem.name}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-500 font-medium">Slot Duration:</span>
                    <span className="text-yellow-500 font-bold font-mono">
                      {editingItem.slide_duration || 8} seconds
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-500 font-medium">Type:</span>
                    <span className="text-zinc-350 font-bold uppercase font-mono">{editingItem.type}</span>
                  </div>
                </div>
              </div>

              {/* Upload New & Replace trigger */}
              <div className="mt-6 pt-4 border-t border-zinc-900">
                <input
                  ref={replaceFileInputRef}
                  type="file"
                  accept="image/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.svg,.avif,.bmp,.ico,.mp4,.m4v,.mov,.webm,.ogv,.ogg,.mkv,.avi,.wmv,.3gp,.3g2,.mpeg,.mpg,.ts"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={event => {
                    const files = Array.from(event.target.files ?? []);
                    event.target.value = '';
                    if (files.length) void replaceWithFiles(files);
                  }}
                />
                <button
                  type="button"
                  onClick={() => replaceFileInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-yellow-500 hover:bg-yellow-400 text-black text-xs font-black uppercase tracking-widest shadow-lg shadow-yellow-500/10 hover:shadow-yellow-500/20 cursor-pointer transition-all "
                >
                  <Plus size={14} className="stroke-[2.5]" />
                  <span>Upload & Replace</span>
                </button>
                <p className="text-[10px] text-zinc-500 text-center mt-2 uppercase tracking-wider font-medium">
                  Directly choose a new image/video from your device
                </p>
              </div>
            </div>

            {/* Right Column: Library Selector */}
            <div className="w-full md:w-1/2 flex flex-col justify-between bg-zinc-900/40 max-h-[50vh] md:max-h-[85vh]">
              {/* Header */}
              <div className="px-6 py-4 border-b border-zinc-850 flex items-center justify-between shrink-0">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-black text-yellow-500 uppercase tracking-widest">
                    Media Library
                  </span>
                  <h3 className="font-extrabold text-white text-[13.5px] uppercase tracking-wider">
                    Select Replacement Item
                  </h3>
                </div>
                <button
                  onClick={() => setEditingItem(null)}
                  className="p-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-850 border border-zinc-850 text-zinc-450 hover:text-white cursor-pointer transition-colors"
                >
                  <X size={14} />
                </button>
              </div>

              {/* Body: Scrollable Library Files */}
              <div className="flex-1 p-6 overflow-y-auto space-y-3.5 pr-2.5 scrollbar-thin">
                {allUploadedMedia.length === 0 ? (
                  <div className="py-16 text-center text-zinc-500 text-xs select-none">
                    No files found in your Asset Library.
                  </div>
                ) : (
                  allUploadedMedia.map((asset) => {
                    const isCurrent = asset.id === editingItem.id || asset.url === editingItem.url;
                    return (
                      <div
                        key={asset.id}
                        onClick={() => !isCurrent && handleReplacePlaylistItem(asset)}
                        className={`group/asset flex items-center gap-3.5 p-3 rounded-2xl border transition-all ${
                          isCurrent 
                            ? 'bg-yellow-500/5 border-yellow-500/30 cursor-default' 
                            : 'bg-zinc-950/40 border-zinc-900/60 hover:border-yellow-500/20 hover:bg-zinc-950/80 cursor-pointer'
                        }`}
                      >
                        {/* Thumbnail */}
                        <div className="relative w-12 h-12 bg-black rounded-xl overflow-hidden shrink-0 border border-zinc-900">
                          {asset.type === 'video' ? (
                            <video src={asset.url} className="w-full h-full object-cover" muted />
                          ) : (
                            <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
                          )}
                          {isCurrent && (
                            <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                              <Check size={14} className="text-yellow-500" />
                            </div>
                          )}
                        </div>

                        {/* Name and specs */}
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs font-bold truncate ${isCurrent ? 'text-yellow-500' : 'text-zinc-200 group-hover/asset:text-white'}`}>
                            {asset.name}
                          </p>
                          <p className="text-[10px] text-zinc-500 uppercase tracking-widest mt-1">
                            {asset.type} • {asset.size > 0 ? `${(asset.size / (1024 * 1024)).toFixed(2)} MB` : 'N/A'}
                          </p>
                        </div>

                        {/* Choose / Current indicator */}
                        <div className="shrink-0">
                          {isCurrent ? (
                            <span className="text-[9px] font-black uppercase tracking-wider text-yellow-500 px-2 py-1 rounded bg-yellow-500/10">
                              Active
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleReplacePlaylistItem(asset);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[10px] font-black uppercase tracking-widest text-zinc-400 group-hover/asset:bg-yellow-500 group-hover/asset:border-yellow-500 group-hover/asset:text-black transition-all cursor-pointer"
                            >
                              Choose
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Action Buttons Footer */}
              <div className="px-6 py-4 border-t border-zinc-850 bg-zinc-950/40 flex items-center justify-end gap-3.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="px-5 py-2.5 rounded-xl border border-zinc-850 text-xs font-bold text-zinc-350 hover:text-white hover:bg-zinc-850 cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Custom Confirmation Modal */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md">
          <div className="glass-panel rounded-3xl p-6 border border-zinc-800/80 max-w-sm w-full mx-4 shadow-2xl space-y-6 relative overflow-hidden">
            {/* Ambient subtle background spot */}
            <div className="absolute -top-12 -right-12 w-24 h-24 rounded-full bg-yellow-500/5 blur-xl pointer-events-none" />
            
            <div className="space-y-2">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span className="p-1.5 rounded-lg bg-yellow-500/10 text-yellow-500 border border-yellow-500/20">
                  <AlertCircle size={16} />
                </span>
                {confirmModal.title}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {confirmModal.message}
              </p>
            </div>
            
            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-900/60">
              <button
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-xl border border-zinc-900 bg-zinc-950/40 text-zinc-400 hover:text-white hover:bg-zinc-900 transition-all font-medium text-[11px] uppercase tracking-wider cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  await confirmModal.onConfirm();
                  setConfirmModal(null);
                }}
                className="px-4 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-black hover:border-red-500 transition-all font-bold text-[11px] uppercase tracking-wider cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
