import { DEBUGGER_HOST, DEBUGGER_MANAGEMENT_PORT } from './debuggerConfig';

export interface AppInfo {
  /** Unique debugger route target, e.g. "client1-web" or "client1-device". */
  appId: string;
  port: number;
  appType: 'web' | 'device';
  connected: boolean;
  connectedAt?: number;
  metadata?: { name?: string; version?: string; expression?: string; platform?: string };
}

/**
 * Discovers available apps from the management server.
 */
export async function discoverApps(): Promise<AppInfo[]> {
  try {
    const response = await fetch(`http://${DEBUGGER_HOST}:${DEBUGGER_MANAGEMENT_PORT}/connected-apps`);
    if (response.ok) {
      const data = await response.json();
      return data.apps || [];
    } else {
      console.warn('[Hosanna Extension] Failed to fetch available apps:', response.status);
      return [];
    }
  } catch {
    // Expected when debugger/management server is not running — do not report in view
    return [];
  }
}
