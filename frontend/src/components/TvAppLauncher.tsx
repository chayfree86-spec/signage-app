import { useEffect, useState, type ReactNode } from 'react';
import { ExternalLink, MonitorSmartphone, RefreshCw } from 'lucide-react';
import { TV_PLAYBACK_FRESH_MS, useTVPlayback } from '@/lib/ScreenPlaybackStatus';
import type { PlayerApkRelease } from '@/lib/screenLayout';
import { launchPlayerApp, readPublishedLayout } from '@/lib/screenLayoutStore';
import { TV_APPS, isTvAppInstalled, launchTvApp, nativeBridgeAvailable, type TvApp } from '@/lib/tvApps';

interface AppVisual {
  badgeClass: string;
  accentBorder: string;
  icon: ReactNode;
}

const APP_VISUALS: Record<string, AppVisual> = {
  signage: {
    badgeClass: 'bg-black border-yellow-500/40',
    accentBorder: 'hover:border-yellow-400/70',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <rect x="4" y="6" width="24" height="16" rx="3" fill="#18181B" stroke="#FACC15" strokeWidth="2" />
        <path d="M12 26h8" stroke="#FACC15" strokeWidth="2" strokeLinecap="round" />
        <path d="M13.5 11.2l6 2.8-6 2.8v-5.6z" fill="#FACC15" />
      </svg>
    ),
  },
  netflix: {
    badgeClass: 'bg-black border-zinc-800',
    accentBorder: 'hover:border-[#E50914]/60',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <path d="M8 4h4.8v24H8V4z" fill="#B20710" />
        <path d="M19.2 4H24v24h-4.8V4z" fill="#B20710" />
        <path d="M8 4h4.8l11.2 24h-4.8L8 4z" fill="#E50914" />
      </svg>
    ),
  },
  jiotv: {
    badgeClass: 'bg-[#E31E24] border-[#E31E24]',
    accentBorder: 'hover:border-[#E31E24]/70',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <circle cx="16" cy="16" r="13" fill="#E31E24" />
        <text x="16" y="19.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="900" fontFamily="Arial, sans-serif">
          JioTV
        </text>
      </svg>
    ),
  },
  hotstar: {
    badgeClass: 'bg-gradient-to-br from-[#071D58] via-[#1C3B8B] to-[#D9166F] border-[#D9166F]/50',
    accentBorder: 'hover:border-[#EC4899]/60',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <defs>
          <linearGradient id="hotstarGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#FFFFFF" />
            <stop offset="100%" stopColor="#F472B6" />
          </linearGradient>
        </defs>
        <path
          d="M16 4l3.1 7.2 7.7.7-5.8 5.1 1.7 7.6L16 20.6l-6.7 4 1.7-7.6-5.8-5.1 7.7-.7L16 4z"
          fill="url(#hotstarGrad)"
        />
      </svg>
    ),
  },
  primevideo: {
    badgeClass: 'bg-[#00A8E1] border-[#00A8E1]',
    accentBorder: 'hover:border-[#00A8E1]/70',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <text x="16" y="16.5" textAnchor="middle" fill="#FFFFFF" fontSize="8.5" fontWeight="800" fontFamily="Arial, sans-serif">
          prime
        </text>
        <path d="M7.5 20.5c5 3 12 3 17 0" fill="none" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
        <path d="M22.5 18.8l2.5 1.5-1.4 2.5" fill="none" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  sonyliv: {
    badgeClass: 'bg-gradient-to-br from-[#6D28D9] via-[#DB2777] to-[#F97316] border-[#F97316]/50',
    accentBorder: 'hover:border-[#F97316]/60',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <text x="16" y="20" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="900" fontFamily="Arial, sans-serif" letterSpacing="0.5">
          LIV
        </text>
      </svg>
    ),
  },
  zee5: {
    badgeClass: 'bg-[#1D0B3B] border-[#9333EA]/60',
    accentBorder: 'hover:border-[#A855F7]/70',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <defs>
          <linearGradient id="zeeRing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#EC4899" />
            <stop offset="50%" stopColor="#A855F7" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="12" fill="none" stroke="url(#zeeRing)" strokeWidth="2.4" />
        <text x="16" y="19.5" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="900" fontFamily="Arial, sans-serif">
          Z5
        </text>
      </svg>
    ),
  },
  youtube: {
    badgeClass: 'bg-[#FF0000] border-[#FF0000]',
    accentBorder: 'hover:border-[#FF0000]/70',
    icon: (
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <rect x="3" y="7" width="26" height="18" rx="5" fill="#FF0000" />
        <path d="M13 11.5l8 4.5-8 4.5v-9z" fill="#FFFFFF" />
      </svg>
    ),
  },
};

export default function TvAppLauncher() {
  const [bridgeReady, setBridgeReady] = useState(false);
  const [installed, setInstalled] = useState<Record<string, boolean>>({});
  const [launchingId, setLaunchingId] = useState<string | null>(null);
  const [pendingLaunch, setPendingLaunch] = useState<{ id: number; name: string } | null>(null);
  const [publishedApk, setPublishedApk] = useState<PlayerApkRelease | null>(null);
  const [notice, setNotice] = useState('');
  const tvStatus = useTVPlayback(true);
  const tv = tvStatus?.report?.source === 'android' &&
    Date.now() - tvStatus.sampledAt < TV_PLAYBACK_FRESH_MS ? tvStatus.report : null;
  const tvReady = tv?.launcherReady !== false;
  const launchResult = tv?.appLaunchResult;

  useEffect(() => {
    if (!pendingLaunch) return;
    if (launchResult?.id === pendingLaunch.id) {
      const { name } = pendingLaunch;
      setNotice({
        opened: `${name} opened on the TV.`,
        missing: `${name} is not installed on the TV.`,
        not_ready: 'Open Chay Signage TV on the television and try again.',
        failed: `The TV could not open ${name}.`,
      }[launchResult.status]);
      setLaunchingId(null);
      setPendingLaunch(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setNotice(`The TV did not confirm opening ${pendingLaunch.name}. Check that Chay Signage TV is open.`);
      setLaunchingId(null);
      setPendingLaunch(null);
    }, 23000);
    return () => window.clearTimeout(timer);
  }, [pendingLaunch, launchResult?.id, launchResult?.status]);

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
    const controller = new AbortController();
    readPublishedLayout(controller.signal)
      .then(data => setPublishedApk(data.config.playerApkRelease ?? null))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const open = async (app: TvApp) => {
    if (launchingId) return;
    if (bridgeReady) {
      const launched = launchTvApp(app);
      setNotice(launched ? `Opening ${app.name} on the TV.` : `Could not open ${app.name}. Install it on the TV first.`);
      return;
    }
    if (!tvReady || (tv?.installedApps && !tv.installedApps.includes(app.packageName))) return;
    setLaunchingId(app.id);
    setNotice(`Sending ${app.name} launch command to TV...`);
    try {
      const row = await launchPlayerApp(app.packageName, app.name);
      const command = row.config.playerAppLaunch;
      if (!command) throw new Error('The TV launch command expired. Try again.');
      setPendingLaunch({ id: command.id, name: app.name });
      setNotice(`Waiting for the TV to open ${app.name}…`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `Could not send launch command for ${app.name}.`);
      setLaunchingId(null);
    }
  };

  return (
    <section className="space-y-4" aria-label="TV app launcher">
      <div className="space-y-1 border-b border-zinc-900 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-yellow-400">
            <MonitorSmartphone size={17} />
            <h2 className="text-sm font-semibold text-white">TV App Launcher</h2>
          </div>
          {bridgeReady && <button
            type="button"
            onClick={scan}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors"
          >
            <RefreshCw size={12} /> Rescan
          </button>}
        </div>
        <p className="text-[11px] text-zinc-500">
          Opens an app that is already installed on the Android TV. Streaming apps keep their own login on the TV.
        </p>
      </div>

      {!bridgeReady && (
        <p role="status" className="rounded-xl border border-yellow-500/20 bg-yellow-500/5 px-3 py-2 text-xs text-yellow-300/90">
          {tv?.launcherReady === true
            ? 'Choose an installed app to open it on the TV.'
            : 'Open Chay Signage TV on the television before launching an app.'}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4">
        {TV_APPS.map(app => {
          const available = bridgeReady ? installed[app.id] : tv?.installedApps?.includes(app.packageName);
          const ready = bridgeReady ? Boolean(available) : tvReady && available !== false;
          const isBusy = launchingId === app.id;
          const visual = APP_VISUALS[app.id];
          return (
            <button
              key={app.id}
              type="button"
              disabled={!ready || launchingId !== null}
              onClick={() => open(app)}
              className={`group flex items-center justify-between gap-2 sm:gap-3 rounded-2xl border p-2.5 sm:p-3.5 text-left transition-all ${
                ready && !isBusy
                  ? `cursor-pointer border-zinc-800 bg-zinc-950/70 hover:bg-zinc-950 ${visual?.accentBorder ?? 'hover:border-yellow-500/40'}`
                  : 'cursor-not-allowed border-zinc-900 bg-zinc-950/40 opacity-70'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                <div className={`grid h-9 w-9 sm:h-10 sm:w-10 shrink-0 place-items-center rounded-xl border ${visual?.badgeClass ?? 'bg-zinc-900 border-zinc-800 text-zinc-300'}`}>
                  {visual?.icon ?? <MonitorSmartphone size={18} />}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate text-xs font-bold text-white">{app.name}</span>
                    {app.id === 'signage' && (tvStatus?.report?.appVersionName || publishedApk?.versionName) && (
                      <span className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold border ${
                        publishedApk && tvStatus?.report?.appVersionCode !== undefined
                          ? (tvStatus.report.appVersionCode >= publishedApk.versionCode
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30')
                          : 'bg-yellow-400/15 text-yellow-300 border-yellow-400/25'
                      }`}>
                        v{tvStatus?.report?.appVersionName ?? publishedApk?.versionName}
                        {(tvStatus?.report?.appVersionCode ?? publishedApk?.versionCode)
                          ? `+${tvStatus?.report?.appVersionCode ?? publishedApk?.versionCode}`
                          : ''}
                        {publishedApk && tvStatus?.report?.appVersionCode !== undefined
                          ? (tvStatus.report.appVersionCode >= publishedApk.versionCode ? ' · Up to date' : ' · Update pending')
                          : ''}
                      </span>
                    )}
                  </div>
                  <span className={`mt-0.5 inline-flex items-center gap-1 text-[10px] ${
                    bridgeReady ? (ready ? 'text-emerald-400' : 'text-zinc-500') : 'text-yellow-400/90'
                  }`}>
                    {ready && <span className={`h-1.5 w-1.5 rounded-full ${bridgeReady ? 'bg-emerald-400' : 'bg-yellow-400'}`} />}
                    {isBusy
                      ? 'Sending...'
                      : bridgeReady
                        ? (installed[app.id] ? 'Installed' : 'Not installed')
                        : available === false ? 'Not installed' : tvReady ? 'Open on TV' : 'TV unavailable'}
                  </span>
                </div>
              </div>
              <ExternalLink size={14} className={`hidden sm:block ${ready ? 'shrink-0 text-zinc-400 group-hover:text-white transition-colors' : 'shrink-0 text-zinc-700'}`} />
            </button>
          );
        })}
      </div>
      {notice && <p role="status" className="text-xs text-zinc-300">{notice}</p>}
    </section>
  );
}
