import { getRuntimeLaunchParams } from './RuntimeLaunchParams';

const BUILD_CONFIG_RUNTIME_PATH = 'pkg:/assets/meta/build-config.json';
const BUILD_CONFIG_QUERY_KEYS = ['env', 'profile'];

interface BuildConfigRuntimePathOptions {
  launchArgs?: Record<string, unknown>;
  search?: string;
}

export function getBuildConfigRuntimePath(searchOrOptions: string | BuildConfigRuntimePathOptions = {}): string {
  const options = typeof searchOrOptions === 'string' ? { search: searchOrOptions } : searchOrOptions;
  const buildConfigValues = getRuntimeLaunchParams(BUILD_CONFIG_QUERY_KEYS, options.launchArgs, options.search);
  if (Object.keys(buildConfigValues).length === 0) {
    return BUILD_CONFIG_RUNTIME_PATH;
  }

  const buildConfigParams: string[] = [];
  for (const key of BUILD_CONFIG_QUERY_KEYS) {
    const value = buildConfigValues[key];
    if (value) {
      buildConfigParams.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  }

  const query = buildConfigParams.join('&');
  return query ? `${BUILD_CONFIG_RUNTIME_PATH}?${query}` : BUILD_CONFIG_RUNTIME_PATH;
}
