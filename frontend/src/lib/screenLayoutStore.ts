import { apiRequest, apiWrite, mediaFileUrl, uploadFile } from './api';
import type { FallbackImage, LayoutConfig, PlaybackRegion } from './screenLayout';

export type PublishedLayout = { config: LayoutConfig; revision: number; updated_at: string };

export function readPublishedLayout(signal?: AbortSignal) {
  return apiRequest<PublishedLayout>('layout', { signal });
}

export function publishLayout(config: LayoutConfig, base: PublishedLayout) {
  return apiWrite<PublishedLayout>('layout', { config, revision: base.revision });
}

export function navigatePlayer(region: PlaybackRegion, direction: 'previous' | 'next', revision: number) {
  return apiWrite<PublishedLayout>('screen-navigation', { region, direction, revision });
}

export function launchPlayerApp(packageName: string, appName: string) {
  return apiWrite<PublishedLayout>('screen-launch-app', { packageName, appName });
}

export async function uploadFallbackImage(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG or WebP image up to 5 MB.');
  }
  return uploadFile<FallbackImage>('fallback-upload', file, file.name);
}

export function fallbackImageUrl(image: FallbackImage | null) {
  return image ? mediaFileUrl(image.path) : null;
}
