/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from 'vitest';
import {
  diagnoseGameState,
  diffGameStates,
  registerGameTools,
  summarizeGameState,
} from './game-tools.js';
import { takePlaywrightWebScreenshot } from './playwright-web-screenshot.js';
import { RemoteDebugCommand, type AppInfo, type GameDebugState } from './types.js';

vi.mock('./playwright-web-screenshot.js', () => ({
  takePlaywrightWebScreenshot: vi.fn().mockResolvedValue(undefined),
}));

function state(overrides: Partial<GameDebugState> = {}): GameDebugState {
  return {
    runtime: 'hosanna-game',
    route: 'game',
    currentGameId: 'hosanario',
    currentGameLabel: 'Hosanario',
    screen: { width: 1920, height: 1080 },
    appConfig: { path: 'pkg:/assets/meta/app.config.json', gamePath: 'pkg:/games/hosanario.json' },
    assetBundles: [
      { bundleId: 'core', manifestUrl: '/asset-bundles/core/asset-bundle.json', state: 'ready' },
      { bundleId: 'hosanario', manifestUrl: '/asset-bundles/hosanario/asset-bundle.json', state: 'ready' },
    ],
    performance: {
      fps: 60,
      frameCount: 12,
      lastFrameMs: 16,
      lastUpdateMs: 2,
      lastRenderMs: 10,
      lastPresentMs: 1,
    },
    hosanna2d: { scene: { layers: 3 } },
    availableGames: [
      { id: 'hosanario', label: 'Hosanario', description: 'Platformer' },
      { id: 'hosantris', label: 'Hosantris', description: 'Blocks' },
    ],
    capturedAt: 1000,
    ...overrides,
  };
}

describe('game MCP helpers', () => {
  it('summarizes game state for compact agent output', () => {
    expect(summarizeGameState(state())).toMatchObject({
      runtime: 'hosanna-game',
      route: 'game',
      currentGameId: 'hosanario',
      currentGameLabel: 'Hosanario',
      screen: { width: 1920, height: 1080 },
      assetBundles: { total: 2, ready: 2, loading: 0, failed: 0 },
      performance: { fps: 60, frameCount: 12 },
      hasHosanna2dSnapshot: true,
      availableGameCount: 2,
    });
  });

  it('diagnoses failed bundles, low fps, unknown game, and missing H2D snapshot', () => {
    const issues = diagnoseGameState(state({
      unknownGameId: 'missing-game',
      assetBundles: [
        { bundleId: 'core', manifestUrl: '/core.json', state: 'ready' },
        { bundleId: 'broken', manifestUrl: '/broken.json', state: 'failed', error: '404' },
        { bundleId: 'slow', manifestUrl: '/slow.json', state: 'loading' },
      ],
      performance: { fps: 22, frameCount: 4, lastFrameMs: 44, lastUpdateMs: 8, lastRenderMs: 31, lastPresentMs: 2 },
      hosanna2d: undefined,
    }));

    expect(issues.map((i) => i.code)).toEqual([
      'unknown_game',
      'asset_bundle_failed',
      'asset_bundle_loading',
      'low_fps',
      'missing_hosanna2d_snapshot',
    ]);
  });

  it('diffs route, current game, frame timings, bundles, and H2D changes', () => {
    const before = state({ route: 'menu', currentGameId: undefined, currentGameLabel: undefined, hosanna2d: undefined });
    const after = state({
      performance: { fps: 55, frameCount: 18, lastFrameMs: 18, lastUpdateMs: 3, lastRenderMs: 12, lastPresentMs: 1 },
      assetBundles: [
        { bundleId: 'core', manifestUrl: '/core.json', state: 'ready' },
        { bundleId: 'hosanario', manifestUrl: '/h.json', state: 'failed', error: 'missing' },
      ],
      hosanna2d: { scene: { layers: 4 } },
    });

    expect(diffGameStates(before, after).changes).toEqual(expect.arrayContaining([
      { field: 'route', before: 'menu', after: 'game' },
      { field: 'currentGameId', before: undefined, after: 'hosanario' },
      { field: 'performance.fps', before: 60, after: 55 },
      { field: 'performance.frameCount', before: 12, after: 18 },
      { field: 'assetBundles.hosanario.state', before: 'ready', after: 'failed' },
      { field: 'hosanna2d', before: false, after: true },
    ]));
  });
});

describe('registerGameTools', () => {
  function createServer() {
    const tools = new Map<string, any>();
    return {
      tools,
      server: {
        tool: vi.fn((name: string, _description: string, _schema: unknown, handler: (...args: any[]) => unknown) => {
          tools.set(name, handler);
        }),
      },
    };
  }

  function createClient(apps: AppInfo[], commandResponses: Record<string, unknown>) {
    return {
      getConnectedApps: vi.fn().mockResolvedValue(apps),
      getFirstConnectedApp: vi.fn().mockResolvedValue(apps.find((app) => app.connected) ?? null),
      getAppStatus: vi.fn(async (appId: string) => apps.find((app) => app.appId === appId) ?? null),
      executeCommand: vi.fn(async (_appId: string, command: RemoteDebugCommand, payload?: unknown) => {
        if (command === RemoteDebugCommand.SendKeyEvent) {
          return { command, message: JSON.stringify({ success: true, payload }) };
        }
        return commandResponses[command];
      }),
      executeCommandWithRetry: vi.fn(async (_appId: string, command: RemoteDebugCommand) => commandResponses[command]),
    };
  }

  it('registers expected game tools', () => {
    const { server, tools } = createServer();
    registerGameTools(server as any, createClient([], {}) as any, {} as any);

    expect([...tools.keys()]).toEqual([
      'game_state',
      'game_drive',
      'game_diff_state',
      'game_screenshot',
      'game_diagnose',
    ]);
  });

  it('game_state defaults to connected hosanna-game app and calls GetGameDebugState', async () => {
    const { server, tools } = createServer();
    const client = createClient(
      [
        { appId: 'default-web', appType: 'web', port: 59151, connected: true },
        { appId: 'hosanna-game', appType: 'web', port: 59151, connected: true },
      ],
      {
        [RemoteDebugCommand.GetGameDebugState]: { command: 'GetGameDebugState', message: JSON.stringify(state()) },
      }
    );
    registerGameTools(server as any, client as any, {} as any);

    const result = await tools.get('game_state')({ format: 'json' });

    expect(client.executeCommandWithRetry).toHaveBeenCalledWith(
      'hosanna-game',
      RemoteDebugCommand.GetGameDebugState,
      undefined,
      expect.any(Object)
    );
    expect(JSON.parse(result.content[0].text).state.currentGameId).toBe('hosanario');
  });

  it('game_state recognizes the web game metadata name when app id is default-web', async () => {
    const { server, tools } = createServer();
    const client = createClient(
      [
        { appId: 'example', appType: 'web', port: 59155, connected: true, metadata: { name: 'example' } },
        { appId: 'default-web', appType: 'web', port: 59151, connected: true, metadata: { name: 'Hosanna Game' } },
      ],
      {
        [RemoteDebugCommand.GetGameDebugState]: { command: 'GetGameDebugState', message: JSON.stringify(state()) },
      }
    );
    registerGameTools(server as any, client as any, {} as any);

    await tools.get('game_state')({ format: 'json' });

    expect(client.executeCommandWithRetry).toHaveBeenCalledWith(
      'default-web',
      RemoteDebugCommand.GetGameDebugState,
      undefined,
      expect.any(Object)
    );
  });

  it('game_drive sends key down/up and returns before/after states', async () => {
    const { server, tools } = createServer();
    const before = state({ performance: { ...state().performance!, frameCount: 1 } });
    const after = state({ performance: { ...state().performance!, frameCount: 3 } });
    const client = createClient(
      [{ appId: 'hosanna-game', appType: 'web', port: 59151, connected: true }],
      {
        [RemoteDebugCommand.GetGameDebugState]: { command: 'GetGameDebugState', message: JSON.stringify(before) },
      }
    );
    client.executeCommandWithRetry
      .mockResolvedValueOnce({ command: 'GetGameDebugState', message: JSON.stringify(before) })
      .mockResolvedValueOnce({ command: 'GetGameDebugState', message: JSON.stringify(after) });
    registerGameTools(server as any, client as any, {} as any);

    const result = await tools.get('game_drive')({ keys: ['Right'] });

    expect(client.executeCommand).toHaveBeenCalledWith('hosanna-game', RemoteDebugCommand.SendKeyEvent, { key: 'Right', pressed: true });
    expect(client.executeCommand).toHaveBeenCalledWith('hosanna-game', RemoteDebugCommand.SendKeyEvent, { key: 'Right', pressed: false });
    expect(JSON.parse(result.content[0].text).after.performance.frameCount).toBe(3);
  });

  it('game_screenshot returns in-app data when CaptureScreenshot provides it', async () => {
    const { server, tools } = createServer();
    const client = createClient(
      [{ appId: 'default-web', appType: 'web', port: 59151, connected: true, metadata: { name: 'Hosanna Game' } }],
      {
        [RemoteDebugCommand.CaptureScreenshot]: {
          command: 'CaptureScreenshot',
          message: JSON.stringify({ data: 'data:image/png;base64,abc123' }),
        },
      }
    );
    registerGameTools(server as any, client as any, {} as any);

    const result = await tools.get('game_screenshot')({ appId: 'default-web' });
    const body = JSON.parse(result.content[0].text);

    expect(body).toMatchObject({
      appId: 'default-web',
      appType: 'web',
      method: 'in-app',
      data: 'data:image/png;base64,abc123',
    });
    expect(takePlaywrightWebScreenshot).not.toHaveBeenCalled();
  });

  it('game_screenshot falls back to Playwright output when CaptureScreenshot returns no data', async () => {
    const { server, tools } = createServer();
    const client = createClient(
      [{ appId: 'default-web', appType: 'web', port: 59151, connected: true, metadata: { name: 'Hosanna Game' } }],
      {
        [RemoteDebugCommand.CaptureScreenshot]: {
          command: 'CaptureScreenshot',
          message: JSON.stringify({ data: null }),
        },
      }
    );
    registerGameTools(server as any, client as any, {} as any);

    const result = await tools.get('game_screenshot')({
      appId: 'default-web',
      outputPath: '/tmp/game.png',
      cdpUrl: 'http://127.0.0.1:9222',
      pageUrlIncludes: 'Game.html',
      fullPage: false,
    });
    const body = JSON.parse(result.content[0].text);

    expect(takePlaywrightWebScreenshot).toHaveBeenCalledWith({
      outputPath: '/tmp/game.png',
      cdpUrl: 'http://127.0.0.1:9222',
      pageUrlIncludes: 'Game.html',
      url: undefined,
      fullPage: false,
    });
    expect(body).toMatchObject({
      appId: 'default-web',
      appType: 'web',
      method: 'playwright',
      outputPath: '/tmp/game.png',
    });
  });

  it('game_state returns a clear error when no apps are connected', async () => {
    const { server, tools } = createServer();
    const client = createClient([], {});
    registerGameTools(server as any, client as any, {} as any);

    const result = await tools.get('game_state')({});

    expect(result.isError).toBe(true);
    expect(JSON.parse(result.content[0].text).error).toContain('No connected apps found');
  });
});
