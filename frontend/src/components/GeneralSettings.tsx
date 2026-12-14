import { useEffect, useState } from 'react';
import { Check, Monitor, Settings, Volume2, VolumeX } from 'lucide-react';
import type { SignageSettings } from '@/lib/db';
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

  useEffect(() => setDuration(slideDuration), [slideDuration]);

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
    </div>
  );
}
