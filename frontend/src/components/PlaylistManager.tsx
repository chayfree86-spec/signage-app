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
  Sparkles,
  Power,
  Radio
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
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { MediaItem, Playlist, uploadMediaItem, deleteMediaItem, deletePlaylistRecord, isSupportedMediaFile, resolveActivePlaylist } from '@/lib/db';
import { usePublishedLayout } from '@/lib/usePublishedLayout';
import { useTVPlayback } from '@/lib/ScreenPlaybackStatus';
import { getActiveLayout, playingPlaylistIds } from '@/lib/screenLayout';
import { ThemedCalendar, ThemedCheckbox, ThemedFileButton, ThemedSelect, ThemedSlider, ThemedTimePicker } from './ThemedControls';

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
  onUpdateItemDetails: (id: string, name: string, slideDuration: number) => void;
  isSelected: boolean;
  onToggleSelect: (id: string, checked: boolean) => void;
  onEditImage: (item: MediaItem) => void;
  isPlaying?: boolean;
  progressPercent?: number;
}

function SortablePlaylistMediaCard({ 
  item, 
  onDeleteItem, 
  onToggleActiveItem,
  onUpdateItemDetails,
  isSelected,
  onToggleSelect,
  onEditImage,
  isPlaying = false,
  progressPercent = 0
}: SortablePlaylistMediaCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: item.id });

  const [isEditing, setIsEditing] = useState(false);
  const [editedName, setEditedName] = useState(item.name);
  const [editedDuration, setEditedDuration] = useState(item.slide_duration || 8);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : 1,
    opacity: isDragging ? 0.6 : 1,
  };

  const handleSave = () => {
    onUpdateItemDetails(item.id, editedName, Number(editedDuration));
    setIsEditing(false);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      onDoubleClick={() => {
        if (!isEditing) {
          setEditedName(item.name);
          setEditedDuration(item.slide_duration || 8);
          setIsEditing(true);
        }
      }}
      className={`group relative flex flex-col gap-3.5 p-3 rounded-2xl transition-all duration-300 select-none cursor-pointer overflow-hidden ${
        isPlaying
          ? 'glass-panel bg-yellow-500/5 border border-yellow-500/40 shadow-lg shadow-yellow-500/5 ring-1 ring-yellow-500/20'
          : item.active 
            ? 'glass-panel bg-zinc-900/50 border border-zinc-800/80 hover:border-yellow-500/20' 
            : 'bg-zinc-950/20 border border-zinc-900/40 opacity-55 hover:opacity-80'
      }`}
    >
      <div className="flex items-center gap-3">
        {/* Grip Handle */}
        <div 
          {...attributes} 
          {...listeners} 
          className="cursor-grab active:cursor-grabbing p-1.5 text-zinc-500 hover:text-yellow-500 transition-colors"
        >
          <GripVertical size={16} />
        </div>

        {/* Custom Checkbox selector */}
        <div 
          className="shrink-0 flex items-center justify-center p-0.5"
          onClick={(e) => e.stopPropagation()} // Prevent double clicks on checkbox triggering edit mode!
        >
          <ThemedCheckbox
            checked={isSelected}
            onChange={checked => onToggleSelect(item.id, checked)}
            label={`Select ${item.name}`}
          />
        </div>

        {/* Thumbnail preview with edit click handler */}
        <div 
          onClick={(e) => {
            e.stopPropagation();
            onEditImage(item);
          }}
          className={`relative w-12 h-12 bg-black rounded-lg overflow-hidden border flex items-center justify-center shrink-0 cursor-pointer hover:border-yellow-500 hover:ring-2 hover:ring-yellow-500/20 transition-all group/thumb ${
            isPlaying ? 'border-yellow-500 ring-2 ring-yellow-500/30' : 'border-zinc-850'
          }`}
          title="Click to Replace or Switch Media"
        >
          {item.type === 'video' ? (
            <>
              <video src={item.url} className="w-full h-full object-cover" muted />
              <div className="absolute inset-0 bg-black/35 flex items-center justify-center group-hover/thumb:bg-black/10 transition-colors">
                <Film size={12} className="text-yellow-500" />
              </div>
            </>
          ) : (
            <img src={item.url} alt={item.name} className="w-full h-full object-cover group-hover/thumb:scale-105 transition-transform" />
          )}
          {isPlaying && (
            <div className="absolute top-0.5 left-0.5 z-10 px-1 py-0.5 rounded bg-emerald-500/90 text-[7px] font-black text-white tracking-widest uppercase animate-pulse flex items-center gap-0.5 shadow-md">
              <span className="w-1 h-1 rounded-full bg-white animate-ping" />
              LIVE
            </div>
          )}
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
            <RotateCw size={12} className="text-yellow-500 animate-spin-slow" />
          </div>
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0">
          {isEditing ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={editedName}
                onChange={(e) => setEditedName(e.target.value)}
                className="bg-zinc-950 border border-zinc-850 rounded px-2 py-1 text-xs text-white outline-none focus:border-yellow-500/50 w-full"
              />
              <button 
                onClick={handleSave}
                className="p-1 rounded bg-yellow-500/20 border border-yellow-500/30 text-yellow-500 hover:bg-yellow-500 hover:text-black cursor-pointer transition-colors"
              >
                <Check size={12} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 group/name">
              <p className="text-xs font-semibold text-zinc-200 truncate">{item.name}</p>
              {isPlaying && (
                <span className="shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded bg-yellow-500/10 border border-yellow-500/30 text-[8px] font-extrabold text-yellow-500 tracking-wider shadow-sm animate-pulse">
                  PLAYING
                </span>
              )}
              <button 
                onClick={() => {
                  setEditedName(item.name);
                  setEditedDuration(item.slide_duration || 8);
                  setIsEditing(true);
                }}
                className="opacity-0 group-hover/name:opacity-100 p-0.5 text-zinc-500 hover:text-yellow-500 transition-opacity cursor-pointer"
              >
                <Edit2 size={10} />
              </button>
            </div>
          )}
          <p className="text-[10px] text-zinc-500 mt-0.5">
            Duration: <span className="text-yellow-500/80 font-semibold">{item.slide_duration || 8}s</span> 
            {item.type === 'video' && ' (Video plays fully)'}
          </p>
        </div>

        {/* Item Active and Delete Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => onToggleActiveItem(item.id, !item.active)}
            className={`p-2 rounded-xl border transition-colors cursor-pointer ${
              item.active 
                ? 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:bg-zinc-800 hover:text-white' 
                : 'bg-zinc-950 border-zinc-900 text-zinc-650 hover:bg-zinc-900 hover:text-zinc-400'
            }`}
            title={item.active ? 'Disable in playlist' : 'Enable in playlist'}
          >
            {item.active ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          <button
            onClick={() => onDeleteItem(item.id)}
            className="p-2 rounded-xl bg-red-950/20 border border-red-900/30 text-red-500 hover:bg-red-500 hover:text-black hover:border-red-500 transition-all cursor-pointer"
            title="Remove from playlist"
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* Expanded Edit options inside media card */}
      {isEditing && (
        <div className="bg-zinc-950/60 border border-zinc-900 rounded-xl p-3 space-y-2 mt-0.5">
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] text-zinc-500 font-bold uppercase tracking-wider">
              Slide Duration Override
            </span>
            <div className="flex items-center gap-3">
              <ThemedSlider
                value={editedDuration}
                min={3}
                max={60}
                onChange={setEditedDuration}
                label="Slide duration override"
              />
              <span className="text-xs font-mono font-bold text-yellow-500 shrink-0 w-8 text-right">
                {editedDuration}s
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Progress Bar */}
      {isPlaying && (
        <div className="absolute bottom-0 inset-x-0 h-1 bg-zinc-950/60 z-20">
          <div 
            className="h-full bg-gradient-to-r from-yellow-500 to-amber-500 shadow-[0_0_8px_rgba(250,204,21,0.5)] transition-all duration-200 ease-linear"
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
  const slideshowItems = playlist.items.filter(item => item.active && (item.type === 'image' || item.type === 'video'));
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
  
  // Custom media visual editor modal state
  const [editingItem, setEditingItem] = useState<MediaItem | null>(null);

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
                <p className="text-sm text-zinc-400">Manage media queues and playback schedules.</p>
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
        <div className="space-y-5">
          
          {/* Header & Back Navigation */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-900 pb-4">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSelectedPlaylistId(null)}
                className="p-2.5 rounded-xl bg-zinc-950/80 border border-zinc-900 text-zinc-400 hover:text-white hover:border-zinc-800 transition-all cursor-pointer"
              >
                <ChevronLeft size={16} />
              </button>
              
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  {/* Inline edit of playlist name */}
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
                    className="bg-transparent border-b border-transparent hover:border-zinc-800 focus:border-yellow-500/50 outline-none text-white text-base font-extrabold uppercase tracking-wide px-1"
                  />
                  
                  {managedPlaylist && livePlaylistIds.includes(managedPlaylist.id) && (
                    <span className="flex items-center gap-1 text-[8.5px] font-black uppercase tracking-widest text-emerald-500 bg-emerald-950/40 px-2 py-0.5 rounded-full border border-emerald-900/50 status-pulse shrink-0">
                      <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" />
                      Online Live
                    </span>
                  )}

                  {syncState !== 'idle' && (
                    <span role="status" className="text-xs text-zinc-400">{syncState === 'syncing' ? 'Saving…' : syncState === 'synced' ? 'Saved to server' : 'Save failed'}</span>
                  )}
                </div>
                <span className="text-[10px] text-zinc-500 font-mono mt-0.5 ml-1">
                  Playlist Queue ID: {managedPlaylist?.id.slice(0, 15)}
                </span>
              </div>
            </div>

            {/* Manual Toggle override indicator inside edit mode */}
            <div className="flex items-center gap-3 self-start md:self-auto flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-450">Manual Flag:</span>
                <button
                  onClick={() => {
                    if (managedPlaylist) {
                      handleTogglePlaylistActive(managedPlaylist.id, !managedPlaylist.active);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-[10px] font-extrabold uppercase tracking-widest cursor-pointer transition-all ${
                    managedPlaylist?.active 
                      ? 'bg-yellow-500/10 border-yellow-500/40 text-yellow-500 shadow-[0_0_10px_rgba(250,204,21,0.05)]' 
                      : 'bg-zinc-950/40 border-zinc-900/60 text-zinc-550'
                  }`}
                >
                  {managedPlaylist?.active ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              {managedPlaylist?.id !== 'default-playlist' && (
                <button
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
                  className="px-3 py-1.5 rounded-xl border border-red-900/30 bg-red-950/20 text-red-500 hover:bg-red-500 hover:text-black hover:border-red-500 text-[10px] font-extrabold uppercase tracking-widest cursor-pointer transition-all flex items-center gap-1.5"
                  title="Delete entire playlist"
                >
                  <Trash2 size={12} />
                  <span>Delete Playlist</span>
                </button>
              )}
            </div>
          </div>

          {/* Grid: Left Column (Schedule Controls), Right Column (Media list & Upload) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            
            {/* LEFT COLUMN: GORGEOUS THEMED SCHEDULER (takes 4 columns) */}
            <div className="lg:col-span-4 space-y-4">
              <div className="glass-panel rounded-3xl p-5 border border-zinc-900/80">
                <div className="flex items-center justify-between border-b border-zinc-900 pb-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Calendar size={16} className="text-yellow-500" />
                    <span className="text-xs font-bold text-white uppercase tracking-wider">Date & Time Scheduler</span>
                  </div>
                  
                  {/* Toggle scheduler */}
                  <label className="relative inline-flex items-center cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={managedPlaylist?.schedule_enabled || false}
                      onChange={(e) => handleUpdateSchedule({ schedule_enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-8 h-4.5 bg-zinc-950 border border-zinc-900 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:bg-yellow-500 after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-zinc-700 after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-yellow-500/10 peer-checked:border-yellow-500/30" />
                  </label>
                </div>

                {/* Scheduling Parameters */}
                {managedPlaylist?.schedule_enabled ? (
                  <div className="space-y-4.5">
                    
                    {/* Date limits */}
                    <div className="space-y-3 p-3 rounded-2xl bg-zinc-950/30 border border-zinc-900/60">
                      <span className="text-[10px] text-zinc-550 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar size={11} className="text-zinc-650" />
                        Active Date Range
                      </span>
                      
                      <div className="grid grid-cols-2 gap-3.5">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[9px] text-zinc-450 uppercase font-semibold">Start Date</label>
                          <ThemedCalendar
                            value={managedPlaylist?.schedule_start_date || ''}
                            onChange={value => handleUpdateSchedule({ schedule_start_date: value })}
                            label="Schedule start date"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[9px] text-zinc-450 uppercase font-semibold">End Date</label>
                          <ThemedCalendar
                            value={managedPlaylist?.schedule_end_date || ''}
                            onChange={value => handleUpdateSchedule({ schedule_end_date: value })}
                            label="Schedule end date"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Time limits */}
                    <div className="space-y-3 p-3 rounded-2xl bg-zinc-950/30 border border-zinc-900/60">
                      <span className="text-[10px] text-zinc-550 font-bold uppercase tracking-wider flex items-center gap-1.5">
                        <Clock size={11} className="text-zinc-650" />
                        Daily Hours Range
                      </span>
                      
                      <div className="grid grid-cols-2 gap-3.5">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[9px] text-zinc-450 uppercase font-semibold">From Time</label>
                          <ThemedTimePicker
                            value={managedPlaylist?.schedule_start_time || ''}
                            onChange={value => handleUpdateSchedule({ schedule_start_time: value })}
                            label="Schedule start time"
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-[9px] text-zinc-450 uppercase font-semibold">To Time</label>
                          <ThemedTimePicker
                            value={managedPlaylist?.schedule_end_time || ''}
                            onChange={value => handleUpdateSchedule({ schedule_end_time: value })}
                            label="Schedule end time"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-2 p-3 bg-yellow-500/5 rounded-2xl border border-yellow-500/10 text-[10.5px] text-zinc-550 leading-relaxed">
                      <AlertCircle size={14} className="text-yellow-500 shrink-0 mt-0.5" />
                      <p>
                        This scheduled playlist will automatically override standard layouts and run online on your TV output screen when both date and time constraints are met.
                      </p>
                    </div>

                  </div>
                ) : (
                  <div className="py-8 text-center space-y-2 select-none">
                    <p className="text-xs font-semibold text-zinc-500">Scheduler is currently off</p>
                    <p className="text-[10px] text-zinc-650 max-w-[200px] mx-auto leading-relaxed">
                      This playlist will operate as a fallback queue. Turn on scheduler to customize active dates and times.
                    </p>
                  </div>
                )}
              </div>

              {/* Themed Transition Selection Card */}
              <div className="glass-panel rounded-3xl p-5 border border-zinc-900/80 space-y-4">
                <div className="flex items-center gap-2 border-b border-zinc-900 pb-3">
                  <Sparkles size={16} className="text-yellow-500" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">Transition Effect</span>
                </div>
                
                <div className="flex flex-col gap-2">
                  <label className="text-[10px] text-zinc-450 uppercase font-bold tracking-wider select-none">
                    Select transition style
                  </label>
                  
                  <ThemedSelect
                    value={managedPlaylist?.transition_style || 'fade-scale'}
                    onChange={value => handleUpdateSchedule({ transition_style: value as any })}
                    label="Transition style"
                    options={[
                      { value: 'fade-scale', label: 'Fade + Scale (Default)' },
                      { value: 'fade', label: 'Simple Fade' },
                      { value: 'slide-left', label: 'Slide Left' },
                      { value: 'slide-right', label: 'Slide Right' },
                      { value: 'slide-up', label: 'Slide Up' },
                      { value: 'zoom', label: 'Zoom In' },
                      { value: 'rotate', label: 'Rotate and Zoom' },
                    ]}
                  />
                  
                  <p className="text-[9.5px] text-zinc-550 leading-relaxed mt-1">
                    Choose how slides transition between each other on the TV display. Updates instantly on active screens!
                  </p>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: MEDIA PLAYLIST ITEMS & UPLOAD (takes 8 columns) */}
            <div className="lg:col-span-8 space-y-4">
              
              {/* Media add box & Select All toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-zinc-950/40 p-3.5 rounded-2xl border border-zinc-900/60">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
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
                    <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                      Select All ({selectedItemIds.length}/{managedPlaylist?.items.length || 0})
                    </span>
                  </label>

                  {selectedItemIds.length > 0 && (
                    <button
                      onClick={handleDeleteSelectedItems}
                      className="flex items-center gap-1 px-3 py-1 bg-red-500/10 hover:bg-red-500 border border-red-500/20 hover:text-black text-red-500 text-[10px] font-black uppercase tracking-widest rounded-xl transition-all cursor-pointer"
                    >
                      <Trash2 size={11} />
                      <span>Delete Selected</span>
                    </button>
                  )}
                </div>
                
                <div className="flex gap-2">
                  <button
                    onClick={() => setShowMediaSelector(true)}
                    className="flex items-center gap-1 px-3 py-1.5 bg-zinc-950/80 hover:bg-zinc-900 border border-zinc-900 text-zinc-350 hover:text-white text-xs font-bold rounded-xl transition-all cursor-pointer"
                  >
                    <Plus size={13} />
                    <span>Select Existing</span>
                  </button>

                  <ThemedFileButton
                    onFiles={files => void processFiles(files)}
                    accept="image/*,video/*,.jpg,.jpeg,.png,.webp,.gif,.svg,.avif,.bmp,.ico,.mp4,.m4v,.mov,.webm,.ogv,.ogg,.mkv,.avi,.wmv,.3gp,.3g2,.mpeg,.mpg,.ts"
                    multiple
                    label="Upload New"
                    disabled={isUploading}
                    variant="primary"
                  />
                </div>
              </div>

              {/* Advanced Drag Drop Upload Box (only inside detail view) */}
              <div
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                role="button"
                tabIndex={0}
                aria-label="Upload new media files"
                onKeyDown={event => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    filePickerRef.current?.click();
                  }
                }}
                className={`group border-2 border-dashed rounded-3xl p-6.5 text-center transition-all duration-300 flex flex-col items-center justify-center cursor-pointer select-none ${
                  isDraggingOver 
                    ? 'border-yellow-500 bg-yellow-500/5 shadow-[0_0_20px_rgba(250,204,21,0.05)]' 
                    : 'border-zinc-900 hover:border-zinc-850 bg-zinc-950/20 hover:bg-zinc-950/30'
                }`}
                onClick={() => filePickerRef.current?.click()}
              >
                {isUploading ? (
                  <div className="space-y-2 py-2">
                    <Loader2 className="w-8 h-8 text-yellow-500 animate-spin mx-auto" />
                    <p className="text-xs font-semibold text-zinc-300">Processing file uploads...</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="w-10 h-10 rounded-full bg-zinc-900/50 flex items-center justify-center text-zinc-500 group-hover:text-yellow-500 transition-colors mx-auto">
                      <Plus size={18} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-zinc-300">Drag & Drop new files here</p>
                      <p className="text-[10px] text-zinc-500 mt-1 uppercase tracking-wider font-mono">
                        Images (JPG/PNG/WEBP) or Videos (MP4)
                      </p>
                    </div>
                  </div>
                )}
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
                <div className="flex gap-2.5 p-3 rounded-2xl bg-red-950/20 border border-red-900/30 text-red-500 text-xs font-semibold">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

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
                          No files uploaded yet. Drag files above to upload them first!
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
                                  <img src={asset.url} alt={asset.name} className="w-full h-full object-cover" />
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
                                  title="Delete permanently from Library"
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

              {/* Playlist items queue list with DND sorting */}
              {managedPlaylist && managedPlaylist.items.length === 0 ? (
                <div className="py-12 border border-zinc-900 rounded-3xl text-center text-zinc-600 text-xs select-none">
                  Playlist is empty. Add or upload files above to start queuing content!
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={managedPlaylist?.items || []}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="flex flex-col gap-2.5">
                      {managedPlaylist?.items.map((item) => (
                        <SortablePlaylistMediaCard
                          key={item.id}
                          item={item}
                          onDeleteItem={handleDeleteItem}
                          onToggleActiveItem={handleToggleActiveItem}
                          onUpdateItemDetails={handleUpdateItemDetails}
                          isSelected={selectedItemIds.includes(item.id)}
                          onToggleSelect={handleToggleSelectItem}
                          onEditImage={setEditingItem}
                          isPlaying={playingState.itemId === item.id}
                          progressPercent={playingState.progress}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}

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
