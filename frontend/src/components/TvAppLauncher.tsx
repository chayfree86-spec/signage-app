import { useEffect, useState } from 'react';
import { ExternalLink, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { TV_APPS, isTvAppInstalled, launchTvApp, nativeBridgeAvailable, type TvApp } from '@/lib/tvApps';

export default function TvAppLauncher() {
  const [bridgeReady, setBridgeReady] = useState(false);
  const [installed, setInstalled] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState('');

  const scan = () => {
    const ready = nativeBridgeAvailable();
    setBridgeReady(ready);
    if (!ready) {
      setInstalled({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const app of TV_APPS) next[app.id] = isTvAppInstalled(app.packageName);
    setInstalled(next);
  };

  useEffect(() => {
    scan();
  }, []);

  const open = (app: TvApp) => {
    const launched = launchTvApp(app);
    setNotice(launched ? `Opening ${app.name} on the TV.` : `Could not open ${app.name}. Install it on the TV first.`);
  };

  return (
    <section className="space-y-4" aria-label="TV app launcher">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-yellow-400">
          <MonitorSmartphone size={17} />
          <h2 className="text-base font-semibold text-white">TV App Launcher</h2>
        </div>
        <button
          type="button"
          onClick={scan}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs font-semibold hover:bg-zinc-800"
        >
          <RefreshCw size={12} /> Rescan
        </button>
      </div>

      <p className="text-xs text-zinc-400">
        Opens an app that is already installed on the Android TV. Streaming apps keep their own login on the TV.
      </p>

      {!bridgeReady && (
        <p role="status" className="rounded-xl border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-300">
          Launcher is available inside the Android TV app. In a browser preview these buttons cannot open TV apps.
        </p>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {TV_APPS.map(app => {
          const ready = bridgeReady && installed[app.id];
          return (
            <button
              key={app.id}
              type="button"
              disabled={!ready}
              onClick={() => open(app)}
              className={`flex cursor-pointer items-center justify-between gap-2 rounded-2xl border p-3 text-left transition-all ${
                ready
                  ? 'border-zinc-800 bg-zinc-950/60 hover:border-yellow-500/40 hover:bg-zinc-950'
                  : 'border-zinc-900 bg-zinc-950/30 opacity-60'
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold text-white">{app.name}</span>
                <span className="mt-0.5 block truncate text-[10px] text-zinc-500">
                  {bridgeReady ? (installed[app.id] ? 'Installed on TV' : 'Not installed') : 'TV app only'}
                </span>
              </span>
              <ExternalLink size={14} className={ready ? 'shrink-0 text-yellow-400' : 'shrink-0 text-zinc-600'} />
            </button>
          );
        })}
      </div>
      {notice && <p role="status" className="text-xs text-zinc-300">{notice}</p>}
    </section>
  );
}
