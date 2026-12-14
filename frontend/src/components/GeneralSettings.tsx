import { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Settings, Upload, Volume2, VolumeX } from 'lucide-react';
import type { SignageSettings } from '@/lib/db';
import { useTVPlayback } from '@/lib/ScreenPlaybackStatus';
import type { PlayerApkRelease } from '@/lib/screenLayout';
import { readPublishedLayout, uploadPlayerApk } from '@/lib/screenLayoutStore';
import { ThemedSlider } from './ThemedControls';

interface Props {
  slideDuration: number;
  mute: boolean;
  onUpdate: (settings: Partial<SignageSettings>) => Promise<void>;
  onTriggerFullscreen: () => void;
}

export default function GeneralSettings({ slideDuration, mute, onUpdate, onTriggerFullscreen }: Props) {
  const [duration, setDuration] = useState(slideDuration);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [publishedApk, setPublishedApk] = useState<PlayerApkRelease | null>(null);
  const [apkFile, setApkFile] = useState<File | null>(null);
  const [versionName, setVersionName] = useState('');
  const [versionCode, setVersionCode] = useState('');
  const [apkUploading, setApkUploading] = useState(false);
  const [apkNotice, setApkNotice] = useState('');
  const [apkError, setApkError] = useState('');
  const apkInputRef = useRef<HTMLInputElement | null>(null);
  const tvStatus = useTVPlayback(true);

  useEffect(() => setDuration(slideDuration), [slideDuration]);
  useEffect(() => {
    const controller = new AbortController();
    readPublishedLayout(controller.signal)
      .then(data => {
        const release = data.config.playerApkRelease ?? null;
        setPublishedApk(release);
        if (release) {
          setVersionCode(String(release.versionCode + 1));
        } else {
          setVersionCode('2');
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleApkUpload = async () => {
    if (!apkFile || apkUploading) return;
    setApkUploading(true);
    setApkNotice('');
    setApkError('');
    try {
      const code = Number.parseInt(versionCode, 10);
      const result = await uploadPlayerApk(apkFile, code, versionName);
      setPublishedApk(result.config.playerApkRelease ?? null);
      setApkFile(null);
      if (apkInputRef.current) apkInputRef.current.value = '';
      setApkNotice(`Published APK v${versionName.trim()} (Build ${code}) for silent TV OTA update.`);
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
                {duration}s
              </span>
            </div>
            <ThemedSlider value={duration} min={3} max={60} onChange={setDuration} label="Image slide duration" />
            <div className="flex justify-between text-[10px] text-zinc-600">
              <span>3s</span>
              <span>60s</span>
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
        </div>
      </div>

      {/* TV Player APK Version & Silent OTA Update */}
      <div className="space-y-4 rounded-2xl border border-zinc-900 bg-zinc-950/40 p-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-900 pb-3">
          <div>
            <h4 className="text-xs font-semibold text-white">TV Player APK &amp; Silent OTA Update</h4>
            <p className="text-[11px] text-zinc-500">
              Upload a new release APK to automatically update connected Android TV players without using the remote.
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
                {publishedApk ? `v${publishedApk.versionName} (${publishedApk.versionCode})` : 'None'}
              </strong>
            </span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-zinc-400" htmlFor="apk-version-name">
              Version Name
            </label>
            <input
              id="apk-version-name"
              type="text"
              placeholder="0.1.1"
              value={versionName}
              onChange={e => setVersionName(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-base sm:text-xs text-white placeholder:text-zinc-600 focus:border-yellow-500/60 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-zinc-400" htmlFor="apk-version-code">
              Build Code (must be higher)
            </label>
            <input
              id="apk-version-code"
              type="number"
              min={1}
              placeholder="2"
              value={versionCode}
              onChange={e => setVersionCode(e.target.value)}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-base sm:text-xs text-white placeholder:text-zinc-600 focus:border-yellow-500/60 focus:outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-zinc-400">APK File (.apk)</label>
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
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-900 cursor-pointer transition-colors truncate"
            >
              <Upload size={14} className="shrink-0 text-yellow-400" />
              <span className="truncate">{apkFile ? apkFile.name : 'Choose app-release.apk'}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
          <div className="text-[11px]">
            {apkNotice && <span className="text-emerald-400">{apkNotice}</span>}
            {apkError && <span className="text-red-400">{apkError}</span>}
          </div>
          <button
            type="button"
            disabled={!apkFile || !versionName.trim() || !versionCode || apkUploading}
            onClick={() => void handleApkUpload()}
            className="rounded-xl bg-yellow-400 px-4 py-2 text-xs font-bold text-black hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            {apkUploading ? 'Uploading APK...' : 'Publish OTA Update'}
          </button>
        </div>
      </div>
    </div>
  );
}
