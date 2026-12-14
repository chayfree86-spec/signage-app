import { useEffect, useRef, useState } from 'react';
import { Check, Download, Monitor, Settings, Upload, Volume2, VolumeX } from 'lucide-react';
import type { SignageSettings } from '@/lib/db';
import { mediaFileUrl } from '@/lib/api';
import { useTVPlayback } from '@/lib/ScreenPlaybackStatus';
import type { PlayerApkRelease } from '@/lib/screenLayout';
import { readPublishedLayout, uploadPlayerApk } from '@/lib/screenLayoutStore';
import { ThemedSlider } from './ThemedControls';

interface Props {
  slideDuration: number;
  mute: boolean;
  playerRotation?: 0 | 90 | 270;
  onUpdate: (settings: Partial<SignageSettings>) => Promise<void>;
  onTriggerFullscreen: () => void;
}

export default function GeneralSettings({ slideDuration, mute, playerRotation = 90, onUpdate, onTriggerFullscreen }: Props) {
  const [duration, setDuration] = useState(slideDuration);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [publishedApk, setPublishedApk] = useState<PlayerApkRelease | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [apkUploading, setApkUploading] = useState(false);
  const [showManualUpload, setShowManualUpload] = useState(false);
  const [apkNotice, setApkNotice] = useState('');
  const [apkError, setApkError] = useState('');
  const apkInputRef = useRef<HTMLInputElement | null>(null);
  const tvStatus = useTVPlayback(true);

  useEffect(() => setDuration(slideDuration), [slideDuration]);
  useEffect(() => {
    const controller = new AbortController();
    readPublishedLayout(controller.signal)
      .then(data => setPublishedApk(data.config.playerApkRelease ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleApkUpload = async () => {
    if (!apkFile || apkUploading) return;
    setApkUploading(true);
    setApkNotice('');
    setApkError('');
    try {
      const result = await uploadPlayerApk(apkFile);
      const next = result.config.playerApkRelease ?? null;
      setPublishedApk(next);
      setApkFile(null);
      if (apkInputRef.current) apkInputRef.current.value = '';
      setApkNotice(
        next
          ? `Published APK v${next.versionName} (Build ${next.versionCode}) for silent TV OTA update.`
          : 'Published APK for silent TV OTA update.'
      );
    } catch (error) {
      setApkError(error instanceof Error ? error.message : 'APK upload failed.');
    } finally {
      setApkUploading(false);
    }
  };

  const handleSaveDuration = async () => {
    setSaving(true);
    setSaved(false);
    try {
      await onUpdate({ slide_duration: duration });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const isDirty = duration !== slideDuration;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Settings className="text-yellow-400" size={16} />
            Playback Defaults
          </h3>
          <p className="mt-0.5 text-[11px] text-zinc-500">Default timing, audio, and local preview controls</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Slide Duration Card */}
        <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-zinc-900 bg-zinc-950/40 p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200">Image Slide Duration</span>
              <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 font-mono text-xs font-semibold text-yellow-400">
                {duration < 60
                  ? `${duration}s`
                  : duration % 60 === 0
                    ? `${Math.floor(duration / 60)}m`
                    : `${Math.floor(duration / 60)}m ${duration % 60}s`}
              </span>
            </div>
            <ThemedSlider value={duration} min={3} max={1800} onChange={setDuration} label="Image slide duration" />
            <div className="flex justify-between text-[10px] text-zinc-600">
              <span>3s</span>
              <span>30m</span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                { label: '10s', value: 10 },
                { label: '30s', value: 30 },
                { label: '1m', value: 60 },
                { label: '5m', value: 300 },
                { label: '15m', value: 900 },
                { label: '30m', value: 1800 },
              ].map(preset => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => setDuration(preset.value)}
                  className={`rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                    duration === preset.value
                      ? 'border-yellow-400/60 bg-yellow-400/15 text-yellow-300'
                      : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-900 pt-3">
            {saved && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <Check size={13} /> Saved
              </span>
            )}
            <button
              type="button"
              disabled={saving || !isDirty}
              onClick={() => void handleSaveDuration()}
              className="rounded-xl bg-yellow-400 px-3.5 py-2 text-xs font-bold text-black hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              {saving ? 'Saving...' : 'Save Duration'}
            </button>
          </div>
        </div>

        {/* Audio & Preview Card */}
        <div className="flex flex-col justify-between space-y-3 rounded-2xl border border-zinc-900 bg-zinc-950/40 p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-zinc-900 bg-zinc-950/60 p-3">
            <div className="flex items-center gap-2.5">
              <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${
                mute ? 'border-red-500/30 bg-red-500/10 text-red-400' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
              }`}>
                {mute ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Default Playback Audio</p>
                <p className="text-[11px] text-zinc-500">{mute ? 'Currently muted by default' : 'Audio enabled by default'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onUpdate({ mute: !mute })}
              className="w-full sm:w-auto rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900 cursor-pointer transition-colors"
            >
              {mute ? 'Unmute' : 'Mute'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-zinc-900 bg-zinc-950/60 p-3">
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-zinc-800 bg-zinc-900/60 text-yellow-400">
                <Monitor size={16} />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white">Active Playlist Preview</p>
                <p className="text-[11px] text-zinc-500">Simulate fullscreen playback in browser</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onTriggerFullscreen}
              className="w-full sm:w-auto rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900 cursor-pointer transition-colors"
            >
              Preview
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-zinc-900 bg-zinc-950/60 p-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">TV App Rotation</p>
              <p className="text-[11px] text-zinc-500">Rotate player inside TV app without changing TV OS</p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-1">
              {([
                { value: 90, label: '90°' },
                { value: 270, label: '270°' },
                { value: 0, label: '0°' },
              ] as const).map(opt => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => void onUpdate({ player_rotation: opt.value })}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    playerRotation === opt.value
                      ? 'bg-yellow-400 text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* TV Player APK Version & Silent OTA Update */}
      <div className="space-y-4 rounded-2xl border border-zinc-900 bg-zinc-950/40 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-900 pb-3">
          <div>
            <h4 className="text-xs font-semibold text-white">TV Player APK &amp; Silent OTA Update</h4>
            <p className="text-[11px] text-zinc-500">
              New TV player builds publish automatically from Git and install silently on connected Android TVs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300">
              TV Live:{' '}
              <strong className="text-white">
                {tvStatus?.report?.appVersionName
                  ? `v${tvStatus.report.appVersionName} (${tvStatus.report.appVersionCode ?? '?'})`
                  : 'Waiting for TV'}
              </strong>
            </span>
            <span className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-zinc-300">
              Server Latest:{' '}
              <strong className="text-yellow-400">
                {publishedApk ? `v${publishedApk.versionName} (${publishedApk.versionCode})` : 'Not published yet'}
              </strong>
            </span>
            {publishedApk && tvStatus?.report?.appVersionCode !== undefined && (
              tvStatus.report.appVersionCode >= publishedApk.versionCode ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-semibold text-emerald-400">
                  <Check size={12} /> Up to date
                </span>
              ) : (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-semibold text-amber-300">
                  Update pending
                </span>
              )
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-zinc-900 bg-zinc-950/60 p-3">
          <div className="space-y-0.5 text-[11px]">
            {publishedApk ? (
              <>
                <p className="font-semibold text-white">
                  Server APK: v{publishedApk.versionName} (Build {publishedApk.versionCode})
                </p>
                <p className="text-zinc-500">
                  {(publishedApk.sizeBytes / (1024 * 1024)).toFixed(1)} MB · Ready for silent OTA &amp; direct download
                </p>
              </>
            ) : (
              <>
                <p className="font-semibold text-zinc-200">No APK published on server yet</p>
                <p className="text-zinc-500">
                  Push changes to <code className="text-zinc-400">tv-player/</code> on GitHub to auto-publish, or upload manually.
                </p>
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {publishedApk && (
              <a
                href={mediaFileUrl(publishedApk.path)}
                download={`chay-signage-tv-v${publishedApk.versionName}.apk`}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-yellow-400 px-3.5 py-2 text-xs font-bold text-black hover:bg-yellow-300 transition-colors"
              >
                <Download size={14} />
                <span>Download APK</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setShowManualUpload(v => !v)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200 cursor-pointer transition-colors"
            >
              {showManualUpload ? 'Hide manual upload' : 'Manual upload'}
            </button>
          </div>
        </div>

        {showManualUpload && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
            <input
              ref={apkInputRef}
              type="file"
              accept=".apk,application/vnd.android.package-archive"
              onChange={e => setApkFile(e.target.files?.[0] ?? null)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => apkInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900 cursor-pointer transition-colors truncate"
            >
              <Upload size={14} className="shrink-0 text-yellow-400" />
              <span className="truncate">{apkFile ? apkFile.name : 'Choose app-release.apk (version auto-detected)'}</span>
            </button>
            <button
              type="button"
              disabled={!apkFile || apkUploading}
              onClick={() => void handleApkUpload()}
              className="shrink-0 rounded-xl bg-yellow-400 px-4 py-2.5 text-xs font-bold text-black hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              {apkUploading ? 'Uploading APK...' : 'Publish OTA Update'}
            </button>
          </div>
        )}

        {(apkNotice || apkError) && (
          <div className="text-[11px]">
            {apkNotice && <span className="text-emerald-400">{apkNotice}</span>}
            {apkError && <span className="text-red-400">{apkError}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
