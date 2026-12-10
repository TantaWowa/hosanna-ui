type LaunchArgs = Record<string, unknown>;
const WEB_LAUNCH_SEARCH_KEY = '__HS_WEB_LAUNCH_SEARCH';

export interface HosannaTestLaunchMetadata {
  testMode: boolean;
  testRunId?: string;
}

export function getRuntimeLaunchParam(key: string, launchArgs?: LaunchArgs, search?: string): string | undefined {
  const launchArgValue = normalizeRuntimeParamValue(launchArgs?.[key]);
  if (launchArgValue !== undefined) {
    return launchArgValue;
  }

  if (!__WEB__) {
    return undefined;
  }

  let resolvedSearch = search;
  if (resolvedSearch === undefined) {
    resolvedSearch = getCurrentWebLaunchSearch();
  }
  if (resolvedSearch === undefined) {
    resolvedSearch = getGlobalLocationSearch();
  }
  const params = new URLSearchParams(resolvedSearch);
  return normalizeRuntimeParamValue(params.get(key));
}

export function getRuntimeLaunchParams(keys: string[], launchArgs?: LaunchArgs, search?: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of keys) {
    const value = getRuntimeLaunchParam(key, launchArgs, search);
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function resolveHosannaTestLaunchMetadata(
  launchArgs?: LaunchArgs,
  search?: string,
): HosannaTestLaunchMetadata {
  const resolvedTestMode = getRuntimeLaunchParam('hsTestMode', launchArgs, search);
  const resolvedTestRunId = getRuntimeLaunchParam('hsTestRunId', launchArgs, search);
  const testMode = resolvedTestMode === undefined
    ? getWebRuntimeGlobalParam('__VITE_HOSANNA_TEST_MODE')
    : resolvedTestMode;
  const testRunId = resolvedTestRunId === undefined
    ? getWebRuntimeGlobalParam('__VITE_HOSANNA_TEST_RUN_ID')
    : resolvedTestRunId;
  return {
    testMode: testMode === 'true',
    ...(testRunId ? { testRunId } : {}),
  };
}

function getWebRuntimeGlobalParam(key: string): string | undefined {
  if (!__WEB__) return undefined;
  try {
    return normalizeRuntimeParamValue((globalThis as Record<string, unknown>)[key]);
  } catch {
    return undefined;
  }
}

function normalizeRuntimeParamValue(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const normalized = value.trim();
    return normalized.length > 0 ? normalized : undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return undefined;
}

function getCurrentWebLaunchSearch(): string | undefined {
  const value = (globalThis as Record<string, unknown>)[WEB_LAUNCH_SEARCH_KEY];
  if (typeof value !== 'string') {
    return undefined;
  }
  if (value.length === 0) return '';
  return value.startsWith('?') ? value : `?${value}`;
}

function getGlobalLocationSearch(): string {
  const location = (globalThis as { location?: { search?: string } }).location;
  if (!location) {
    return '';
  }
  return location.search ?? '';
}
