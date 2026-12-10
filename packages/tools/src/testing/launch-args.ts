import type { RunPlatform } from '../run/types.js';


export function createNativeTestLaunchArgs(options: {
  testRunId: string;
  platform: RunPlatform;
  debugHost?: string;
  webAppPort: number;
  deviceAppPort: number;
  managementPort: number;
  testStreamBaseUrl?: string;
  deepLink?: Record<string, string>;
}): Record<string, string> {
  return {
    hsTestMode: 'true',
    hsTestRunId: options.testRunId,
    hsTestPlatform: options.platform,
    ...(options.debugHost ? { hsTestDebugHost: options.debugHost } : {}),
    hsTestWebAppPort: String(options.webAppPort),
    hsTestDeviceAppPort: String(options.deviceAppPort),
    hsTestManagementPort: String(options.managementPort),
    ...(options.testStreamBaseUrl ? { testStreamBaseUrl: options.testStreamBaseUrl } : {}),
    ...(options.deepLink ?? {}),
  };
}
