import { ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/** The binding owner saves this URI before clearing the field on suspend. */
export function interruptedPosterUri(poster: ISGNPoster): string | undefined {
  if (poster.loadStatus !== SGImageLoadStatus.Loading) return undefined;
  const uri = poster.uri;
  if (uri && (uri.startsWith('https://') || uri.startsWith('http://'))) return uri;
  return undefined;
}

export function restorePosterUri(poster: ISGNPoster, uri: string): void {
  if (poster.uri === '') poster.uri = uri;
}
