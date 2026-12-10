import { isIP } from 'net';

import {
  DEFAULT_ROKU_COMMAND_TIMEOUT_MS,
  type RokuCommandRequest,
  type RokuCommandResponse,
} from '../support-tools/roku-command.js';

export interface InstalledRokuLaunchUrls {
  homeUrl: string;
  launchUrl: string;
}

export function createInstalledRokuLaunchUrls(options: {
  deviceIp: string;
  appId: string;
  launchArgs?: Record<string, string>;
}): InstalledRokuLaunchUrls {
  const deviceIp = requiredValue(options.deviceIp, 'Roku device IP');
  const appId = requiredValue(options.appId, 'Roku app ID');
  if (!/^[A-Za-z0-9._-]+$/.test(appId) || appId === '.' || appId === '..') {
    throw new Error(`Invalid Roku app ID "${appId}". Use an installed channel ID such as dev or 8518.`);
  }

  const host = isIP(deviceIp) === 6 ? `[${deviceIp}]` : deviceIp;
  const launchUrl = new URL(`http://${host}:8060/launch/${appId}`);
  for (const [key, value] of Object.entries(options.launchArgs ?? {})) {
    launchUrl.searchParams.set(key, value);
  }
  return {
    homeUrl: new URL('/keypress/Home', launchUrl).toString(),
    launchUrl: launchUrl.toString(),
  };
}

export async function runInstalledRokuLaunch(
  urls: InstalledRokuLaunchUrls,
  request: RokuCommandRequest = fetch,
): Promise<void> {
  await sendPost(urls.homeUrl, 'Home', request);
  await sendPost(urls.launchUrl, 'launch', request);
}

async function sendPost(url: string, stage: string, request: RokuCommandRequest): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_ROKU_COMMAND_TIMEOUT_MS);
  let response: RokuCommandResponse;
  try {
    response = await request(url, { method: 'POST', signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Roku ${stage} request timed out after ${DEFAULT_ROKU_COMMAND_TIMEOUT_MS}ms.`);
    }
    throw new Error(`Failed to send Roku ${stage} request: ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    clearTimeout(timeout);
  }
  if (!response.ok) {
    const suffix = response.statusText ? ` ${response.statusText}` : '';
    throw new Error(`Roku ${stage} request returned HTTP ${response.status}${suffix}.`);
  }
}

function requiredValue(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} is required.`);
  return normalized;
}
