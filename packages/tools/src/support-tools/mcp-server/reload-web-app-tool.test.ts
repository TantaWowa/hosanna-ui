/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runReloadWebAppTool } from './reload-web-app-tool';
import type { HosannaDebuggerClient } from './client';
import type { AppInfo } from './types';

describe('runReloadWebAppTool', () => {
  let mockClient: {
    getAppStatus: ReturnType<typeof vi.fn>;
    getConnectedApps: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockClient = {
      getAppStatus: vi.fn(),
      getConnectedApps: vi.fn(),
    };
  });

  it('returns error when explicit appId is not found', async () => {
    mockClient.getAppStatus.mockResolvedValue(null);

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, 'missing', vi.fn());

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toEqual({ error: 'App "missing" not found' });
    expect(mockClient.getConnectedApps).not.toHaveBeenCalled();
  });

  it('returns error when explicit app is not connected', async () => {
    mockClient.getAppStatus.mockResolvedValue({
      appId: 'x',
      connected: false,
      appType: 'web',
    } as AppInfo);

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, 'x', vi.fn());

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text).error).toContain('not connected');
  });

  it('returns error when explicit app is not web', async () => {
    mockClient.getAppStatus.mockResolvedValue({
      appId: 'roku',
      connected: true,
      appType: 'device',
    } as AppInfo);

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, 'roku', vi.fn());

    expect(result.isError).toBe(true);
    const body = JSON.parse(result.content[0].text);
    expect(body.error).toContain('web-only');
    expect(body.appType).toBe('device');
  });

  it('returns error when no appId and no connected web app', async () => {
    mockClient.getConnectedApps.mockResolvedValue([
      { appId: 'd', connected: true, appType: 'device' },
    ]);

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, undefined, vi.fn());

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text).error).toContain('No connected web app');
  });

  it('picks first connected web app when appId omitted', async () => {
    mockClient.getConnectedApps.mockResolvedValue([
      { appId: 'd', connected: true, appType: 'device' },
      { appId: 'w1', connected: true, appType: 'web' },
    ]);

    const executeReload = vi.fn().mockResolvedValue({ data: { ok: true } });

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, undefined, executeReload);

    expect(executeReload).toHaveBeenCalledWith('w1');
    expect(result.isError).toBeUndefined();
    const body = JSON.parse(result.content[0].text);
    expect(body.ok).toBe(true);
    expect(body.appId).toBe('w1');
    expect(body.message).toContain('Reload requested');
  });

  it('returns isError when executeReload reports transport error', async () => {
    mockClient.getConnectedApps.mockResolvedValue([
      { appId: 'w1', connected: true, appType: 'web' },
    ]);

    const executeReload = vi.fn().mockResolvedValue({ error: 'timeout' });

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, undefined, executeReload);

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text)).toMatchObject({ error: 'timeout', appId: 'w1' });
  });

  it('returns isError when app responds with error payload (non-web runtime)', async () => {
    mockClient.getConnectedApps.mockResolvedValue([
      { appId: 'w1', connected: true, appType: 'web' },
    ]);

    const executeReload = vi
      .fn()
      .mockResolvedValue({ data: { error: 'ReloadPage is only supported in the web browser' } });

    const result = await runReloadWebAppTool(mockClient as unknown as HosannaDebuggerClient, undefined, executeReload);

    expect(result.isError).toBe(true);
    const body = JSON.parse(result.content[0].text);
    expect(body.error).toContain('only supported');
    expect(body.appId).toBe('w1');
  });

  it('succeeds for explicit web appId and merges execute data', async () => {
    mockClient.getAppStatus.mockResolvedValue({
      appId: 'my-web',
      connected: true,
      appType: 'web',
    } as AppInfo);

    const executeReload = vi.fn().mockResolvedValue({ data: { ok: true } });

    const result = await runReloadWebAppTool(
      mockClient as unknown as HosannaDebuggerClient,
      'my-web',
      executeReload
    );

    expect(executeReload).toHaveBeenCalledWith('my-web');
    const body = JSON.parse(result.content[0].text);
    expect(body.ok).toBe(true);
    expect(body.appId).toBe('my-web');
  });
});
