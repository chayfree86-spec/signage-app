import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileWarning, Film, ImagePlus, Trash2, Upload, X } from 'lucide-react';
import { deleteMediaItem, uploadMediaItem, type MediaItem, type Playlist } from '@/lib/db';
import { ThemedCheckbox, ThemedFileButton } from './ThemedControls';

interface Props {
  assets: MediaItem[];
  playlists: Playlist[];
  reload: () => Promise<void>;
}

function ratioLabel(width: number, height: number): string {
  if (!width || !height) return '';
  const ratio = width / height;
  const known: [number, string][] = [
    [16 / 9, '16:9'],
    [9 / 16, '9:16'],
    [4 / 3, '4:3'],
    [3 / 4, '3:4'],
    [1, '1:1'],
    [21 / 9, '21:9'],
  ];
  for (const [value, label] of known) {
    if (Math.abs(ratio - value) < 0.03) return label;
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(width, height) || 1;
  return `${Math.round(width / divisor)}:${Math.round(height / divisor)}`;
}

function MediaThumb({ asset, onOpen, onSize }: { asset: MediaItem; onOpen: () => void; onSize: (label: string) => void }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const unavailable = asset.available === false || loadFailed;
  const label = size ? ratioLabel(size.w, size.h) : '';

  useEffect(() => {
    if (label) onSize(label);
  }, [label, onSize]);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative block w-full cursor-pointer overflow-hidden bg-black"
      aria-label={`Preview ${asset.name}`}
    >
      {unavailable ? (
        <span className="flex aspect-[9/16] w-full items-center justify-center gap-1.5 bg-zinc-900 px-2 text-[11px] font-medium text-zinc-300">
          <FileWarning size={14} className="shrink-0 text-amber-400" aria-hidden="true" />
          File unavailable
        </span>
      ) : asset.type === 'video' ? (
        <video
          className="aspect-[9/16] w-full object-cover"
          src={asset.url}
          muted
          preload="metadata"
          onLoadedMetadata={event => setSize({ w: event.currentTarget.videoWidth, h: event.currentTarget.videoHeight })}
          onError={() => setLoadFailed(true)}
        />
      ) : (
        <img
          className="aspect-[9/16] w-full object-cover transition-transform group-hover:scale-105"
          src={asset.url}
          alt={asset.name}
          loading="lazy"
          onLoad={event => setSize({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
          onError={() => setLoadFailed(true)}
        />
      )}
      {!unavailable && label && (
        <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-bold text-yellow-400 backdrop-blur-sm">
          {label}
        </span>
      )}
      {!unavailable && asset.type === 'video' && (
        <span className="absolute inset-0 grid place-items-center bg-black/20">
          <Film size={18} className="text-white drop-shadow" />
        </span>
      )}
    </button>
  );
}

export default function MediaLibrary({ assets, playlists, reload }: Props) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [deleteTargets, setDeleteTargets] = useState<MediaItem[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteCompleted, setDeleteCompleted] = useState(0);
  const [deleteFailures, setDeleteFailures] = useState<{ id: string; message: string }[]>([]);
  const [deleteNotice, setDeleteNotice] = useState('');
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const deleteDialogId = useId();
  const [preview, setPreview] = useState<MediaItem | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [uploadDone, setUploadDone] = useState(0);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'video'>('all');
  const [ratioFilter, setRatioFilter] = useState('all');
  const [ratios, setRatios] = useState<Record<string, string>>({});

  const filtered = assets.filter(asset => {
    if (typeFilter !== 'all' && asset.type !== typeFilter) return false;
    if (ratioFilter !== 'all' && ratios[asset.id] !== ratioFilter) return false;
    return true;
  });
  const ratioOptions = Array.from(new Set(Object.values(ratios))).sort();
  const selectedAssets = assets.filter(asset => selectedIds.has(asset.id));
  const hiddenSelectedCount = selectedAssets.length - filtered.filter(asset => selectedIds.has(asset.id)).length;
  const allVisibleSelected = filtered.length > 0 && filtered.every(asset => selectedIds.has(asset.id));
  const targetIds = new Set(deleteTargets?.map(asset => asset.id));
  const affectedPlaylists = playlists.filter(playlist => playlist.items.some(item => targetIds.has(item.id)));

  useEffect(() => {
    if (deleteTargets && deleteDialog.current && !deleteDialog.current.open) {
      deleteDialog.current.showModal();
    }
  }, [deleteTargets]);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreview(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [preview]);

  async function upload(files: File[]) {
    if (!files.length) return;
    setUploading(true);
    setError('');
    setUploadTotal(files.length);
    setUploadDone(0);
    const failed: string[] = [];
    for (const [index, file] of files.entries()) {
      setProgress(`Uploading ${index + 1} of ${files.length}: ${file.name}`);
      try {
        await uploadMediaItem(file);
      } catch (failure) {
        failed.push(`${file.name}: ${failure instanceof Error ? failure.message : 'Upload failed.'}`);
      }
      setUploadDone(index + 1);
    }
    await reload();
    setError(failed.join(' '));
    setProgress(`${files.length - failed.length} of ${files.length} files uploaded.`);
    setUploading(false);
  }

  function selectVisible() {
    setSelectedIds(previous => {
      const next = new Set(previous);
      for (const asset of filtered) {
        if (allVisibleSelected) next.delete(asset.id);
        else next.add(asset.id);
      }
      return next;
    });
  }

  function openDeleteDialog(targets: MediaItem[]) {
    setDeleteFailures([]);
    setDeleteTargets(targets);
  }

  function closeDeleteDialog() {
    deleteDialog.current?.close();
    setDeleteTargets(null);
    setDeleteFailures([]);
  }

  async function remove() {
    if (!deleteTargets?.length || deleting) return;
    setDeleteFailures([]);
    setDeleteNotice('');
    setDeleteCompleted(0);
    setDeleting(true);
    try {
      const removed = new Set<string>();
      const retryTargets: MediaItem[] = [];
      const failures: { id: string; message: string }[] = [];
      for (const [index, asset] of deleteTargets.entries()) {
        try {
          await deleteMediaItem(asset.id);
          removed.add(asset.id);
        } catch (failure) {
          retryTargets.push(asset);
          failures.push({ id: asset.id, message: `${asset.name} — ${failure instanceof Error ? failure.message : 'Could not remove media.'}` });
        }
        setDeleteCompleted(index + 1);
      }
      if (removed.size > 0) {
        setSelectedIds(previous => new Set([...previous].filter(id => !removed.has(id))));
        setDeleteNotice(`${removed.size} ${removed.size === 1 ? 'file' : 'files'} deleted.`);
        await reload().catch(() => setError('Media deleted. Could not refresh the library.'));
      }
      if (retryTargets.length > 0) {
        setDeleteTargets(retryTargets);
        setDeleteFailures(failures);
      } else {
        closeDeleteDialog();
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section
      className="space-y-4"
      aria-label="Media Library"
      onDragEnter={event => { event.preventDefault(); setDragOver(true); }}
      onDragOver={event => event.preventDefault()}
      onDragLeave={event => { if (event.currentTarget === event.target) setDragOver(false); }}
      onDrop={event => {
        event.preventDefault();
        setDragOver(false);
        const files = Array.from(event.dataTransfer.files);
        if (files.length) void upload(files);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-base sm:text-lg font-semibold">Media Library</h2>
          <ThemedFileButton
            onFiles={files => void upload(files)}
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
            multiple
            label="Upload"
            disabled={uploading}
          />
        </div>
        <p className="hidden sm:block text-[11px] text-zinc-500">Drag & drop files here, or click upload. Multiple files supported.</p>
      </div>
      {uploading && uploadTotal > 0 && (
        <div className="space-y-1.5" role="status">
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-900">
            <div className="h-full rounded-full bg-yellow-500 transition-all" style={{ width: `${(uploadDone / uploadTotal) * 100}%` }} />
          </div>
          <p className="text-xs text-zinc-400">{progress}</p>
        </div>
      )}
      {!uploading && progress && <p role="status" className="text-sm text-zinc-300">{progress}</p>}
      {deleteNotice && <p role="status" className="text-sm text-zinc-300">{deleteNotice}</p>}
      {error && <p role="alert" className="rounded-lg border border-red-700 p-3 text-sm text-red-300">{error}</p>}
      {dragOver && (
        <div className="pointer-events-none fixed inset-3 z-40 grid place-items-center rounded-3xl border-2 border-dashed border-yellow-500 bg-black/70 backdrop-blur-sm">
          <p className="text-sm font-bold uppercase tracking-widest text-yellow-400">Drop files to upload</p>
        </div>
      )}
      {!assets.length && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-zinc-800 bg-zinc-950/40 px-6 py-14 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-full border border-zinc-800 bg-zinc-900 text-yellow-400">
            <ImagePlus size={24} />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">No media uploaded yet</p>
            <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-zinc-500">
              Upload shop images or videos here. They will appear in this library and can be added to any playlist.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              <ImagePlus size={11} className="text-yellow-500" /> Images
            </span>
            <span className="flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              <Film size={11} className="text-yellow-500" /> Videos
            </span>
          </div>
          <ThemedFileButton
            onFiles={files => void upload(files)}
            accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
            multiple
            label="Upload images or videos"
            disabled={uploading}
            variant="primary"
          />
          <p className="flex items-center gap-1.5 text-[11px] text-zinc-600">
            <Upload size={11} /> JPG, PNG, WebP, GIF, MP4, WebM or MOV up to 100 MB
          </p>
        </div>
      )}
      {assets.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
          <div role="radiogroup" aria-label="Filter by type" className="grid grid-cols-3 sm:flex gap-1 rounded-xl border border-zinc-800 bg-zinc-950/60 p-1 w-full sm:w-auto">
            {([
              { value: 'all', label: 'All' },
              { value: 'image', label: 'Images' },
              { value: 'video', label: 'Videos' },
            ] as const).map(option => {
              const active = typeFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTypeFilter(option.value)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-center transition-all ${
                    active ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-between gap-2 w-full sm:w-auto">
            <div role="radiogroup" aria-label="Filter by ratio" className="flex min-w-0 flex-1 sm:flex-initial items-center gap-1 overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-950/60 p-1 scrollbar-none">
              <button
                type="button"
                role="radio"
                aria-checked={ratioFilter === 'all'}
                onClick={() => setRatioFilter('all')}
                className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-bold transition-all ${
                  ratioFilter === 'all' ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                }`}
              >
                All ratios
              </button>
              {ratioOptions.map(ratio => {
                const active = ratioFilter === ratio;
                return (
                  <button
                    key={ratio}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setRatioFilter(ratio)}
                    className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-bold transition-all ${
                      active ? 'bg-yellow-500 text-black' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                    }`}
                  >
                    {ratio}
                  </button>
                );
              })}
            </div>
            <span className="shrink-0 text-[11px] text-zinc-500">{filtered.length}/{assets.length}</span>
          </div>
        </div>
      )}
      {assets.length > 0 && filtered.length === 0 && (
        <p className="rounded-xl border border-zinc-800 bg-zinc-950/40 p-4 text-center text-xs text-zinc-500">
          No files match this filter. Change the type or ratio filter.
        </p>
      )}
      {assets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            disabled={deleting || filtered.length === 0}
            onClick={selectVisible}
            className="min-h-9 rounded-lg border border-zinc-800 px-3 font-medium text-zinc-300 hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-yellow-400 disabled:opacity-50"
          >
            {allVisibleSelected ? 'Deselect visible' : 'Select visible'}
          </button>
          {selectedAssets.length > 0 && (
            <>
              <span className="text-zinc-300" role="status">
                {selectedAssets.length} selected
                {hiddenSelectedCount > 0 && ` (${hiddenSelectedCount} hidden by filters)`}
              </span>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setSelectedIds(new Set())}
                className="min-h-9 rounded-lg px-2 text-zinc-300 hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-yellow-400 disabled:opacity-50"
              >
                Clear selection
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => openDeleteDialog(selectedAssets)}
                className="flex min-h-9 items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 font-semibold text-red-300 hover:bg-red-500/20 focus-visible:outline-2 focus-visible:outline-red-400 disabled:opacity-50"
              >
                <Trash2 size={14} aria-hidden="true" />
                Delete selected
              </button>
            </>
          )}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
        {filtered.map(asset => (
          <article key={asset.id} className={`overflow-hidden rounded-lg border bg-zinc-950/60 transition-colors ${selectedIds.has(asset.id) ? 'border-yellow-500/70' : 'border-zinc-800 hover:border-zinc-700'}`}>
            <MediaThumb
              key={`${asset.url}:${asset.available}`}
              asset={asset}
              onOpen={() => {
                setPreviewFailed(false);
                setPreview(asset);
              }}
              onSize={label => setRatios(prev => (prev[asset.id] === label ? prev : { ...prev, [asset.id]: label }))}
            />
            <div className="flex items-center justify-between gap-1.5 p-2">
              <ThemedCheckbox
                label={`Select ${asset.name}`}
                checked={selectedIds.has(asset.id)}
                disabled={deleting}
                size="small"
                onChange={checked => {
                  setSelectedIds(previous => {
                    const next = new Set(previous);
                    if (checked) next.add(asset.id);
                    else next.delete(asset.id);
                    return next;
                  });
                }}
              />
              <span className="min-w-0 truncate text-[11px] text-zinc-300" title={asset.name}>{asset.name}</span>
              <button
                className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-md border border-zinc-700 text-red-300 transition-colors hover:bg-red-500/10 disabled:opacity-40"
                disabled={deleting}
                onClick={() => openDeleteDialog([asset])}
                title={`Remove ${asset.name}`}
                aria-label={`Remove ${asset.name}`}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </article>
        ))}
      </div>

      {deleteTargets && (
        <dialog
          ref={deleteDialog}
          role="alertdialog"
          aria-labelledby={`${deleteDialogId}-title`}
          aria-describedby={`${deleteDialogId}-description`}
          onCancel={event => {
            event.preventDefault();
            if (!deleting) closeDeleteDialog();
          }}
          className="fixed inset-0 m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-0 text-white shadow-2xl backdrop:bg-black/80 backdrop:backdrop-blur-sm"
        >
          <div className="space-y-4 p-5 sm:p-6">
            <h2 id={`${deleteDialogId}-title`} className="flex items-center gap-3 text-lg font-semibold">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-400">
                <Trash2 size={17} aria-hidden="true" />
              </span>
              {deleteTargets.length === 1 ? 'Delete media?' : `Delete ${deleteTargets.length} files?`}
            </h2>
            <div id={`${deleteDialogId}-description`} className="space-y-2 text-sm leading-relaxed text-zinc-300">
              <p>{deleteTargets.length === 1 ? 'This file will be' : 'These files will be'} permanently deleted from the media library and server.</p>
              <ul className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-zinc-800 p-2.5">
                {deleteTargets.map(asset => <li key={asset.id} className="break-all font-medium text-white">{asset.name}</li>)}
              </ul>
              {affectedPlaylists.length > 0 && (
                <p>{deleteTargets.length === 1 ? 'It will' : 'Selected files will'} also be removed from {affectedPlaylists.map(playlist => playlist.name).join(', ')}.</p>
              )}
            </div>
            {deleting && <p role="status" className="text-sm text-zinc-300">{deleteCompleted} of {deleteTargets.length} processed</p>}
            {deleteFailures.length > 0 && (
              <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
                <p>{deleteNotice && `${deleteNotice} `}Could not delete the following:</p>
                <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-4">
                  {deleteFailures.map(({ id, message }) => <li key={id} className="break-words">{message}</li>)}
                </ul>
              </div>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-zinc-800 bg-zinc-900/40 px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={closeDeleteDialog}
              disabled={deleting}
              className="min-h-10 cursor-pointer rounded-lg border border-zinc-700 px-4 text-sm font-medium text-zinc-200 transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-300 disabled:cursor-default disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void remove()}
              disabled={deleting}
              className="min-h-10 cursor-pointer rounded-lg bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 disabled:cursor-default disabled:opacity-60"
            >
              {deleting ? 'Deleting…' : 'Delete permanently'}
            </button>
          </div>
        </dialog>
      )}

      {preview && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-3 sm:p-6 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${preview.name}`}
          onClick={() => setPreview(null)}
        >
          <div
            className="w-full max-w-4xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950/95 p-3 sm:p-4 shadow-2xl"
            onClick={event => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3 border-b border-zinc-900 pb-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs sm:text-sm font-semibold text-white">{preview.name}</p>
                <p className="text-[10px] text-zinc-500">
                  {preview.type.toUpperCase()}
                  {preview.size ? ` · ${(preview.size / (1024 * 1024)).toFixed(2)} MB` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-300 transition-colors hover:border-zinc-700 hover:text-white"
                aria-label="Close preview"
              >
                <X size={15} />
              </button>
            </div>
            <div className="overflow-hidden rounded-xl border border-zinc-900 bg-black">
              {preview.available === false || previewFailed ? (
                <div className="grid min-h-48 place-items-center p-6 text-center text-sm text-zinc-300">
                  <div className="space-y-2">
                    <FileWarning size={22} className="mx-auto text-amber-400" aria-hidden="true" />
                    <p className="font-semibold text-white">Preview unavailable</p>
                    <p className="text-xs text-zinc-500">Upload the original file again to restore access.</p>
                  </div>
                </div>
              ) : preview.type === 'video' ? (
                <video className="mx-auto max-h-[75dvh] w-full object-contain" src={preview.url} controls autoPlay muted onError={() => setPreviewFailed(true)} />
              ) : (
                <img className="mx-auto max-h-[75dvh] w-full object-contain" src={preview.url} alt={preview.name} onError={() => setPreviewFailed(true)} />
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </section>
  );
}
