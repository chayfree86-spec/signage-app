import { useCallback, useEffect, useState } from 'react';
import { readPublishedLayout, type PublishedLayout } from './screenLayoutStore';

type LayoutStatus = 'loading' | 'ready' | 'disconnected';

const OFFLINE_DB = 'SignageOfflineCache';
const OFFLINE_STORE = 'layout';

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OFFLINE_STORE)) db.createObjectStore(OFFLINE_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function cacheLayoutOffline(row: PublishedLayout): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(OFFLINE_STORE, 'readwrite');
    tx.objectStore(OFFLINE_STORE).put(row, 'current');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function readCachedLayoutOffline(): Promise<PublishedLayout | null> {
  try {
    const db = await openOfflineDb();
    const row = await new Promise<PublishedLayout | undefined>((resolve, reject) => {
      const tx = db.transaction(OFFLINE_STORE, 'readonly');
      const request = tx.objectStore(OFFLINE_STORE).get('current');
      request.onsuccess = () => resolve(request.result as PublishedLayout | undefined);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return row ?? null;
  } catch {
    return null;
  }
}

export function usePublishedLayout(options: { offlineCache?: boolean } = {}) {
  const useOfflineCache = options.offlineCache === true;
  const project = window.location.origin;
  const [snapshot, setSnapshot] = useState<{ project: string; row: PublishedLayout } | null>(null);
  const published = snapshot?.project === project ? snapshot?.row ?? null : null;
  const [status, setStatus] = useState<LayoutStatus>('loading');
  const [error, setError] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);
  const refresh = useCallback(() => setRefreshCount(count => count + 1), []);
  const accept = useCallback((row: PublishedLayout) => {
    setSnapshot(previous => {
      if (previous?.project !== project) return { project, row };
      // Server is the source of truth. A lower revision means the DB was
      // reset or restored, so always take the server row.
      return { project, row };
    });
    // Offline cache: keep the last good layout in IndexedDB so the TV
    // keeps playing if the server connection breaks. Admin does not use it.
    if (useOfflineCache) void cacheLayoutOffline(row).catch(() => {});
  }, [project]);

  useEffect(() => {
    let disposed = false;
    let request: AbortController | null = null;
    let firstFailure = 0;
    const poll = async () => {
      if (request) return;
      request = new AbortController();
      const timeout = window.setTimeout(() => request?.abort(), 5000);
      try {
        const row = await readPublishedLayout(request.signal);
        if (disposed || !row || !navigator.onLine) return;
        accept(row);
        firstFailure = 0;
        setError('');
        setStatus('ready');
      } catch (failure) {
        if (disposed) return;
        if (!firstFailure) firstFailure = Date.now();
        if (Date.now() - firstFailure >= 6000) setStatus('disconnected');
        setError(failure instanceof Error ? failure.message : 'Could not load the published layout.');
      } finally {
        window.clearTimeout(timeout);
        request = null;
      }
    };
    const offline = () => {
      setStatus('disconnected');
      setError('The signage connection is offline.');
    };
    // Start from the offline cache so the TV plays immediately, even
    // before the first server response or while offline. Admin skips this.
    if (useOfflineCache) {
      void readCachedLayoutOffline().then(cached => {
        if (!disposed && cached) {
          setSnapshot({ project, row: cached });
          setStatus('ready');
        }
      });
    }
    if (navigator.onLine) void poll();
    else offline();
    const timer = window.setInterval(poll, 3000);
    window.addEventListener('online', poll);
    window.addEventListener('offline', offline);
    return () => {
      disposed = true;
      request?.abort();
      window.clearInterval(timer);
      window.removeEventListener('online', poll);
      window.removeEventListener('offline', offline);
    };
  }, [project, accept, refreshCount]);

  return { published, status, error, accept, refresh };
}
