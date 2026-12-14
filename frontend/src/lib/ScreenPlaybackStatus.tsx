import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from './api';

type Region = 'top' | 'bottom' | 'full';
type State = 'loading' | 'playing' | 'paused' | 'ended';
type TrackSample = { title: string; seconds: number; state: State; kind?: 'youtube' | 'image' | 'video' | 'hls' | 'menu'; media?: string; fit?: string; rotation?: number;
  trackId?: string; previous?: string | null; next?: string | null; navigationId?: number | null };
export type PlaybackTrack = TrackSample & { region: Region; kind?: 'youtube' | 'image' | 'video' | 'hls' | 'menu'; media?: string; fit?: string; rotation?: number;
  trackId?: string; previous?: string | null; next?: string | null; navigationId?: number | null };
export type PlaybackReport = {
  layout: 'split' | 'full' | 'fallback';
  revision: number | null;
  tracks: PlaybackTrack[];
  source?: 'android' | 'web';
  appVersionCode?: number;
  appVersionName?: string;
  launcherReady?: boolean;
  installedApps?: string[];
  appLaunchResult?: { id: number; status: 'opened' | 'missing' | 'not_ready' | 'failed' };
};
type Reading = { report: PlaybackReport | null; age: number | null };
type Reader = () => Promise<TrackSample | null> | TrackSample | null;

const PlaybackContext = createContext<Map<Region, Reader> | null>(null);
export const TV_PLAYBACK_FRESH_MS = 35000;

export function usePlaybackSample(region: Region, read: Reader) {
  const readers = useContext(PlaybackContext);
  const current = useRef(read);
  current.current = read;
  useEffect(() => {
    if (!readers) return;
    const reader = () => current.current();
    readers.set(region, reader);
    return () => { if (readers.get(region) === reader) readers.delete(region); };
  }, [readers, region]);
}

export function ScreenPlaybackReporter({ layout, revision, children }: {
  layout: PlaybackReport['layout']; revision: number | null; children: ReactNode;
}) {
  const readers = useRef(new Map<Region, Reader>()).current;
  useEffect(() => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) return;
    const controller = new AbortController();
    let sending = false;
    const send = async () => {
      if (sending) return;
      sending = true;
      try {
        const tracks = await Promise.all([...readers].map(async ([region, read]) => {
          const sample = await Promise.resolve().then(read).catch(() => null);
          return sample && { ...sample, region };
        }));
        const report = { layout, revision, tracks: tracks.filter(Boolean) };
        await apiRequest('screen-playback', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report),
          signal: controller.signal,
        });
      } catch {
        // The TV continues playing while status delivery is unavailable.
      } finally {
        sending = false;
      }
    };
    void send();
    const timer = window.setInterval(send, 3000);
    return () => { window.clearInterval(timer); controller.abort(); };
  }, [layout, revision, readers]);
  return <PlaybackContext.Provider value={readers}>{children}</PlaybackContext.Provider>;
}

export function formatPosition(seconds: number) {
  const elapsed = Math.floor(seconds);
  return `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
}

export function useTVPlayback(enabled: boolean) {
  const [reading, setReading] = useState<(Reading & { sampledAt: number }) | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await apiRequest<Reading>('screen-playback', { signal: controller.signal });
        if (!controller.signal.aborted) setReading({ ...data, sampledAt: Date.now() - (data.age ?? 0) * 1000 });
      } catch {
        // The last report expires if the connection is lost.
      } finally {
        pending = false;
      }
    };
    void load();
    const timer = window.setInterval(load, 2000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [enabled]);
  return reading;
}

export function ScreenNowPlaying({ revision, report }: { revision?: number; report: PlaybackReport | null }) {
  const online = Boolean(report);
  return (
    <section aria-label="TV now playing" className="h-24 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h3 className="font-semibold text-white">TV Now Playing</h3>
        <span className={online ? 'text-emerald-400' : 'text-zinc-400'}>{online ? (report?.source === 'android' ? 'Android TV connected' : 'Web player connected') : 'Waiting for TV status'}</span>
      </div>
      {report && (
        <>
          <p className="mt-1 text-zinc-400">
            {report.layout === 'split' ? 'Split screen' : report.layout === 'fallback' ? 'Fallback image' : 'Full screen'}
            {report.revision !== null && (report.revision === revision ? ' · Published revision applied' : ` · TV revision ${report.revision}`)}
          </p>
          <ul className="mt-1 space-y-1">
            {report.tracks.map(track => (
              <li key={track.region} className="break-words text-zinc-300">
                <span className="capitalize">{track.region}</span> · {track.title} · <span className="capitalize">{track.state}</span> · {formatPosition(track.seconds)}
              </li>
            ))}
          </ul>
          {!report.tracks.length && <p className="mt-1 text-zinc-400">No active media reported.</p>}
        </>
      )}
    </section>
  );
}
