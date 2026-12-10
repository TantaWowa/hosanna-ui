import { getHosannaWebFrameworkQueryDisposition } from '@hs-src/hosanna-bridge-targets/web/lib/hosanna-web-launch-bootstrap';
import type { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

export interface SampleWebLaunchArgs {
  args: JsonData;
  params: URLSearchParams;
}

function parseWebLaunchArgValue(raw: string): string | unknown {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return '';
  }
  if (trimmed[0] !== '{' && trimmed[0] !== '[') {
    return raw;
  }
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return raw;
  }
}

function isExplicitContentQueryKey(key: string): boolean {
  return key === 'contentId' || key === 'contentID' || key === 'contentid';
}

function isExplicitMediaTypeQueryKey(key: string): boolean {
  return key === 'mediaType' || key === 'MediaType' || key === 'mediatype';
}

/**
 * Builds application launch arguments while leaving ownership of Hosanna's
 * browser query surface with the framework bootstrap.
 */
export function createSampleWebLaunchArgs(search: string | URLSearchParams): SampleWebLaunchArgs {
  const params = new URLSearchParams(search);
  const contentId = params.get('contentID') || params.get('contentId') || params.get('contentid');
  const mediaType = params.get('mediaType') || params.get('MediaType') || params.get('mediatype');
  const args = Object.create(null) as JsonData;
  args.contentId = contentId || '';
  args.mediaType = mediaType || '';

  for (const key of params.keys()) {
    if (isExplicitContentQueryKey(key) || isExplicitMediaTypeQueryKey(key)) {
      continue;
    }

    const raw = params.get(key);
    if (raw === null) {
      continue;
    }

    const disposition = getHosannaWebFrameworkQueryDisposition(key);
    if (disposition === 'internal') {
      continue;
    }
    args[key] = disposition === 'forward' ? raw : parseWebLaunchArgValue(raw);
  }

  return { args, params };
}
