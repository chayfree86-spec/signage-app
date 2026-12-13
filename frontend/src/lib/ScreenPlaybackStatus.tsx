import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { apiRequest } from './api';

type Region = 'top' | 'bottom' | 'full';
type State = 'loading' | 'playing' | 'paused' | 'ended';
type TrackSample = { title: string; seconds: number; state: State };
type PlaybackTrack = TrackSample & { region: Region };
type PlaybackReport = { layout: 'split' | 'full' | 'fallback'; revision: number | null; tracks: PlaybackTrack[]; source?: 'android' | 'web' };
type Reading = { report: PlaybackReport | null; age: number | null };
type Reader = () => Promise<TrackSample | null> | TrackSample | null;

const PlaybackContext = createContext<Map<Region, Reader> | null>(null);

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

function formatPosition(seconds: number) {
  const elapsed = Math.floor(seconds);
  return `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
}

export function ScreenNowPlaying({ revision }: { revision?: number }) {
  const [reading, setReading] = useState<Reading | null>(null);
  useEffect(() => {
    let disposed = false;
    const load = () => apiRequest<Reading>('screen-playback').then(data => {
      if (!disposed) setReading(data);
    }).catch(() => { if (!disposed) setReading(null); });
    void load();
    const timer = window.setInterval(load, 3000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, []);

  const online = Boolean(reading?.report && reading.age !== null && reading.age < 12);
  const report = online ? reading?.report : null;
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
