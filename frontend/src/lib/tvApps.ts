export interface TvApp {
  id: string;
  name: string;
  packageName: string;
  deepLink: string;
}

interface NativeBridge {
  isAvailable?: () => boolean;
  isAppInstalled?: (packageName: string) => boolean;
  launchApp?: (packageName: string, deepLink: string) => boolean;
}

declare global {
  interface Window {
    SignageNative?: NativeBridge;
  }
}

export const TV_APPS: TvApp[] = [
  { id: 'signage', name: 'Chay Signage TV', packageName: 'com.chaychaupal.signage_player', deepLink: '' },
  { id: 'netflix', name: 'Netflix', packageName: 'com.netflix.ninja', deepLink: '' },
  { id: 'jiotv', name: 'JioTV', packageName: 'com.jio.tv', deepLink: '' },
  { id: 'hotstar', name: 'JioHotstar', packageName: 'in.startv.hotstar', deepLink: '' },
  { id: 'primevideo', name: 'Prime Video', packageName: 'com.amazon.amazonvideo.livingroom', deepLink: '' },
  { id: 'sonyliv', name: 'SonyLIV', packageName: 'com.sonyliv', deepLink: '' },
  { id: 'zee5', name: 'ZEE5', packageName: 'com.graymatrix.did', deepLink: '' },
  { id: 'youtube', name: 'YouTube', packageName: 'com.google.android.youtube.tv', deepLink: '' },
];

export function nativeBridgeAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.SignageNative?.isAvailable?.() === true;
  } catch {
    return false;
  }
}

export function isTvAppInstalled(packageName: string): boolean {
  if (!nativeBridgeAvailable()) return false;
  try {
    return window.SignageNative?.isAppInstalled?.(packageName) === true;
  } catch {
    return false;
  }
}

export function launchTvApp(app: TvApp): boolean {
  if (!nativeBridgeAvailable()) return false;
  try {
    return window.SignageNative?.launchApp?.(app.packageName, app.deepLink) === true;
  } catch {
    return false;
  }
}
