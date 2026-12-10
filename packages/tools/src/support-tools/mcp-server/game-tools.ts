import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { HosannaDebuggerClient } from './client.js';
import { RokuDeviceClient } from './roku-device-client.js';
import {
  RemoteDebugCommand,
  type AppInfo,
  type GameAssetBundleDebugState,
  type GameDebugState,
  type GamePerformanceDebugState,
} from './types.js';
import { takePlaywrightWebScreenshot } from './playwright-web-screenshot.js';

const GAME_APP_ID = 'hosanna-game';
const GAME_COMMAND_TIMEOUT_MS = 5000;
const GAME_SCREENSHOT_DIR = process.env.HOSANNA_WEB_SCREENSHOT_DIR || '/tmp';

type ToolResponse = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: true;
};

export interface GameDiagnosisIssue {
  code:
    | 'no_current_game'
    | 'unknown_game'
    | 'asset_bundle_failed'
    | 'asset_bundle_loading'
    | 'low_fps'
    | 'stale_frame_count'
    | 'missing_hosanna2d_snapshot';
  severity: 'info' | 'warning' | 'error';
  message: string;
  details?: unknown;
}

export interface GameStateSummary {
  runtime: 'hosanna-game';
  route: GameDebugState['route'];
  currentGameId?: string;
  currentGameLabel?: string;
  unknownGameId?: string;
  screen: GameDebugState['screen'];
  appConfig?: GameDebugState['appConfig'];
  assetBundles: {
    total: number;
    ready: number;
    loading: number;
    failed: number;
    notLoaded: number;
    failedBundleIds: string[];
    loadingBundleIds: string[];
  };
  performance?: Pick<GamePerformanceDebugState, 'fps' | 'frameCount' | 'lastFrameMs' | 'lastUpdateMs' | 'lastRenderMs' | 'lastPresentMs'>;
  hasHosanna2dSnapshot: boolean;
  focusedNode?: GameDebugState['focusedNode'];
  availableGameCount: number;
  availableGames?: GameDebugState['availableGames'];
  capturedAt: number;
}

export interface GameStateDiff {
  changes: Array<{
    field: string;
    before: unknown;
    after: unknown;
  }>;
  beforeSummary: GameStateSummary;
  afterSummary: GameStateSummary;
}

function response(data: unknown, isError = false): ToolResponse {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    ...(isError ? { isError: true as const } : {}),
  };
}

function compactResponse(lines: string[], data?: unknown): ToolResponse {
  return {
    content: [{
      type: 'text',
      text: data === undefined ? lines.join('\n') : `${lines.join('\n')}\n\n${JSON.stringify(data, null, 2)}`,
    }],
  };
}

function parseWireMessage<T>(wire: unknown): T | undefined {
  if (!wire || typeof wire !== 'object') return undefined;
  const rec = wire as Record<string, unknown>;
  if (rec.command === RemoteDebugCommand.SetError || rec.command === 'SetError') {
    return undefined;
  }
  const message = rec.message;
  if (typeof message === 'string') {
    try {
      return JSON.parse(message) as T;
    } catch {
      return undefined;
    }
  }
  if (message && typeof message === 'object') {
    return message as T;
  }
  if ((rec as Partial<GameDebugState>).runtime === 'hosanna-game') {
    return wire as T;
  }
  return undefined;
}

function parseWireError(wire: unknown): string | undefined {
  if (!wire || typeof wire !== 'object') return undefined;
  const rec = wire as Record<string, unknown>;
  if (rec.command !== RemoteDebugCommand.SetError && rec.command !== 'SetError') return undefined;
  const message = rec.message;
  if (typeof message === 'string') {
    try {
      const parsed = JSON.parse(message) as { error?: string; message?: string };
      return parsed.error ?? parsed.message ?? message;
    } catch {
      return message;
    }
  }
  if (message && typeof message === 'object') {
    const parsed = message as { error?: string; message?: string };
    return parsed.error ?? parsed.message;
  }
  return 'App returned SetError';
}

function assetBundleCounts(bundles: GameAssetBundleDebugState[]) {
  const failed = bundles.filter((b) => b.state === 'failed');
  const loading = bundles.filter((b) => b.state === 'loading');
  return {
    total: bundles.length,
    ready: bundles.filter((b) => b.state === 'ready').length,
    loading: loading.length,
    failed: failed.length,
    notLoaded: bundles.filter((b) => b.state === 'not-loaded').length,
    failedBundleIds: failed.map((b) => b.bundleId),
    loadingBundleIds: loading.map((b) => b.bundleId),
  };
}

export function summarizeGameState(state: GameDebugState, includeAvailableGames = false): GameStateSummary {
  return {
    runtime: state.runtime,
    route: state.route,
    currentGameId: state.currentGameId,
    currentGameLabel: state.currentGameLabel,
    unknownGameId: state.unknownGameId,
    screen: state.screen,
    appConfig: state.appConfig,
    assetBundles: assetBundleCounts(state.assetBundles),
    performance: state.performance,
    hasHosanna2dSnapshot: state.hosanna2d !== undefined && state.hosanna2d !== null,
    focusedNode: state.focusedNode,
    availableGameCount: state.availableGames.length,
    ...(includeAvailableGames ? { availableGames: state.availableGames } : {}),
    capturedAt: state.capturedAt,
  };
}

export function diagnoseGameState(state: GameDebugState): GameDiagnosisIssue[] {
  const issues: GameDiagnosisIssue[] = [];
  if (state.route === 'menu' && !state.currentGameId) {
    issues.push({
      code: 'no_current_game',
      severity: 'info',
      message: 'Game runtime is on the menu; no active game is running.',
    });
  }
  if (state.unknownGameId) {
    issues.push({
      code: 'unknown_game',
      severity: 'error',
      message: `Requested game "${state.unknownGameId}" is not registered.`,
    });
  }
  const failed = state.assetBundles.filter((b) => b.state === 'failed');
  if (failed.length > 0) {
    issues.push({
      code: 'asset_bundle_failed',
      severity: 'error',
      message: `${failed.length} asset bundle(s) failed to load: ${failed.map((b) => b.bundleId).join(', ')}`,
      details: failed,
    });
  }
  const loading = state.assetBundles.filter((b) => b.state === 'loading');
  if (loading.length > 0) {
    issues.push({
      code: 'asset_bundle_loading',
      severity: 'warning',
      message: `${loading.length} asset bundle(s) are still loading: ${loading.map((b) => b.bundleId).join(', ')}`,
      details: loading,
    });
  }
  if (state.performance && state.performance.fps > 0 && state.performance.fps < 55) {
    issues.push({
      code: 'low_fps',
      severity: 'warning',
      message: `Game FPS is ${state.performance.fps}; target is at least 55 FPS on Roku.`,
      details: state.performance,
    });
  }
  if (state.route === 'game' && !state.hosanna2d) {
    issues.push({
      code: 'missing_hosanna2d_snapshot',
      severity: 'warning',
      message: 'Active game did not expose a hosanna2d debug snapshot.',
    });
  }
  return issues;
}

function addChange(changes: GameStateDiff['changes'], field: string, before: unknown, after: unknown): void {
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    changes.push({ field, before, after });
  }
}

function bundleMap(state: GameDebugState): Map<string, GameAssetBundleDebugState> {
  return new Map(state.assetBundles.map((bundle) => [bundle.bundleId, bundle]));
}

export function diffGameStates(before: GameDebugState, after: GameDebugState): GameStateDiff {
  const changes: GameStateDiff['changes'] = [];
  addChange(changes, 'route', before.route, after.route);
  addChange(changes, 'currentGameId', before.currentGameId, after.currentGameId);
  addChange(changes, 'currentGameLabel', before.currentGameLabel, after.currentGameLabel);
  addChange(changes, 'unknownGameId', before.unknownGameId, after.unknownGameId);
  addChange(changes, 'performance.fps', before.performance?.fps, after.performance?.fps);
  addChange(changes, 'performance.frameCount', before.performance?.frameCount, after.performance?.frameCount);
  addChange(changes, 'performance.lastFrameMs', before.performance?.lastFrameMs, after.performance?.lastFrameMs);
  addChange(changes, 'performance.lastUpdateMs', before.performance?.lastUpdateMs, after.performance?.lastUpdateMs);
  addChange(changes, 'performance.lastRenderMs', before.performance?.lastRenderMs, after.performance?.lastRenderMs);
  addChange(changes, 'performance.lastPresentMs', before.performance?.lastPresentMs, after.performance?.lastPresentMs);

  const beforeBundles = bundleMap(before);
  const afterBundles = bundleMap(after);
  const bundleIds = new Set([...beforeBundles.keys(), ...afterBundles.keys()]);
  for (const bundleId of bundleIds) {
    addChange(
      changes,
      `assetBundles.${bundleId}.state`,
      beforeBundles.get(bundleId)?.state,
      afterBundles.get(bundleId)?.state
    );
    addChange(
      changes,
      `assetBundles.${bundleId}.error`,
      beforeBundles.get(bundleId)?.error,
      afterBundles.get(bundleId)?.error
    );
  }

  addChange(changes, 'hosanna2d', Boolean(before.hosanna2d), Boolean(after.hosanna2d));

  return {
    changes,
    beforeSummary: summarizeGameState(before),
    afterSummary: summarizeGameState(after),
  };
}

async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveGameApp(client: HosannaDebuggerClient, appId?: string): Promise<{ appId: string; info?: AppInfo } | { error: ToolResponse }> {
  if (appId) {
    const info = await client.getAppStatus(appId);
    if (!info) {
      return { error: response({ error: `App "${appId}" not found` }, true) };
    }
    if (!info.connected) {
      return { error: response({ error: `App "${appId}" is not connected`, appId }, true) };
    }
    return { appId, info };
  }

  const apps = await client.getConnectedApps();
  const connected = apps.filter((app) => app.connected);
  const gameApp = connected.find((app) => app.appId === GAME_APP_ID)
    ?? connected.find((app) => {
      const name = app.metadata?.name?.toLowerCase();
      return app.appId.toLowerCase().includes('game')
        || name === 'hosanna game'
        || name === GAME_APP_ID
        || Boolean(name?.includes('game'));
    });
  const selected = gameApp ?? connected[0];
  if (!selected) {
    return { error: response({ error: 'No connected apps found. Start hst debugger:start and a web/Roku game runtime.' }, true) };
  }
  return { appId: selected.appId, info: selected };
}

async function fetchGameState(client: HosannaDebuggerClient, appId: string): Promise<{ state: GameDebugState } | { error: ToolResponse }> {
  const wire = await client.executeCommandWithRetry(appId, RemoteDebugCommand.GetGameDebugState, undefined, {
    maxAttempts: 2,
    perAttemptTimeoutMs: GAME_COMMAND_TIMEOUT_MS,
  });
  const wireError = parseWireError(wire);
  if (wireError) {
    return { error: response({ error: wireError, appId, command: RemoteDebugCommand.GetGameDebugState }, true) };
  }
  const state = parseWireMessage<GameDebugState>(wire);
  if (!state || state.runtime !== 'hosanna-game') {
    return { error: response({ error: 'Connected app did not return a hosanna-game debug state', appId, command: RemoteDebugCommand.GetGameDebugState }, true) };
  }
  return { state };
}

async function sendGameKey(client: HosannaDebuggerClient, appId: string, key: string): Promise<void> {
  await client.executeCommand(appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
  await delay(60);
  await client.executeCommand(appId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });
}

function formatStateCompact(appId: string, state: GameDebugState): ToolResponse {
  const summary = summarizeGameState(state, true);
  const lines = [
    `Game app: ${appId}`,
    `Route: ${summary.route}${summary.currentGameId ? ` (${summary.currentGameId})` : ''}`,
    `Screen: ${summary.screen.width}x${summary.screen.height}`,
    `FPS: ${summary.performance?.fps ?? 'n/a'} | frames: ${summary.performance?.frameCount ?? 'n/a'}`,
    `Asset bundles: ${summary.assetBundles.ready}/${summary.assetBundles.total} ready, ${summary.assetBundles.loading} loading, ${summary.assetBundles.failed} failed`,
    `H2D snapshot: ${summary.hasHosanna2dSnapshot ? 'yes' : 'no'}`,
  ];
  if (summary.unknownGameId) {
    lines.push(`Unknown game: ${summary.unknownGameId}`);
  }
  return compactResponse(lines, { summary, issues: diagnoseGameState(state) });
}

function safeScreenshotNamePart(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'game';
}

function defaultGameScreenshotPath(appId: string): string {
  return `${GAME_SCREENSHOT_DIR}/hosanna-game-screenshot-${safeScreenshotNamePart(appId)}-${Date.now()}.png`;
}

export function registerGameTools(
  server: Pick<McpServer, 'tool'>,
  client: HosannaDebuggerClient,
  _deviceClient: RokuDeviceClient
): void {
  void _deviceClient;

  server.tool(
    'game_state',
    'Get standalone hosanna-game runtime state: route, active game, screen, performance, asset bundles, available games, and H2D snapshot.',
    {
      appId: z.string().optional().describe('Target app ID. Defaults to connected hosanna-game when available.'),
      format: z.enum(['compact', 'json']).optional().default('compact'),
      include_raw: z.boolean().optional().default(false).describe('Include the full raw GameDebugState payload.'),
    },
    async ({ appId, format = 'compact', include_raw = false }) => {
      const resolved = await resolveGameApp(client, appId);
      if ('error' in resolved) return resolved.error;
      const result = await fetchGameState(client, resolved.appId);
      if ('error' in result) return result.error;
      const body = {
        appId: resolved.appId,
        appType: resolved.info?.appType,
        state: format === 'json' || include_raw ? result.state : summarizeGameState(result.state, true),
        issues: diagnoseGameState(result.state),
        ...(include_raw ? { raw: result.state } : {}),
      };
      return format === 'json' ? response(body) : formatStateCompact(resolved.appId, result.state);
    }
  );

  server.tool(
    'game_drive',
    'Send game remote-control keys through the game debug bridge, then return before/after game state.',
    {
      keys: z.array(z.string()).min(1).max(20).describe('Keys to send, e.g. ["Right", "Select"].'),
      appId: z.string().optional().describe('Target app ID. Defaults to connected hosanna-game when available.'),
      delay_ms: z.number().optional().default(250).describe('Delay after each key up before the next key/state capture.'),
      format: z.enum(['compact', 'json']).optional().default('json'),
    },
    async ({ keys, appId, delay_ms = 250, format = 'json' }) => {
      const resolved = await resolveGameApp(client, appId);
      if ('error' in resolved) return resolved.error;
      const before = await fetchGameState(client, resolved.appId);
      if ('error' in before) return before.error;
      for (const key of keys) {
        await sendGameKey(client, resolved.appId, key);
        await delay(delay_ms);
      }
      const after = await fetchGameState(client, resolved.appId);
      if ('error' in after) return after.error;
      const body = {
        appId: resolved.appId,
        keys,
        before: format === 'json' ? before.state : summarizeGameState(before.state),
        after: format === 'json' ? after.state : summarizeGameState(after.state),
        diff: diffGameStates(before.state, after.state),
      };
      return response(body);
    }
  );

  server.tool(
    'game_diff_state',
    'Send keys and report meaningful hosanna-game deltas: route/game, performance, bundles, H2D snapshot, and diagnosis changes.',
    {
      keys: z.array(z.string()).min(1).max(20).describe('Keys to send before comparing state.'),
      appId: z.string().optional().describe('Target app ID. Defaults to connected hosanna-game when available.'),
      delay_ms: z.number().optional().default(250).describe('Delay after each key up before the next key/state capture.'),
      format: z.enum(['compact', 'json']).optional().default('compact'),
    },
    async ({ keys, appId, delay_ms = 250, format = 'compact' }) => {
      const resolved = await resolveGameApp(client, appId);
      if ('error' in resolved) return resolved.error;
      const before = await fetchGameState(client, resolved.appId);
      if ('error' in before) return before.error;
      for (const key of keys) {
        await sendGameKey(client, resolved.appId, key);
        await delay(delay_ms);
      }
      const after = await fetchGameState(client, resolved.appId);
      if ('error' in after) return after.error;
      const diff = diffGameStates(before.state, after.state);
      const body = {
        appId: resolved.appId,
        keys,
        ...diff,
        beforeIssues: diagnoseGameState(before.state),
        afterIssues: diagnoseGameState(after.state),
      };
      if (format === 'json') return response(body);
      const lines = [
        `Game app: ${resolved.appId}`,
        `Keys: ${keys.join(', ')}`,
        `Changes: ${diff.changes.length}`,
        ...diff.changes.map((change) => `- ${change.field}: ${JSON.stringify(change.before)} -> ${JSON.stringify(change.after)}`),
      ];
      return compactResponse(lines, body);
    }
  );

  server.tool(
    'game_screenshot',
    'Capture a web game screenshot. Uses in-app CaptureScreenshot when it returns data, otherwise falls back to the existing Playwright/CDP web screenshot path. For Roku games, use configure_roku_device + take_screenshot.',
    {
      appId: z.string().optional().describe('Target app ID. Defaults to connected hosanna-game when available.'),
      outputPath: z.string().optional().describe('Output PNG path for Playwright/CDP fallback when in-app capture returns no data.'),
      cdpUrl: z.string().optional().describe('CDP URL for live browser capture, e.g. http://127.0.0.1:9222.'),
      pageUrlIncludes: z.string().optional().describe('CDP mode: prefer a live tab whose URL contains this string, e.g. "Game.html" or "5171".'),
      url: z.string().optional().describe('Headless fallback URL when no CDP endpoint is configured. This is a cold load, not the already driven tab.'),
      fullPage: z.boolean().optional().default(false).describe('Whether Playwright fallback should capture the full scrollable page. Default false for game canvases.'),
    },
    async ({ appId, outputPath, cdpUrl, pageUrlIncludes, url, fullPage = false }) => {
      const resolved = await resolveGameApp(client, appId);
      if ('error' in resolved) return resolved.error;
      const info = resolved.info ?? await client.getAppStatus(resolved.appId);
      if (info?.appType === 'device') {
        return response({
          appId: resolved.appId,
          appType: 'device',
          message: 'Roku game visual capture uses existing MCP Roku tools. Run configure_roku_device, then take_screenshot.',
        });
      }
      const wire = await client.executeCommandWithRetry(resolved.appId, RemoteDebugCommand.CaptureScreenshot, undefined, {
        maxAttempts: 2,
        perAttemptTimeoutMs: GAME_COMMAND_TIMEOUT_MS,
      });
      const wireError = parseWireError(wire);
      if (wireError) return response({ error: wireError, appId: resolved.appId }, true);
      const data = parseWireMessage<{ data?: string }>(wire);
      if (data?.data) {
        return response({
          appId: resolved.appId,
          appType: info?.appType,
          method: 'in-app',
          data: data.data,
        });
      }
      const screenshotPath = outputPath?.trim() || defaultGameScreenshotPath(resolved.appId);
      try {
        await takePlaywrightWebScreenshot({
          outputPath: screenshotPath,
          cdpUrl,
          pageUrlIncludes,
          url,
          fullPage,
        });
      } catch (error) {
        return response({
          error: `CaptureScreenshot returned no data, and Playwright fallback failed: ${error instanceof Error ? error.message : String(error)}`,
          appId: resolved.appId,
          appType: info?.appType,
          method: 'playwright',
          outputPath: screenshotPath,
        }, true);
      }
      return response({
        appId: resolved.appId,
        appType: info?.appType,
        method: 'playwright',
        outputPath: screenshotPath,
        message: 'CaptureScreenshot returned no data; captured the web game via Playwright/CDP fallback.',
      });
    }
  );

  server.tool(
    'game_diagnose',
    'Diagnose standalone hosanna-game runtime health: active route, asset bundles, FPS, H2D snapshot, and frame advancement after optional keys.',
    {
      appId: z.string().optional().describe('Target app ID. Defaults to connected hosanna-game when available.'),
      keys: z.array(z.string()).optional().describe('Optional keys to send before checking for frame advancement.'),
      delay_ms: z.number().optional().default(250),
    },
    async ({ appId, keys, delay_ms = 250 }) => {
      const resolved = await resolveGameApp(client, appId);
      if ('error' in resolved) return resolved.error;
      const before = await fetchGameState(client, resolved.appId);
      if ('error' in before) return before.error;
      let after = before.state;
      if (keys?.length) {
        for (const key of keys) {
          await sendGameKey(client, resolved.appId, key);
          await delay(delay_ms);
        }
        const afterResult = await fetchGameState(client, resolved.appId);
        if ('error' in afterResult) return afterResult.error;
        after = afterResult.state;
      }
      const issues = diagnoseGameState(after);
      if (keys?.length && before.state.performance?.frameCount === after.performance?.frameCount) {
        issues.push({
          code: 'stale_frame_count',
          severity: 'warning',
          message: 'Frame count did not advance after input; game loop or debug state may be stale.',
          details: {
            beforeFrameCount: before.state.performance?.frameCount,
            afterFrameCount: after.performance?.frameCount,
          },
        });
      }
      return response({
        appId: resolved.appId,
        appType: resolved.info?.appType,
        summary: summarizeGameState(after, true),
        issues,
      }, issues.some((issue) => issue.severity === 'error'));
    }
  );
}
