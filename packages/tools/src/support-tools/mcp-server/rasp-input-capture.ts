/**
 * Input capture model used exclusively to author Roku Automation Scripting
 * Platform (RASP) certification scripts.
 *
 * This is not an application regression-test format. Hosanna application UI
 * tests are regular Vitest TypeScript tests using `@tantawowa/hosanna-tools/testing`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { HosannaDebuggerClient } from './client.js';
import type { RokuDeviceClient } from './roku-device-client.js';
import { RemoteDebugCommand } from './types.js';

export interface RaspFocusSnapshot {
  _hid: string | null;
  id: string | null;
  name?: string | null;
  inputType?: 'Text' | 'Password' | 'Number' | 'Email';
  secureMode?: boolean;
}

export interface RaspCapturedStep {
  index: number;
  timestamp: number;
  action: {
    type: 'key' | 'keys' | 'navigate' | 'wait' | 'assertion' | 'text';
    key?: string;
    keys?: string[];
    target_hid?: string;
    wait_ms?: number;
    text?: string;
    assertion?: { tool: string; args: Record<string, unknown> };
  };
  beforeState: { focusedView: string | null; focusSnapshot?: RaspFocusSnapshot; timestamp: number };
  afterState: {
    focusedView: string | null;
    focusSnapshot?: RaspFocusSnapshot;
    timestamp: number;
    stabilizedAfterMs?: number;
  };
  durationMs: number;
  screenshotPath?: string;
  logs?: { errors: number; warnings: number; messages: string[] };
}

export interface RaspInputCapture {
  id: string;
  name: string;
  description?: string;
  capturedAt: number;
  appId: string;
  initialState: {
    focusedView: string | null;
    focusSnapshot?: RaspFocusSnapshot;
    debugContext?: Record<string, unknown>;
  };
  steps: RaspCapturedStep[];
  endedAt?: number;
}

export function getRaspCapturesDir(): string {
  return path.join(process.cwd(), 'rasp-captures');
}

export function loadRaspCapture(captureId: string): RaspInputCapture | null {
  const filePath = path.join(getRaspCapturesDir(), `${captureId}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as RaspInputCapture;
  } catch {
    return null;
  }
}

function parseResponseMessage<T>(response: unknown): T | null {
  if (response == null) return null;
  const message = (response as { message?: unknown }).message;
  if (typeof message === 'string') {
    try {
      return JSON.parse(message) as T;
    } catch {
      return null;
    }
  }
  return typeof response === 'object' ? response as T : null;
}

export async function captureRaspScreenshot(
  client: HosannaDebuggerClient,
  deviceClient: RokuDeviceClient,
  appId: string,
  outputPath: string,
): Promise<string | null> {
  try {
    const appInfo = await client.getAppStatus(appId);
    if (!appInfo?.connected) return null;

    if (appInfo.appType === 'web') {
      const raw = await client.executeCommand(
        appId,
        RemoteDebugCommand.CaptureScreenshot,
        undefined,
        60_000,
      );
      const dataUrl = parseResponseMessage<{ data?: string }>(raw)?.data;
      if (!dataUrl?.startsWith('data:image/png;base64,')) return null;
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64'));
      return outputPath;
    }

    return deviceClient.isConfigured()
      ? await deviceClient.takeScreenshot(outputPath)
      : null;
  } catch {
    return null;
  }
}
