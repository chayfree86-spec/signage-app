import { useEffect, useState } from 'react';
import { Monitor, Settings, Volume2, VolumeX } from 'lucide-react';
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
  useEffect(() => setDuration(slideDuration), [slideDuration]);

  return (
    <div className="space-y-4">
      <h3 className="flex items-center gap-2 font-semibold"><Settings className="text-yellow-400" size={17} />Playback Defaults</h3>
      <div className="space-y-3 rounded-xl border border-zinc-800 p-4">
        <label className="grid gap-2 text-sm">
          Image slide duration · {duration}s
          <ThemedSlider value={duration} min={3} max={60} onChange={setDuration} label="Image slide duration" />
        </label>
        <button className="rounded-lg bg-yellow-400 px-3 py-2 text-sm font-semibold text-black" onClick={() => void onUpdate({ slide_duration: duration })}>Save Duration</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm" onClick={() => void onUpdate({ mute: !mute })}>
          {mute ? <VolumeX size={16} /> : <Volume2 size={16} />} {mute ? 'Unmute default playback' : 'Mute default playback'}
        </button>
        <button className="flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm" onClick={onTriggerFullscreen}><Monitor size={16} />Preview active playlist</button>
      </div>
    </div>
  );
}
