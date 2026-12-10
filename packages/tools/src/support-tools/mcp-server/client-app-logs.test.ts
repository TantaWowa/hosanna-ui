import { describe, expect, it } from 'vitest';
import { HosannaDebuggerClient, type AppLogEntry } from './client';

function setBufferedLogs(client: HosannaDebuggerClient, logs: AppLogEntry[]): void {
  (client as unknown as { appLogBuffer: AppLogEntry[] }).appLogBuffer = logs;
}

function makeLog(index: number): AppLogEntry {
  return {
    timestamp: index,
    appId: 'test-app',
    level: 'debug',
    message: `message-${index}`,
    raw: `raw-${index}`,
  };
}

describe('HosannaDebuggerClient app log helpers', () => {
  it('normalizes non-positive local log limits instead of returning the full buffer', () => {
    const client = new HosannaDebuggerClient(1);
    setBufferedLogs(client, Array.from({ length: 101 }, (_, index) => makeLog(index)));

    const logs = client.getAppLogs({ limit: 0 });

    expect(logs).toHaveLength(100);
    expect(logs[0].message).toBe('message-1');
  });

  it('clears local logs even when proxy clear is unavailable', async () => {
    const client = new HosannaDebuggerClient(1);
    setBufferedLogs(client, [makeLog(1)]);

    await expect(client.clearAllAppLogs()).resolves.toBeUndefined();

    expect(client.getAppLogs()).toHaveLength(0);
  });
});
