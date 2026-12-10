const WEB_LAUNCH_SEARCH_KEY = '__HS_WEB_LAUNCH_SEARCH';

export function setCurrentWebLaunchSearch(search: string | URLSearchParams): void {
  const params = normalizeParams(search);
  (globalThis as Record<string, unknown>)[WEB_LAUNCH_SEARCH_KEY] = params.toString();
}

export function getCurrentWebLaunchSearch(): string | undefined {
  const value = (globalThis as Record<string, unknown>)[WEB_LAUNCH_SEARCH_KEY];
  if (typeof value !== 'string') {
    return undefined;
  }
  return value.length > 0 ? `?${value}` : '';
}

export function getCurrentWebLaunchParams(): URLSearchParams {
  return new URLSearchParams(getCurrentWebLaunchSearch() ?? getWindowSearch());
}

function normalizeParams(search: string | URLSearchParams): URLSearchParams {
  if (typeof search === 'string') {
    return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  }
  return new URLSearchParams(search);
}

function getWindowSearch(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  return window.location.search;
}
