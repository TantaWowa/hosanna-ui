import { ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';

export interface SuspendedPoster {
  poster: ISGNPoster;
  uri: string;
  restart: boolean;
}

/** The owner must register the request before clearing the URI, since observers can rebind synchronously. */
export function capturePosterForSuspend(poster: ISGNPoster): SuspendedPoster | undefined {
  const status = poster.loadStatus;
  if (status !== SGImageLoadStatus.Loading && status !== SGImageLoadStatus.Failed) return undefined;
  const uri = poster.uri;
  if (!uri) return undefined;

  if (status === SGImageLoadStatus.Loading && (uri.startsWith('https://') || uri.startsWith('http://'))) {
    return { poster, uri, restart: true };
  }
  const bitmap = status === SGImageLoadStatus.Loading ? poster.loadingBitmapUri : poster.failedBitmapUri;
  if (!bitmap) return undefined;
  return { poster, uri, restart: false };
}

export function resumePoster(request: SuspendedPoster): void {
  const poster = request.poster;
  if (poster.uri !== (request.restart ? '' : request.uri)) return;
  if (!request.restart && poster.loadStatus === SGImageLoadStatus.Ready) return;

  // Roku retains the bitmap fields but can lose their textures on Instant Resume.
  // Refresh the current values before a restarted request can finish or fail.
  const loading = request.restart || poster.loadStatus === SGImageLoadStatus.Loading;
  const loadingUri = poster.loadingBitmapUri;
  if (loading && loadingUri) {
    poster.loadingBitmapUri = '';
    poster.loadingBitmapUri = loadingUri;
  }
  const failedUri = poster.failedBitmapUri;
  if (failedUri) {
    poster.failedBitmapUri = '';
    poster.failedBitmapUri = failedUri;
  }
  if (request.restart) poster.uri = request.uri;
}
