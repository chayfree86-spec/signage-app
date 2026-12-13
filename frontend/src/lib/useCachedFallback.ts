import { useEffect, useRef, useState } from 'react';
import type { FallbackImage } from './screenLayout';
import { fallbackImageUrl } from './screenLayoutStore';

const CACHE_NAME = 'signage-fallback-v1';
const CACHE_ENTRY = '/api/index.php?action=fallback-cache';

export function useCachedFallback(image: FallbackImage | null, configurationAvailable: boolean) {
  const [cachedUrl, setCachedUrl] = useState<string | null>(null);
  const objectUrl = useRef<string | null>(null);
  const path = image?.path;
  const sha256 = image?.sha256;

  useEffect(() => () => {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = null;
  }, []);

  useEffect(() => {
    if (!path || !sha256 || !('caches' in window) || !crypto.subtle) return;
    let disposed = false;

    const show = (file: Blob) => {
      if (disposed) return;
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = URL.createObjectURL(file);
      setCachedUrl(objectUrl.current);
    };

    const prepare = async () => {
      const cache = await caches.open(CACHE_NAME);
      const saved = await cache.match(CACHE_ENTRY);
      if (saved) {
        show(await saved.blob());
        if (saved.headers.get('X-Image-Sha256') === sha256) return;
      }
      if (!configurationAvailable || disposed) return;
      const url = fallbackImageUrl({ path, sha256 });
      if (!url) return;
      const response = await fetch(url);
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) return;
      const imageFile = await response.blob();
      if (imageFile.size > 5 * 1024 * 1024) return;
      const digest = await crypto.subtle.digest('SHA-256', await imageFile.arrayBuffer());
      const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
      if (hash !== sha256 || disposed) return;
      await cache.put(CACHE_ENTRY, new Response(imageFile, { headers: { 'X-Image-Sha256': hash, 'Content-Type': imageFile.type } }));
      show(imageFile);
    };
    void prepare().catch(() => {});
    return () => { disposed = true; };
  }, [path, sha256, configurationAvailable]);

  return image ? cachedUrl || fallbackImageUrl(image) : null;
}
