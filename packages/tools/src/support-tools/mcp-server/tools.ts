/**
 * MCP Tool definitions for the Hosanna Debugger.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { HosannaDebuggerClient, type AppLogEntry } from './client.js';
import { RokuLogClient } from './roku-log-client.js';
import { RokuDeviceClient } from './roku-device-client.js';
// SessionManager and NavigationContext imports removed - session learning tools deprecated
import { RemoteDebugCommand } from './types.js';
import { enrichGetCollectionViewMcpResult } from './enrich-get-collection-view.js';
import { sliceCollectionViewPayload } from './get-collection-view-slice.js';
import { getHeavyCommandTimeoutMs } from './mcp-runtime-config.js';
import { loadRaspCapture } from './rasp-input-capture.js';
// Grid navigation imports removed - navigate_to_target tool deprecated
import { findNodesInGraph } from './focus-graph-planner.js';
import type {
  AppInfo,
  FocusGraphNode,
  FocusGraphResponse,
  FocusResolutionTrace,
  FocusContext,
  FocusResolutionTraceResponse,
  ProgrammaticFocusOrigin,
  HandlerTrace,
  AnimationFrame,
  AnimationCapture,
} from './types.js';
import { takePlaywrightWebScreenshot } from './playwright-web-screenshot.js';
import { buildUniqueWebScreenshotFilename, type WebScreenshotNameHints } from './web-screenshot-filename.js';
import { runReloadWebAppTool } from './reload-web-app-tool.js';
import { registerGameTools } from './game-tools.js';
import { tokenTracker } from './token-tracker.js';
import { rokuBuild, rokuDeploy } from './roku-deploy-tool.js';
import { cvRecordingManager, type CVRecordingSession } from './cv-recording-manager.js';
import { cvDiagnosticEngine } from './cv-diagnostic-engine.js';
import type { CVRecordingBatch, CVBatchNotification, CVDiagnosticResult, CVRecordingStoppedNotification } from './types.js';
import { registerVideoCaptureTools } from '../../capture/mcp-tools.js';
import {
  buildLongPressTouchSequence,
  buildMovingTouchSequence,
  buildTapTouchSequence,
} from '../../touch/touch-sequence.js';

function normalizeToolLimit(limit: number | undefined, defaultLimit: number): number {
  return typeof limit === 'number' && Number.isFinite(limit) && limit > 0
    ? Math.floor(limit)
    : defaultLimit;
}

/**
 * Per-command timeout for get_state (was client default 30s × 3 sequential = ~90s+ before optional GetHsViews).
 * 12s keeps worst-case wall clock under ~40s for the default three commands; use include_collection_view:false for ~24s max.
 */
const GET_STATE_COMMAND_TIMEOUT_MS = 3000;

interface ScrollJankTelemetryEvent {
  timestamp: number;
  time: string;
  appId?: string;
  level: string;
  event: string;
  details: string;
  fields: Record<string, unknown>;
  message: string;
}

function parseScrollJankValue(value: string): string | number | boolean {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  if (value !== '' && /^-?\d+(\.\d+)?$/.test(value)) {
    return Number(value);
  }
  return value;
}

function parseScrollJankDetails(details: string): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  for (const token of details.split(/\s+/)) {
    const separatorIndex = token.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    fields[token.slice(0, separatorIndex)] = parseScrollJankValue(token.slice(separatorIndex + 1));
  }
  return fields;
}

function parseScrollJankLog(log: AppLogEntry): ScrollJankTelemetryEvent | undefined {
  const rawData = log.data ?? {};
  const nestedData = rawData.data && typeof rawData.data === 'object' && !Array.isArray(rawData.data)
    ? rawData.data as Record<string, unknown>
    : undefined;
  const data = nestedData?.source === 'scroll-jank' ? nestedData : rawData;
  const source = data.source;
  const dataEvent = typeof data.event === 'string' ? data.event : undefined;
  const dataDetails = typeof data.details === 'string' ? data.details : undefined;
  const dataFields = data.fields && typeof data.fields === 'object' && !Array.isArray(data.fields)
    ? data.fields as Record<string, unknown>
    : undefined;

  if (source === 'scroll-jank' && dataEvent) {
    const details = dataDetails ?? '';
    return {
      timestamp: log.timestamp,
      time: new Date(log.timestamp).toISOString(),
      appId: log.appId,
      level: log.level,
      event: dataEvent,
      details,
      fields: dataFields ?? parseScrollJankDetails(details),
      message: log.message,
    };
  }

  const marker = '[SCROLL-JANK] ';
  const markerIndex = log.message.indexOf(marker);
  if (markerIndex < 0) {
    return undefined;
  }
  const line = log.message.slice(markerIndex + marker.length);
  const firstSpace = line.indexOf(' ');
  const event = firstSpace >= 0 ? line.slice(0, firstSpace) : line;
  if (!/^[a-z0-9-]+$/i.test(event)) {
    return undefined;
  }
  const details = firstSpace >= 0 ? line.slice(firstSpace + 1) : '';
  return {
    timestamp: log.timestamp,
    time: new Date(log.timestamp).toISOString(),
    appId: log.appId,
    level: log.level,
    event,
    details,
    fields: parseScrollJankDetails(details),
    message: log.message,
  };
}

function summarizeScrollJankEvents(events: ScrollJankTelemetryEvent[]) {
  const byEvent: Record<string, number> = {};
  const durationsByEvent: Record<string, number[]> = {};
  const rowCounts: Record<string, number> = {};
  const durationsByRow: Record<string, number[]> = {};

  for (const event of events) {
    byEvent[event.event] = (byEvent[event.event] ?? 0) + 1;
    const duration = event.fields.durationMs;
    if (typeof duration === 'number') {
      (durationsByEvent[event.event] ??= []).push(duration);
    }
    const rowIndex = event.fields.rowIndex;
    if (typeof rowIndex === 'number') {
      const key = String(rowIndex);
      rowCounts[key] = (rowCounts[key] ?? 0) + 1;
      if (typeof duration === 'number') {
        (durationsByRow[key] ??= []).push(duration);
      }
    }
  }

  const summarizeDurations = (durations: number[]) => {
    const sorted = [...durations].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, value) => acc + value, 0);
    const percentile = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? 0;
    return {
      count: sorted.length,
      min: sorted[0] ?? 0,
      p50: percentile(0.5),
      p95: percentile(0.95),
      max: sorted[sorted.length - 1] ?? 0,
      avg: sorted.length ? Number((sum / sorted.length).toFixed(2)) : 0,
    };
  };

  const durationSummary = Object.fromEntries(
    Object.entries(durationsByEvent).map(([event, durations]) => [event, summarizeDurations(durations)])
  );
  const rowDurationSummary = Object.fromEntries(
    Object.entries(durationsByRow).map(([row, durations]) => [row, summarizeDurations(durations)])
  );

  const slowest = events
    .filter((event) => typeof event.fields.durationMs === 'number')
    .sort((a, b) => (Number(b.fields.durationMs) || 0) - (Number(a.fields.durationMs) || 0))
    .slice(0, 20);

  return {
    total: events.length,
    firstTimestamp: events[0]?.time,
    lastTimestamp: events[events.length - 1]?.time,
    byEvent,
    durationSummary,
    rowCounts,
    rowDurationSummary,
    slowest,
  };
}

function markdownTable(headers: string[], rows: Array<Array<unknown>>): string {
  if (rows.length === 0) {
    return '_No rows._';
  }
  const escapeCell = (value: unknown): string =>
    String(value ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return [
    `| ${headers.map(escapeCell).join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(escapeCell).join(' | ')} |`),
  ].join('\n');
}

function formatScrollJankMs(value: unknown): string {
  return typeof value === 'number' ? `${value}ms` : '';
}

function classifyScrollJankDuration(durationMs: unknown): 'OK' | 'WARN' | 'BAD' | 'SEVERE' | '' {
  if (typeof durationMs !== 'number') {
    return '';
  }
  if (durationMs >= 100) {
    return 'SEVERE';
  }
  if (durationMs >= 33) {
    return 'BAD';
  }
  if (durationMs >= 16) {
    return 'WARN';
  }
  return 'OK';
}

function getScrollJankRowKey(fields: Record<string, unknown>): string | undefined {
  const rowIndex = fields.rowIndex;
  return typeof rowIndex === 'number' ? String(rowIndex) : undefined;
}

function getScrollJankRowLabel(fields: Record<string, unknown>): string {
  for (const key of ['rowLabel', 'rowTitle', 'rowId']) {
    const value = fields[key];
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  return '';
}

function renderScrollJankTopSuspects(summary: ReturnType<typeof summarizeScrollJankEvents>, events: ScrollJankTelemetryEvent[]): string[] {
  const suspects: string[] = [];
  const slowest = summary.slowest[0];
  if (slowest) {
    suspects.push(`${classifyScrollJankDuration(slowest.fields.durationMs)}: worst event is ${slowest.event} at ${formatScrollJankMs(slowest.fields.durationMs)}${typeof slowest.fields.targetRow === 'number' ? ` targeting row ${slowest.fields.targetRow}` : ''}.`);
  }

  const calcEvents = events.filter((entry) => entry.event === 'calculate-visible-cells-end');
  const slowCalc = calcEvents
    .filter((entry) => typeof entry.fields.durationMs === 'number')
    .sort((a, b) => Number(b.fields.durationMs) - Number(a.fields.durationMs))[0];
  if (slowCalc) {
    const row = getScrollJankRowKey(slowCalc.fields);
    const label = getScrollJankRowLabel(slowCalc.fields);
    suspects.push(`${classifyScrollJankDuration(slowCalc.fields.durationMs)}: slowest visible-cell calculation took ${formatScrollJankMs(slowCalc.fields.durationMs)} on row ${row ?? '?'}${label ? ` (${label})` : ''}; new=${String(slowCalc.fields.new ?? '')}, reused=${String(slowCalc.fields.reused ?? '')}, rendered=${String(slowCalc.fields.rendered ?? '')}.`);
  }

  const coldRows = calcEvents
    .filter((entry) => typeof entry.fields.new === 'number' && Number(entry.fields.new) > 0 && Number(entry.fields.reused ?? 0) === 0)
    .sort((a, b) => Number(b.fields.durationMs ?? 0) - Number(a.fields.durationMs ?? 0))
    .slice(0, 3);
  for (const entry of coldRows) {
    const row = getScrollJankRowKey(entry.fields);
    const label = getScrollJankRowLabel(entry.fields);
    suspects.push(`${classifyScrollJankDuration(entry.fields.durationMs)}: cold row work on row ${row ?? '?'}${label ? ` (${label})` : ''}; created ${String(entry.fields.new)} cells, reused ${String(entry.fields.reused ?? 0)}, duration ${formatScrollJankMs(entry.fields.durationMs)}.`);
  }

  const fragmentMax = summary.durationSummary['fragment-add-end']?.max ?? summary.durationSummary['fragment-create-end']?.max;
  if (typeof fragmentMax === 'number') {
    suspects.push(`${classifyScrollJankDuration(fragmentMax)}: fragment add/create max is ${formatScrollJankMs(fragmentMax)}.`);
  } else {
    suspects.push('OK: no fragment add/create duration hotspot was captured in this window.');
  }

  return suspects;
}

function renderScrollJankTelemetryReport(
  summary: ReturnType<typeof summarizeScrollJankEvents>,
  events: ScrollJankTelemetryEvent[],
  options: { appId?: string; event?: string; limit: number; format: 'table' | 'markdown'; sequence?: string[] }
): string {
  const durationRows = Object.entries(summary.durationSummary)
    .sort(([, a], [, b]) => b.max - a.max)
    .slice(0, 15)
    .map(([name, stats]) => [
      classifyScrollJankDuration(stats.max),
      name,
      stats.count,
      formatScrollJankMs(stats.p50),
      formatScrollJankMs(stats.p95),
      formatScrollJankMs(stats.max),
      formatScrollJankMs(stats.avg),
    ]);

  const eventRows = Object.entries(summary.byEvent)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 20)
    .map(([name, count]) => [name, count]);

  const rowRows = Object.entries(summary.rowDurationSummary)
    .sort(([, a], [, b]) => b.max - a.max)
    .slice(0, 15)
    .map(([row, stats]) => [
      classifyScrollJankDuration(stats.max),
      row,
      summary.rowCounts[row] ?? 0,
      stats.count,
      formatScrollJankMs(stats.p50),
      formatScrollJankMs(stats.p95),
      formatScrollJankMs(stats.max),
      formatScrollJankMs(stats.avg),
    ]);

  const slowestRows = summary.slowest.slice(0, 20).map((entry) => [
    classifyScrollJankDuration(entry.fields.durationMs),
    new Date(entry.timestamp).toISOString().slice(11, 23),
    entry.event,
    formatScrollJankMs(entry.fields.durationMs),
    entry.fields.rowIndex,
    getScrollJankRowLabel(entry.fields),
    entry.fields.cellIndex,
    entry.fields.targetRow,
    entry.fields.new,
    entry.fields.reused,
    entry.fields.rendered,
    entry.fields.virtualY,
    entry.fields.targetY,
  ]);

  const rowWorkRows = events
    .filter((entry) => entry.event === 'calculate-visible-cells-end')
    .sort((a, b) => Number(b.fields.durationMs ?? 0) - Number(a.fields.durationMs ?? 0))
    .slice(0, 20)
    .map((entry) => [
      classifyScrollJankDuration(entry.fields.durationMs),
      entry.fields.rowIndex,
      getScrollJankRowLabel(entry.fields),
      formatScrollJankMs(entry.fields.durationMs),
      entry.fields.existingCells,
      entry.fields.configured,
      entry.fields.new,
      entry.fields.reused,
      entry.fields.removed,
      entry.fields.rendered,
      Number(entry.fields.new ?? 0) > 0 && Number(entry.fields.reused ?? 0) === 0 ? 'cold row' : '',
    ]);

  const clearVerdict =
    summary.slowest.length === 0
      ? 'No duration-bearing scroll-jank events were captured.'
      : `Worst event: ${summary.slowest[0].event} at ${formatScrollJankMs(summary.slowest[0].fields.durationMs)} (${classifyScrollJankDuration(summary.slowest[0].fields.durationMs)}).`;
  const suspects = renderScrollJankTopSuspects(summary, events);
  const sequenceLines = options.sequence?.length
    ? ['## Sequence', markdownTable(['step'], options.sequence.map((step) => [step])), '']
    : [];

  const title = options.format === 'table' ? 'Scroll-Jank Telemetry Report' : '# Scroll-Jank Telemetry Report';
  return [
    title,
    '',
    `App: ${options.appId ?? 'all apps'}`,
    `Filter: ${options.event ?? 'all events'}`,
    `Returned events: ${events.length} / requested limit ${options.limit}`,
    `Window: ${summary.firstTimestamp ? `${summary.firstTimestamp} -> ${summary.lastTimestamp}` : 'empty'}`,
    `Verdict hint: ${clearVerdict}`,
    '',
    '## Severity Legend',
    markdownTable(['severity', 'duration', 'meaning'], [
      ['OK', '< 16ms', 'fits inside one 60fps frame'],
      ['WARN', '16-32ms', 'misses one frame or is close to doing so'],
      ['BAD', '33-99ms', 'visible jank; two or more frames at 60fps'],
      ['SEVERE', '>= 100ms', 'major hitch likely visible to users'],
    ]),
    '',
    ...sequenceLines,
    '## Top Suspects',
    suspects.length ? suspects.map((suspect) => `- ${suspect}`).join('\n') : '_No suspects._',
    '',
    '## Duration Hotspots',
    markdownTable(['severity', 'event', 'count', 'p50', 'p95', 'max', 'avg'], durationRows),
    '',
    '## Slowest Events',
    markdownTable(['severity', 'time', 'event', 'duration', 'row', 'rowLabel', 'cell', 'targetRow', 'new', 'reused', 'rendered', 'virtualY', 'targetY'], slowestRows),
    '',
    '## Visible Cell Work',
    markdownTable(['severity', 'row', 'rowLabel', 'duration', 'existingCells', 'configured', 'new', 'reused', 'removed', 'rendered', 'note'], rowWorkRows),
    '',
    '## Row Hotspots',
    markdownTable(['severity', 'row', 'events', 'timedEvents', 'p50', 'p95', 'max', 'avg'], rowRows),
    '',
    '## Event Counts',
    markdownTable(['event', 'count'], eventRows),
    '',
    'Use `format: "json"` when you need the raw event payloads for scripts or deeper diffing.',
  ].join('\n');
}

/**
 * Build a tool response and track token usage.
 */
function tracked(toolName: string, text: string, isError = false) {
  tokenTracker.record(toolName, text);
  return {
    content: [{ type: 'text' as const, text }],
    ...(isError ? { isError: true } : {}),
  };
}

/**
 * Compute a focus-centered row window for `get_collection_view` output.
 *
 * Uses the ARRAY POSITION of the focused row (not its data-source index) as the center,
 * so windowing stays correct when the payload is truncated and `row.index` doesn't match
 * the offset inside `rows[]`.
 *
 * Extracted to prevent drift between the JSON, table, and markdown render branches.
 */
function computeCvRowWindow(
  rows: Array<Record<string, unknown>>,
  focusedRowIndex: number,
  verbosity: 'compact' | 'normal' | 'full'
): { startIdx: number; endIdx: number; rowsAbove: number; rowsBelow: number } {
  const focusedPos = rows.findIndex((r) => r.index === focusedRowIndex);
  const windowCenter = focusedPos >= 0 ? focusedPos : 0;
  const windowSize = verbosity === 'compact' ? 5 : verbosity === 'normal' ? 15 : rows.length;
  const startIdx = Math.max(0, windowCenter - windowSize);
  const endIdx = Math.min(rows.length, windowCenter + windowSize + 1);
  return {
    startIdx,
    endIdx,
    rowsAbove: startIdx,
    rowsBelow: rows.length - endIdx,
  };
}

/**
 * Register all Hosanna debugger tools with the MCP server.
 */
export function registerTools(
  server: McpServer,
  client: HosannaDebuggerClient,
  logClient: RokuLogClient,
  deviceClient: RokuDeviceClient,
  projectPath?: string
): void {
  registerGameTools(server, client, deviceClient);
  registerVideoCaptureTools(server, { cwd: projectPath ?? process.cwd() });

  // ============================================================================
  // Connection Tools
  // ============================================================================

  server.tool(
    'health',
    `Quick health check to verify the debugger is working. Returns status and connected apps.

Each entry includes appType (web | device) from the debug proxy — same notion as RemoteDebugClient / platform (web vs Roku).

Use this FIRST when starting a debug session to verify connectivity.`,
    {},
    async () => {
      try {
        const apps = await client.getConnectedApps();
        const connected = apps.filter((a: { connected?: boolean }) => a.connected) as AppInfo[];

        const primaryRuntime =
          connected.length === 0
            ? 'none'
            : connected.length === 1
              ? connected[0].appType
              : 'multiple';

        const status = {
          status: connected.length > 0 ? 'ok' : 'no_apps',
          connected_apps: connected.map((a) => a.appId),
          connected_apps_detail: connected.map((a) => ({
            appId: a.appId,
            appType: a.appType,
            port: a.port,
            metadata: a.metadata,
          })),
          primary_runtime: primaryRuntime,
          total_apps: apps.length,
          proxy_url: `http://localhost:${client.getManagementPort()}`,
          // Connection diagnostics
          ws_connected: client.isWebSocketConnected(),
          pending_requests: client.getPendingRequestCount(),
        };

        return {
          content: [{ type: 'text', text: JSON.stringify(status, null, 2) }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              status: 'error',
              error: String(e),
              hint: 'Is the debug proxy running? Start it with: hst debugger:start',
            }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_token_stats',
    `Get token usage statistics for the current MCP session.

Shows total tokens consumed, per-tool breakdown, top offenders, and recent calls.
Use to monitor token budget during long debugging sessions. Zero-cost tool (~200 tokens).

Call with reset: true to clear stats and start fresh.`,
    {
      reset: z.boolean().optional().describe('Reset stats after returning (default: false)'),
    },
    async ({ reset }) => {
      const stats = tokenTracker.getStats();
      const text = JSON.stringify(stats, null, 2);
      // Track this call BEFORE optional reset so the returned stats are consistent
      // with what's in the tracker afterwards (empty if reset, otherwise updated).
      const response = tracked('get_token_stats', text);
      if (reset) tokenTracker.reset();
      return response;
    }
  );

  server.tool(
    'reset_connection',
    `Emergency reset - use when MCP commands hang or connection seems stuck.

Drops all pending requests, resets WebSocket connection, and returns status.
Use this when:
- Commands are timing out
- Agent seems stuck waiting for response
- After recovering from app crash/disconnect

After reset, use health() to verify connection is restored.`,
    {},
    async () => {
      const pendingBefore = client.getPendingRequestCount();
      const wasConnected = client.isWebSocketConnected();
      const { droppedRequests } = client.forceReset('Manual reset via reset_connection tool');

      // Small delay for connection cleanup
      await new Promise(r => setTimeout(r, 500));

      // Check if we can reconnect
      let reconnected = false;
      try {
        const apps = await client.getConnectedApps();
        reconnected = apps.length > 0;
      } catch {
        reconnected = false;
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            status: 'reset_complete',
            was_connected: wasConnected,
            pending_requests_before: pendingBefore,
            dropped_requests: droppedRequests,
            reconnected,
            hint: reconnected ? 'Connection restored. Use health() to verify.' : 'No apps connected. Check if app is running.',
          }, null, 2),
        }],
      };
    }
  );

  server.tool(
    'reload_web_app',
    `Web-only: instruct the connected Hosanna web app to reload the page (\`location.reload\`).

Requires a **connected web** app (Vite dev / browser with remote debugging). Roku/device runtimes are not supported — use channel relaunch on device instead.

Optional \`appId\` must refer to a web app; if omitted, the first connected web app is used.`,
    {
      appId: z
        .string()
        .optional()
        .describe('Target web app id (e.g. from health / get_connected_apps). Defaults to first connected web app.'),
    },
    async ({ appId }) => {
      return runReloadWebAppTool(client, appId, async (targetAppId) =>
        executeWithRetryAndParse<{ ok?: boolean; error?: string }>(targetAppId, RemoteDebugCommand.ReloadPage)
      );
    }
  );

  server.tool(
    'get_connected_apps',
    'List all Hosanna apps connected to the debug proxy server',
    {},
    async () => {
      const apps = await client.getConnectedApps();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(apps, null, 2),
          },
        ],
      };
    }
  );

  server.tool(
    'get_app_status',
    'Get status of a specific Hosanna app by ID',
    {
      appId: z.string().describe('App ID to check (e.g., "default-web", "default-device")'),
    },
    async ({ appId }) => {
      const app = await client.getAppStatus(appId);
      if (!app) {
        return {
          content: [{ type: 'text', text: `App "${appId}" not found` }],
          isError: true,
        };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(app, null, 2) }],
      };
    }
  );

  /**
   * Parse the message field from executeCommand response.
   * executeCommand may return { command, message: "<JSON string>", id, appId } from the wire,
   * or resolve the inner payload only — already-unwrapped { data, errorsData } (see client.ts).
   * This helper handles both shapes.
   */
  function parseResponseMessage<T = Record<string, unknown>>(response: unknown): T | null {
    if (!response || typeof response !== 'object') return null;
    const rec = response as Record<string, unknown>;
    const message = rec.message;
    if (typeof message === 'string') {
      try {
        return JSON.parse(message) as T;
      } catch {
        return null;
      }
    }
    // If message is already an object, return it
    if (message && typeof message === 'object') {
      return message as T;
    }
    // Direct payload from client (no `message` wrapper)
    if (Object.prototype.hasOwnProperty.call(rec, 'data') || Object.prototype.hasOwnProperty.call(rec, 'errorsData')) {
      return response as T;
    }
    return null;
  }

  /**
   * Check whether a parsed response is an error response from the app
   * (the app sent SetError instead of the expected command).
   */
  function isAppErrorResponse(response: unknown): { isError: true; message: string } | false {
    if (!response || typeof response !== 'object') return false;
    const rec = response as Record<string, unknown>;
    if (rec.command === 'SetError' || rec.command === RemoteDebugCommand.SetError) {
      const data = parseResponseMessage<{ error?: string }>(response);
      return { isError: true, message: data?.error ?? 'Unknown app error' };
    }
    return false;
  }

  /**
   * Resolve target appId — returns the explicit appId or the first connected app's id.
   * Returns null with an MCP error response when no app is found.
   */
  async function resolveAppId(appId?: string): Promise<{ appId: string } | { error: { content: { type: 'text'; text: string }[]; isError: true } }> {
    const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
    if (!targetAppId) {
      return {
        error: {
          content: [{ type: 'text' as const, text: JSON.stringify({ error: 'No connected apps found. Is the app running and connected to the debug proxy?' }) }],
          isError: true,
        },
      };
    }
    return { appId: targetAppId };
  }

  /**
   * Execute a debug command with retry, parse the response, and check for app errors.
   * This is the standard robust wrapper for MCP tool handlers.
   */
  async function executeWithRetryAndParse<T = Record<string, unknown>>(
    appId: string,
    command: RemoteDebugCommand,
    payload?: object,
    opts?: { perAttemptTimeoutMs?: number; maxAttempts?: number }
  ): Promise<{ data: T } | { error: string }> {
    const response = await client.executeCommandWithRetry(appId, command, payload, {
      maxAttempts: opts?.maxAttempts ?? 3,
      perAttemptTimeoutMs: opts?.perAttemptTimeoutMs ?? 10000,
    });

    const appErr = isAppErrorResponse(response);
    if (appErr) {
      return { error: appErr.message };
    }

    const data = parseResponseMessage<T>(response);
    if (!data) {
      return { error: `Empty or unparseable response from ${command}` };
    }
    return { data };
  }

  /**
   * Resolve save path for take_web_screenshot: explicit outputPath wins; otherwise optional unique name
   * with timestamp + GetDebugContext screen + GetFocusedView (when a web app is connected).
   */
  async function resolveWebScreenshotOutputPath(options: {
    outputPath?: string;
    outputDirectory?: string;
    useUniqueFilename?: boolean;
    includeContextInFilename?: boolean;
    explicitAppId?: string;
  }): Promise<string> {
    const {
      outputPath,
      outputDirectory,
      useUniqueFilename = true,
      includeContextInFilename = true,
      explicitAppId,
    } = options;

    if (outputPath) {
      return outputPath;
    }

    if (!useUniqueFilename) {
      return '/tmp/hosanna-web-screenshot.png';
    }

    const dir = outputDirectory ?? (process.env.HOSANNA_WEB_SCREENSHOT_DIR?.trim() || '/tmp');
    let hints: WebScreenshotNameHints = {};

    if (includeContextInFilename) {
      const resolved = await resolveAppId(explicitAppId);
      if ('appId' in resolved) {
        const aid = resolved.appId;
        const [focusRes, ctxRes] = await Promise.all([
          client.executeCommand(aid, RemoteDebugCommand.GetFocusedView).catch(() => null),
          client.executeCommand(aid, RemoteDebugCommand.GetDebugContext).catch(() => null),
        ]);
        const focus = parseResponseMessage<{ id?: string; name?: string }>(focusRes);
        const ctx = parseResponseMessage<{
          data?: {
            navigation?: {
              activeTabNavCurrentScreenId?: string;
            };
          };
        }>(ctxRes);
        hints = {
          screenId: ctx?.data?.navigation?.activeTabNavCurrentScreenId,
          viewId: focus?.id,
          viewName: focus?.name,
        };
      }
    }

    const base = buildUniqueWebScreenshotFilename(hints);
    return path.join(dir, base);
  }

  /**
   * Fetch focus graph from the app (GetFocusGraph command).
   */
  async function fetchFocusGraph(appId: string): Promise<FocusGraphResponse | null> {
    try {
      const response = await client.executeCommand(appId, RemoteDebugCommand.GetFocusGraph);
      const g = parseResponseMessage<FocusGraphResponse>(response);
      if (!g) {
        return null;
      }
      const rawNodes = Array.isArray(g.nodes) ? g.nodes : [];
      const nodes: FocusGraphNode[] = rawNodes.map((n) => ({
        ...n,
        focusableChildHids: Array.isArray(n.focusableChildHids) ? n.focusableChildHids : [],
      }));
      return { ...g, nodes };
    } catch {
      return null;
    }
  }

  // ============================================================================
  // HIGH-LEVEL TOOLS (Preferred - use these first!)
  // These composite tools handle common workflows and reduce round-trips.
  // ============================================================================

  server.tool(
    'touch',
    `Perform a touch gesture in canonical Hosanna scene coordinates.

Supported gestures:
- tap: touch a location
- long_press: hold a location (650ms by default)
- swipe: move from one point to another, using duration_ms or speed_px_per_second
- scroll: same physical gesture as swipe, with repeat available for repetitive scrolling

The complete timed gesture is sent in one debugger command, so network latency does not distort velocity or long-press timing. Touch is intended for the browser emulator; Roku devices use remote-key tools.`,
    {
      gesture: z.enum(['tap', 'long_press', 'swipe', 'scroll']).describe('Gesture to perform'),
      x: z.number().optional().describe('Scene x coordinate for tap or long_press'),
      y: z.number().optional().describe('Scene y coordinate for tap or long_press'),
      from_x: z.number().optional().describe('Starting scene x coordinate for swipe or scroll'),
      from_y: z.number().optional().describe('Starting scene y coordinate for swipe or scroll'),
      to_x: z.number().optional().describe('Ending scene x coordinate for swipe or scroll'),
      to_y: z.number().optional().describe('Ending scene y coordinate for swipe or scroll'),
      hold_ms: z.number().optional().describe('Tap/long-press hold duration in milliseconds'),
      duration_ms: z.number().optional().describe('Swipe/scroll duration in milliseconds'),
      speed_px_per_second: z.number().optional().describe('Swipe/scroll speed; derives duration from point-to-point distance'),
      repeat: z.number().int().min(1).max(50).optional().describe('Number of times to perform the gesture (default: 1)'),
      interval_ms: z.number().min(0).max(10000).optional().describe('Pause between repeated gestures (default: 100ms)'),
      pointer_id: z.number().int().min(0).optional().describe('Pointer id (default: 0)'),
      pointer_type: z.string().optional().describe('Pointer type (default: touch)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({
      gesture,
      x,
      y,
      from_x,
      from_y,
      to_x,
      to_y,
      hold_ms,
      duration_ms,
      speed_px_per_second,
      repeat = 1,
      interval_ms = 100,
      pointer_id,
      pointer_type,
      appId,
    }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;

      try {
        const pointerOptions = { pointerId: pointer_id, pointerType: pointer_type };
        const sequence = gesture === 'tap' || gesture === 'long_press'
          ? (() => {
            if (x === undefined || y === undefined) {
              throw new Error(`${gesture} requires x and y`);
            }
            return gesture === 'tap'
              ? buildTapTouchSequence({ x, y }, { ...pointerOptions, holdMs: hold_ms })
              : buildLongPressTouchSequence({ x, y }, { ...pointerOptions, holdMs: hold_ms });
          })()
          : (() => {
            if (from_x === undefined || from_y === undefined || to_x === undefined || to_y === undefined) {
              throw new Error(`${gesture} requires from_x, from_y, to_x, and to_y`);
            }
            return buildMovingTouchSequence(
              { x: from_x, y: from_y },
              { x: to_x, y: to_y },
              {
                ...pointerOptions,
                durationMs: duration_ms,
                speedPxPerSecond: speed_px_per_second,
              },
            );
          })();

        const responses: unknown[] = [];
        const sequenceDurationMs = sequence.events[sequence.events.length - 1].atMs;
        for (let index = 0; index < repeat; index++) {
          const response = await client.executeCommand(
            resolved.appId,
            RemoteDebugCommand.SendTouchSequence,
            sequence,
            sequenceDurationMs + 5_000,
          );
          const appError = isAppErrorResponse(response);
          if (appError) throw new Error(appError.message);
          const data = parseResponseMessage<Record<string, unknown>>(response);
          if (!data || data.success !== true) {
            const responseRecord = response && typeof response === 'object'
              ? response as Record<string, unknown>
              : undefined;
            const detail = typeof data?.error === 'string'
              ? data.error
              : data
                ? 'Touch sequence did not return a positive acknowledgement'
              : typeof response === 'string'
                ? response
                : typeof responseRecord?.message === 'string'
                  ? responseRecord.message
                  : typeof responseRecord?.command === 'string'
                    ? responseRecord.command
                    : 'Touch sequence did not return a positive acknowledgement';
            throw new Error(detail);
          }
          responses.push(data ?? response);
          if (index < repeat - 1 && interval_ms > 0) {
            await new Promise(resolve => setTimeout(resolve, interval_ms));
          }
        }

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: true,
              gesture,
              repetitions: repeat,
              duration_ms: sequenceDurationMs,
              events_per_gesture: sequence.events.length,
              coordinate_space: 'scene',
              responses,
            }, null, 2),
          }],
        };
      } catch (error) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: false, error: String(error) }) }],
          isError: true,
        };
      }
    },
  );

  server.tool(
    'get_state',
    `Get complete app state in ONE call. Returns focus, navigation context, CollectionView indices, and errors.

USE THIS FIRST before any navigation to understand where you are.
Replaces separate calls to: get_focused_view, get_debug_context, get_collection_view.

Each remote step uses a ~12s timeout (not 30s) so the composite does not sit for 90s–2min when the bridge is slow.

With include_collection_view: false, skips GetCollectionView (focus + nav context only; fastest).
With include_errors: true, also checks view hierarchy for render errors.
With include_logs: true, includes recent log entries (requires Roku telnet connection).`,
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
      include_collection_view: z.boolean().optional().describe('Include GetCollectionView (default: true). Set false for focus + context only; much faster.'),
      include_errors: z.boolean().optional().describe('Include view hierarchy errors (default: false, adds latency)'),
      include_logs: z.boolean().optional().describe('Include recent logs from Roku telnet (default: false)'),
      format: z.enum(['table', 'markdown', 'json']).optional().default('table')
        .describe('Output format: "table" (ANSI colors, default), "markdown", or "json"'),
    },
    async ({ appId, include_collection_view = true, include_errors = false, include_logs = false, format = 'table' }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      // Prime the app-status cache so parallel executeCommand calls don't each hit HTTP
      await client.getAppStatus(targetAppId);

      // Fire all queries in parallel — the extension server serializes to the device if needed
      const promises: [Promise<unknown>, Promise<unknown>, Promise<unknown>, Promise<unknown>] = [
        client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView, undefined, GET_STATE_COMMAND_TIMEOUT_MS).catch(() => null),
        client.executeCommand(targetAppId, RemoteDebugCommand.GetDebugContext, undefined, GET_STATE_COMMAND_TIMEOUT_MS).catch(() => null),
        include_collection_view
          ? client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView, undefined, GET_STATE_COMMAND_TIMEOUT_MS).catch(() => null)
          : Promise.resolve(null),
        include_errors
          ? client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViews, undefined, GET_STATE_COMMAND_TIMEOUT_MS).catch(() => null)
          : Promise.resolve(null),
      ];
      const [focusResponse, contextResponse, cvResponse, errorsResponse] = await Promise.all(promises);

      // Parse response messages
      const focusData = parseResponseMessage<{ _hid?: string; id?: string; type?: string }>(focusResponse);
      const contextData = parseResponseMessage<{
        data?: {
          navigation?: {
            selectedTabId?: string;
            activeTabNavStackDepth?: number;
            dialogOpen?: boolean;
          };
        };
        route?: Record<string, unknown>;
      }>(contextResponse);
      const cvData = parseResponseMessage<Array<Record<string, unknown>>>(cvResponse);

      // Parse CV result for key info
      let cvSummary: Array<{
        id?: string;
        _hid?: string;
        focusedRowIndex?: number;
        focusedItemIndex?: number;
        totalRowCount?: number;
        rows?: Array<{ _hid?: string; rowLabel?: string; label?: string; index: number }>;
      }> = [];

      const cvArray = Array.isArray(cvData) ? cvData : [];
      if (cvArray.length > 0) {
        cvSummary = cvArray.map((cv: Record<string, unknown>) => ({
          id: cv.id as string | undefined,
          _hid: cv._hid as string | undefined,
          focusedRowIndex: cv.focusedRowIndex as number | undefined,
          focusedItemIndex: cv.focusedItemIndex as number | undefined,
          totalRowCount: cv.totalRowCount as number | undefined,
          rows: Array.isArray(cv.rows)
            ? (cv.rows as Array<Record<string, unknown>>).map((row, rowIdx) => ({
              index: rowIdx,
              _hid: row._hid as string | undefined,
              rowLabel: row.rowLabel as string | undefined,
              label: row.label as string | undefined,
            }))
            : undefined,
        }));
      }

      // Process errors if requested
      let errors: { count: number; items?: unknown[] } | undefined;
      if (include_errors && errorsResponse) {
        const errorsData = (errorsResponse as { errorsData?: unknown[] })?.errorsData;
        if (Array.isArray(errorsData) && errorsData.length > 0) {
          errors = { count: errorsData.length, items: errorsData };
        } else {
          errors = { count: 0 };
        }
      }

      // Include logs if requested and telnet connected
      let logs: { connected: boolean; recent_errors?: number; recent_warnings?: number; last_error?: string } | undefined;
      if (include_logs) {
        const logStatus = logClient.getStatus();
        if (logStatus.connected) {
          const recentLogs = logClient.getLogsSince(Date.now() - 60000); // Last minute
          const errorLogs = recentLogs.filter(l => l.type === 'error');
          const warningLogs = recentLogs.filter(l => l.type === 'warn');
          logs = {
            connected: true,
            recent_errors: errorLogs.length,
            recent_warnings: warningLogs.length,
            last_error: errorLogs.length > 0 ? errorLogs[errorLogs.length - 1].message : undefined,
          };
        } else {
          logs = { connected: false };
        }
      }

      // Extract referenceWarnings from context data
      const referenceWarnings = (contextData?.data as {
        referenceWarnings?: {
          hasIssues?: boolean;
          summary?: string;
          viewIssues?: Array<{ _hid: string; id: string; status: string; issues: string[] }>;
          cvIssues?: Array<{ _hid: string; id: string; staleRowCount: number; staleRowIndices: number[]; issues: string[] }>;
        }
      })?.referenceWarnings;

      const state: Record<string, unknown> = {
        focus: focusData,
        context: contextData?.data?.navigation ? {
          navigation: contextData.data.navigation,
          route: contextData.route,
        } : contextData,
        collectionViews: cvSummary,
        appId: targetAppId,
      };

      // Include referenceWarnings if there are issues (always include in state for json format)
      if (referenceWarnings?.hasIssues) {
        state.referenceWarnings = referenceWarnings;
      }

      if (errors !== undefined) {
        state.errors = errors;
      }
      if (logs !== undefined) {
        state.logs = logs;
      }

      // Format output based on format parameter
      if (format === 'json') {
        return {
          content: [{ type: 'text', text: JSON.stringify(state, null, 2) }],
        };
      }

      // Helper for padding strings
      const pad = (s: string | undefined | null, len: number) => {
        const str = String(s ?? '');
        return str.length > len ? str.slice(0, len - 1) + '…' : str.padEnd(len);
      };

      // ANSI colors for table format
      const C = {
        reset: '\x1b[0m',
        bold: '\x1b[1m',
        dim: '\x1b[2m',
        green: '\x1b[32m',
        yellow: '\x1b[33m',
        cyan: '\x1b[36m',
        magenta: '\x1b[35m',
        red: '\x1b[31m',
        white: '\x1b[37m',
        bgBlue: '\x1b[44m',
      };

      if (format === 'table') {
        const lines: string[] = [];

        // Header
        lines.push(`${C.bgBlue}${C.white}${C.bold} APP STATE ${C.reset} ${C.dim}appId: ${targetAppId}${C.reset}`);
        lines.push('');

        // Focus section
        lines.push(`${C.cyan}${C.bold}┌─ Focus ──────────────────────────────────────────────────────┐${C.reset}`);
        if (focusData) {
          const focusType = (focusData as { type?: string }).type ?? 'unknown';
          const focusId = (focusData as { id?: string }).id ?? '-';
          const focusHid = (focusData as { _hid?: string })._hid ?? '-';
          lines.push(`${C.cyan}│${C.reset} ${C.bold}Type:${C.reset} ${C.green}${focusType}${C.reset}`);
          lines.push(`${C.cyan}│${C.reset} ${C.bold}ID:${C.reset}   ${focusId}`);
          lines.push(`${C.cyan}│${C.reset} ${C.bold}_hid:${C.reset} ${C.yellow}${focusHid}${C.reset}`);
        } else {
          lines.push(`${C.cyan}│${C.reset} ${C.dim}(no focus data)${C.reset}`);
        }
        lines.push(`${C.cyan}└───────────────────────────────────────────────────────────────┘${C.reset}`);
        lines.push('');

        // Navigation context
        const nav = (state.context as { navigation?: { selectedTabId?: string; activeTabNavStackDepth?: number; dialogOpen?: boolean } })?.navigation;
        if (nav) {
          lines.push(`${C.magenta}${C.bold}┌─ Navigation Context ─────────────────────────────────────────┐${C.reset}`);
          if (nav.selectedTabId) {
            lines.push(`${C.magenta}│${C.reset} ${C.bold}Tab:${C.reset}         ${nav.selectedTabId}`);
          }
          if (nav.activeTabNavStackDepth !== undefined) {
            lines.push(`${C.magenta}│${C.reset} ${C.bold}Stack Depth:${C.reset} ${nav.activeTabNavStackDepth}`);
          }
          if (nav.dialogOpen !== undefined) {
            lines.push(`${C.magenta}│${C.reset} ${C.bold}Dialog:${C.reset}      ${nav.dialogOpen ? `${C.yellow}OPEN${C.reset}` : 'closed'}`);
          }
          lines.push(`${C.magenta}└───────────────────────────────────────────────────────────────┘${C.reset}`);
          lines.push('');
        }

        // Reference Warnings (display prominently if there are issues)
        if (referenceWarnings?.hasIssues) {
          lines.push(`${C.red}${C.bold}┌─ ⚠️  REFERENCE WARNINGS ─────────────────────────────────────────┐${C.reset}`);
          lines.push(`${C.red}│${C.reset} ${C.bold}${referenceWarnings.summary}${C.reset}`);

          // CV issues (stale row container references)
          if (referenceWarnings.cvIssues && referenceWarnings.cvIssues.length > 0) {
            lines.push(`${C.red}│${C.reset}`);
            lines.push(`${C.red}│${C.reset} ${C.bold}CollectionView Stale References:${C.reset}`);
            for (const cvIssue of referenceWarnings.cvIssues) {
              lines.push(`${C.red}│${C.reset}   CV ${C.yellow}${cvIssue.id}${C.reset} (${cvIssue._hid}): ${cvIssue.staleRowCount} rows stale`);
              if (cvIssue.issues && cvIssue.issues.length > 0) {
                lines.push(`${C.red}│${C.reset}     ${C.dim}${cvIssue.issues[0]}${C.reset}`);
              }
            }
          }

          // View issues (orphaned renderers)
          if (referenceWarnings.viewIssues && referenceWarnings.viewIssues.length > 0) {
            lines.push(`${C.red}│${C.reset}`);
            lines.push(`${C.red}│${C.reset} ${C.bold}Orphaned Renderers:${C.reset}`);
            for (const viewIssue of referenceWarnings.viewIssues.slice(0, 5)) {
              lines.push(`${C.red}│${C.reset}   View ${C.yellow}${viewIssue.id}${C.reset} (${viewIssue._hid}): ${viewIssue.status}`);
              if (viewIssue.issues && viewIssue.issues.length > 0) {
                lines.push(`${C.red}│${C.reset}     ${C.dim}${viewIssue.issues[0]}${C.reset}`);
              }
            }
            if (referenceWarnings.viewIssues.length > 5) {
              lines.push(`${C.red}│${C.reset}   ${C.dim}... and ${referenceWarnings.viewIssues.length - 5} more${C.reset}`);
            }
          }

          lines.push(`${C.red}└───────────────────────────────────────────────────────────────┘${C.reset}`);
          lines.push('');
        }

        // CollectionViews
        if (cvSummary.length > 0) {
          lines.push(`${C.green}${C.bold}┌─ CollectionViews (${cvSummary.length}) ──────────────────────────────────────┐${C.reset}`);
          for (const cv of cvSummary) {
            const cvId = cv.id ?? cv._hid ?? 'unknown';
            const rowIdx = cv.focusedRowIndex ?? 0;
            const cellIdx = cv.focusedItemIndex ?? 0;
            const totalRows = cv.totalRowCount ?? 0;
            lines.push(`${C.green}│${C.reset} ${C.bold}${cvId}${C.reset}: row ${C.yellow}${rowIdx}${C.reset}, cell ${C.yellow}${cellIdx}${C.reset} (${totalRows} rows)`);

            // Show rows if available
            if (cv.rows && cv.rows.length > 0) {
              lines.push(`${C.green}│${C.reset}   ${C.dim}${pad('Row', 5)}│ ${pad('Label', 30)}│ ${pad('_hid', 10)}${C.reset}`);
              lines.push(`${C.green}│${C.reset}   ${C.dim}${'─'.repeat(5)}┼${'─'.repeat(31)}┼${'─'.repeat(10)}${C.reset}`);
              for (const row of cv.rows.slice(0, 10)) { // Limit to 10 rows in table
                const rowLabel = row.rowLabel ?? row.label ?? '';
                const isFocused = row.index === cv.focusedRowIndex;
                const prefix = isFocused ? `${C.yellow}►${C.reset}` : ' ';
                lines.push(`${C.green}│${C.reset}  ${prefix}${pad(String(row.index), 4)}│ ${pad(rowLabel, 30)}│ ${pad(row._hid, 10)}`);
              }
              if (cv.rows.length > 10) {
                lines.push(`${C.green}│${C.reset}   ${C.dim}... and ${cv.rows.length - 10} more rows${C.reset}`);
              }
            }
          }
          lines.push(`${C.green}└───────────────────────────────────────────────────────────────┘${C.reset}`);
          lines.push('');
        }

        // Errors section
        if (errors) {
          if (errors.count > 0) {
            lines.push(`${C.red}${C.bold}┌─ Errors (${errors.count}) ──────────────────────────────────────────┐${C.reset}`);
            if (errors.items) {
              for (const err of errors.items.slice(0, 5)) {
                lines.push(`${C.red}│${C.reset} ${JSON.stringify(err).slice(0, 60)}`);
              }
            }
            lines.push(`${C.red}└───────────────────────────────────────────────────────────────┘${C.reset}`);
          } else {
            lines.push(`${C.green}✓ No errors${C.reset}`);
          }
          lines.push('');
        }

        // Logs section
        if (logs) {
          if (logs.connected) {
            const hasIssues = (logs.recent_errors ?? 0) > 0 || (logs.recent_warnings ?? 0) > 0;
            const color = hasIssues ? C.yellow : C.green;
            lines.push(`${color}${C.bold}┌─ Logs (last 60s) ────────────────────────────────────────────┐${C.reset}`);
            lines.push(`${color}│${C.reset} Errors: ${logs.recent_errors ?? 0}, Warnings: ${logs.recent_warnings ?? 0}`);
            if (logs.last_error) {
              lines.push(`${color}│${C.reset} ${C.red}Last Error:${C.reset} ${logs.last_error.slice(0, 50)}`);
            }
            lines.push(`${color}└───────────────────────────────────────────────────────────────┘${C.reset}`);
          } else {
            lines.push(`${C.dim}Logs: telnet not connected${C.reset}`);
          }
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      }

      // Markdown format
      const mdLines: string[] = [];
      mdLines.push(`# App State`);
      mdLines.push(`**appId:** \`${targetAppId}\``);
      mdLines.push('');

      // Focus
      mdLines.push('## Focus');
      if (focusData) {
        const focusType = (focusData as { type?: string }).type ?? 'unknown';
        const focusId = (focusData as { id?: string }).id ?? '-';
        const focusHid = (focusData as { _hid?: string })._hid ?? '-';
        mdLines.push(`| Property | Value |`);
        mdLines.push(`|----------|-------|`);
        mdLines.push(`| Type | \`${focusType}\` |`);
        mdLines.push(`| ID | \`${focusId}\` |`);
        mdLines.push(`| _hid | \`${focusHid}\` |`);
      } else {
        mdLines.push('_No focus data_');
      }
      mdLines.push('');

      // Navigation
      const navMd = (state.context as { navigation?: { selectedTabId?: string; activeTabNavStackDepth?: number; dialogOpen?: boolean } })?.navigation;
      if (navMd) {
        mdLines.push('## Navigation Context');
        mdLines.push(`| Property | Value |`);
        mdLines.push(`|----------|-------|`);
        if (navMd.selectedTabId) mdLines.push(`| Tab | \`${navMd.selectedTabId}\` |`);
        if (navMd.activeTabNavStackDepth !== undefined) mdLines.push(`| Stack Depth | ${navMd.activeTabNavStackDepth} |`);
        if (navMd.dialogOpen !== undefined) mdLines.push(`| Dialog | ${navMd.dialogOpen ? '**OPEN**' : 'closed'} |`);
        mdLines.push('');
      }

      // Reference Warnings (markdown format)
      if (referenceWarnings?.hasIssues) {
        mdLines.push('## ⚠️ Reference Warnings');
        mdLines.push('');
        mdLines.push(`**${referenceWarnings.summary}**`);
        mdLines.push('');

        // CV issues
        if (referenceWarnings.cvIssues && referenceWarnings.cvIssues.length > 0) {
          mdLines.push('### CollectionView Stale References');
          mdLines.push('| CV | _hid | Stale Rows | Issue |');
          mdLines.push('|----|------|------------|-------|');
          for (const cvIssue of referenceWarnings.cvIssues) {
            const issue = cvIssue.issues?.[0] ?? 'Stale container references';
            mdLines.push(`| ${cvIssue.id} | \`${cvIssue._hid}\` | ${cvIssue.staleRowCount} | ${issue} |`);
          }
          mdLines.push('');
        }

        // View issues
        if (referenceWarnings.viewIssues && referenceWarnings.viewIssues.length > 0) {
          mdLines.push('### Orphaned Renderers');
          mdLines.push('| View | _hid | Status | Issue |');
          mdLines.push('|------|------|--------|-------|');
          for (const viewIssue of referenceWarnings.viewIssues.slice(0, 10)) {
            const issue = viewIssue.issues?.[0] ?? 'Orphaned renderer';
            mdLines.push(`| ${viewIssue.id} | \`${viewIssue._hid}\` | ${viewIssue.status} | ${issue} |`);
          }
          if (referenceWarnings.viewIssues.length > 10) {
            mdLines.push(`_... and ${referenceWarnings.viewIssues.length - 10} more_`);
          }
          mdLines.push('');
        }
      }

      // CollectionViews
      if (cvSummary.length > 0) {
        mdLines.push('## CollectionViews');
        for (const cv of cvSummary) {
          const cvId = cv.id ?? cv._hid ?? 'unknown';
          mdLines.push(`### ${cvId}`);
          mdLines.push(`- **Position:** row ${cv.focusedRowIndex ?? 0}, cell ${cv.focusedItemIndex ?? 0}`);
          mdLines.push(`- **Total rows:** ${cv.totalRowCount ?? 0}`);

          if (cv.rows && cv.rows.length > 0) {
            mdLines.push('');
            mdLines.push('| Row | Label | _hid |');
            mdLines.push('|-----|-------|------|');
            for (const row of cv.rows.slice(0, 10)) {
              const rowLabel = row.rowLabel ?? row.label ?? '';
              const marker = row.index === cv.focusedRowIndex ? '►' : '';
              mdLines.push(`| ${marker}${row.index} | ${rowLabel} | \`${row._hid ?? '-'}\` |`);
            }
            if (cv.rows.length > 10) {
              mdLines.push(`_... and ${cv.rows.length - 10} more rows_`);
            }
          }
          mdLines.push('');
        }
      }

      // Errors
      if (errors) {
        mdLines.push('## Errors');
        if (errors.count > 0) {
          mdLines.push(`**${errors.count} error(s) found**`);
          if (errors.items) {
            mdLines.push('```json');
            mdLines.push(JSON.stringify(errors.items.slice(0, 5), null, 2));
            mdLines.push('```');
          }
        } else {
          mdLines.push('✓ No errors');
        }
        mdLines.push('');
      }

      // Logs
      if (logs) {
        mdLines.push('## Logs');
        if (logs.connected) {
          mdLines.push(`- Errors (last 60s): ${logs.recent_errors ?? 0}`);
          mdLines.push(`- Warnings (last 60s): ${logs.recent_warnings ?? 0}`);
          if (logs.last_error) {
            mdLines.push(`- **Last Error:** ${logs.last_error}`);
          }
        } else {
          mdLines.push('_Telnet not connected_');
        }
      }

      return {
        content: [{ type: 'text', text: mdLines.join('\n') }],
      };
    }
  );

  server.tool(
    'go_to',
    `Navigate to a target by label, id, or hid. Automatically finds the target, calculates key presses, navigates, and verifies.

Examples:
- go_to({ target: "Documentaries" }) - finds row by rowLabel, scrolls to it
- go_to({ target: "movies" }) - finds side menu item, navigates to it
- go_to({ target: "trailerBtn", select: true }) - navigates and presses Select`,
    {
      target: z.string().describe('Target to navigate to: rowLabel, view id, menu item name, or _hid'),
      select: z.boolean().optional().describe('Press Select after reaching target (default: false)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ target, select = false, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      // Get current state
      const [focusResponse, cvResponse] = await Promise.all([
        client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView).catch(() => null),
        client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView).catch(() => null),
      ]);

      const currentFocus = parseResponseMessage<{ _hid?: string; id?: string }>(focusResponse);
      const cvData = parseResponseMessage<Array<Record<string, unknown>>>(cvResponse);
      const cvArray = Array.isArray(cvData) ? cvData : [];

      // Strategy 1: Check if target is a row label in CollectionView
      if (cvArray.length > 0) {
        for (const cv of cvArray) {
          const rows = cv.rows as Array<Record<string, unknown>> | undefined;
          if (!rows) continue;

          const focusedRowIndex = (cv.focusedRowIndex as number) ?? 0;

          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            const rowLabel = (row.rowLabel as string) || (row.label as string) || '';

            if (rowLabel.toLowerCase().includes(target.toLowerCase())) {
              // Found the row! Calculate navigation
              const rowDiff = i - focusedRowIndex;
              const keys: string[] = [];

              if (rowDiff > 0) {
                for (let j = 0; j < rowDiff; j++) keys.push('Down');
              } else if (rowDiff < 0) {
                for (let j = 0; j < Math.abs(rowDiff); j++) keys.push('Up');
              }

              if (select) keys.push('Select');

              // Execute navigation
              for (const key of keys) {
                await client.sendKeypress(targetAppId, key);
                await new Promise(r => setTimeout(r, 200));
              }

              // Verify
              const afterFocusResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView).catch(() => null);
              const afterCvResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView).catch(() => null);
              const afterFocusData = parseResponseMessage<{ _hid?: string; id?: string }>(afterFocusResponse);
              const afterCvData = parseResponseMessage<Array<Record<string, unknown>>>(afterCvResponse);
              const afterCvArray = Array.isArray(afterCvData) ? afterCvData : [];

              let newRowIndex: number | undefined;
              if (afterCvArray.length > 0) {
                const targetCv = afterCvArray.find((c: Record<string, unknown>) => c._hid === cv._hid || c.id === cv.id);
                newRowIndex = targetCv?.focusedRowIndex as number | undefined;
              }

              return {
                content: [{
                  type: 'text',
                  text: JSON.stringify({
                    success: newRowIndex === i,
                    method: 'cv_row_navigation',
                    target_row: i,
                    target_label: rowLabel,
                    keys_sent: keys,
                    final_row_index: newRowIndex,
                    final_focus: afterFocusData,
                  }, null, 2),
                }],
              };
            }
          }
        }
      }

      // Strategy 2: Try navigate_to_view with target as id
      try {
        await client.executeCommand(targetAppId, RemoteDebugCommand.SetFocusedView, { id: target }, 3000);

        if (select) {
          await new Promise(r => setTimeout(r, 100));
          await client.sendKeypress(targetAppId, 'Select');
        }

        const afterFocusResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView).catch(() => null);
        const afterFocusData = parseResponseMessage<{ _hid?: string; id?: string }>(afterFocusResponse);
        const success = afterFocusData?.id === target || afterFocusData?._hid === target;

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success,
              method: 'set_focused_view',
              target,
              final_focus: afterFocusData,
            }, null, 2),
          }],
        };
      } catch {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: false,
              error: `Could not find target "${target}" in CollectionView rows or as view id`,
              current_focus: currentFocus,
            }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'drive',
    `Send keys and automatically capture before/after state. Use this instead of send_key + get_focused_view.

Returns: focus before, focus after, whether focus changed, CV indices if applicable.
With capture_logs: true, also returns errors/warnings captured during navigation.

**LIMIT:** Max 30 keys per call to prevent hanging.`,
    {
      keys: z.array(z.string()).describe(`Keys to send. Common: Left, Right, Up, Down, Select, Back`),
      delay_ms: z.number().optional().describe('Delay between keys in ms (default: 200)'),
      capture_logs: z.boolean().optional().describe('Capture console logs during navigation (default: false)'),
      check_errors: z.boolean().optional().describe('Check view hierarchy for render errors (default: false)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ keys, delay_ms = 200, capture_logs = false, check_errors = false, appId }) => {
      const MAX_DRIVE_KEYS = 30;
      if (keys.length > MAX_DRIVE_KEYS) {
        return {
          content: [{ type: 'text', text: `❌ Too many keys: ${keys.length} (max ${MAX_DRIVE_KEYS})\n\nSplit into multiple calls.` }],
          isError: true,
        };
      }

      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      // Capture timestamp for log filtering
      const logStartTime = Date.now();

      // Get state before
      const [beforeFocusResponse, beforeContextResponse] = await Promise.all([
        client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView).catch(() => null),
        client.executeCommand(targetAppId, RemoteDebugCommand.GetDebugContext).catch(() => null),
        client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView).catch(() => null),
      ]);

      const beforeFocusData = parseResponseMessage<{ _hid?: string; id?: string }>(beforeFocusResponse);
      const beforeContextData = parseResponseMessage<{
        data?: { navigation?: { activeTabNavStackDepth?: number; activeTabNavCurrentScreenId?: string } };
      }>(beforeContextResponse);
      const beforeHid = beforeFocusData?._hid;
      const beforeStackDepth = beforeContextData?.data?.navigation?.activeTabNavStackDepth;
      const beforeScreen = beforeContextData?.data?.navigation?.activeTabNavCurrentScreenId;

      // Send keys
      for (const key of keys) {
        await client.sendKeypress(targetAppId, key);
        await new Promise(r => setTimeout(r, delay_ms));
      }

      // Small extra wait for stabilization
      await new Promise(r => setTimeout(r, 100));

      // Get state after
      const [afterFocusResponse, afterContextResponse, afterCvResponse] = await Promise.all([
        client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView).catch(() => null),
        client.executeCommand(targetAppId, RemoteDebugCommand.GetDebugContext).catch(() => null),
        client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView).catch(() => null),
      ]);

      const afterFocusData = parseResponseMessage<{ _hid?: string; id?: string }>(afterFocusResponse);
      const afterContextData = parseResponseMessage<{
        data?: { navigation?: { activeTabNavStackDepth?: number; activeTabNavCurrentScreenId?: string } };
      }>(afterContextResponse);
      const afterCvData = parseResponseMessage<Array<Record<string, unknown>>>(afterCvResponse);
      const afterHid = afterFocusData?._hid;
      const afterStackDepth = afterContextData?.data?.navigation?.activeTabNavStackDepth;
      const afterScreen = afterContextData?.data?.navigation?.activeTabNavCurrentScreenId;

      // Extract CV info
      let cvInfo: { focusedRowIndex?: number; focusedItemIndex?: number } | null = null;
      const afterCvArray = Array.isArray(afterCvData) ? afterCvData : [];
      if (afterCvArray.length > 0) {
        const cv = afterCvArray[0];
        cvInfo = {
          focusedRowIndex: cv.focusedRowIndex as number | undefined,
          focusedItemIndex: cv.focusedItemIndex as number | undefined,
        };
      }

      // Capture logs if requested
      let logs: { errors: number; warnings: number; messages: string[] } | undefined;
      if (capture_logs) {
        const logStatus = logClient.getStatus();
        if (logStatus.connected) {
          const recentLogs = logClient.getLogsSince(logStartTime);
          const errors = recentLogs.filter(l => l.type === 'error');
          const warnings = recentLogs.filter(l => l.type === 'warn');
          logs = {
            errors: errors.length,
            warnings: warnings.length,
            messages: [...errors, ...warnings].slice(0, 20).map(l => l.message),
          };
        } else {
          logs = { errors: 0, warnings: 0, messages: ['Log client not connected. Use connect_roku_logs first.'] };
        }
      }

      const result: Record<string, unknown> = {
        success: true,
        keys_sent: keys,
        before: {
          focus_hid: beforeHid,
          focus_id: beforeFocusData?.id,
          stack_depth: beforeStackDepth,
          screen: beforeScreen,
        },
        after: {
          focus_hid: afterHid,
          focus_id: afterFocusData?.id,
          stack_depth: afterStackDepth,
          screen: afterScreen,
          cv_row: cvInfo?.focusedRowIndex,
          cv_cell: cvInfo?.focusedItemIndex,
        },
        focus_changed: beforeHid !== afterHid,
        screen_changed: beforeStackDepth !== afterStackDepth || beforeScreen !== afterScreen,
      };

      if (logs) {
        result.logs = logs;
      }

      // Check for view hierarchy errors if requested
      if (check_errors) {
        try {
          const viewsResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViews, undefined, 30000);
          const viewsData = parseResponseMessage<Array<Record<string, unknown>>>(viewsResponse);
          const viewErrors: string[] = [];

          const checkForErrors = (view: Record<string, unknown>, path = 'root'): void => {
            if (view.renderError) {
              viewErrors.push(`${path}: ${view.renderError}`);
            }
            if (view.children && Array.isArray(view.children)) {
              for (const child of view.children as Array<Record<string, unknown>>) {
                const childId = child.id || child._hid || 'unknown';
                checkForErrors(child, `${path}/${childId}`);
              }
            }
          };

          if (Array.isArray(viewsData)) {
            for (const view of viewsData) {
              checkForErrors(view);
            }
          }

          if (viewErrors.length > 0) {
            result.view_errors = viewErrors;
            result.has_errors = true;
          } else {
            result.has_errors = false;
          }
        } catch {
          result.error_check_failed = true;
        }
      }

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // Default properties to watch for visual changes
  const DEFAULT_WATCH_PROPERTIES = [
    'currentScrollPosition',  // ScrollView scroll offset
    'translation',            // View position
    '_renderedTranslationValue',
    'visible',
    'opacity',
    'width',
    'height',
    'viewStatus',            // Focus/selected state
    'focusedIndices',        // CV focus position
    'isAnimating',           // Animation state
    'text',                  // Label content
  ];

  // Scalar fields that exist on both view and renderer. During animateViews the
  // renderer value changes per-tick while the view value only persists at the end.
  // Only scalars are listed because arrays (translation, scale, clippingRect) are
  // truncated by deepCopySafe at maxDepth=2 when nested under _renderer.
  const RENDERER_MIRRORED_FIELDS = new Set([
    'opacity', 'visible', 'rotation', 'width', 'height', 'color',
  ]);

  /**
   * Expand a property list so that scalar fields present on both the Hosanna
   * view AND its renderer are watched in both places.  E.g. 'opacity' becomes
   * ['opacity', '_renderer.opacity'] so animation-driven renderer changes are
   * captured alongside the logical view value.
   */
  function expandWithRendererMirrors(properties: string[]): string[] {
    const expanded: string[] = [...properties];
    for (const prop of properties) {
      if (RENDERER_MIRRORED_FIELDS.has(prop) && !prop.startsWith('_renderer.')) {
        const rendererProp = `_renderer.${prop}`;
        if (!expanded.includes(rendererProp)) {
          expanded.push(rendererProp);
        }
      }
    }
    return expanded;
  }

  /**
   * Extract properties from a view object for diff comparison.
   * Handles nested paths like 'state.title' or '_renderer.opacity'.
   */
  function extractViewProperties(
    view: Record<string, unknown>,
    properties: string[]
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    for (const prop of properties) {
      const parts = prop.split('.');
      let value: unknown = view;
      for (const part of parts) {
        if (value && typeof value === 'object') {
          value = (value as Record<string, unknown>)[part];
        } else {
          value = undefined;
          break;
        }
      }
      if (value !== undefined) {
        result[prop] = value;
      }
    }
    return result;
  }

  /**
   * Auto-detect interesting views to watch (ScrollViews, focused view ancestors).
   */
  async function autoDetectWatchHids(
    appId: string,
    focusedHid?: string
  ): Promise<string[]> {
    const hids: string[] = [];
    if (focusedHid) {
      hids.push(focusedHid);
    }

    // Try to get hierarchy to find ScrollViews
    try {
      const hierarchyResp = await client.executeCommand(appId, RemoteDebugCommand.GetHsViews);
      const hierarchyData = hierarchyResp as { data?: unknown } | null;

      // Helper to recursively find ScrollViews and CVs
      const findInterestingViews = (node: unknown, found: string[]): void => {
        if (!node || typeof node !== 'object') return;
        const n = node as Record<string, unknown>;
        const type = n.type as string | undefined;
        const hid = n._hid as string | undefined;

        if (hid && (type?.includes('ScrollView') || type?.includes('CollectionView'))) {
          found.push(hid);
        }

        const children = n.children as unknown[] | undefined;
        if (Array.isArray(children)) {
          for (const child of children) {
            findInterestingViews(child, found);
          }
        }
      };

      if (hierarchyData?.data) {
        findInterestingViews(hierarchyData.data, hids);
      }
    } catch {
      // Ignore - hierarchy not available
    }

    return [...new Set(hids)]; // Deduplicate
  }

  server.tool(
    'diff_state',
    `Send keys and show what changed — focus, navigation, CollectionView state, and optionally specific view properties.

Features:
- Tracks focus changes, navigation context, CV indices
- watch_hids: Monitor specific views by _hid for property changes (scroll position, translation, visibility, etc.)
- properties: Specify which properties to watch (defaults to common visual props)
- watch_renderer: (default true) automatically watches _renderer.X for scalar fields (opacity, visible, color, etc.) so animation-driven changes are captured alongside logical view values
- Auto-detects ScrollViews and CollectionViews if watch_hids not provided
- timeline: Capture state after EACH key press (useful for debugging animations/timing)
- format: **"table"** (default, ANSI), **"markdown"** (chat UI), or **"both"** (markdown + fenced structured data in one response — **does not re-send keys**). Raw JSON-only output is not exposed; use **"both"** if you need machine-readable fields alongside markdown.

**LIMITS to prevent hanging:**
- timeline: true → max 15 keys (each key = full state capture + CV serialization)
- per_key_animation: true → max 10 keys (heaviest mode)
- No timeline/animation → max 20 keys
- Use multiple calls for longer sequences

Examples:
  diff_state({ keys: ["Right"] })
  → Shows focus moved, CV position changes

  diff_state({ keys: ["Right"], watch_hids: ["506"], properties: ["currentScrollPosition", "translation"] })
  → Also shows how ScrollView 506's scroll position changed

  diff_state({ keys: ["Down", "Down", "Down"], timeline: true })
  → Shows state changes after EACH key press, not just before/after

  diff_state({ keys: ["Down", "Down", "Down"], timeline: true, format: "table" })
  → Same as above but with formatted visual output (tables, colors, clear labels)

  diff_state({ keys: ["Down", "Down", "Down"], timeline: true, format: "both" })
  → Markdown timeline + full JSON in **one** run (never call diff_state twice with the same keys just to change format)

  diff_state({ keys: ["Right", "Right"], timeline: true, format: "table", watch_cells: true })
  → Track cells in the focused row (for horizontal scrolling debugging)

  diff_state({ keys: ["Left"], watch_cv_rows: [0, 1, 2] })
  → Track row container translations (for compact animation / row movement debugging)

  diff_state({ keys: ["Right", "Left", "Right", "Left"], watch_cv_rows: [1], timeline: true })
  → Track row translations PER KEY PRESS - shows Δy for each step, not just initial vs final

  diff_state({ keys: ["Left"], watch_sg_nodes: ["_sg_2349", "_sg_2350"] })
  → Track SceneGraph node properties directly (for when Hosanna views don't capture the change)

Default watched properties: currentScrollPosition, translation, _renderedTranslationValue, visible, opacity, width, height, viewStatus, focusedIndices, isAnimating, text
With watch_renderer: true (default), also watches: _renderer.opacity, _renderer.visible, _renderer.rotation, _renderer.width, _renderer.height, _renderer.color

Custom properties: Use 'properties' param to watch specific fields, e.g. properties: ["text", "color", "state.myField"]
Nested paths supported: "state.title", "data.content.label", "_renderer.opacity"

Animation debugging (detect smooth vs immediate transitions):
  diff_state({ keys: ["Right"], animation_frames: true, watch_hids: ["506"] })
  → Captures frames at 30ms intervals DURING animation to detect if transition is smooth or immediate jump`,
    {
      keys: z.array(z.string()).describe('Keys to send (e.g., ["Right", "Select"])'),
      watch_hids: z.array(z.string()).optional().describe('View _hids to monitor for property changes (auto-detects if empty)'),
      properties: z.array(z.string()).optional().describe('Properties to watch (default: currentScrollPosition, translation, visible, opacity, width, height, viewStatus, focusedIndices, isAnimating, text). Supports nested paths like "state.title"'),
      delay_ms: z.number().optional().describe('Delay after keys before capturing state (default: 300)'),
      timeline: z.boolean().optional().describe('Capture state after each key press (default: false)'),
      format: z
        .enum(['table', 'markdown', 'both'])
        .optional()
        .default('table')
        .describe(
          'Output format: "table" (default, ANSI for terminal), "markdown" (chat UI), or "both" (markdown + fenced structured payload in ONE run — no raw-JSON-only mode)'
        ),
      watch_cells: z.boolean().optional().describe('Track cells in focused row for horizontal scrolling debugging (default: false)'),
      watch_cv_rows: z.array(z.number()).optional().describe('Row indices to watch for translation changes. With timeline: true, captures per-step Δy to see changes at each key press'),
      watch_sg_nodes: z.array(z.string()).optional().describe('SceneGraph node IDs to watch (e.g., ["_sg_2349"]) - tracks SG properties directly'),
      window_size: z.number().optional().describe('Number of rows before/after focused row to include in row details table (default: 5). For large CVs (100+ rows), this reduces payload size by showing only ±N rows around focus. Output shows truncation markers like "... 45 rows above ..." when windowing is applied.'),
      animation_frames: z.boolean().optional().describe('Capture multiple frames DURING animation to detect smooth vs immediate (default: false)'),
      frame_interval_ms: z.number().optional().describe('Interval between animation frame captures in ms (default: 16, matches 60fps)'),
      animation_timeout_ms: z.number().optional().describe('Max time to wait for animation to complete (default: 500)'),
      auto_watch_cv: z.boolean().optional().describe('Auto-detect CollectionView context and enable watch_cv_rows/watch_cells when focus is in CV (default: true)'),
      per_key_animation: z.boolean().optional().describe('Capture animation verdict (smooth/jump) for EACH key in the sequence. Useful for multi-key sequences like "Down x5, Up x3" where you want to know which specific key caused a jump. Slower than animation_frames but gives per-key breakdown. (default: false)'),
      diagnose_cv: z.boolean().optional().describe('Run automated CV diagnostic checks after navigation: focus-in-window, row position audit, gap detection, empty rows, animation stuck, stale position. Requires watch_cv_rows or auto_watch_cv. (default: false)'),
      watch_renderer: z.boolean().optional().describe('Also watch renderer-level fields alongside view fields (default: true). During animateViews, opacity/visible/color change on the renderer per-tick while the view value only persists at the end. Adds _renderer.X for scalar fields.'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ keys, watch_hids, properties, delay_ms = 300, timeline = false, format = 'table', watch_cells = false, watch_cv_rows, watch_sg_nodes, window_size = 5, animation_frames = false, frame_interval_ms = 16, animation_timeout_ms = 500, auto_watch_cv = true, per_key_animation = false, diagnose_cv = false, watch_renderer = true, appId }) => {
      // === LIMITS to prevent hanging ===
      const MAX_KEYS_TIMELINE = 15;       // timeline: each key = full state capture
      const MAX_KEYS_PER_KEY_ANIM = 12;   // per_key_animation: heaviest mode (now faster with 16ms intervals)
      const MAX_KEYS_NORMAL = 20;         // no timeline: lighter, just before/after
      const OVERALL_TIMEOUT_MS = 30000;   // 30 seconds max for entire operation

      const diffStateStartTime = Date.now();

      // Validate key limits BEFORE doing any work
      if (per_key_animation && keys.length > MAX_KEYS_PER_KEY_ANIM) {
        return {
          content: [{ type: 'text', text: `❌ Too many keys for per_key_animation: ${keys.length} (max ${MAX_KEYS_PER_KEY_ANIM})\n\nper_key_animation captures animation frames for EACH key - very heavy.\n\nSuggestion: Split into smaller calls:\n  diff_state({ keys: ${JSON.stringify(keys.slice(0, MAX_KEYS_PER_KEY_ANIM))}, per_key_animation: true })\n  diff_state({ keys: ${JSON.stringify(keys.slice(MAX_KEYS_PER_KEY_ANIM))}, per_key_animation: true })` }],
        };
      }

      if (timeline && keys.length > MAX_KEYS_TIMELINE) {
        return {
          content: [{ type: 'text', text: `❌ Too many keys for timeline mode: ${keys.length} (max ${MAX_KEYS_TIMELINE})\n\ntimeline: true captures full state after EACH key - heavy.\n\nSuggestion: Split into smaller calls:\n  diff_state({ keys: ${JSON.stringify(keys.slice(0, MAX_KEYS_TIMELINE))}, timeline: true })\n  # verify state, then:\n  diff_state({ keys: ${JSON.stringify(keys.slice(MAX_KEYS_TIMELINE))}, timeline: true })` }],
        };
      }

      if (!timeline && !per_key_animation && keys.length > MAX_KEYS_NORMAL) {
        return {
          content: [{ type: 'text', text: `❌ Too many keys: ${keys.length} (max ${MAX_KEYS_NORMAL})\n\nSuggestion: Split into smaller calls or use drive() for navigation-only.` }],
        };
      }

      // === Mode conflict warnings ===
      const modeWarnings: string[] = [];
      if (per_key_animation && animation_frames) {
        modeWarnings.push('⚠️ per_key_animation + animation_frames is redundant. per_key_animation already captures per-key verdicts. animation_frames only adds final-key frame detail.');
      }
      if (timeline && per_key_animation) {
        modeWarnings.push('⚠️ timeline + per_key_animation: timeline captures state snapshots, per_key_animation adds animation verdicts. Consider using just per_key_animation for lighter output.');
      }
      if (timeline && per_key_animation && animation_frames) {
        modeWarnings.push('⚠️ All three modes enabled. Recommend: timeline + animation_frames (per-key state + final animation) OR per_key_animation alone.');
      }

      const COMMAND_TIMEOUT_MS = 10000; // 10 second max per command (heavy payloads)
      /** Must match executeCommand(timeoutMs) — do not wrap with outer Promise.race; that orphans pending WS requests */
      const ROW_SLICE_TIMEOUT_MS = 10000;
      // Use stderr for logging so it doesn't interfere with MCP protocol on stdout
      // Enable with HOSANNA_MCP_DEBUG=1 or HOSANNA_VERBOSE=1
      const debugEnabled = process.env.HOSANNA_MCP_DEBUG === '1' || process.env.HOSANNA_MCP_DEBUG === 'true' ||
        process.env.HOSANNA_VERBOSE === '1' || process.env.HOSANNA_VERBOSE === 'true';
      const log = (msg: string) => {
        if (debugEnabled) {
          console.error(`[diff_state +${Date.now() - diffStateStartTime}ms] ${msg}`);
        }
      };

      // Check if overall operation has exceeded timeout - call periodically in loops
      const checkOverallTimeout = () => {
        const elapsed = Date.now() - diffStateStartTime;
        if (elapsed > OVERALL_TIMEOUT_MS) {
          throw new Error(`TIMEOUT: diff_state exceeded ${OVERALL_TIMEOUT_MS / 1000}s limit (elapsed: ${elapsed}ms). Use fewer keys or disable timeline.`);
        }
      };

      log(`Starting: keys=${JSON.stringify(keys)}, watch_cv_rows=${JSON.stringify(watch_cv_rows)}, timeline=${timeline}`);

      // Helper to wrap promises with timeout
      const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
        return Promise.race([
          promise,
          new Promise<T>((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout after ${ms}ms: ${label}`)), ms)
          ),
        ]);
      };

      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        log('ERROR: No connected apps found');
        return {
          content: [{ type: 'text', text: JSON.stringify({ success: false, error: 'No connected apps found' }) }],
          isError: true,
        };
      }
      log(`Connected to app: ${targetAppId}`);

      const propsToWatch = watch_renderer !== false
        ? expandWithRendererMirrors(properties ?? DEFAULT_WATCH_PROPERTIES)
        : (properties ?? DEFAULT_WATCH_PROPERTIES);

      // Row properties to fetch for detailed timeline
      const ROW_PROPS = [
        // Visibility & Position
        'isOnScreen', 'isHidden', 'renderedListPosition', 'index', 'focusedIndex',
        'height', 'cellSize', 'rowState',
        // Animation detection (stuck state: isAnimating=true + timeToNextItem=0)
        'isAnimating', 'currentTime', 'timeToNextItem', 'startIndex', 'targetIndex',
        // Cell scrolling
        'virtualPosition', 'numberOfItems',
        // Focus debugging
        'direction', 'focusStrategy',
      ];

      // Fetch detailed row properties
      const fetchRowDetails = async (rowHid: string): Promise<Record<string, unknown>> => {
        try {
          const viewResp = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
            _hid: rowHid,
            path: '',
            isFullObject: true,
          });
          const viewData = parseResponseMessage<Record<string, unknown>>(viewResp);
          const data = (viewData?.data as Record<string, unknown>) ?? viewData ?? {};
          const result: Record<string, unknown> = {};
          for (const prop of ROW_PROPS) {
            if (prop in data) {
              result[prop] = data[prop];
            }
          }
          return result;
        } catch {
          return {};
        }
      };

      // Fetch cells for a row (for watch_cells mode)
      interface CellData {
        _hid: string;
        index: number;
        isOnScreen?: boolean;
        visible?: boolean;
        viewStatus?: string;
        translation?: number[];
        width?: number;
        height?: number;
      }

      const fetchRowCells = async (rowHid: string): Promise<CellData[]> => {
        try {
          // Get the row's layout which contains renderedCells
          const viewResp = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
            _hid: rowHid,
            path: 'layout',
            isFullObject: true,
          });
          const layoutData = parseResponseMessage<Record<string, unknown>>(viewResp);
          const data = (layoutData?.data as Record<string, unknown>) ?? layoutData ?? {};

          // Get rendered cells
          const renderedCells = (data.renderedCells as Array<Record<string, unknown>>) ?? [];
          const cells: CellData[] = [];

          for (const cell of renderedCells.slice(0, 15)) { // Limit to 15 cells
            const cellHid = cell._hid as string;
            if (!cellHid) continue;

            // Fetch cell details
            try {
              const cellResp = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
                _hid: cellHid,
                path: '',
                isFullObject: true,
              });
              const cellData = parseResponseMessage<Record<string, unknown>>(cellResp);
              const cd = (cellData?.data as Record<string, unknown>) ?? cellData ?? {};

              cells.push({
                _hid: cellHid,
                index: (cd.index as number) ?? cells.length,
                isOnScreen: cd.isOnScreen as boolean | undefined,
                visible: cd.visible as boolean | undefined,
                viewStatus: cd.viewStatus as string | undefined,
                translation: cd.translation as number[] | undefined,
                width: cd.width as number | undefined,
                height: cd.height as number | undefined,
              });
            } catch {
              // Skip cell on error
            }
          }

          return cells;
        } catch {
          return [];
        }
      };

      // Row translation data for watch_cv_rows feature (GetRowsSlice payload + extras)
      interface RowTranslation {
        rowIndex: number;
        rowLabel?: string;
        rowHid?: string;
        translation?: number[];
        lastRenderedY?: number;
        virtualPosition?: number;
        startIndex?: number;
        targetIndex?: number;
        direction?: number;
        xOffset?: number;
        dataSourceRowId?: string;
        rowKind?: string;
        cellSize?: [number, number];
        isVariableWidth?: boolean;
        cellPositions?: number[];
        isOnScreen?: boolean;
        isHidden?: boolean;
        renderedListPosition?: number;
        height?: number;
        renderedCellCount?: number;
        numberOfItems?: number;
        cells?: Array<{
          cellIndex: number;
          cellHid?: string;
          translation?: number[];
          innerTranslation?: number[];
        }>;
      }

      // Extended response from fetchRowTranslations that includes CV focus state + scroll state
      interface RowTranslationsResult {
        rows: RowTranslation[];
        cvHid?: string;
        focusedRowIndex?: number;
        focusedItemIndex?: number;
        totalRowCount?: number;
        virtualY?: number;
        targetVirtualY?: number;
        cvIsAnimating?: boolean;
        firstVisibleRow?: number;
        lastVisibleRow?: number;
        viewportHeight?: number;
        startIndices?: [number, number];
        targetIndices?: [number, number];
      }

      // Fetch row data using lightweight GetRowsSlice command
      // Returns both row translations AND CV focus state (focusedRowIndex, focusedItemIndex)
      const fetchRowTranslations = async (rowIndices: number[]): Promise<RowTranslationsResult> => {
        log(`fetchRowTranslations() start: rowIndices=${JSON.stringify(rowIndices)}`);
        const fetchStart = Date.now();
        try {
          // Use GetRowsSlice for efficient row data fetching (much lighter than GetCollectionView)
          const sliceResp = await client.executeCommand(
            targetAppId,
            RemoteDebugCommand.GetRowsSlice,
            { row_indices: rowIndices },
            ROW_SLICE_TIMEOUT_MS
          );
          log(`fetchRowTranslations() GetRowsSlice done in ${Date.now() - fetchStart}ms`);

          const sliceData = parseResponseMessage<{
            cv_hid?: string;
            focusedRowIndex?: number;
            focusedItemIndex?: number;
            totalRowCount?: number;
            virtualY?: number;
            targetVirtualY?: number;
            cvIsAnimating?: boolean;
            firstVisibleRow?: number;
            lastVisibleRow?: number;
            viewportHeight?: number;
            startIndices?: [number, number];
            targetIndices?: [number, number];
            rows?: Array<{
              index: number;
              _hid?: string;
              translation?: number[];
              rowLabel?: string;
              renderedListPosition?: number;
              lastRenderedY?: number;
              height?: number;
              isAnimating?: boolean;
              focusedIndex?: number;
              xOffset?: number;
              dataSourceRowId?: string;
              rowKind?: string;
              rowState?: number;
              virtualPosition?: number;
              startIndex?: number;
              targetIndex?: number;
              direction?: number;
              cellSize?: [number, number];
              cellPadding?: number;
              numCols?: number;
              viewportWidth?: number;
              isOnScreen?: boolean;
              isHidden?: boolean;
              isFloatingFocus?: boolean;
              focusStrategy?: number;
              selectedIndex?: number;
              isVariableWidth?: boolean;
              cellPositions?: number[];
              renderedCellCount?: number;
              numberOfItems?: number;
              cells?: Array<{
                index: number;
                _hid?: string;
                translation?: number[];
                viewStatus?: number;
                cellTitle?: string;
                cellContentId?: string;
              }>;
            }>;
          }>(sliceResp);

          if (!sliceData?.rows) {
            log(`fetchRowTranslations() GetRowsSlice returned no rows, falling back to empty results`);
            return {
              rows: rowIndices.map(rowIndex => ({ rowIndex })),
              focusedRowIndex: sliceData?.focusedRowIndex,
              focusedItemIndex: sliceData?.focusedItemIndex,
            };
          }

          const rows: RowTranslation[] = [];
          for (const row of sliceData.rows) {
            rows.push({
              rowIndex: row.index,
              rowLabel: row.rowLabel ?? '',
              rowHid: row._hid ?? '',
              translation: row.translation,
              lastRenderedY: row.lastRenderedY,
              virtualPosition: row.virtualPosition,
              startIndex: row.startIndex,
              targetIndex: row.targetIndex,
              direction: row.direction,
              xOffset: row.xOffset,
              dataSourceRowId: row.dataSourceRowId,
              rowKind: row.rowKind,
              cellSize: row.cellSize,
              isVariableWidth: row.isVariableWidth,
              cellPositions: row.cellPositions,
              isOnScreen: row.isOnScreen,
              isHidden: row.isHidden,
              renderedListPosition: row.renderedListPosition,
              height: row.height,
              renderedCellCount: row.renderedCellCount,
              numberOfItems: row.numberOfItems,
              cells: (row.cells ?? []).slice(0, 8).map((cell) => ({
                cellIndex: cell.index,
                cellHid: cell._hid ?? '',
                translation: cell.translation,
                innerTranslation: cell.translation, // Same as translation for sliced data
              })),
            });
          }

          // Add empty entries for any requested indices not returned
          for (const idx of rowIndices) {
            if (!rows.find(r => r.rowIndex === idx)) {
              rows.push({ rowIndex: idx });
            }
          }

          log(`fetchRowTranslations() focusedRowIndex=${sliceData.focusedRowIndex}, focusedItemIndex=${sliceData.focusedItemIndex}`);
          return {
            rows: rows.sort((a, b) => a.rowIndex - b.rowIndex),
            cvHid: sliceData.cv_hid,
            focusedRowIndex: sliceData.focusedRowIndex,
            focusedItemIndex: sliceData.focusedItemIndex,
            totalRowCount: sliceData.totalRowCount,
            virtualY: sliceData.virtualY,
            targetVirtualY: sliceData.targetVirtualY,
            cvIsAnimating: sliceData.cvIsAnimating,
            firstVisibleRow: sliceData.firstVisibleRow,
            lastVisibleRow: sliceData.lastVisibleRow,
            viewportHeight: sliceData.viewportHeight,
            startIndices: sliceData.startIndices,
            targetIndices: sliceData.targetIndices,
          };
        } catch (err) {
          log(`fetchRowTranslations() error: ${err}`);
          return { rows: rowIndices.map(rowIndex => ({ rowIndex })) };
        }
      };

      // SG node properties to watch
      const SG_PROPS_TO_WATCH = [
        'translation', 'rotation', 'scale', 'visible', 'opacity',
        'width', 'height', 'color', 'blendColor', 'uri', 'text',
      ];

      // Snapshot SceneGraph nodes
      const snapshotSGNodes = async (nodeIds: string[]): Promise<Record<string, Record<string, unknown>>> => {
        const result: Record<string, Record<string, unknown>> = {};
        for (const nodeId of nodeIds) {
          try {
            const resp = await client.executeCommand(targetAppId, RemoteDebugCommand.GetSGViewById, {
              id: nodeId,
              path: '',
              isFullObject: true,
            });
            const data = parseResponseMessage<Record<string, unknown>>(resp);
            if (data) {
              const props: Record<string, unknown> = {};
              // Extract watched properties
              for (const prop of SG_PROPS_TO_WATCH) {
                if (prop in data) {
                  props[prop] = data[prop];
                }
              }
              // Also extract from nested 'data' if present
              const nestedData = data.data as Record<string, unknown> | undefined;
              if (nestedData) {
                for (const prop of SG_PROPS_TO_WATCH) {
                  if (prop in nestedData && !(prop in props)) {
                    props[prop] = nestedData[prop];
                  }
                }
              }
              result[nodeId] = props;
            }
          } catch {
            // Node not found - skip
          }
        }
        return result;
      };

      // Enhanced row interface
      interface RowData {
        _hid: string;
        rowLabel: string;
        index?: number;
        // Visibility
        isOnScreen?: boolean;
        isHidden?: boolean;
        renderedListPosition?: number;
        focusedIndex?: number;
        height?: number;
        cellSize?: number[];
        rowState?: string;
        // Animation
        isAnimating?: boolean;
        currentTime?: number;
        timeToNextItem?: number;
        startIndex?: number;
        targetIndex?: number;
        // Cell scrolling
        virtualPosition?: number;
        numberOfItems?: number;
        // Focus
        direction?: number;
        focusStrategy?: string;
        // Cells (when watch_cells enabled)
        cells?: CellData[];
      }

      // Lightweight snapshot: GetFocusedView → GetDebugContext → GetCollectionView (always sequential).
      // Same WebSocket path for web and device; parallel sends start multiple timers while responses are
      // still queued and cause timeouts on both runtimes.
      // OPTIMIZATION: skipCollectionView=true skips expensive GetCollectionView (~112KB) when using watch_cv_rows
      const snapshot = async (includeRowDetails = false, includeCells = false, windowSize = 5, skipCollectionView = false) => {
        log(`snapshot() start: includeRowDetails=${includeRowDetails}, includeCells=${includeCells}, skipCollectionView=${skipCollectionView}`);
        const snapshotStart = Date.now();

        const runCmd = (cmd: RemoteDebugCommand, label: string) =>
          client.executeCommand(targetAppId, cmd, undefined, COMMAND_TIMEOUT_MS).catch((e) => {
            log(`${label} failed: ${e instanceof Error ? e.message : e}`);
            return null;
          });

        const focusResp = await runCmd(RemoteDebugCommand.GetFocusedView, 'GetFocusedView');
        const ctxResp = await runCmd(RemoteDebugCommand.GetDebugContext, 'GetDebugContext');
        const cvResp = skipCollectionView
          ? null
          : await runCmd(RemoteDebugCommand.GetCollectionView, 'GetCollectionView');

        const cmdCount = skipCollectionView ? 2 : 3;
        log(`snapshot() commands done in ${Date.now() - snapshotStart}ms (${cmdCount} commands, skipCV=${skipCollectionView})`);

        const focus = parseResponseMessage<{ _hid?: string; id?: string; name?: string }>(focusResp);
        const ctx = parseResponseMessage<{ data?: { navigation?: Record<string, unknown> } }>(ctxResp);
        const cvRaw = skipCollectionView ? [] : parseResponseMessage<Array<Record<string, unknown>>>(cvResp);
        const cvArray = Array.isArray(cvRaw) ? cvRaw : [];

        // Process CollectionViews with optional row details
        const collectionViews = await Promise.all(cvArray.map(async cv => {
          const rawRows = (cv.rows as Array<Record<string, unknown>>) ?? [];
          const focusedRowIdx = cv.focusedRowIndex as number ?? 0;

          const rows: RowData[] = rawRows.map((row, idx) => ({
            _hid: String(row._hid ?? row.id ?? ''),
            rowLabel: String(row.rowLabel ?? row.label?.toString().split(' (')[0] ?? row.type ?? `Row ${idx}`),
            index: typeof row.index === 'number' ? row.index : idx,
          }));

          // Track window boundaries for display
          let windowStart: number | undefined;
          let windowEnd: number | undefined;

          // Fetch detailed properties for rows if requested (windowed around focus)
          if (includeRowDetails && rows.length > 0) {
            windowStart = Math.max(0, focusedRowIdx - windowSize);
            windowEnd = Math.min(rows.length, focusedRowIdx + windowSize + 1);

            const windowedRows = rows.slice(windowStart, windowEnd);
            const detailsPromises = windowedRows.map(row => fetchRowDetails(row._hid));
            const details = await Promise.all(detailsPromises);

            for (let i = 0; i < details.length; i++) {
              const rowIndex = windowStart + i;
              rows[rowIndex] = { ...rows[rowIndex], ...details[i] };
            }
          }

          // Fetch cells for focused row if requested
          if (includeCells && rows.length > 0) {
            const focusedRow = rows.find(r => r.index === focusedRowIdx) ?? rows[focusedRowIdx];
            if (focusedRow && focusedRow._hid) {
              const cells = await fetchRowCells(focusedRow._hid);
              focusedRow.cells = cells;
            }
          }

          return {
            id: cv.id,
            _hid: cv._hid,
            focusedRowIndex: cv.focusedRowIndex,
            focusedItemIndex: cv.focusedItemIndex,
            focusedItemTitle: cv.focusedItemTitle,
            totalRowCount: cv.totalRowCount,
            rows,
            _windowStart: windowStart,
            _windowEnd: windowEnd,
          };
        }));

        return {
          focus: focus ? { _hid: focus._hid, id: focus.id, name: focus.name } : null,
          navigation: ctx?.data?.navigation ?? null,
          collectionViews,
        };
      };

      // Snapshot watched views
      const snapshotWatchedViews = async (hids: string[]): Promise<Record<string, Record<string, unknown>>> => {
        const result: Record<string, Record<string, unknown>> = {};
        for (const hid of hids) {
          try {
            const viewResp = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
              _hid: hid,
              path: '',
              isFullObject: true,
            });
            const viewData = parseResponseMessage<Record<string, unknown>>(viewResp);
            if (viewData?.data && typeof viewData.data === 'object') {
              result[hid] = extractViewProperties(viewData.data as Record<string, unknown>, propsToWatch);
            } else if (viewData) {
              result[hid] = extractViewProperties(viewData, propsToWatch);
            }
          } catch {
            // View not found or error - skip
          }
        }
        return result;
      };

      /**
       * GetFocusedView then GetRowsSlice sequentially. Roku/device debug often processes one command at a time;
       * parallel sends queue up and cause timeouts + high pendingRequestCount on the MCP client.
       */
      const snapshotFocusAndRowSliceSequential = async (
        rowIndices: number[]
      ): Promise<{
        state: Awaited<ReturnType<typeof snapshot>>;
        rowResult: RowTranslationsResult;
      }> => {
        log(`snapshotFocusAndRowSliceSequential() start: rowIndices=${JSON.stringify(rowIndices)}`);
        const t0 = Date.now();
        const focusResp = await client
          .executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView, undefined, COMMAND_TIMEOUT_MS)
          .catch((e) => {
            log(`GetFocusedView failed: ${e instanceof Error ? e.message : e}`);
            return null;
          });
        const focus = parseResponseMessage<{ _hid?: string; id?: string; name?: string }>(focusResp);
        const rowResult = await fetchRowTranslations(rowIndices);
        log(`snapshotFocusAndRowSliceSequential() done in ${Date.now() - t0}ms`);
        return {
          state: {
            focus: focus ? { _hid: focus._hid, id: focus.id, name: focus.name } : null,
            navigation: null,
            collectionViews: [],
          },
          rowResult,
        };
      };

      // Include row details when using timeline (for visual debugging)
      const includeRowDetails = timeline;

      // AUTO-DETECT CV CONTEXT: If auto_watch_cv is true and watch_cv_rows not specified,
      // get CV state first and auto-enable watch_cv_rows ±2 around focused row
      let effectiveWatchCvRows = watch_cv_rows;
      let effectiveWatchCells = watch_cells;
      if (auto_watch_cv && !watch_cv_rows) {
        log('auto_watch_cv: checking CV context...');
        try {
          // Quick GetRowsSlice call to check if focus is in a CV
          const cvCheck = await fetchRowTranslations([0]); // Just fetch row 0 to get CV metadata
          if (cvCheck.focusedRowIndex != null && cvCheck.focusedRowIndex >= 0) {
            const focusedRow = cvCheck.focusedRowIndex;
            const totalRows = cvCheck.totalRowCount ?? focusedRow + 5;
            // Set watch_cv_rows to ±2 rows around focused row
            effectiveWatchCvRows = [
              focusedRow - 2,
              focusedRow - 1,
              focusedRow,
              focusedRow + 1,
              focusedRow + 2,
            ].filter(r => r >= 0 && r < totalRows);
            effectiveWatchCells = true;
            log(`auto_watch_cv: detected CV, focusedRow=${focusedRow}, watching rows [${effectiveWatchCvRows.join(', ')}]`);
          } else {
            log('auto_watch_cv: focus not in CV, skipping row watch');
          }
        } catch (e) {
          log(`auto_watch_cv: CV check failed (${e instanceof Error ? e.message : e}), proceeding without auto-watch`);
        }
      }

      // OPTIMIZATION: Skip GetCollectionView when watch_cv_rows is provided (use GetRowsSlice instead)
      const skipCollectionView = !!(effectiveWatchCvRows && effectiveWatchCvRows.length > 0);

      // BEFORE — sequential snapshot then GetRowsSlice when watching rows (avoids piling concurrent WS commands on device)
      let before: Awaited<ReturnType<typeof snapshot>>;
      let rowDataBefore: RowTranslationsResult;
      if (skipCollectionView && effectiveWatchCvRows && effectiveWatchCvRows.length > 0) {
        log('Sequential snapshot then GetRowsSlice for initial state (watch_cv_rows)');
        before = await snapshot(includeRowDetails, effectiveWatchCells, window_size, true);
        rowDataBefore = await fetchRowTranslations(effectiveWatchCvRows);
      } else {
        before = await snapshot(includeRowDetails, effectiveWatchCells, window_size, skipCollectionView);
        rowDataBefore = { rows: [] };
      }

      // Determine which views to watch
      // OPTIMIZATION: Skip expensive autoDetectWatchHids (GetHsViews ~114KB) when watch_cv_rows is explicitly provided
      let effectiveWatchHids = watch_hids ?? [];
      if (effectiveWatchHids.length === 0 && !(effectiveWatchCvRows && effectiveWatchCvRows.length > 0)) {
        log('autoDetectWatchHids() starting (GetHsViews)...');
        const autoStart = Date.now();
        effectiveWatchHids = await withTimeout(
          autoDetectWatchHids(targetAppId, before.focus?._hid),
          COMMAND_TIMEOUT_MS,
          'autoDetectWatchHids'
        ).catch((e) => { log(`autoDetectWatchHids failed: ${e.message}`); return []; });
        log(`autoDetectWatchHids() done in ${Date.now() - autoStart}ms, found ${effectiveWatchHids.length} views`);
      } else if (effectiveWatchCvRows && effectiveWatchCvRows.length > 0) {
        log('Skipping autoDetectWatchHids - watch_cv_rows explicitly provided');
      }

      // Snapshot watched views before keys
      const watchedBefore = effectiveWatchHids.length > 0
        ? await snapshotWatchedViews(effectiveWatchHids)
        : {};

      const rowTranslationsBefore = rowDataBefore.rows;

      // Snapshot SG nodes before keys (for watch_sg_nodes)
      const sgNodesBefore = watch_sg_nodes && watch_sg_nodes.length > 0
        ? await snapshotSGNodes(watch_sg_nodes)
        : {};

      // Timeline mode: capture state after each key
      interface TimelineStep {
        step: number;
        trigger: string;
        timestamp: number;
        state: Awaited<ReturnType<typeof snapshot>>;
        watched: Record<string, Record<string, unknown>>;
        changes?: Record<string, { before: unknown; after: unknown }>;
        rowChanges?: Record<string, Record<string, { before: unknown; after: unknown }>>;
        // Per-step row translations (for watch_cv_rows with timeline)
        rowTranslations?: RowTranslation[];
        /** Full GetRowsSlice result — reuse for rowDataAfter to avoid an extra round-trip */
        rowSliceResult?: RowTranslationsResult;
        rowTranslationChanges?: Array<{
          rowIndex: number;
          rowLabel?: string;
          translationChange?: { before: number[] | undefined; after: number[] | undefined };
          cellChanges?: Array<{
            cellIndex: number;
            translationChange?: { before: number[] | undefined; after: number[] | undefined };
            innerTranslationChange?: { before: number[] | undefined; after: number[] | undefined };
          }>;
        }>;
      }
      const timelineSteps: TimelineStep[] = [];
      const startTime = Date.now();

      if (timeline) {
        // Reuse row slice from initial snapshot — no duplicate GetRowsSlice for step 0
        const initialRowTranslations =
          effectiveWatchCvRows && effectiveWatchCvRows.length > 0 ? rowDataBefore.rows : undefined;

        timelineSteps.push({
          step: 0,
          trigger: 'initial',
          timestamp: 0,
          state: before,
          watched: watchedBefore,
          rowTranslations: initialRowTranslations,
          rowSliceResult:
            effectiveWatchCvRows && effectiveWatchCvRows.length > 0 ? rowDataBefore : undefined,
        });
      }

      // ─────────────────────────────────────────────────────────────────────────
      // Row animation frame capture interfaces (defined early so we can use them)
      // ─────────────────────────────────────────────────────────────────────────
      interface RowAnimationFrame {
        frameIndex: number;
        timestamp_ms: number;
        rows: Array<{
          rowIndex: number;
          rowLabel?: string;
          translation?: number[];
          cells?: Array<{
            cellIndex: number;
            translation?: number[];
          }>;
        }>;
        notes?: string;
      }

      interface RowAnimationCapture {
        rowIndices: number[];
        frames: RowAnimationFrame[];
        totalDuration_ms: number;
        isSmoothAnimation: boolean;
        isImmediateJump: boolean;
      }

      let rowAnimationCapture: RowAnimationCapture | undefined;

      // ─────────────────────────────────────────────────────────────────────────
      // Per-key animation verdict interface (for per_key_animation mode)
      // ─────────────────────────────────────────────────────────────────────────
      interface PerKeyAnimFrame {
        timestamp_ms: number;
        rows: Array<{
          rowIndex: number;
          rowLabel?: string;
          y?: number;
          cells?: Array<{ cellIndex: number; y?: number }>;
        }>;
      }
      interface PerKeyAnimationVerdict {
        step: number;
        key: string;
        verdict: 'smooth' | 'jump' | 'no_change' | 'overshoot' | 'stall' | 'jank' | 'error';
        duration_ms: number;
        frameCount: number;
        translationChanges: number;
        details?: string;
        frames?: PerKeyAnimFrame[];
      }
      const perKeyAnimationVerdicts: PerKeyAnimationVerdict[] = [];

      // Send keys - wrapped in try-catch to handle overall timeout
      log(`Sending ${keys.length} keys: ${keys.join(', ')}`);
      try {
        for (let i = 0; i < keys.length; i++) {
          // Check if we've exceeded the overall timeout
          checkOverallTimeout();

          const key = keys[i];
          log(`Key [${i + 1}/${keys.length}]: ${key}`);
          await withTimeout(
            client.sendKeypress(targetAppId, key),
            COMMAND_TIMEOUT_MS,
            `sendKeypress(${key})`
          );
          await new Promise(r => setTimeout(r, 100));

          // ─────────────────────────────────────────────────────────────────────────
          // Per-key animation capture (when per_key_animation: true)
          // Captures a few frames after each key to determine smooth vs jump
          // SMART: Re-detects focused row/cell after each key to track correct rows
          // ─────────────────────────────────────────────────────────────────────────
          if (per_key_animation && effectiveWatchCvRows && effectiveWatchCvRows.length > 0) {
            const keyAnimStart = Date.now();
            const PER_KEY_MAX_FRAMES = 12;
            const PER_KEY_TIMEOUT = 300;
            const PER_KEY_INTERVAL = 16;

            const lastTranslations: Map<string, string> = new Map();
            let frameCount = 0;
            let translationChangeCount = 0;
            let framesWithChanges = 0;
            const capturedFrames: PerKeyAnimFrame[] = [];

            try {
              const initialRowData = await fetchRowTranslations(effectiveWatchCvRows);

              if (initialRowData.focusedRowIndex != null && initialRowData.focusedRowIndex >= 0) {
                const newFocusedRow = initialRowData.focusedRowIndex;
                const totalRows = initialRowData.totalRowCount ?? newFocusedRow + 10;
                const newWatchRows = [
                  newFocusedRow - 2, newFocusedRow - 1, newFocusedRow,
                  newFocusedRow + 1, newFocusedRow + 2,
                ].filter(r => r >= 0 && r < totalRows);
                effectiveWatchCvRows = newWatchRows;
                log(`Per-key animation [${i + 1}]: focus now at row ${newFocusedRow}, watching [${newWatchRows.join(', ')}]`);
              }

              // Helper to extract frame snapshot from row data
              const extractFrame = (rowData: RowTranslationsResult, ts: number): PerKeyAnimFrame => ({
                timestamp_ms: ts,
                rows: rowData.rows.map(r => ({
                  rowIndex: r.rowIndex,
                  rowLabel: r.rowLabel,
                  y: r.translation?.[1],
                  cells: r.cells?.slice(0, 3).map(c => ({
                    cellIndex: c.cellIndex,
                    y: c.translation?.[1],
                  })),
                })),
              });

              const rowDataForTracking = await fetchRowTranslations(effectiveWatchCvRows);
              for (const row of rowDataForTracking.rows) {
                if (row.cells) {
                  for (const cell of row.cells) {
                    lastTranslations.set(`row_${row.rowIndex}_cell_${cell.cellIndex}`, JSON.stringify(cell.translation));
                  }
                }
              }
              capturedFrames.push(extractFrame(rowDataForTracking, Date.now() - keyAnimStart));
              frameCount++;

              // Per-row Y tracking for overshoot/stall/jank detection
              const rowYHistory: Map<number, number[]> = new Map();
              for (const row of rowDataForTracking.rows) {
                const y = row.translation?.[1];
                if (y != null) rowYHistory.set(row.rowIndex, [y]);
              }

              let stableCount = 0;
              while (Date.now() - keyAnimStart < PER_KEY_TIMEOUT && frameCount < PER_KEY_MAX_FRAMES) {
                await new Promise(r => setTimeout(r, PER_KEY_INTERVAL));
                const rowData = await fetchRowTranslations(effectiveWatchCvRows);
                frameCount++;
                capturedFrames.push(extractFrame(rowData, Date.now() - keyAnimStart));

                let frameHadChange = false;
                for (const row of rowData.rows) {
                  const y = row.translation?.[1];
                  if (y != null) {
                    const hist = rowYHistory.get(row.rowIndex);
                    if (hist) hist.push(y); else rowYHistory.set(row.rowIndex, [y]);
                  }
                  if (row.cells) {
                    for (const cell of row.cells) {
                      const cellKey = `row_${row.rowIndex}_cell_${cell.cellIndex}`;
                      const currVal = JSON.stringify(cell.translation);
                      const prevVal = lastTranslations.get(cellKey);
                      if (prevVal && prevVal !== currVal) {
                        frameHadChange = true;
                        translationChangeCount++;
                      }
                      lastTranslations.set(cellKey, currVal);
                    }
                  }
                }

                if (frameHadChange) {
                  framesWithChanges++;
                }

                if (!frameHadChange) {
                  stableCount++;
                  if (stableCount >= 2 && translationChangeCount > 0) break;
                } else {
                  stableCount = 0;
                }
              }

              // --- Enhanced verdict logic ---
              let verdict: PerKeyAnimationVerdict['verdict'];
              let details: string | undefined;

              if (framesWithChanges === 0) {
                verdict = 'no_change';
                details = 'No movement detected';
              } else if (framesWithChanges === 1) {
                verdict = 'jump';
                details = `Immediate jump (1 frame, ${translationChangeCount} cells moved)`;
              } else {
                // Check for overshoot, stall, and front-loaded jank using row Y history
                let hasOvershoot = false;
                let hasStall = false;
                let hasFrontLoadedJank = false;

                for (const [, yValues] of rowYHistory) {
                  if (yValues.length < 3) continue;
                  const finalY = yValues[yValues.length - 1];
                  const startY = yValues[0];
                  const totalDelta = Math.abs(finalY - startY);
                  if (totalDelta < 1) continue;

                  // Overshoot: row goes past final Y then comes back
                  const movingDown = finalY < startY;
                  for (let f = 1; f < yValues.length - 1; f++) {
                    if (movingDown && yValues[f] < finalY - 2) { hasOvershoot = true; break; }
                    if (!movingDown && yValues[f] > finalY + 2) { hasOvershoot = true; break; }
                  }

                  // Front-loaded jank: >80% of movement in first frame
                  const firstFrameDelta = Math.abs(yValues[1] - yValues[0]);
                  if (firstFrameDelta > totalDelta * 0.8 && framesWithChanges >= 2) {
                    hasFrontLoadedJank = true;
                  }

                  // Stall: Y stops changing for 3+ consecutive frames before reaching final
                  let consecutiveStable = 0;
                  for (let f = 1; f < yValues.length; f++) {
                    if (Math.abs(yValues[f] - yValues[f - 1]) < 0.5) {
                      consecutiveStable++;
                      if (consecutiveStable >= 3 && Math.abs(yValues[f] - finalY) > 2) {
                        hasStall = true;
                        break;
                      }
                    } else {
                      consecutiveStable = 0;
                    }
                  }
                }

                if (hasOvershoot) {
                  verdict = 'overshoot';
                  details = `Overshoot detected (${framesWithChanges} frames, row went past target then corrected)`;
                } else if (hasStall) {
                  verdict = 'stall';
                  details = `Stall detected (${framesWithChanges} frames, animation paused mid-transition)`;
                } else if (hasFrontLoadedJank) {
                  verdict = 'jank';
                  details = `Front-loaded jank (>80% movement in first frame, ${framesWithChanges} total frames)`;
                } else {
                  verdict = 'smooth';
                  details = `Smooth (${framesWithChanges} frames, ${translationChangeCount} cell changes)`;
                }
              }

              perKeyAnimationVerdicts.push({
                step: i + 1,
                key,
                verdict,
                duration_ms: Date.now() - keyAnimStart,
                frameCount,
                translationChanges: translationChangeCount,
                details,
                frames: capturedFrames,
              });

              log(`Per-key animation [${i + 1}]: ${key} → ${verdict} (${frameCount} frames, ${framesWithChanges} with changes, ${translationChangeCount} total cell changes)`);
            } catch (err) {
              perKeyAnimationVerdicts.push({
                step: i + 1,
                key,
                verdict: 'error',
                duration_ms: Date.now() - keyAnimStart,
                frameCount,
                translationChanges: translationChangeCount,
                details: `Error: ${err instanceof Error ? err.message : String(err)}`,
                frames: capturedFrames,
              });
            }
          }

          if (timeline) {
            // Capture state after this key
            log(`Timeline: waiting ${delay_ms}ms then capturing state after key ${key}`);
            await new Promise(r => setTimeout(r, delay_ms));

            // Sequential GetFocusedView + GetRowsSlice when watch_cv_rows (device-friendly)
            let stepState: Awaited<ReturnType<typeof snapshot>>;
            let stepRowData: RowTranslationsResult | undefined;
            if (skipCollectionView && effectiveWatchCvRows && effectiveWatchCvRows.length > 0) {
              log(`Timeline: focus + row slice for step ${i + 1}`);
              const combined = await snapshotFocusAndRowSliceSequential(effectiveWatchCvRows);
              stepState = combined.state;
              stepRowData = combined.rowResult;
            } else {
              stepState = await snapshot(includeRowDetails, effectiveWatchCells, window_size, skipCollectionView);
            }
            const stepWatched = effectiveWatchHids.length > 0
              ? await snapshotWatchedViews(effectiveWatchHids)
              : {};

            const stepRowTranslations = stepRowData?.rows;

            // Compute changes from previous step
            const prevStep = timelineSteps[timelineSteps.length - 1];
            const stepChanges = computeStepChanges(prevStep.state, stepState, prevStep.watched, stepWatched, effectiveWatchHids);

            // Compute row-level changes
            const rowChanges = computeRowChanges(prevStep.state, stepState);

            // Compute row translation changes from previous step (for watch_cv_rows)
            // Note: Rows typically DON'T have translation - cells do. Compact animation changes cell Y.
            let stepRowTranslationChanges: TimelineStep['rowTranslationChanges'] = undefined;
            if (stepRowTranslations && prevStep.rowTranslations) {
              stepRowTranslationChanges = [];
              for (const currRow of stepRowTranslations) {
                const prevRow = prevStep.rowTranslations.find(r => r.rowIndex === currRow.rowIndex);
                if (!prevRow) continue;

                const rowChange: NonNullable<TimelineStep['rowTranslationChanges']>[0] = {
                  rowIndex: currRow.rowIndex,
                  rowLabel: currRow.rowLabel,
                };

                // Check row translation change (if rows have translation, which is rare)
                if (prevRow.translation && currRow.translation &&
                  JSON.stringify(prevRow.translation) !== JSON.stringify(currRow.translation)) {
                  rowChange.translationChange = {
                    before: prevRow.translation,
                    after: currRow.translation,
                  };
                }

                // ALWAYS check cell translation changes - this is where compact animation shows up
                // Cells have translation [x, y] and compact animation changes Y
                if (currRow.cells && prevRow.cells) {
                  const cellChanges: NonNullable<typeof rowChange.cellChanges> = [];
                  for (const currCell of currRow.cells) {
                    const prevCell = prevRow.cells.find(c => c.cellIndex === currCell.cellIndex);
                    if (prevCell) {
                      const prevTrans = prevCell.translation;
                      const currTrans = currCell.translation;
                      // Check if translation changed (or innerTranslation for nested cells)
                      const transChanged = JSON.stringify(prevTrans) !== JSON.stringify(currTrans);
                      const innerTransChanged = prevCell.innerTranslation && currCell.innerTranslation &&
                        JSON.stringify(prevCell.innerTranslation) !== JSON.stringify(currCell.innerTranslation);

                      if (transChanged || innerTransChanged) {
                        cellChanges.push({
                          cellIndex: currCell.cellIndex,
                          translationChange: transChanged ? {
                            before: prevTrans,
                            after: currTrans,
                          } : undefined,
                          // Also include inner translation if it changed
                          ...(innerTransChanged ? {
                            innerTranslationChange: {
                              before: prevCell.innerTranslation,
                              after: currCell.innerTranslation,
                            }
                          } : {}),
                        });
                      }
                    }
                  }
                  if (cellChanges.length > 0) {
                    rowChange.cellChanges = cellChanges;
                  }
                }

                // Add if there were ANY changes (row or cell level)
                if (rowChange.translationChange || rowChange.cellChanges) {
                  stepRowTranslationChanges.push(rowChange);
                }
              }
              if (stepRowTranslationChanges.length === 0) {
                stepRowTranslationChanges = undefined;
              }
            }

            timelineSteps.push({
              step: i + 1,
              trigger: key,
              timestamp: Date.now() - startTime,
              state: stepState,
              watched: stepWatched,
              changes: Object.keys(stepChanges).length > 0 ? stepChanges : undefined,
              rowChanges: Object.keys(rowChanges).length > 0 ? rowChanges : undefined,
              rowTranslations: stepRowTranslations,
              rowSliceResult: stepRowData,
              rowTranslationChanges: stepRowTranslationChanges,
            });
          }
        }
      } catch (timeoutErr) {
        // Overall timeout exceeded - drop all pending commands and return error
        const elapsed = Date.now() - diffStateStartTime;
        const errMsg = timeoutErr instanceof Error ? timeoutErr.message : String(timeoutErr);
        const droppedCount = client.clearPendingRequests('diff_state timeout - dropping queued commands');
        return {
          content: [{ type: 'text', text: `❌ diff_state aborted after ${elapsed}ms\n\n${errMsg}\n\nDropped ${droppedCount} pending command(s).\n\nTip: Use fewer keys, or split into multiple calls.` }],
          isError: true,
        };
      }

      // ─────────────────────────────────────────────────────────────────────────
      // IMMEDIATELY start row animation frame capture after keys (before delay_ms)
      // This captures the animation in progress, not after it's finished
      // NOTE: This now runs even with timeline: true - timeline captures per-key state,
      // animation_frames captures the LAST key's animation frames
      // ─────────────────────────────────────────────────────────────────────────
      if (animation_frames && effectiveWatchCvRows && effectiveWatchCvRows.length > 0) {
        const frames: RowAnimationFrame[] = [];
        const animStart = Date.now();
        let sawMovement = false;
        const lastTranslations: Map<string, string> = new Map();

        const captureRowFrame = async (frameIndex: number): Promise<RowAnimationFrame> => {
          const rowDataResult = await fetchRowTranslations(effectiveWatchCvRows);
          const rows = rowDataResult.rows.map(r => ({
            rowIndex: r.rowIndex,
            rowLabel: r.rowLabel,
            translation: r.translation,
            cells: r.cells?.slice(0, 3).map(c => ({
              cellIndex: c.cellIndex,
              translation: c.translation,
            })),
          }));

          // Check for movement (rows and cells)
          let notes: string | undefined;
          if (frameIndex > 0) {
            for (const row of rows) {
              // Check row translation
              const rowKey = `row_${row.rowIndex}`;
              const currRowVal = JSON.stringify(row.translation);
              const prevRowVal = lastTranslations.get(rowKey);
              if (prevRowVal && prevRowVal !== currRowVal) {
                sawMovement = true;
                if (!notes) notes = 'Row moved';
              }
              // Check cell translations
              if (row.cells) {
                for (const cell of row.cells) {
                  const cellKey = `row_${row.rowIndex}_cell_${cell.cellIndex}`;
                  const currCellVal = JSON.stringify(cell.translation);
                  const prevCellVal = lastTranslations.get(cellKey);
                  if (prevCellVal && prevCellVal !== currCellVal) {
                    sawMovement = true;
                    if (!notes) notes = 'Cell moved';
                  }
                }
              }
            }
          }

          // Update last translations (rows and cells)
          for (const row of rows) {
            lastTranslations.set(`row_${row.rowIndex}`, JSON.stringify(row.translation));
            if (row.cells) {
              for (const cell of row.cells) {
                lastTranslations.set(`row_${row.rowIndex}_cell_${cell.cellIndex}`, JSON.stringify(cell.translation));
              }
            }
          }

          return {
            frameIndex,
            timestamp_ms: Date.now() - animStart,
            rows,
            notes,
          };
        };

        // OPTIMIZATION: Adaptive sampling with early exit
        // - Start at frame_interval_ms (e.g., 30ms)
        // - Slow down to 50ms after detecting stability
        // - Exit early after 3 consecutive stable frames
        // - Max 10 frames to reduce GetRowsSlice calls from ~17 to ~5-8
        const MAX_FRAMES = 10;
        const STABLE_INTERVAL = 50;
        const STABILITY_THRESHOLD = 3;

        let frameIndex = 0;
        let currentInterval = frame_interval_ms;
        let stableCount = 0;
        let lastTranslationKey = '';

        // Capture initial frame immediately
        const initialFrame = await captureRowFrame(frameIndex++);
        frames.push(initialFrame);
        lastTranslationKey = JSON.stringify(initialFrame.rows.flatMap(r => r.cells?.map(c => c.translation) ?? []));

        // Capture frames during animation with adaptive sampling
        while (Date.now() - animStart < animation_timeout_ms && frameIndex < MAX_FRAMES) {
          await new Promise(r => setTimeout(r, currentInterval));
          const frame = await captureRowFrame(frameIndex++);
          frames.push(frame);

          // Check for stability (no translation changes)
          const translationKey = JSON.stringify(frame.rows.flatMap(r => r.cells?.map(c => c.translation) ?? []));
          if (translationKey === lastTranslationKey) {
            stableCount++;
            // If animation started and we've had 3 stable frames, exit early
            if (sawMovement && stableCount >= STABILITY_THRESHOLD) {
              log(`Animation frame capture: early exit after ${stableCount} stable frames`);
              break;
            }
            // Slow down polling when stable
            currentInterval = STABLE_INTERVAL;
          } else {
            stableCount = 0;
            currentInterval = frame_interval_ms; // Reset to fast polling
          }
          lastTranslationKey = translationKey;
        }

        log(`Animation frame capture: captured ${frames.length} frames in ${Date.now() - animStart}ms`);

        // Determine if smooth or immediate jump based on CELL translation changes
        // (Rows don't have translation property - cells do)
        const getCellTranslationsForFrame = (frame: RowAnimationFrame) =>
          frame.rows.flatMap(r => r.cells?.map(c => c.translation) ?? []);

        const translationChanges = frames.filter((f, i) => {
          if (i === 0) return false;
          const prev = frames[i - 1];
          return JSON.stringify(getCellTranslationsForFrame(f)) !==
            JSON.stringify(getCellTranslationsForFrame(prev));
        }).length;

        rowAnimationCapture = {
          rowIndices: effectiveWatchCvRows,
          frames,
          totalDuration_ms: Date.now() - animStart,
          isSmoothAnimation: translationChanges > 2,
          isImmediateJump: translationChanges === 1,
        };
      }

      // Compute row-level property changes between two states
      function computeRowChanges(
        prevState: Awaited<ReturnType<typeof snapshot>>,
        currState: Awaited<ReturnType<typeof snapshot>>
      ): Record<string, Record<string, { before: unknown; after: unknown }>> {
        const changes: Record<string, Record<string, { before: unknown; after: unknown }>> = {};

        // Build row maps from both states
        const prevRowMap = new Map<string, RowData>();
        const currRowMap = new Map<string, RowData>();

        for (const cv of prevState.collectionViews) {
          for (const row of cv.rows ?? []) {
            if (row._hid) prevRowMap.set(row._hid, row);
          }
        }
        for (const cv of currState.collectionViews) {
          for (const row of cv.rows ?? []) {
            if (row._hid) currRowMap.set(row._hid, row);
          }
        }

        // Compare rows that exist in both states
        const allHids = new Set([...prevRowMap.keys(), ...currRowMap.keys()]);
        for (const hid of allHids) {
          const prevRow = prevRowMap.get(hid);
          const currRow = currRowMap.get(hid);
          if (!prevRow || !currRow) continue;

          const rowChanges: Record<string, { before: unknown; after: unknown }> = {};

          // Compare row properties
          for (const prop of ROW_PROPS) {
            const prevVal = (prevRow as unknown as Record<string, unknown>)[prop];
            const currVal = (currRow as unknown as Record<string, unknown>)[prop];
            if (JSON.stringify(prevVal) !== JSON.stringify(currVal)) {
              rowChanges[prop] = { before: prevVal, after: currVal };
            }
          }

          if (Object.keys(rowChanges).length > 0) {
            const label = currRow.rowLabel || prevRow.rowLabel || hid;
            changes[`${hid}:${label}`] = rowChanges;
          }
        }

        return changes;
      }

      // For non-timeline mode, wait and capture final state
      let after: Awaited<ReturnType<typeof snapshot>>;
      let watchedAfter: Record<string, Record<string, unknown>>;

      if (timeline) {
        // Use last timeline step as "after"
        const lastStep = timelineSteps[timelineSteps.length - 1];
        after = lastStep.state;
        watchedAfter = lastStep.watched;
      } else {
        await new Promise(r => setTimeout(r, delay_ms));
        after = await snapshot(includeRowDetails, watch_cells, window_size, skipCollectionView);
        watchedAfter = effectiveWatchHids.length > 0
          ? await snapshotWatchedViews(effectiveWatchHids)
          : {};
      }

      // Capture row translations after keys (for watch_cv_rows)
      // Timeline: last step already ran GetRowsSlice — reuse (saves one round-trip + main-thread work)
      let rowDataAfter: RowTranslationsResult;
      if (!effectiveWatchCvRows || effectiveWatchCvRows.length === 0) {
        rowDataAfter = { rows: [] };
      } else if (timeline && timelineSteps.length > 0) {
        const lastSlice = timelineSteps[timelineSteps.length - 1].rowSliceResult;
        rowDataAfter = lastSlice ?? (await fetchRowTranslations(effectiveWatchCvRows));
      } else {
        rowDataAfter = await fetchRowTranslations(effectiveWatchCvRows);
      }
      const rowTranslationsAfter = rowDataAfter.rows;

      // Capture SG nodes after keys (for watch_sg_nodes)
      const sgNodesAfter = watch_sg_nodes && watch_sg_nodes.length > 0
        ? await snapshotSGNodes(watch_sg_nodes)
        : {};

      // Compute SG node changes
      interface SGNodeChange {
        nodeId: string;
        changes: Record<string, { before: unknown; after: unknown }>;
      }
      const sgNodeChanges: SGNodeChange[] = [];

      if (Object.keys(sgNodesBefore).length > 0) {
        for (const nodeId of Object.keys(sgNodesBefore)) {
          const before = sgNodesBefore[nodeId] ?? {};
          const after = sgNodesAfter[nodeId] ?? {};
          const nodeChanges: Record<string, { before: unknown; after: unknown }> = {};

          const allProps = new Set([...Object.keys(before), ...Object.keys(after)]);
          for (const prop of allProps) {
            if (JSON.stringify(before[prop]) !== JSON.stringify(after[prop])) {
              nodeChanges[prop] = { before: before[prop], after: after[prop] };
            }
          }

          if (Object.keys(nodeChanges).length > 0) {
            sgNodeChanges.push({ nodeId, changes: nodeChanges });
          }
        }
      }

      // Compute row translation changes
      interface RowTranslationChange {
        rowIndex: number;
        rowLabel?: string;
        rowHid?: string;
        translationChange?: { before: number[] | undefined; after: number[] | undefined };
        cellChanges?: Array<{
          cellIndex: number;
          cellHid?: string;
          translationChange?: { before: number[] | undefined; after: number[] | undefined };
          innerTranslationChange?: { before: number[] | undefined; after: number[] | undefined };
        }>;
      }
      const rowTranslationChanges: RowTranslationChange[] = [];

      if (rowTranslationsBefore.length > 0 && rowTranslationsAfter.length > 0) {
        for (let i = 0; i < rowTranslationsBefore.length; i++) {
          const rowBefore = rowTranslationsBefore[i];
          const rowAfter = rowTranslationsAfter.find(r => r.rowIndex === rowBefore.rowIndex) ?? { rowIndex: rowBefore.rowIndex };

          const rowChange: RowTranslationChange = {
            rowIndex: rowBefore.rowIndex,
            rowLabel: rowAfter.rowLabel ?? rowBefore.rowLabel,
            rowHid: rowAfter.rowHid ?? rowBefore.rowHid,
          };

          // Check row translation change
          if (JSON.stringify(rowBefore.translation) !== JSON.stringify(rowAfter.translation)) {
            rowChange.translationChange = { before: rowBefore.translation, after: rowAfter.translation };
          }

          // Check cell translation changes
          const cellChanges: RowTranslationChange['cellChanges'] = [];
          const beforeCells = rowBefore.cells ?? [];
          const afterCells = rowAfter.cells ?? [];

          for (const beforeCell of beforeCells) {
            const afterCell = afterCells.find(c => c.cellIndex === beforeCell.cellIndex);
            if (!afterCell) continue;

            const cellChange: NonNullable<RowTranslationChange['cellChanges']>[number] = {
              cellIndex: beforeCell.cellIndex,
              cellHid: afterCell.cellHid ?? beforeCell.cellHid,
            };

            if (JSON.stringify(beforeCell.translation) !== JSON.stringify(afterCell.translation)) {
              cellChange.translationChange = { before: beforeCell.translation, after: afterCell.translation };
            }
            if (JSON.stringify(beforeCell.innerTranslation) !== JSON.stringify(afterCell.innerTranslation)) {
              cellChange.innerTranslationChange = { before: beforeCell.innerTranslation, after: afterCell.innerTranslation };
            }

            if (cellChange.translationChange || cellChange.innerTranslationChange) {
              cellChanges.push(cellChange);
            }
          }

          if (cellChanges.length > 0) {
            rowChange.cellChanges = cellChanges;
          }

          if (rowChange.translationChange || rowChange.cellChanges) {
            rowTranslationChanges.push(rowChange);
          }
        }
      }

      // Helper to compute changes between two states
      function computeStepChanges(
        prevState: Awaited<ReturnType<typeof snapshot>>,
        currState: Awaited<ReturnType<typeof snapshot>>,
        prevWatched: Record<string, Record<string, unknown>>,
        currWatched: Record<string, Record<string, unknown>>,
        watchHids: string[]
      ): Record<string, { before: unknown; after: unknown }> {
        const changes: Record<string, { before: unknown; after: unknown }> = {};

        // Focus change
        const focusPrev = prevState.focus ? `${prevState.focus._hid}/${prevState.focus.id}` : null;
        const focusCurr = currState.focus ? `${currState.focus._hid}/${currState.focus.id}` : null;
        if (focusPrev !== focusCurr) {
          changes['focus'] = { before: prevState.focus, after: currState.focus };
        }

        // CV changes
        const maxCvs = Math.max(prevState.collectionViews.length, currState.collectionViews.length);
        for (let i = 0; i < maxCvs; i++) {
          const bCv = prevState.collectionViews[i];
          const aCv = currState.collectionViews[i];
          const cvId = aCv?.id ?? bCv?.id ?? `cv_${i}`;
          if (bCv && aCv) {
            for (const key of ['focusedRowIndex', 'focusedItemIndex'] as const) {
              if (JSON.stringify(bCv[key]) !== JSON.stringify(aCv[key])) {
                changes[`cv.${cvId}.${key}`] = { before: bCv[key], after: aCv[key] };
              }
            }
          }
        }

        // Watched view changes
        for (const hid of watchHids) {
          const bProps = prevWatched[hid] ?? {};
          const aProps = currWatched[hid] ?? {};
          const allProps = new Set([...Object.keys(bProps), ...Object.keys(aProps)]);
          for (const prop of allProps) {
            if (JSON.stringify(bProps[prop]) !== JSON.stringify(aProps[prop])) {
              changes[`${hid}.${prop}`] = { before: bProps[prop], after: aProps[prop] };
            }
          }
        }

        return changes;
      }

      // Build diff — only show what changed
      const changes: Record<string, { before: unknown; after: unknown }> = {};

      // Focus
      const focusBefore = before.focus ? `${before.focus._hid}/${before.focus.id}` : null;
      const focusAfter = after.focus ? `${after.focus._hid}/${after.focus.id}` : null;
      if (focusBefore !== focusAfter) {
        changes['focus'] = { before: before.focus, after: after.focus };
      }

      // Navigation context
      if (before.navigation && after.navigation) {
        for (const key of new Set([...Object.keys(before.navigation), ...Object.keys(after.navigation)])) {
          const bVal = (before.navigation as Record<string, unknown>)[key];
          const aVal = (after.navigation as Record<string, unknown>)[key];
          if (JSON.stringify(bVal) !== JSON.stringify(aVal)) {
            changes[`navigation.${key}`] = { before: bVal, after: aVal };
          }
        }
      }

      // CollectionView state (from snapshot - when not using skipCollectionView)
      const maxCvs = Math.max(before.collectionViews.length, after.collectionViews.length);
      for (let i = 0; i < maxCvs; i++) {
        const bCv = before.collectionViews[i];
        const aCv = after.collectionViews[i];
        const cvId = aCv?.id ?? bCv?.id ?? `cv_${i}`;
        if (bCv && aCv) {
          for (const key of ['focusedRowIndex', 'focusedItemIndex', 'focusedItemTitle', 'totalRowCount'] as const) {
            if (JSON.stringify(bCv[key]) !== JSON.stringify(aCv[key])) {
              changes[`cv.${cvId}.${key}`] = { before: bCv[key], after: aCv[key] };
            }
          }
        } else if (!bCv && aCv) {
          changes[`cv.${cvId}`] = { before: null, after: aCv };
        } else if (bCv && !aCv) {
          changes[`cv.${cvId}`] = { before: bCv, after: null };
        }
      }

      // CV focus changes from GetRowsSlice (when using watch_cv_rows with skipCollectionView)
      // This captures focusedRowIndex/focusedItemIndex changes even when we skip GetCollectionView
      if (skipCollectionView && rowDataBefore.focusedRowIndex !== undefined) {
        const cvId = rowDataAfter.cvHid ?? rowDataBefore.cvHid ?? 'cv';
        if (rowDataBefore.focusedRowIndex !== rowDataAfter.focusedRowIndex) {
          changes[`cv.${cvId}.focusedRowIndex`] = {
            before: rowDataBefore.focusedRowIndex,
            after: rowDataAfter.focusedRowIndex,
          };
        }
        if (rowDataBefore.focusedItemIndex !== rowDataAfter.focusedItemIndex) {
          changes[`cv.${cvId}.focusedItemIndex`] = {
            before: rowDataBefore.focusedItemIndex,
            after: rowDataAfter.focusedItemIndex,
          };
        }
        if (rowDataBefore.totalRowCount !== rowDataAfter.totalRowCount) {
          changes[`cv.${cvId}.totalRowCount`] = {
            before: rowDataBefore.totalRowCount,
            after: rowDataAfter.totalRowCount,
          };
        }
      }

      // Watched view property changes
      for (const hid of effectiveWatchHids) {
        const bProps = watchedBefore[hid] ?? {};
        const aProps = watchedAfter[hid] ?? {};
        const allProps = new Set([...Object.keys(bProps), ...Object.keys(aProps)]);

        for (const prop of allProps) {
          const bVal = bProps[prop];
          const aVal = aProps[prop];
          if (JSON.stringify(bVal) !== JSON.stringify(aVal)) {
            changes[`${hid}.${prop}`] = { before: bVal, after: aVal };
          }
        }
      }

      // ─────────────────────────────────────────────────────────────────────────
      // Animation frame capture (when animation_frames: true)
      // ─────────────────────────────────────────────────────────────────────────
      let animationCaptures: AnimationCapture[] = [];

      if (animation_frames && effectiveWatchHids.length > 0) {
        // For each watched view, capture frames at intervals during the animation
        const captureAnimationFrames = async (hid: string): Promise<AnimationCapture> => {
          const frames: AnimationFrame[] = [];
          const animStart = Date.now();
          let lastIsAnimating = false;
          let sawAnimation = false;
          let sawImmediateJump = false;
          let viewId: string | undefined;
          let viewType: string | undefined;

          // Capture initial frame
          const captureFrame = async (frameIndex: number): Promise<AnimationFrame> => {
            try {
              const viewResp = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
                _hid: hid,
                path: '',
                isFullObject: true,
              });
              const viewData = parseResponseMessage<Record<string, unknown>>(viewResp);
              const data = (viewData?.data as Record<string, unknown>) ?? viewData ?? {};

              if (!viewId && data.id) viewId = String(data.id);
              if (!viewType && data.constructor) viewType = String((data.constructor as { name?: string }).name ?? 'unknown');

              const isAnimating = Boolean(data.isAnimating);
              const props = extractViewProperties(data as Record<string, unknown>, propsToWatch);

              // Detect patterns
              let notes: string | undefined;
              if (frameIndex === 0) {
                if (isAnimating) {
                  notes = 'Animation started';
                  sawAnimation = true;
                }
              } else {
                if (!lastIsAnimating && isAnimating) {
                  notes = 'Animation started';
                  sawAnimation = true;
                } else if (lastIsAnimating && !isAnimating) {
                  notes = 'Animation complete';
                }

                // Check for immediate jump (value changed but never isAnimating)
                const prevFrame = frames[frames.length - 1];
                if (prevFrame && !isAnimating && !sawAnimation) {
                  // Check if any watched property changed
                  for (const prop of propsToWatch) {
                    const prevVal = prevFrame.properties[prop];
                    const currVal = props[prop];
                    if (JSON.stringify(prevVal) !== JSON.stringify(currVal)) {
                      notes = 'IMMEDIATE JUMP (no animation)';
                      sawImmediateJump = true;
                      break;
                    }
                  }
                }
              }

              lastIsAnimating = isAnimating;

              return {
                frameIndex,
                timestamp_ms: Date.now() - animStart,
                isAnimating,
                properties: props,
                notes,
              };
            } catch {
              return {
                frameIndex,
                timestamp_ms: Date.now() - animStart,
                isAnimating: false,
                properties: {},
                notes: 'Error capturing frame',
              };
            }
          };

          // Capture frames at intervals
          let frameIndex = 0;
          const maxFrames = Math.ceil(animation_timeout_ms / frame_interval_ms) + 1;

          while (Date.now() - animStart < animation_timeout_ms && frameIndex < maxFrames) {
            const frame = await captureFrame(frameIndex);
            frames.push(frame);
            frameIndex++;

            // If we saw animation start and it completed, we can stop early
            if (sawAnimation && !lastIsAnimating && frameIndex > 2) {
              break;
            }

            await new Promise(r => setTimeout(r, frame_interval_ms));
          }

          return {
            viewHid: hid,
            viewId,
            viewType,
            frames,
            totalDuration_ms: Date.now() - animStart,
            isSmoothAnimation: sawAnimation && frames.filter(f => f.isAnimating).length > 1,
            isImmediateJump: sawImmediateJump,
          };
        };

        // Capture animation frames for all watched views in parallel
        animationCaptures = await Promise.all(
          effectiveWatchHids.map(hid => captureAnimationFrames(hid))
        );
      }

      // Build summary with human-readable descriptions
      const summaryParts: string[] = [];
      if (Object.keys(changes).length === 0 && rowTranslationChanges.length === 0 && sgNodeChanges.length === 0) {
        summaryParts.push('No changes detected');
      } else {
        for (const k of Object.keys(changes)) {
          const c = changes[k];
          const bStr = typeof c.before === 'object' ? JSON.stringify(c.before) : String(c.before ?? 'null');
          const aStr = typeof c.after === 'object' ? JSON.stringify(c.after) : String(c.after ?? 'null');

          // Add human-readable context for common properties
          if (k.includes('._renderer.')) {
            const viewProp = k.replace('._renderer.', '.');
            const viewChange = changes[viewProp];
            const viewSame = viewChange ? JSON.stringify(viewChange.before) === JSON.stringify(viewChange.after) : true;
            const label = viewSame ? '(renderer changed during animation, view stayed)' : '(renderer)';
            summaryParts.push(`${k}: ${bStr} → ${aStr} ${label}`);
            continue;
          }
          if (k.endsWith('.currentScrollPosition')) {
            const bArr = c.before as [number, number] | undefined;
            const aArr = c.after as [number, number] | undefined;
            if (bArr && aArr) {
              const dx = (aArr[0] ?? 0) - (bArr[0] ?? 0);
              const dy = (aArr[1] ?? 0) - (bArr[1] ?? 0);
              if (dx !== 0 || dy !== 0) {
                summaryParts.push(`${k}: scrolled by (${dx}, ${dy})`);
                continue;
              }
            }
          }
          summaryParts.push(`${k}: ${bStr} → ${aStr}`);
        }

        // Add row translation changes to summary
        for (const rowChange of rowTranslationChanges) {
          const rowDesc = rowChange.rowLabel ? `Row ${rowChange.rowIndex} (${rowChange.rowLabel})` : `Row ${rowChange.rowIndex}`;
          if (rowChange.translationChange) {
            const before = rowChange.translationChange.before ?? [-1, -1];
            const after = rowChange.translationChange.after ?? [-1, -1];
            const dy = (after[1] ?? 0) - (before[1] ?? 0);
            summaryParts.push(`${rowDesc}: moved ${dy > 0 ? 'down' : 'up'} by ${Math.abs(dy)}px`);
          }
          if (rowChange.cellChanges && rowChange.cellChanges.length > 0) {
            const firstCellChange = rowChange.cellChanges[0];
            if (firstCellChange.translationChange) {
              const before = firstCellChange.translationChange.before ?? [-1, -1];
              const after = firstCellChange.translationChange.after ?? [-1, -1];
              const dy = (after[1] ?? 0) - (before[1] ?? 0);
              summaryParts.push(`${rowDesc} cells: moved ${dy > 0 ? 'down' : 'up'} by ${Math.abs(dy)}px`);
            }
          }
        }

        // Add SG node changes to summary
        for (const nodeChange of sgNodeChanges) {
          const changedProps = Object.keys(nodeChange.changes);
          if (changedProps.includes('translation')) {
            const change = nodeChange.changes.translation;
            const before = change.before as number[] | undefined;
            const after = change.after as number[] | undefined;
            if (before && after) {
              const dy = (after[1] ?? 0) - (before[1] ?? 0);
              const dx = (after[0] ?? 0) - (before[0] ?? 0);
              summaryParts.push(`SG ${nodeChange.nodeId}: moved by (${dx}, ${dy})`);
            }
          } else {
            summaryParts.push(`SG ${nodeChange.nodeId}: ${changedProps.join(', ')} changed`);
          }
        }
      }

      // Build timeline summary if in timeline mode
      let timelineSummary: string | undefined;
      if (timeline && timelineSteps.length > 0) {
        const stepSummaries = timelineSteps.map(step => {
          if (step.step === 0) {
            // Show initial cell translations if present (cells have Y, rows usually don't)
            if (step.rowTranslations && step.rowTranslations.length > 0) {
              const cellSummary = step.rowTranslations.map(r => {
                const cell0 = r.cells?.[0];
                const y = cell0?.translation?.[1] ?? r.translation?.[1] ?? '?';
                return `R${r.rowIndex}c0:Y=${y}`;
              }).join(' ');
              return `[0] initial | cells: ${cellSummary}`;
            }
            return `[0] initial`;
          }
          const changeCount = step.changes ? Object.keys(step.changes).length : 0;
          const changeDesc = changeCount > 0
            ? Object.entries(step.changes!).map(([k, v]) => {
              const bStr = typeof v.before === 'object' ? JSON.stringify(v.before) : String(v.before ?? 'null');
              const aStr = typeof v.after === 'object' ? JSON.stringify(v.after) : String(v.after ?? 'null');
              return `${k}: ${bStr}→${aStr}`;
            }).join(', ')
            : 'no changes';

          // Add row/cell translation changes to summary
          let rowTransDesc = '';
          if (step.rowTranslationChanges && step.rowTranslationChanges.length > 0) {
            const changeParts: string[] = [];
            for (const r of step.rowTranslationChanges) {
              // Check for row-level translation change
              if (r.translationChange) {
                const yBefore = r.translationChange.before?.[1] ?? '?';
                const yAfter = r.translationChange.after?.[1] ?? '?';
                const delta = typeof yBefore === 'number' && typeof yAfter === 'number'
                  ? (yAfter - yBefore > 0 ? `+${yAfter - yBefore}` : `${yAfter - yBefore}`)
                  : '?';
                changeParts.push(`R${r.rowIndex}:Δy=${delta}`);
              }
              // Check for cell-level translation changes (this is where compact animation shows)
              if (r.cellChanges && r.cellChanges.length > 0) {
                for (const c of r.cellChanges) {
                  if (c.translationChange) {
                    const yBefore = c.translationChange.before?.[1] ?? '?';
                    const yAfter = c.translationChange.after?.[1] ?? '?';
                    const delta = typeof yBefore === 'number' && typeof yAfter === 'number'
                      ? (yAfter - yBefore > 0 ? `+${yAfter - yBefore}` : `${yAfter - yBefore}`)
                      : '?';
                    changeParts.push(`R${r.rowIndex}c${c.cellIndex}:Δy=${delta}`);
                  }
                }
              }
            }
            if (changeParts.length > 0) {
              rowTransDesc = ' | cells: ' + changeParts.join(' ');
            }
          } else if (step.rowTranslations && step.rowTranslations.length > 0) {
            // No changes, show current cell positions
            const posParts: string[] = [];
            for (const r of step.rowTranslations) {
              const cell0 = r.cells?.[0];
              if (cell0?.translation) {
                posParts.push(`R${r.rowIndex}c0:Y=${cell0.translation[1]}`);
              }
            }
            if (posParts.length > 0) {
              rowTransDesc = ' | cells: ' + posParts.join(' ') + ' (no change)';
            }
          }

          return `[${step.step}] ${step.trigger} +${step.timestamp}ms: ${changeDesc}${rowTransDesc}`;
        });
        timelineSummary = stepSummaries.join('\n');
      }

      // Simplify timeline for output (remove full state, keep changes)
      const timelineOutput = timeline
        ? timelineSteps.map(step => ({
          step: step.step,
          trigger: step.trigger,
          timestamp: step.timestamp,
          changes: step.changes,
          // Include row translation changes if present
          ...(step.rowTranslationChanges ? { rowTranslationChanges: step.rowTranslationChanges } : {}),
          // Include current row translations for reference
          ...(step.rowTranslations ? {
            rowTranslations: step.rowTranslations.map(r => ({
              rowIndex: r.rowIndex,
              rowLabel: r.rowLabel,
              translation: r.translation,
              cells: r.cells?.slice(0, 3).map(c => ({
                cellIndex: c.cellIndex,
                translation: c.translation,
              })),
            }))
          } : {}),
        }))
        : undefined;

      // ─────────────────────────────────────────────────────────────────────────
      // CV Diagnostics (when diagnose_cv: true)
      // ─────────────────────────────────────────────────────────────────────────
      interface DiagnosticCheck {
        name: string;
        status: 'pass' | 'warn' | 'fail';
        message: string;
        values?: Record<string, unknown>;
      }
      const diagnostics: DiagnosticCheck[] = [];

      if (diagnose_cv && rowDataAfter) {
        const vY = rowDataAfter.virtualY;
        const tVY = rowDataAfter.targetVirtualY;
        const cvAnim = rowDataAfter.cvIsAnimating;
        const fvr = rowDataAfter.firstVisibleRow;
        const lvr = rowDataAfter.lastVisibleRow;
        const vpH = rowDataAfter.viewportHeight;
        const focRow = rowDataAfter.focusedRowIndex;

        // 1. Focus in visible window
        if (focRow != null && fvr != null && lvr != null) {
          const inWindow = focRow >= fvr && focRow <= lvr;
          diagnostics.push({
            name: 'focus-in-window',
            status: inWindow ? 'pass' : 'fail',
            message: inWindow
              ? `Focused row ${focRow} is within visible window [${fvr}..${lvr}]`
              : `Focused row ${focRow} is OUTSIDE visible window [${fvr}..${lvr}]`,
            values: { focusedRowIndex: focRow, firstVisibleRow: fvr, lastVisibleRow: lvr },
          });
        }

        // 2. Row position audit
        if (vY != null && vpH != null) {
          for (const row of rowDataAfter.rows) {
            if (row.isOnScreen && row.renderedListPosition != null) {
              const screenY = row.renderedListPosition - vY;
              const withinViewport = screenY >= -vpH * 0.5 && screenY <= vpH * 1.5;
              if (!withinViewport) {
                diagnostics.push({
                  name: 'row-position-audit',
                  status: 'fail',
                  message: `Row ${row.rowIndex} (${row.rowLabel}) marked isOnScreen but screen Y=${Math.round(screenY)} is outside viewport [0..${vpH}]`,
                  values: { rowIndex: row.rowIndex, renderedListPosition: row.renderedListPosition, virtualY: vY, screenY: Math.round(screenY), viewportHeight: vpH },
                });
              }
            }
          }
          if (!diagnostics.find(d => d.name === 'row-position-audit')) {
            diagnostics.push({ name: 'row-position-audit', status: 'pass', message: 'All on-screen rows have valid positions within viewport' });
          }
        }

        // 3. Gap detection between consecutive visible rows
        const visibleRows = rowDataAfter.rows
          .filter(r => r.isOnScreen && r.renderedListPosition != null && r.height != null)
          .sort((a, b) => a.rowIndex - b.rowIndex);
        let gapFound = false;
        for (let g = 0; g < visibleRows.length - 1; g++) {
          const curr = visibleRows[g];
          const next = visibleRows[g + 1];
          if (curr.renderedListPosition != null && curr.height != null && next.renderedListPosition != null) {
            const expectedNextPos = curr.renderedListPosition + curr.height;
            const gap = next.renderedListPosition - expectedNextPos;
            if (Math.abs(gap) > 2) {
              gapFound = true;
              diagnostics.push({
                name: 'gap-detection',
                status: 'warn',
                message: `Gap of ${Math.round(gap)}px between row ${curr.rowIndex} and row ${next.rowIndex}`,
                values: { row: curr.rowIndex, endPos: Math.round(expectedNextPos), nextRow: next.rowIndex, nextPos: Math.round(next.renderedListPosition), gap: Math.round(gap) },
              });
            }
          }
        }
        if (!gapFound && visibleRows.length > 1) {
          diagnostics.push({ name: 'gap-detection', status: 'pass', message: 'No gaps between consecutive visible rows' });
        }

        // 4. Empty row detection
        for (const row of rowDataAfter.rows) {
          if (row.isOnScreen && row.renderedCellCount === 0 && row.numberOfItems != null && row.numberOfItems > 0) {
            diagnostics.push({
              name: 'empty-row',
              status: 'fail',
              message: `Row ${row.rowIndex} (${row.rowLabel}) is on-screen with ${row.numberOfItems} items but 0 rendered cells`,
              values: { rowIndex: row.rowIndex, numberOfItems: row.numberOfItems, renderedCellCount: 0 },
            });
          }
        }
        if (!diagnostics.find(d => d.name === 'empty-row')) {
          diagnostics.push({ name: 'empty-row', status: 'pass', message: 'All on-screen rows have rendered cells' });
        }

        // 5. Animation stuck
        if (cvAnim === true) {
          diagnostics.push({
            name: 'animation-stuck',
            status: 'warn',
            message: `CV isAnimating is still true after ${delay_ms}ms delay`,
            values: { cvIsAnimating: true, delay_ms },
          });
        } else {
          diagnostics.push({ name: 'animation-stuck', status: 'pass', message: 'CV animation is idle' });
        }

        // 6. Stale position (virtualY != targetVirtualY and not animating)
        if (vY != null && tVY != null && cvAnim === false && Math.abs(vY - tVY) > 1) {
          diagnostics.push({
            name: 'stale-position',
            status: 'fail',
            message: `virtualY=${Math.round(vY)} != targetVirtualY=${Math.round(tVY)} but CV is not animating (scroll settled at wrong position)`,
            values: { virtualY: vY, targetVirtualY: tVY, cvIsAnimating: false },
          });
        } else {
          diagnostics.push({ name: 'stale-position', status: 'pass', message: 'Scroll position matches target' });
        }
      }

      /** Single payload for JSON / format "both" — avoids duplicating key sends for a second format. */
      const buildJsonPayload = (): Record<string, unknown> => ({
        success: true,
        keys_sent: keys,
        changes_count: Object.keys(changes).length,
        changes,
        ...(effectiveWatchHids.length > 0 ? { watched_views: effectiveWatchHids } : {}),
        properties_watched: propsToWatch,
        summary: summaryParts.join('\n'),
        ...(timeline ? { timeline: timelineOutput, timeline_summary: timelineSummary } : {}),
        ...(animation_frames && animationCaptures.length > 0 ? { animation_captures: animationCaptures } : {}),
        ...(rowAnimationCapture ? { row_animation_capture: rowAnimationCapture } : {}),
        ...(perKeyAnimationVerdicts.length > 0 ? { per_key_animation: perKeyAnimationVerdicts } : {}),
        ...(rowTranslationChanges.length > 0 ? { row_translation_changes: rowTranslationChanges } : {}),
        ...(sgNodeChanges.length > 0 ? { sg_node_changes: sgNodeChanges } : {}),
        ...(diagnostics.length > 0 ? { diagnostics } : {}),
        ...(rowDataAfter.virtualY != null ? {
          cv_state: {
            virtualY: rowDataAfter.virtualY,
            targetVirtualY: rowDataAfter.targetVirtualY,
            cvIsAnimating: rowDataAfter.cvIsAnimating,
            firstVisibleRow: rowDataAfter.firstVisibleRow,
            lastVisibleRow: rowDataAfter.lastVisibleRow,
            viewportHeight: rowDataAfter.viewportHeight,
          },
        } : {}),
        _timing_ms: Date.now() - diffStateStartTime,
      });

      // ─────────────────────────────────────────────────────────────────────────
      // Table formatting (when format='table')
      // ─────────────────────────────────────────────────────────────────────────
      if (format === 'table') {
        const formatTableOutput = (): string => {
          const lines: string[] = [];
          const line = '═'.repeat(76);
          const thinLine = '─'.repeat(70);

          // Header
          lines.push('');
          lines.push(`╔${line}╗`);
          lines.push(`║ diff_state: ${keys.join(' → ').padEnd(61)} ║`);
          lines.push(`║ Mode: ${timeline ? 'timeline' : 'before/after'} | Delay: ${delay_ms}ms | Props: ${propsToWatch.length}`.padEnd(77) + '║');
          lines.push(`╚${line}╝`);

          // Mode conflict warnings
          if (modeWarnings.length > 0) {
            lines.push('');
            for (const warn of modeWarnings) {
              lines.push(`\x1b[33m${warn}\x1b[0m`);
            }
          }

          // === CHANGES SUMMARY at TOP ===
          {
            const summaryItems: string[] = [];

            // Focus change (use 'before' and 'after' variables)
            const beforeFocus = before?.focus;
            const afterFocus = after?.focus;
            const focusBeforeStr = beforeFocus ? (beforeFocus.id || beforeFocus._hid || 'unknown') : 'none';
            const focusAfterStr = afterFocus ? (afterFocus.id || afterFocus._hid || 'unknown') : 'none';
            if (focusBeforeStr !== focusAfterStr) {
              summaryItems.push(`\x1b[33mFocus:\x1b[0m ${focusBeforeStr} \x1b[33m→\x1b[0m ${focusAfterStr}`);
            }

            // CV position changes (use 'before' and 'after' variables)
            for (const afterCv of after?.collectionViews ?? []) {
              const beforeCv = before?.collectionViews?.find(
                c => c._hid === afterCv._hid || c.id === afterCv.id
              );
              if (beforeCv) {
                const rowChanged = beforeCv.focusedRowIndex !== afterCv.focusedRowIndex;
                const cellChanged = beforeCv.focusedItemIndex !== afterCv.focusedItemIndex;
                if (rowChanged || cellChanged) {
                  const cvName = afterCv.id || afterCv._hid || 'CV';
                  if (rowChanged && cellChanged) {
                    summaryItems.push(`\x1b[36m${cvName}:\x1b[0m row ${beforeCv.focusedRowIndex}\x1b[33m→\x1b[0m${afterCv.focusedRowIndex}, cell ${beforeCv.focusedItemIndex}\x1b[33m→\x1b[0m${afterCv.focusedItemIndex}`);
                  } else if (rowChanged) {
                    summaryItems.push(`\x1b[36m${cvName}:\x1b[0m row ${beforeCv.focusedRowIndex}\x1b[33m→\x1b[0m${afterCv.focusedRowIndex}`);
                  } else {
                    summaryItems.push(`\x1b[36m${cvName}:\x1b[0m cell ${beforeCv.focusedItemIndex}\x1b[33m→\x1b[0m${afterCv.focusedItemIndex}`);
                  }
                }
              }
            }

            // Property changes count (use 'changes' variable, not 'propertyChanges')
            const changesKeys = Object.keys(changes);
            if (changesKeys.length > 0) {
              summaryItems.push(`\x1b[35m${changesKeys.length} property change(s)\x1b[0m`);
            }

            // Row translation changes
            if (rowTranslationChanges.length > 0) {
              summaryItems.push(`\x1b[34m${rowTranslationChanges.length} row(s)\x1b[0m moved`);
            }

            // SG node changes
            if (sgNodeChanges.length > 0) {
              summaryItems.push(`\x1b[32m${sgNodeChanges.length} SG node(s)\x1b[0m changed`);
            }

            if (summaryItems.length > 0) {
              lines.push('');
              lines.push('\x1b[1m┌─ Changes Summary ────────────────────────────────────────────────────────┐\x1b[0m');
              for (const item of summaryItems) {
                lines.push(`\x1b[1m│\x1b[0m ${item}`);
              }
              lines.push('\x1b[1m└──────────────────────────────────────────────────────────────────────────┘\x1b[0m');
            } else {
              lines.push('');
              lines.push('\x1b[2m(no changes detected)\x1b[0m');
            }
          }

          // Animation verdict summary at TOP (if animation_frames enabled)
          if (animation_frames && (animationCaptures.length > 0 || rowAnimationCapture)) {
            lines.push('');
            const verdicts: string[] = [];
            for (const capture of animationCaptures) {
              const viewDesc = capture.viewId || capture.viewHid;
              if (capture.isSmoothAnimation) {
                verdicts.push(`\x1b[32m✓ SMOOTH\x1b[0m ${viewDesc} (${capture.frames.length} frames, ${capture.totalDuration_ms}ms)`);
              } else if (capture.isImmediateJump) {
                verdicts.push(`\x1b[31m✗ JUMP\x1b[0m ${viewDesc} (immediate, no animation)`);
              }
            }
            if (rowAnimationCapture) {
              if (rowAnimationCapture.isSmoothAnimation) {
                verdicts.push(`\x1b[32m✓ SMOOTH\x1b[0m rows (${rowAnimationCapture.frames.length} frames, ${rowAnimationCapture.totalDuration_ms}ms)`);
              } else if (rowAnimationCapture.isImmediateJump) {
                verdicts.push(`\x1b[31m✗ JUMP\x1b[0m rows (immediate, no animation)`);
              }
            }
            if (verdicts.length > 0) {
              lines.push(`Animation: ${verdicts.join(' | ')}`);
            }
          }

          // Per-key animation verdicts at TOP (if per_key_animation enabled)
          if (perKeyAnimationVerdicts.length > 0) {
            lines.push('');
            lines.push('┌─ Per-Key Animation ─────────────────────────────────────────────────────────┐');

            // Summary line
            const smoothCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'smooth').length;
            const jumpCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'jump').length;
            const noChangeCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'no_change').length;
            const errorCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'error').length;

            const summaryParts: string[] = [];
            if (smoothCount > 0) summaryParts.push(`\x1b[32m${smoothCount} smooth\x1b[0m`);
            if (jumpCount > 0) summaryParts.push(`\x1b[31m${jumpCount} jump\x1b[0m`);
            if (noChangeCount > 0) summaryParts.push(`\x1b[2m${noChangeCount} no change\x1b[0m`);
            if (errorCount > 0) summaryParts.push(`\x1b[33m${errorCount} error\x1b[0m`);
            lines.push(`│ Summary: ${summaryParts.join(', ')}`.padEnd(86) + '│');
            lines.push('├──────┬──────────┬───────────┬─────────────────────────────────────────────┤');
            lines.push('│ Step │ Key      │ Verdict   │ Details                                     │');
            lines.push('├──────┼──────────┼───────────┼─────────────────────────────────────────────┤');

            for (const v of perKeyAnimationVerdicts) {
              const verdictDisplay = v.verdict === 'smooth' ? '\x1b[32m✓ smooth\x1b[0m' :
                v.verdict === 'jump' ? '\x1b[31m✗ JUMP\x1b[0m  ' :
                  v.verdict === 'no_change' ? '\x1b[2m- none\x1b[0m  ' :
                    '\x1b[33m! error\x1b[0m ';
              const stepStr = String(v.step).padStart(4);
              const keyStr = v.key.padEnd(8);
              const detailStr = (v.details || '').slice(0, 43).padEnd(43);
              lines.push(`│ ${stepStr} │ ${keyStr} │ ${verdictDisplay} │ ${detailStr} │`);
            }
            lines.push('└──────┴──────────┴───────────┴─────────────────────────────────────────────┘');
          }

          // ANSI color codes
          const C = {
            reset: '\x1b[0m',
            bold: '\x1b[1m',
            dim: '\x1b[2m',
            red: '\x1b[31m',
            green: '\x1b[32m',
            yellow: '\x1b[33m',
            blue: '\x1b[34m',
            magenta: '\x1b[35m',
            cyan: '\x1b[36m',
            white: '\x1b[37m',
            bgRed: '\x1b[41m',
            bgGreen: '\x1b[42m',
            bgYellow: '\x1b[43m',
          };

          // Format value for display
          const fmtVal = (val: unknown, prop?: string): string => {
            if (val === undefined || val === null) return `${C.dim}-${C.reset}`;
            if (typeof val === 'boolean') {
              if (prop === 'isOnScreen') return val ? `${C.green}ON${C.reset}` : `${C.dim}off${C.reset}`;
              if (prop === 'visible') return val ? `${C.green}visible${C.reset}` : `${C.dim}hidden${C.reset}`;
              if (prop === 'isAnimating') return val ? `${C.yellow}ANIM${C.reset}` : `${C.dim}idle${C.reset}`;
              return val ? 'yes' : 'no';
            }
            if (Array.isArray(val)) return val.join(',');
            if (typeof val === 'object') return JSON.stringify(val);
            return String(val);
          };

          // Format change with clear labels and colors
          const fmtChange = (prop: string, before: unknown, after: unknown): string => {
            const bStr = fmtVal(before, prop);
            const aStr = fmtVal(after, prop);

            // Semantic descriptions for common properties
            if (prop.includes('._renderer.')) {
              return `${bStr} ${C.yellow}→${C.reset} ${aStr} ${C.magenta}(renderer)${C.reset}`;
            }
            if (prop === 'isOnScreen' || prop.endsWith('.isOnScreen')) {
              // Virtualization markers: track row recycling vs scrolling
              const wasInPool = before === undefined || before === null;
              const nowInPool = after === undefined || after === null;
              const wasOnScreen = before === true;
              const nowOnScreen = after === true;
              const wasOffScreen = before === false;
              const nowOffScreen = after === false;

              if (wasInPool && nowOnScreen) {
                // Row recycled from pool
                return `${C.dim}-${C.reset} ${C.yellow}→${C.reset} ${C.green}ON${C.reset} ${C.magenta}[RECYCLED]${C.reset}`;
              }
              if (wasOnScreen && nowInPool) {
                // Row returned to pool
                return `${C.green}ON${C.reset} ${C.yellow}→${C.reset} ${C.dim}-${C.reset} ${C.magenta}[POOLED]${C.reset}`;
              }
              if (wasOffScreen && nowOnScreen) {
                // Row scrolling into view
                return `${C.dim}off${C.reset} ${C.yellow}→${C.reset} ${C.green}ON${C.reset} ${C.cyan}[%.ON]${C.reset}`;
              }
              if (wasOnScreen && nowOffScreen) {
                // Row scrolling out of view
                return `${C.green}ON${C.reset} ${C.yellow}→${C.reset} ${C.dim}off${C.reset} ${C.cyan}[%..]${C.reset}`;
              }
              // Fallback for other cases
              if (after === true) return `${C.dim}off${C.reset} ${C.yellow}→${C.reset} ${C.green}ON${C.reset} (became visible)`;
              if (after === false) return `${C.green}ON${C.reset} ${C.yellow}→${C.reset} ${C.dim}off${C.reset} (scrolled out)`;
            }
            if (prop === 'visible' || prop.endsWith('.visible')) {
              if (after === true) return `${C.dim}hidden${C.reset} ${C.yellow}→${C.reset} ${C.green}visible${C.reset}`;
              if (after === false) return `${C.green}visible${C.reset} ${C.yellow}→${C.reset} ${C.dim}hidden${C.reset}`;
            }
            if (prop.includes('currentScrollPosition') && Array.isArray(before) && Array.isArray(after)) {
              const dx = (after[0] ?? 0) - (before[0] ?? 0);
              const dy = (after[1] ?? 0) - (before[1] ?? 0);
              return `${C.cyan}scrolled by (${dx}, ${dy})${C.reset}`;
            }
            return `${bStr} ${C.yellow}→${C.reset} ${aStr}`;
          };

          // Helper to strip ANSI codes for length calculation (ESC + CSI)
          const ansiCsiRe = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9;]*m`, 'g');
          const stripAnsi = (s: string): string => s.replace(ansiCsiRe, '');

          // Helper to pad string (accounting for ANSI codes)
          const pad = (s: string, len: number): string => {
            const visLen = stripAnsi(s).length;
            if (visLen >= len) return s.slice(0, len + (s.length - visLen));
            return s + ' '.repeat(len - visLen);
          };
          const padL = (s: string, len: number): string => {
            const visLen = stripAnsi(s).length;
            if (visLen >= len) return s.slice(0, len + (s.length - visLen));
            return ' '.repeat(len - visLen) + s;
          };

          if (timeline && timelineSteps.length > 0) {
            // Timeline mode: show each step with row table
            for (let i = 0; i < timelineSteps.length; i++) {
              const step = timelineSteps[i];
              const prevStep = i > 0 ? timelineSteps[i - 1] : undefined;

              lines.push('');
              if (step.step === 0) {
                lines.push(`${C.bold}[0] initial${C.reset} ${C.dim}${thinLine.slice(0, 55)}${C.reset}`);
              } else {
                lines.push(`${C.bold}[${step.step}]${C.reset} ${C.cyan}${step.trigger}${C.reset} ${C.dim}+${step.timestamp}ms ${thinLine.slice(0, 45)}${C.reset}`);
              }

              // Show focus
              const focusDesc = step.state.focus
                ? `${step.state.focus.id || step.state.focus._hid}`
                : 'none';
              lines.push(`    ${C.magenta}Focus:${C.reset} ${focusDesc}`);

              // Show CV indices
              for (const cv of step.state.collectionViews) {
                const totalRowsStr = cv.totalRowCount ? ` (${cv.totalRowCount} total rows)` : '';
                lines.push(`    ${C.blue}CV${C.reset} ${cv.id || cv._hid}: row ${C.yellow}${cv.focusedRowIndex}${C.reset}, cell ${C.yellow}${cv.focusedItemIndex}${C.reset}${C.dim}${totalRowsStr}${C.reset}`);

                // Show row table if rows have details (check focused row, not row 0)
                const rows = cv.rows ?? [];
                const checkRowIdx = typeof cv.focusedRowIndex === 'number' ? cv.focusedRowIndex : 0;
                const hasRowDetails = rows.length > 0 && rows[checkRowIdx]?.isOnScreen !== undefined;
                if (hasRowDetails) {
                  lines.push('');

                  // Build prev row map for change detection
                  const prevRowMap = new Map<string, RowData>();
                  if (prevStep) {
                    const prevCv = prevStep.state.collectionViews.find(c => c._hid === cv._hid || c.id === cv.id);
                    for (const r of prevCv?.rows ?? []) {
                      if (r._hid) prevRowMap.set(r._hid, r);
                    }
                  }

                  // Format row values with change indicators
                  const fmtRowVal = (row: RowData, prevRow: RowData | undefined, prop: keyof RowData, width: number): string => {
                    const val = row[prop];
                    const prevVal = prevRow?.[prop];
                    const changed = prevRow !== undefined && JSON.stringify(val) !== JSON.stringify(prevVal);

                    let str = fmtVal(val, prop as string);
                    if (changed && prevVal !== undefined) {
                      const prevStr = fmtVal(prevVal, prop as string);
                      str = `${C.dim}${stripAnsi(prevStr)}${C.reset}${C.yellow}→${C.reset}${str}`;
                    }
                    return pad(str, width);
                  };

                  // Determine window boundaries for display
                  const windowStart = cv._windowStart ?? 0;
                  const windowEnd = cv._windowEnd ?? rows.length;
                  const focusedRowIdx = typeof cv.focusedRowIndex === 'number' ? cv.focusedRowIndex : 0;

                  // Show truncation marker above window
                  if (windowStart > 0) {
                    lines.push(`    ${C.dim}... ${windowStart} rows above ...${C.reset}`);
                  }

                  // Table header with color
                  lines.push(`    ${C.cyan}${C.bold}${pad('HID', 6)}│ ${pad('Label', 18)}│ ${pad('OnScr', 6)}│ ${pad('Pos', 4)}│ ${pad('FocIdx', 7)}│ ${pad('Ht', 4)}│ ${pad('Anim', 5)}│ ${pad('T→Nxt', 6)}│ ${pad('VirtPos', 8)}│ ${pad('Items', 6)}${C.reset}`);
                  lines.push(`    ${C.dim}${'─'.repeat(6)}┼${'─'.repeat(19)}┼${'─'.repeat(7)}┼${'─'.repeat(5)}┼${'─'.repeat(8)}┼${'─'.repeat(5)}┼${'─'.repeat(6)}┼${'─'.repeat(7)}┼${'─'.repeat(9)}┼${'─'.repeat(7)}${C.reset}`);

                  // Display only rows within the window
                  for (let ri = windowStart; ri < windowEnd; ri++) {
                    const row = rows[ri];
                    if (!row) continue;
                    const prevRow = prevRowMap.get(row._hid);
                    const isFocused = ri === focusedRowIdx;

                    const focusMarker = isFocused ? ` ${C.green}◀${C.reset}` : '';
                    const isStuck = row.isAnimating === true && row.timeToNextItem === 0;
                    const stuckMarker = isStuck ? ` ${C.bgRed}${C.white}⚠ STUCK${C.reset}` : '';

                    lines.push(
                      `    ${pad(row._hid, 6)}│ ` +
                      `${pad(row.rowLabel?.slice(0, 17) || '-', 18)}│ ` +
                      `${fmtRowVal(row, prevRow, 'isOnScreen', 6)}│ ` +
                      `${padL(String(row.renderedListPosition ?? '-'), 4)}│ ` +
                      `${padL(String(row.focusedIndex ?? '-'), 7)}│ ` +
                      `${padL(String(row.height ?? '-'), 4)}│ ` +
                      `${fmtRowVal(row, prevRow, 'isAnimating', 5)}│ ` +
                      `${padL(String(row.timeToNextItem ?? '-'), 7)}│ ` +
                      `${padL(String(row.virtualPosition ?? '-'), 8)}│ ` +
                      `${padL(String(row.numberOfItems ?? '-'), 6)}` +
                      `${focusMarker}${stuckMarker}`
                    );
                  }

                  // Show truncation marker below window
                  if (windowEnd < rows.length) {
                    lines.push(`    ${C.dim}... ${rows.length - windowEnd} rows below ...${C.reset}`);
                  }

                  // Show cells for focused row (when watch_cells enabled)
                  // Note: focusedRowIdx was already computed above for the row display
                  const focusedRow = rows[focusedRowIdx];
                  if (focusedRow?.cells && focusedRow.cells.length > 0) {
                    lines.push('');
                    lines.push(`    Cells in row ${cv.focusedRowIndex} (${focusedRow.rowLabel}):`);
                    lines.push(`    ${pad('Idx', 4)}│ ${pad('HID', 6)}│ ${pad('OnScreen', 9)}│ ${pad('Visible', 8)}│ ${pad('Status', 15)}│ ${pad('Pos X', 8)}`);
                    lines.push(`    ${'─'.repeat(4)}┼${'─'.repeat(7)}┼${'─'.repeat(10)}┼${'─'.repeat(9)}┼${'─'.repeat(16)}┼${'─'.repeat(9)}`);

                    // Build prev cell map for change detection
                    const prevCellMap = new Map<string, CellData>();
                    if (prevStep) {
                      const prevCv = prevStep.state.collectionViews.find(c => c._hid === cv._hid || c.id === cv.id);
                      const prevFocusedRowIdx = typeof prevCv?.focusedRowIndex === 'number' ? prevCv.focusedRowIndex : 0;
                      const prevFocusedRow = prevCv?.rows?.[prevFocusedRowIdx];
                      for (const c of prevFocusedRow?.cells ?? []) {
                        if (c._hid) prevCellMap.set(c._hid, c);
                      }
                    }

                    for (const cell of focusedRow.cells) {
                      const prevCell = prevCellMap.get(cell._hid);
                      const isFocusedCell = cell.index === focusedRow.focusedIndex;

                      // Format cell value with change indicator
                      const fmtCellVal = (val: unknown, prevVal: unknown, prop: string, width: number): string => {
                        const changed = prevCell !== undefined && JSON.stringify(val) !== JSON.stringify(prevVal);
                        let str = fmtVal(val, prop);
                        if (changed && prevVal !== undefined) {
                          const prevStr = fmtVal(prevVal, prop);
                          str = `${prevStr}→${str}`;
                        }
                        return pad(str, width);
                      };

                      const posX = cell.translation?.[0] ?? '-';
                      const prevPosX = prevCell?.translation?.[0];
                      const posXStr = prevCell !== undefined && posX !== prevPosX
                        ? `${prevPosX ?? '-'}→${posX}`
                        : String(posX);

                      const focusMark = isFocusedCell ? ' ◀' : '';
                      lines.push(`    ${padL(String(cell.index), 4)}│ ${pad(cell._hid, 6)}│ ${fmtCellVal(cell.isOnScreen, prevCell?.isOnScreen, 'isOnScreen', 9)}│ ${fmtCellVal(cell.visible, prevCell?.visible, 'visible', 8)}│ ${pad(cell.viewStatus ?? '-', 15)}│ ${padL(posXStr, 8)}${focusMark}`);
                    }
                  }
                }
              }

              // Show step.rowTranslations table when cv.rows doesn't have details (from watch_cv_rows)
              if (step.rowTranslations && step.rowTranslations.length > 0) {
                const prevRowTransMap = new Map<number, typeof step.rowTranslations[0]>();
                if (prevStep?.rowTranslations) {
                  for (const r of prevStep.rowTranslations) {
                    prevRowTransMap.set(r.rowIndex, r);
                  }
                }

                lines.push('');
                lines.push(`    ${C.cyan}${C.bold}Watched Rows (watch_cv_rows):${C.reset}`);
                lines.push(`    ${C.cyan}${pad('Row', 4)}│ ${pad('Label', 20)}│ ${pad('Row Y', 10)}│ ${pad('Cell0 Y', 10)}│ ${pad('Cell1 Y', 10)}│ ${pad('Cell2 Y', 10)}${C.reset}`);
                lines.push(`    ${C.dim}${'─'.repeat(4)}┼${'─'.repeat(21)}┼${'─'.repeat(11)}┼${'─'.repeat(11)}┼${'─'.repeat(11)}┼${'─'.repeat(11)}${C.reset}`);

                for (const row of step.rowTranslations) {
                  const prevRow = prevRowTransMap.get(row.rowIndex);
                  const rowY = row.translation?.[1] ?? '-';
                  const prevRowY = prevRow?.translation?.[1];
                  const rowYChanged = prevRow && prevRowY !== rowY;
                  const rowYStr = rowYChanged ? `${C.dim}${prevRowY}${C.reset}${C.yellow}→${C.reset}${rowY}` : String(rowY);

                  // Cell translations
                  const cells = row.cells ?? [];
                  const prevCells = prevRow?.cells ?? [];
                  const cellYStrs: string[] = [];
                  for (let ci = 0; ci < 3; ci++) {
                    const cellY = cells[ci]?.translation?.[1] ?? '-';
                    const prevCellY = prevCells[ci]?.translation?.[1];
                    const cellYChanged = prevCells[ci] && prevCellY !== cellY;
                    cellYStrs.push(cellYChanged ? `${C.dim}${prevCellY}${C.reset}${C.yellow}→${C.reset}${cellY}` : String(cellY));
                  }

                  lines.push(`    ${padL(String(row.rowIndex), 4)}│ ${pad(row.rowLabel?.slice(0, 19) || '-', 20)}│ ${padL(rowYStr, 10)}│ ${padL(cellYStrs[0], 10)}│ ${padL(cellYStrs[1], 10)}│ ${padL(cellYStrs[2], 10)}`);
                }
              }

              // Show row-level changes
              if (step.rowChanges && Object.keys(step.rowChanges).length > 0) {
                lines.push('');
                lines.push('    Row changes:');
                for (const [rowKey, propChanges] of Object.entries(step.rowChanges)) {
                  const changeDescs = Object.entries(propChanges).map(([prop, change]) => {
                    return `${prop}: ${fmtChange(prop, change.before, change.after)}`;
                  });
                  lines.push(`      ${rowKey}: ${changeDescs.join(', ')}`);
                }
              }

              // Show other changes
              if (step.changes && Object.keys(step.changes).length > 0) {
                const nonRowChanges = Object.entries(step.changes).filter(([k]) => !k.startsWith('focus') && !k.startsWith('cv.'));
                if (nonRowChanges.length > 0) {
                  lines.push('');
                  lines.push('    View changes:');
                  for (const [key, change] of nonRowChanges) {
                    const propName = key.split('.').pop() || key;
                    const desc = fmtChange(propName, change.before, change.after);
                    lines.push(`      ${key}: ${desc}`);
                  }
                }
              }
            }
          } else {
            // Before/after mode
            lines.push('');
            lines.push(`BEFORE ${thinLine.slice(0, 60)}`);
            const focusBDesc = before.focus ? `${before.focus.id || before.focus._hid}` : 'none';
            lines.push(`  Focus: ${focusBDesc}`);
            for (const cv of before.collectionViews) {
              lines.push(`  CV ${cv.id || cv._hid}: row ${cv.focusedRowIndex}, cell ${cv.focusedItemIndex}`);
            }

            lines.push('');
            lines.push(`AFTER ${thinLine.slice(0, 61)}`);
            const focusADesc = after.focus ? `${after.focus.id || after.focus._hid}` : 'none';
            lines.push(`  Focus: ${focusADesc}`);
            for (const cv of after.collectionViews) {
              lines.push(`  CV ${cv.id || cv._hid}: row ${cv.focusedRowIndex}, cell ${cv.focusedItemIndex}`);
            }
          }

          // Summary of all changes
          lines.push('');
          lines.push(`${'═'.repeat(76)}`);
          lines.push('SUMMARY');
          lines.push('');

          if (Object.keys(changes).length === 0 && rowTranslationChanges.length === 0 && sgNodeChanges.length === 0) {
            lines.push('  No changes detected');
          } else {
            for (const [key, change] of Object.entries(changes)) {
              const propName = key.split('.').pop() || key;
              const desc = fmtChange(propName, change.before, change.after);
              lines.push(`  ${key}: ${desc}`);
            }
          }

          // Row translation changes (watch_cv_rows)
          if (rowTranslationChanges.length > 0) {
            lines.push('');
            lines.push(`${C.bold}Row Translation Changes${C.reset} (watch_cv_rows)`);
            lines.push(`${'─'.repeat(70)}`);

            for (const rowChange of rowTranslationChanges) {
              const rowDesc = rowChange.rowLabel
                ? `Row ${rowChange.rowIndex} (${rowChange.rowLabel})`
                : `Row ${rowChange.rowIndex}`;
              lines.push(`  ${C.cyan}${rowDesc}${C.reset} [${rowChange.rowHid || '-'}]`);

              if (rowChange.translationChange) {
                const before = rowChange.translationChange.before ?? [-1, -1];
                const after = rowChange.translationChange.after ?? [-1, -1];
                const dy = (after[1] ?? 0) - (before[1] ?? 0);
                const dxStr = dy !== 0 ? ` (Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                lines.push(`    row.translation: [${before.join(',')}] ${C.yellow}→${C.reset} [${after.join(',')}]${C.magenta}${dxStr}${C.reset}`);
              }

              if (rowChange.cellChanges) {
                for (const cellChange of rowChange.cellChanges) {
                  if (cellChange.translationChange) {
                    const before = cellChange.translationChange.before ?? [-1, -1];
                    const after = cellChange.translationChange.after ?? [-1, -1];
                    const dy = (after[1] ?? 0) - (before[1] ?? 0);
                    const dxStr = dy !== 0 ? ` (Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                    lines.push(`    cell[${cellChange.cellIndex}].translation: [${before.join(',')}] ${C.yellow}→${C.reset} [${after.join(',')}]${C.magenta}${dxStr}${C.reset}`);
                  }
                  if (cellChange.innerTranslationChange) {
                    const before = cellChange.innerTranslationChange.before ?? [-1, -1];
                    const after = cellChange.innerTranslationChange.after ?? [-1, -1];
                    const dy = (after[1] ?? 0) - (before[1] ?? 0);
                    const dxStr = dy !== 0 ? ` (Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                    lines.push(`    cell[${cellChange.cellIndex}].inner: [${before.join(',')}] ${C.yellow}→${C.reset} [${after.join(',')}]${C.magenta}${dxStr}${C.reset}`);
                  }
                }
              }
              lines.push('');
            }
          }

          // SG node changes (watch_sg_nodes)
          if (sgNodeChanges.length > 0) {
            lines.push('');
            lines.push(`${C.bold}SceneGraph Node Changes${C.reset} (watch_sg_nodes)`);
            lines.push(`${'─'.repeat(70)}`);

            for (const nodeChange of sgNodeChanges) {
              lines.push(`  ${C.cyan}${nodeChange.nodeId}${C.reset}`);

              for (const [prop, change] of Object.entries(nodeChange.changes)) {
                const before = change.before;
                const after = change.after;

                // Format translation changes with delta
                if (prop === 'translation' && Array.isArray(before) && Array.isArray(after)) {
                  const dx = (after[0] ?? 0) - (before[0] ?? 0);
                  const dy = (after[1] ?? 0) - (before[1] ?? 0);
                  const deltaStr = (dx !== 0 || dy !== 0) ? ` (Δx=${dx > 0 ? '+' : ''}${dx}, Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                  lines.push(`    ${prop}: [${(before as number[]).join(',')}] ${C.yellow}→${C.reset} [${(after as number[]).join(',')}]${C.magenta}${deltaStr}${C.reset}`);
                } else {
                  const bStr = typeof before === 'object' ? JSON.stringify(before) : String(before ?? '-');
                  const aStr = typeof after === 'object' ? JSON.stringify(after) : String(after ?? '-');
                  lines.push(`    ${prop}: ${bStr} ${C.yellow}→${C.reset} ${aStr}`);
                }
              }
              lines.push('');
            }
          }

          // Animation frame capture output
          if (animation_frames && animationCaptures.length > 0) {
            lines.push('');
            lines.push(`${C.bold}Animation Frame Capture${C.reset}`);
            lines.push(`${'─'.repeat(70)}`);

            for (const capture of animationCaptures) {
              const viewDesc = capture.viewId ? `${capture.viewType || 'View'} (${capture.viewId})` : capture.viewHid;
              lines.push(`  ${C.cyan}${viewDesc}${C.reset}`);

              // Summary
              if (capture.isSmoothAnimation) {
                lines.push(`    ${C.green}✓ Smooth animation detected${C.reset} (${capture.frames.filter(f => f.isAnimating).length} animated frames)`);
              } else if (capture.isImmediateJump) {
                lines.push(`    ${C.red}✗ IMMEDIATE JUMP detected${C.reset} (no animation)`);
              } else {
                lines.push(`    ${C.dim}No animation activity detected${C.reset}`);
              }

              // Frame table
              lines.push('');
              lines.push(`    ${C.dim}Frame  Time   isAnim  Properties${C.reset}`);
              lines.push(`    ${'─'.repeat(60)}`);

              for (const frame of capture.frames.slice(0, 10)) { // Limit to 10 frames
                const animFlag = frame.isAnimating ? `${C.yellow}ANIM${C.reset}` : `${C.dim}idle${C.reset}`;
                const propsStr = Object.entries(frame.properties)
                  .slice(0, 2) // Show first 2 props
                  .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
                  .join(', ');
                const notesStr = frame.notes ? ` ${C.magenta}${frame.notes}${C.reset}` : '';

                lines.push(`    ${String(frame.frameIndex).padStart(3)}   ${String(frame.timestamp_ms).padStart(4)}ms  ${animFlag}   ${propsStr}${notesStr}`);
              }

              if (capture.frames.length > 10) {
                lines.push(`    ${C.dim}... ${capture.frames.length - 10} more frames${C.reset}`);
              }

              lines.push(`    ${C.dim}Total: ${capture.totalDuration_ms}ms${C.reset}`);
              lines.push('');
            }
          }

          // Row animation frame capture output (watch_cv_rows + animation_frames)
          if (rowAnimationCapture) {
            lines.push('');
            lines.push(`${C.bold}Row Animation Frame Capture${C.reset} (watch_cv_rows)`);
            lines.push(`${'─'.repeat(70)}`);

            // Summary
            if (rowAnimationCapture.isSmoothAnimation) {
              lines.push(`  ${C.green}✓ Smooth animation detected${C.reset} (multiple translation changes)`);
            } else if (rowAnimationCapture.isImmediateJump) {
              lines.push(`  ${C.red}✗ IMMEDIATE JUMP detected${C.reset} (single translation change)`);
            } else {
              lines.push(`  ${C.dim}No movement detected${C.reset}`);
            }
            lines.push('');

            // Frame table header
            lines.push(`  ${C.dim}Frame  Time   Translations (rows and cells)${C.reset}`);
            lines.push(`  ${'─'.repeat(65)}`);

            for (const frame of rowAnimationCapture.frames.slice(0, 15)) {
              const rowsStr = frame.rows
                .map(r => {
                  const t = r.translation ?? [-1, -1];
                  let str = `R${r.rowIndex}:[${t[1]}]`; // Show Y only for compactness
                  // Show first cell translation if available
                  if (r.cells && r.cells.length > 0) {
                    const ct = r.cells[0].translation ?? [-1, -1];
                    str += ` c0:[${ct[1]}]`;
                  }
                  return str;
                })
                .join(' | ');
              const notesStr = frame.notes ? ` ${C.magenta}${frame.notes}${C.reset}` : '';
              lines.push(`  ${String(frame.frameIndex).padStart(3)}   ${String(frame.timestamp_ms).padStart(4)}ms  ${rowsStr}${notesStr}`);
            }

            if (rowAnimationCapture.frames.length > 15) {
              lines.push(`  ${C.dim}... ${rowAnimationCapture.frames.length - 15} more frames${C.reset}`);
            }

            lines.push(`  ${C.dim}Total: ${rowAnimationCapture.totalDuration_ms}ms${C.reset}`);
            lines.push('');
          }

          // Legend
          lines.push('');
          // CV state summary (when enriched data available)
          if (rowDataAfter.virtualY != null) {
            lines.push('');
            lines.push(`\x1b[1mCV State (after)\x1b[0m`);
            lines.push(`${'─'.repeat(70)}`);
            const vr = rowDataAfter.firstVisibleRow != null && rowDataAfter.lastVisibleRow != null
              ? `visible=[${rowDataAfter.firstVisibleRow}..${rowDataAfter.lastVisibleRow}]`
              : '';
            lines.push(`  virtualY=${Math.round(rowDataAfter.virtualY)} targetY=${Math.round(rowDataAfter.targetVirtualY ?? 0)} ${vr} animating=${rowDataAfter.cvIsAnimating ?? '?'} viewport=${rowDataAfter.viewportHeight ?? '?'}`);
            // Row render ratios for visible rows
            for (const row of rowDataAfter.rows) {
              if (row.isOnScreen && row.numberOfItems != null) {
                lines.push(`  Row ${row.rowIndex} (${row.rowLabel || '?'}): cells ${row.renderedCellCount ?? '?'}/${row.numberOfItems} rendered${row.isHidden ? ' [HIDDEN]' : ''}`);
              }
            }
          }

          // Diagnostics section (when diagnose_cv: true)
          if (diagnostics.length > 0) {
            lines.push('');
            lines.push(`\x1b[1mCV Diagnostics\x1b[0m`);
            lines.push(`${'─'.repeat(70)}`);
            const fails = diagnostics.filter(d => d.status === 'fail');
            const warns = diagnostics.filter(d => d.status === 'warn');
            const passes = diagnostics.filter(d => d.status === 'pass');
            for (const d of fails) {
              lines.push(`  \x1b[31m✗ FAIL\x1b[0m ${d.name}: ${d.message}`);
            }
            for (const d of warns) {
              lines.push(`  \x1b[33m⚠ WARN\x1b[0m ${d.name}: ${d.message}`);
            }
            for (const d of passes) {
              lines.push(`  \x1b[32m✓ PASS\x1b[0m ${d.name}: ${d.message}`);
            }
            lines.push('');
          }

          lines.push(`${'─'.repeat(70)}`);
          lines.push('Legend:');
          lines.push('  ON     = row/view is visible on screen');
          lines.push('  off    = row/view scrolled out of view or hidden');
          lines.push('  -      = row not in tracked set (in pool or outside window)');
          lines.push('  →      = changed from before to after');
          lines.push('  [RECYCLED] = row recycled from pool (appeared in tracked set)');
          lines.push('  [POOLED]   = row returned to pool (removed from tracked set)');
          lines.push('  [%.ON]     = row scrolling into view');
          lines.push('  [%..]      = row scrolling out of view');
          if (animation_frames) {
            lines.push('  ANIM   = view is currently animating');
            lines.push('  idle   = view is not animating');
          }
          lines.push('');

          return lines.join('\n');
        };

        log(`diff_state (table) completed in ${Date.now() - diffStateStartTime}ms`);
        return {
          content: [{ type: 'text', text: formatTableOutput() }],
        };
      }

      // ─────────────────────────────────────────────────────────────────────────
      // Markdown formatting (when format='markdown' or 'both') - renders in chat UIs
      // ─────────────────────────────────────────────────────────────────────────
      if (format === 'markdown' || format === 'both') {
        const formatMarkdownOutput = (): string => {
          const lines: string[] = [];

          // Header
          lines.push(`## diff_state: ${keys.join(' → ')}`);
          lines.push(`**Mode:** ${timeline ? 'timeline' : 'before/after'} | **Delay:** ${delay_ms}ms | **Props:** ${propsToWatch.length}`);
          lines.push('');

          // Mode conflict warnings
          if (modeWarnings.length > 0) {
            for (const warn of modeWarnings) {
              lines.push(`> ${warn}`);
            }
            lines.push('');
          }

          // Animation verdict summary at TOP (if animation_frames enabled)
          if (animation_frames && (animationCaptures.length > 0 || rowAnimationCapture)) {
            const verdicts: string[] = [];
            for (const capture of animationCaptures) {
              const viewDesc = capture.viewId || capture.viewHid;
              if (capture.isSmoothAnimation) {
                verdicts.push(`✅ **SMOOTH** ${viewDesc} (${capture.frames.length} frames, ${capture.totalDuration_ms}ms)`);
              } else if (capture.isImmediateJump) {
                verdicts.push(`⚠️ **JUMP** ${viewDesc} (immediate, no animation)`);
              }
            }
            if (rowAnimationCapture) {
              if (rowAnimationCapture.isSmoothAnimation) {
                verdicts.push(`✅ **SMOOTH** rows (${rowAnimationCapture.frames.length} frames, ${rowAnimationCapture.totalDuration_ms}ms)`);
              } else if (rowAnimationCapture.isImmediateJump) {
                verdicts.push(`⚠️ **JUMP** rows (immediate, no animation)`);
              }
            }
            if (verdicts.length > 0) {
              lines.push(`**Animation:** ${verdicts.join(' | ')}`);
              lines.push('');
            }
          }

          // Per-key animation verdicts (if per_key_animation enabled)
          if (perKeyAnimationVerdicts.length > 0) {
            lines.push('### Per-Key Animation');
            lines.push('');

            // Summary
            const smoothCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'smooth').length;
            const jumpCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'jump').length;
            const noChangeCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'no_change').length;
            const errorCount = perKeyAnimationVerdicts.filter(v => v.verdict === 'error').length;

            const summaryParts: string[] = [];
            if (smoothCount > 0) summaryParts.push(`✅ ${smoothCount} smooth`);
            if (jumpCount > 0) summaryParts.push(`⚠️ ${jumpCount} jump`);
            if (noChangeCount > 0) summaryParts.push(`➖ ${noChangeCount} no change`);
            if (errorCount > 0) summaryParts.push(`❌ ${errorCount} error`);
            lines.push(`**Summary:** ${summaryParts.join(', ')}`);
            lines.push('');

            // Table
            lines.push('| Step | Key | Verdict | Details |');
            lines.push('|------|-----|---------|---------|');
            for (const v of perKeyAnimationVerdicts) {
              const verdictDisplay = v.verdict === 'smooth' ? '✅ smooth' :
                v.verdict === 'jump' ? '⚠️ **JUMP**' :
                  v.verdict === 'no_change' ? '➖ none' :
                    '❌ error';
              lines.push(`| ${v.step} | ${v.key} | ${verdictDisplay} | ${v.details || ''} |`);
            }
            lines.push('');
          }

          // Format value with emoji for markdown
          const fmtVal = (val: unknown, prop?: string): string => {
            if (val === undefined || val === null) return '-';
            if (typeof val === 'boolean') {
              if (prop === 'isOnScreen') return val ? '🟢 ON' : '🔴 off';
              if (prop === 'visible') return val ? '🟢 visible' : '🔴 hidden';
              if (prop === 'isAnimating') return val ? '🟡 ANIM' : 'idle';
              return val ? 'yes' : 'no';
            }
            if (Array.isArray(val)) return val.join(',');
            if (typeof val === 'object') return JSON.stringify(val);
            return String(val);
          };

          // Format change
          const fmtChange = (prop: string, before: unknown, after: unknown): string => {
            const bStr = fmtVal(before, prop);
            const aStr = fmtVal(after, prop);
            if (prop === 'isOnScreen' || prop.endsWith('.isOnScreen')) {
              // Virtualization markers: track row recycling vs scrolling
              const wasInPool = before === undefined || before === null;
              const nowInPool = after === undefined || after === null;
              const wasOnScreen = before === true;
              const nowOnScreen = after === true;
              const wasOffScreen = before === false;
              const nowOffScreen = after === false;

              if (wasInPool && nowOnScreen) {
                return `⬜ - → 🟢 ON **[RECYCLED]**`;
              }
              if (wasOnScreen && nowInPool) {
                return `🟢 ON → ⬜ - **[POOLED]**`;
              }
              if (wasOffScreen && nowOnScreen) {
                return `🔴 off → 🟢 ON *[%.ON]*`;
              }
              if (wasOnScreen && nowOffScreen) {
                return `🟢 ON → 🔴 off *[%..]*`;
              }
              // Fallback
              if (after === true) return `🔴 off → 🟢 ON (became visible)`;
              if (after === false) return `🟢 ON → 🔴 off (scrolled out)`;
            }
            if (prop === 'visible' || prop.endsWith('.visible')) {
              if (after === true) return `🔴 hidden → 🟢 visible`;
              if (after === false) return `🟢 visible → 🔴 hidden`;
            }
            if (prop.includes('currentScrollPosition') && Array.isArray(before) && Array.isArray(after)) {
              const dx = (after[0] ?? 0) - (before[0] ?? 0);
              const dy = (after[1] ?? 0) - (before[1] ?? 0);
              return `scrolled by (${dx}, ${dy})`;
            }
            return `${bStr} → ${aStr}`;
          };

          if (timeline && timelineSteps.length > 0) {
            // Timeline mode
            for (let i = 0; i < timelineSteps.length; i++) {
              const step = timelineSteps[i];
              const prevStep = i > 0 ? timelineSteps[i - 1] : undefined;

              if (step.step === 0) {
                lines.push(`### [0] initial`);
              } else {
                lines.push(`### [${step.step}] ${step.trigger} +${step.timestamp}ms`);
              }

              // Focus info
              const focusId = step.state.focus?.id || step.state.focus?._hid || 'none';
              lines.push(`**Focus:** ${focusId}`);

              // CV info
              for (const cv of step.state.collectionViews) {
                const totalRowsStr = cv.totalRowCount ? ` (${cv.totalRowCount} total rows)` : '';
                lines.push(`**CV** ${cv.id || cv._hid}: row **${cv.focusedRowIndex}**, cell **${cv.focusedItemIndex}**${totalRowsStr}`);

                // Row table if details available
                const rows = cv.rows ?? [];
                const checkRowIdx = typeof cv.focusedRowIndex === 'number' ? cv.focusedRowIndex : 0;
                const hasRowDetails = rows.length > 0 && rows[checkRowIdx]?.isOnScreen !== undefined;

                if (hasRowDetails) {
                  const windowStart = cv._windowStart ?? 0;
                  const windowEnd = cv._windowEnd ?? rows.length;
                  const focusedRowIdx = checkRowIdx;

                  // Build prev row map
                  const prevRowMap = new Map<string, typeof rows[0]>();
                  if (prevStep) {
                    const prevCv = prevStep.state.collectionViews.find(c => c._hid === cv._hid || c.id === cv.id);
                    for (const r of prevCv?.rows ?? []) {
                      if (r._hid) prevRowMap.set(r._hid, r);
                    }
                  }

                  // Truncation marker above
                  if (windowStart > 0) {
                    lines.push(`*... ${windowStart} rows above ...*`);
                  }

                  // Markdown table header
                  lines.push('');
                  lines.push('| HID | Label | OnScr | Pos | FocIdx | Ht | Anim | T→Nxt | VirtPos | Items |');
                  lines.push('|-----|-------|-------|-----|--------|-----|------|-------|---------|-------|');

                  for (let ri = windowStart; ri < windowEnd; ri++) {
                    const row = rows[ri];
                    if (!row) continue;
                    const prevRow = prevRowMap.get(row._hid);
                    const isFocused = ri === focusedRowIdx;

                    // Format values with change detection
                    const fmtRowVal = (curr: unknown, prev: unknown, prop: string): string => {
                      const currStr = fmtVal(curr, prop);
                      if (prevRow !== undefined && prev !== undefined && JSON.stringify(curr) !== JSON.stringify(prev)) {
                        const prevStr = fmtVal(prev, prop);
                        return `${currStr} *(was ${prevStr})*`;
                      }
                      return currStr;
                    };

                    const focusMarker = isFocused ? ' ◀' : '';
                    const isStuck = row.isAnimating === true && row.timeToNextItem === 0;
                    const stuckMarker = isStuck ? ' ⚠️ STUCK' : '';

                    lines.push(
                      `| ${row._hid} ` +
                      `| ${(row.rowLabel ?? '-').slice(0, 15)} ` +
                      `| ${fmtRowVal(row.isOnScreen, prevRow?.isOnScreen, 'isOnScreen')} ` +
                      `| ${row.renderedListPosition ?? '-'} ` +
                      `| ${row.focusedIndex ?? '-'} ` +
                      `| ${row.height ?? '-'} ` +
                      `| ${fmtRowVal(row.isAnimating, prevRow?.isAnimating, 'isAnimating')} ` +
                      `| ${row.timeToNextItem ?? '-'} ` +
                      `| ${row.virtualPosition ?? '-'} ` +
                      `| ${row.numberOfItems ?? '-'}${focusMarker}${stuckMarker} |`
                    );
                  }

                  // Truncation marker below
                  if (windowEnd < rows.length) {
                    lines.push(`*... ${rows.length - windowEnd} rows below ...*`);
                  }
                  lines.push('');
                }
              }

              // Row changes
              if (step.rowChanges && Object.keys(step.rowChanges).length > 0) {
                lines.push('**Row changes:**');
                for (const [rowKey, propChanges] of Object.entries(step.rowChanges)) {
                  const changeDescs = Object.entries(propChanges).map(([prop, change]) => {
                    return `${prop}: ${fmtChange(prop, change.before, change.after)}`;
                  });
                  lines.push(`- ${rowKey}: ${changeDescs.join(', ')}`);
                }
                lines.push('');
              }

              // View changes
              if (step.changes && Object.keys(step.changes).length > 0) {
                const nonRowChanges = Object.entries(step.changes).filter(([k]) => !k.startsWith('focus') && !k.startsWith('cv.'));
                if (nonRowChanges.length > 0) {
                  lines.push('**View changes:**');
                  for (const [key, change] of nonRowChanges) {
                    const propName = key.split('.').pop() || key;
                    lines.push(`- ${key}: ${fmtChange(propName, change.before, change.after)}`);
                  }
                  lines.push('');
                }
              }
            }
          } else {
            // Before/after mode
            lines.push('### BEFORE');
            const focusBDesc = before.focus ? `${before.focus.id || before.focus._hid}` : 'none';
            lines.push(`**Focus:** ${focusBDesc}`);
            for (const cv of before.collectionViews) {
              lines.push(`**CV** ${cv.id || cv._hid}: row ${cv.focusedRowIndex}, cell ${cv.focusedItemIndex}`);
            }

            lines.push('');
            lines.push('### AFTER');
            const focusADesc = after.focus ? `${after.focus.id || after.focus._hid}` : 'none';
            lines.push(`**Focus:** ${focusADesc}`);
            for (const cv of after.collectionViews) {
              lines.push(`**CV** ${cv.id || cv._hid}: row ${cv.focusedRowIndex}, cell ${cv.focusedItemIndex}`);
            }

            // Changes
            if (Object.keys(changes).length > 0) {
              lines.push('');
              lines.push('### Changes');
              for (const [key, change] of Object.entries(changes)) {
                const propName = key.split('.').pop() || key;
                lines.push(`- **${key}:** ${fmtChange(propName, change.before, change.after)}`);
              }
            }

            // Row translation changes
            if (rowTranslationChanges.length > 0) {
              lines.push('');
              lines.push('### Row Translation Changes');
              for (const rowChange of rowTranslationChanges) {
                const rowDesc = rowChange.rowLabel
                  ? `Row ${rowChange.rowIndex} (${rowChange.rowLabel})`
                  : `Row ${rowChange.rowIndex}`;
                lines.push(`**${rowDesc}** [${rowChange.rowHid || '-'}]`);

                if (rowChange.translationChange) {
                  const before = rowChange.translationChange.before ?? [-1, -1];
                  const after = rowChange.translationChange.after ?? [-1, -1];
                  const dy = (after[1] ?? 0) - (before[1] ?? 0);
                  const dxStr = dy !== 0 ? ` (Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                  lines.push(`- row.translation: \`[${before.join(',')}]\` → \`[${after.join(',')}]\`${dxStr}`);
                }

                if (rowChange.cellChanges) {
                  for (const cellChange of rowChange.cellChanges) {
                    if (cellChange.translationChange) {
                      const before = cellChange.translationChange.before ?? [-1, -1];
                      const after = cellChange.translationChange.after ?? [-1, -1];
                      const dy = (after[1] ?? 0) - (before[1] ?? 0);
                      const dxStr = dy !== 0 ? ` (Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                      lines.push(`- cell[${cellChange.cellIndex}].translation: \`[${before.join(',')}]\` → \`[${after.join(',')}]\`${dxStr}`);
                    }
                  }
                }
                lines.push('');
              }
            }

            // SG node changes
            if (sgNodeChanges.length > 0) {
              lines.push('');
              lines.push('### SceneGraph Node Changes');
              for (const nodeChange of sgNodeChanges) {
                lines.push(`**${nodeChange.nodeId}**`);

                for (const [prop, change] of Object.entries(nodeChange.changes)) {
                  const before = change.before;
                  const after = change.after;

                  if (prop === 'translation' && Array.isArray(before) && Array.isArray(after)) {
                    const dx = (after[0] ?? 0) - (before[0] ?? 0);
                    const dy = (after[1] ?? 0) - (before[1] ?? 0);
                    const deltaStr = (dx !== 0 || dy !== 0) ? ` (Δx=${dx > 0 ? '+' : ''}${dx}, Δy=${dy > 0 ? '+' : ''}${dy})` : '';
                    lines.push(`- ${prop}: \`[${(before as number[]).join(',')}]\` → \`[${(after as number[]).join(',')}]\`${deltaStr}`);
                  } else {
                    const bStr = typeof before === 'object' ? JSON.stringify(before) : String(before ?? '-');
                    const aStr = typeof after === 'object' ? JSON.stringify(after) : String(after ?? '-');
                    lines.push(`- ${prop}: ${bStr} → ${aStr}`);
                  }
                }
                lines.push('');
              }
            }
          }

          // Animation frame capture output
          if (animation_frames && animationCaptures.length > 0) {
            lines.push('');
            lines.push('### Animation Frame Capture');

            for (const capture of animationCaptures) {
              const viewDesc = capture.viewId ? `\`${capture.viewType || 'View'}\` (${capture.viewId})` : `\`${capture.viewHid}\``;
              lines.push(`#### ${viewDesc}`);

              // Summary
              if (capture.isSmoothAnimation) {
                lines.push(`✅ **Smooth animation detected** (${capture.frames.filter(f => f.isAnimating).length} animated frames)`);
              } else if (capture.isImmediateJump) {
                lines.push(`⚠️ **IMMEDIATE JUMP detected** (no animation)`);
              } else {
                lines.push(`ℹ️ No animation activity detected`);
              }

              lines.push('');
              lines.push('| Frame | Time | isAnim | Notes |');
              lines.push('|-------|------|--------|-------|');

              for (const frame of capture.frames.slice(0, 10)) { // Limit to 10 frames
                const animFlag = frame.isAnimating ? '🟡 ANIM' : '⚪ idle';
                const notesStr = frame.notes || '-';
                lines.push(`| ${frame.frameIndex} | +${frame.timestamp_ms}ms | ${animFlag} | ${notesStr} |`);
              }

              if (capture.frames.length > 10) {
                lines.push(`| ... | ... | ... | *${capture.frames.length - 10} more frames* |`);
              }

              lines.push('');
              lines.push(`*Total duration: ${capture.totalDuration_ms}ms*`);
              lines.push('');
            }
          }

          // Row animation frame capture output (watch_cv_rows + animation_frames)
          if (rowAnimationCapture) {
            lines.push('');
            lines.push('### Row Animation Frame Capture');

            // Summary
            if (rowAnimationCapture.isSmoothAnimation) {
              lines.push(`✅ **Smooth animation detected** (multiple translation changes)`);
            } else if (rowAnimationCapture.isImmediateJump) {
              lines.push(`⚠️ **IMMEDIATE JUMP detected** (single translation change)`);
            } else {
              lines.push(`ℹ️ No movement detected`);
            }

            lines.push('');
            lines.push('| Frame | Time | Translations (rows + cells) |');
            lines.push('|-------|------|------------------------------|');

            for (const frame of rowAnimationCapture.frames.slice(0, 15)) {
              const rowsStr = frame.rows
                .map(r => {
                  const t = r.translation ?? [-1, -1];
                  let str = `R${r.rowIndex}:y=${t[1]}`;
                  if (r.cells && r.cells.length > 0) {
                    const ct = r.cells[0].translation ?? [-1, -1];
                    str += ` c0:y=${ct[1]}`;
                  }
                  return str;
                })
                .join(' \\| ');
              const notesStr = frame.notes ? ` *${frame.notes}*` : '';
              lines.push(`| ${frame.frameIndex} | +${frame.timestamp_ms}ms | ${rowsStr}${notesStr} |`);
            }

            if (rowAnimationCapture.frames.length > 15) {
              lines.push(`| ... | ... | *${rowAnimationCapture.frames.length - 15} more frames* |`);
            }

            lines.push('');
            lines.push(`*Total duration: ${rowAnimationCapture.totalDuration_ms}ms*`);
            lines.push('');
          }

          // CV state summary
          if (rowDataAfter.virtualY != null) {
            lines.push('');
            lines.push('### CV State (after)');
            const vr = rowDataAfter.firstVisibleRow != null && rowDataAfter.lastVisibleRow != null
              ? `visible=[${rowDataAfter.firstVisibleRow}..${rowDataAfter.lastVisibleRow}]`
              : '';
            lines.push(`virtualY=${Math.round(rowDataAfter.virtualY)} targetY=${Math.round(rowDataAfter.targetVirtualY ?? 0)} ${vr} animating=${rowDataAfter.cvIsAnimating ?? '?'} viewport=${rowDataAfter.viewportHeight ?? '?'}`);
            for (const row of rowDataAfter.rows) {
              if (row.isOnScreen && row.numberOfItems != null) {
                lines.push(`- Row ${row.rowIndex} (${row.rowLabel || '?'}): cells ${row.renderedCellCount ?? '?'}/${row.numberOfItems} rendered${row.isHidden ? ' **[HIDDEN]**' : ''}`);
              }
            }
          }

          // Diagnostics
          if (diagnostics.length > 0) {
            lines.push('');
            lines.push('### CV Diagnostics');
            for (const d of diagnostics) {
              const icon = d.status === 'pass' ? '✅' : d.status === 'warn' ? '⚠️' : '❌';
              lines.push(`${icon} **${d.name}**: ${d.message}`);
            }
          }

          // Legend
          lines.push('');
          lines.push('---');
          lines.push('**Legend:** 🟢 ON = visible | 🔴 off = hidden | ⬜ - = in pool | ◀ = focused | ⚠️ = stuck');
          lines.push('**Virtualization:** [RECYCLED] = from pool | [POOLED] = to pool | [%.ON] = scrolling in | [%..] = scrolling out');
          if (animation_frames) {
            lines.push('**Animation:** 🟡 ANIM = animating | ⚪ idle = not animating');
          }

          return lines.join('\n');
        };

        const mdBody = formatMarkdownOutput();
        if (format === 'markdown') {
          log(`diff_state (markdown) completed in ${Date.now() - diffStateStartTime}ms`);
          return {
            content: [{ type: 'text', text: mdBody }],
          };
        }

        log(`diff_state (both) completed in ${Date.now() - diffStateStartTime}ms`);
        return {
          content: [
            {
              type: 'text',
              text: `${mdBody}\n\n---\n\n## Structured data\n\n\`\`\`json\n${JSON.stringify(buildJsonPayload(), null, 2)}\n\`\`\`\n`,
            },
          ],
        };
      }

      throw new Error(`diff_state: unexpected format ${String(format)}`);
    }
  );

  // ============================================================================
  // diff_focus - Focus Resolution Timeline & Trace Tool
  // ============================================================================

  server.tool(
    'diff_focus',
    `Trace focus resolution during key navigation. Instruments focus decisions to show WHY focus moved.

Shows:
- Which view resolved the focus target (HGroup, VGroup, GridGroup, custom)
- nextFocusMap hits/misses with target IDs and failure reasons
- Bubble-up chain when focus bubbles to parent views
- Per-key timeline when timeline=true
- With capture_origins=true: PROGRAMMATIC setFocus origins — i.e. WHO called setFocus (e.g. an app onInputEvent handler doing setFocusedSubview('x')), with the JS call stack. Directional resolution alone cannot show this; use it when focus "bounces" to a view that no nextFocusMap/group navigation explains (the classic "menu opens unexpectedly after Back" class of bug).

Use when:
- Focus goes to unexpected view
- nextFocusMap doesn't work
- Focus gets trapped
- A view opens/activates unexpectedly and you need WHO set focus there (capture_origins)
- Need to understand focus resolution logic

Note: Focus tracing can also be enabled permanently via mcp.focusTracing=true in debug-flags.dev.json.
Note: capture_origins requires the framework to emit origins — FocusManager.setFocus must push { targetHid, targetId, source, callStack: new Error().stack } into the focus-trace buffer when SetFocusTracing was enabled with captureOrigins:true. Until that emit lands, origins will be empty (the tool degrades gracefully).`,
    {
      keys: z.array(z.string()).describe('Keys to send (e.g., ["Right", "Down"])'),
      trace_depth: z.number().optional().default(5).describe('Max bubble-up levels to trace (default: 5)'),
      show_candidates: z.boolean().optional().default(false).describe('Include rejected focus candidates'),
      capture_origins: z.boolean().optional().default(false).describe('Capture PROGRAMMATIC setFocus origins (who called setFocus, with call stack) — surfaces app handlers doing setFocusedSubview(...), which directional resolution does not. Requires the framework focus-origin emit.'),
      timeline: z.boolean().optional().default(true).describe('Show per-key breakdown (default: true)'),
      delay_ms: z.number().optional().default(300).describe('Delay after each key in ms (default: 300)'),
      format: z.enum(['json', 'table', 'markdown']).optional().default('table').describe('Output format'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ keys, trace_depth = 5, show_candidates = false, capture_origins = false, timeline = true, delay_ms = 300, format = 'table', appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      interface FocusStep {
        step: number;
        key: string;
        timestamp: number;
        focusBefore: { _hid: string; id: string; name: string } | null;
        focusAfter: { _hid: string; id: string; name: string } | null;
        focusMoved: boolean;
        trace: FocusResolutionTrace | null;
        context: FocusContext | null;
        programmaticOrigins: ProgrammaticFocusOrigin[] | null;
      }

      const steps: FocusStep[] = [];
      const startTime = Date.now();

      // Helper to delay
      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

      // Get initial focus state
      const initialFocus = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView);
      const initialFocusData = parseResponseMessage<{ _hid?: string; id?: string; name?: string }>(initialFocus);

      // Enable focus tracing
      await client.executeCommand(targetAppId, RemoteDebugCommand.SetFocusTracing, {
        enabled: true,
        recordCandidates: show_candidates,
        captureOrigins: capture_origins,
      });

      try {
        // Process each key
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          const stepStart = Date.now();

          // Get focus before
          const focusBefore = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView);
          const focusBeforeData = parseResponseMessage<{ _hid?: string; id?: string; name?: string }>(focusBefore);

          // Send the key
          await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
          await delay(50);
          await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });

          // Wait for focus to settle
          await delay(delay_ms);

          // Get the trace
          const traceResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusResolutionTrace);
          const traceData = parseResponseMessage<FocusResolutionTraceResponse>(traceResponse);

          // Get focus after
          const focusAfter = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView);
          const focusAfterData = parseResponseMessage<{ _hid?: string; id?: string; name?: string }>(focusAfter);

          const focusMoved =
            focusBeforeData?._hid !== focusAfterData?._hid ||
            focusBeforeData?.id !== focusAfterData?.id;

          steps.push({
            step: i + 1,
            key,
            timestamp: stepStart - startTime,
            focusBefore: focusBeforeData
              ? { _hid: focusBeforeData._hid ?? '', id: focusBeforeData.id ?? '', name: focusBeforeData.name ?? '' }
              : null,
            focusAfter: focusAfterData
              ? { _hid: focusAfterData._hid ?? '', id: focusAfterData.id ?? '', name: focusAfterData.name ?? '' }
              : null,
            focusMoved,
            trace: traceData?.trace ?? null,
            context: traceData?.context ?? null,
            programmaticOrigins: traceData?.programmaticOrigins ?? null,
          });
        }
      } finally {
        // Disable focus tracing
        await client.executeCommand(targetAppId, RemoteDebugCommand.SetFocusTracing, { enabled: false });
      }

      // ─────────────────────────────────────────────────────────────────────────
      // Format output
      // ─────────────────────────────────────────────────────────────────────────

      const lastStep = steps[steps.length - 1];
      const overallMoved = initialFocusData?._hid !== lastStep?.focusAfter?._hid;

      // Table format
      if (format === 'table') {
        const lines: string[] = [];
        const C = {
          reset: '\x1b[0m',
          bold: '\x1b[1m',
          dim: '\x1b[2m',
          green: '\x1b[32m',
          yellow: '\x1b[33m',
          cyan: '\x1b[36m',
          red: '\x1b[31m',
          bgRed: '\x1b[41m',
          white: '\x1b[37m',
        };

        // Header
        lines.push(`╔${'═'.repeat(74)}╗`);
        lines.push(`║ ${C.bold}diff_focus: ${keys.join(' → ')}${C.reset}${' '.repeat(Math.max(0, 57 - keys.join(' → ').length))}║`);
        lines.push(`╚${'═'.repeat(74)}╝`);

        // Summary
        if (overallMoved) {
          lines.push(`${C.green}✓${C.reset} Focus changed: ${initialFocusData?.id ?? initialFocusData?._hid ?? 'none'} → ${lastStep?.focusAfter?.id ?? lastStep?.focusAfter?._hid ?? 'none'}`);
        } else {
          lines.push(`${C.yellow}○${C.reset} Focus unchanged: ${initialFocusData?.id ?? initialFocusData?._hid ?? 'none'}`);
        }
        lines.push('');

        // Per-key breakdown
        for (const step of steps) {
          const trace = step.trace;
          const methodTag = trace?.method === 'nextFocusMap' ? '[MAP]'
            : trace?.method === 'groupNavigation' ? '[GRP]'
              : trace?.method === 'bubbleUp' ? '[BUB]'
                : trace?.method === 'customHandler' ? '[EVT]'
                  : '[---]';

          const moveMark = step.focusMoved ? `${C.green}✓${C.reset}` : `${C.dim}○${C.reset}`;

          lines.push(`${moveMark} [${step.step}] ${C.bold}${step.key}${C.reset} ${C.cyan}${methodTag}${C.reset} +${step.timestamp}ms`);

          // Focus transition
          const fromId = step.focusBefore?.id || step.focusBefore?._hid || 'none';
          const toId = step.focusAfter?.id || step.focusAfter?._hid || 'none';
          if (step.focusMoved) {
            lines.push(`    ${fromId} → ${C.bold}${toId}${C.reset}`);
          } else {
            lines.push(`    ${C.dim}stayed on${C.reset} ${fromId}`);
          }

          // Resolution details
          if (trace?.resolvedBy) {
            lines.push(`    ${C.dim}resolved by:${C.reset} ${trace.resolvedBy.type} (${trace.resolvedBy.layoutType})`);
          }

          // nextFocusMap details
          if (trace?.nextFocusMapHit) {
            const hit = trace.nextFocusMapHit;
            if (hit.resolved) {
              lines.push(`    ${C.green}nextFocusMap[${hit.direction}]=${hit.targetId} ✓${C.reset}`);
            } else {
              lines.push(`    ${C.red}nextFocusMap[${hit.direction}]=${hit.targetId} ✗ ${hit.failureReason}${C.reset}`);
            }
          }

          // Bubble chain (condensed)
          if (trace?.bubbleChain && trace.bubbleChain.length > 0) {
            const chain = trace.bubbleChain.slice(0, trace_depth);
            const chainStr = chain.map(e => `${e.type}:${e.returned}`).join(' → ');
            if (chain.length > 0) {
              lines.push(`    ${C.dim}bubble: ${chainStr}${C.reset}`);
            }
          }

          // Programmatic setFocus origins — "who called setFocus" (the gap directional resolution can't show)
          if (step.programmaticOrigins && step.programmaticOrigins.length > 0) {
            for (const origin of step.programmaticOrigins) {
              lines.push(`    ${C.yellow}setFocus→${origin.targetId || origin.targetHid} (source=${origin.source})${C.reset}`);
              if (origin.callStack) {
                const frames = origin.callStack.split('\n').map(s => s.trim()).filter(s => s.startsWith('at ')).slice(0, trace_depth);
                for (const f of frames) {
                  lines.push(`      ${C.dim}${f}${C.reset}`);
                }
              }
            }
          }

          lines.push('');
        }

        // Siblings at final focus
        const finalContext = lastStep?.context;
        if (finalContext?.siblings && finalContext.siblings.length > 0) {
          lines.push('Siblings at current level:');
          for (const sib of finalContext.siblings) {
            const mark = sib.isFocused ? `${C.green}●${C.reset}` : `${C.dim}○${C.reset}`;
            const focusNote = sib.isFocused ? ` ${C.dim}(focused)${C.reset}` : '';
            const text = sib.text ? ` "${sib.text}"` : '';
            lines.push(`  ${mark} ${sib.id || sib._hid}${text}${focusNote}`);
          }
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      }

      // Markdown format
      if (format === 'markdown') {
        const lines: string[] = [];

        lines.push(`## diff_focus: ${keys.join(' → ')}`);
        lines.push('');

        if (overallMoved) {
          lines.push(`✅ **Focus changed:** ${initialFocusData?.id ?? 'none'} → ${lastStep?.focusAfter?.id ?? 'none'}`);
        } else {
          lines.push(`⚪ **Focus unchanged:** ${initialFocusData?.id ?? 'none'}`);
        }
        lines.push('');

        for (const step of steps) {
          const trace = step.trace;
          const methodTag = trace?.method === 'nextFocusMap' ? '`[MAP]`'
            : trace?.method === 'groupNavigation' ? '`[GRP]`'
              : trace?.method === 'bubbleUp' ? '`[BUB]`'
                : trace?.method === 'customHandler' ? '`[EVT]`'
                  : '`[---]`';

          const moveMark = step.focusMoved ? '✅' : '⚪';

          lines.push(`### ${moveMark} [${step.step}] **${step.key}** ${methodTag}`);
          lines.push('');

          const fromId = step.focusBefore?.id || step.focusBefore?._hid || 'none';
          const toId = step.focusAfter?.id || step.focusAfter?._hid || 'none';
          if (step.focusMoved) {
            lines.push(`${fromId} → **${toId}**`);
          } else {
            lines.push(`*stayed on* ${fromId}`);
          }
          lines.push('');

          if (trace?.resolvedBy) {
            lines.push(`*resolved by:* ${trace.resolvedBy.type} (${trace.resolvedBy.layoutType})`);
          }

          if (trace?.nextFocusMapHit) {
            const hit = trace.nextFocusMapHit;
            if (hit.resolved) {
              lines.push(`✅ \`nextFocusMap[${hit.direction}]=${hit.targetId}\``);
            } else {
              lines.push(`❌ \`nextFocusMap[${hit.direction}]=${hit.targetId}\` - ${hit.failureReason}`);
            }
          }

          if (trace?.bubbleChain && trace.bubbleChain.length > 0) {
            const chain = trace.bubbleChain.slice(0, trace_depth);
            const chainStr = chain.map(e => `${e.type}:${e.returned}`).join(' → ');
            lines.push(`*bubble:* ${chainStr}`);
          }

          // Programmatic setFocus origins — "who called setFocus"
          if (step.programmaticOrigins && step.programmaticOrigins.length > 0) {
            for (const origin of step.programmaticOrigins) {
              lines.push(`**setFocus → ${origin.targetId || origin.targetHid}** *(source=${origin.source})*`);
              if (origin.callStack) {
                const frames = origin.callStack.split('\n').map(s => s.trim()).filter(s => s.startsWith('at ')).slice(0, trace_depth);
                if (frames.length > 0) {
                  lines.push('```');
                  for (const f of frames) lines.push(f);
                  lines.push('```');
                }
              }
            }
          }

          lines.push('');
        }

        const finalContext = lastStep?.context;
        if (finalContext?.siblings && finalContext.siblings.length > 0) {
          lines.push('**Siblings at current level:**');
          for (const sib of finalContext.siblings) {
            const mark = sib.isFocused ? '●' : '○';
            const focusNote = sib.isFocused ? ' *(focused)*' : '';
            lines.push(`- ${mark} ${sib.id || sib._hid}${focusNote}`);
          }
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      }

      // JSON format (default)
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            keys_sent: keys,
            focus_changed: overallMoved,
            initial_focus: initialFocusData,
            final_focus: lastStep?.focusAfter,
            timeline: steps,
          }, null, 2),
        }],
      };
    }
  );

  server.tool(
    'check',
    `Run an assertion to verify app state. Returns pass/fail with details.

Types:
- focus: verify focused view hid or id
- visible: verify view visibility
- screen: verify current screen (via stack depth or focus)
- cv_position: verify CollectionView focus position (row/cell)
- property: verify a view property value`,
    {
      type: z.enum(['focus', 'visible', 'screen', 'cv_position', 'property']).describe('Type of assertion'),
      expected: z.string().describe('Expected value (hid, id, screen name, or "row,cell" for cv_position)'),
      view_hid: z.string().optional().describe('View _hid (required for visible and property checks)'),
      property_path: z.string().optional().describe('Property path for property check (e.g., "state.title")'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ type, expected, view_hid, property_path, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ passed: false, error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      let passed = false;
      let actual: unknown = null;
      let error: string | undefined;

      try {
        switch (type) {
          case 'focus': {
            const focusResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView);
            const focusData = parseResponseMessage<{ _hid?: string; id?: string }>(focusResponse);
            actual = focusData?._hid || focusData?.id;
            passed = actual === expected || focusData?._hid === expected || focusData?.id === expected;
            break;
          }

          case 'visible': {
            if (!view_hid) {
              error = 'view_hid required for visible check';
              break;
            }
            const viewResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, { _hid: view_hid });
            const viewData = parseResponseMessage<{ visible?: boolean }>(viewResponse);
            actual = viewData?.visible;
            passed = String(actual) === expected || (expected === 'true' && actual === true) || (expected === 'false' && actual === false);
            break;
          }

          case 'screen': {
            const contextResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetDebugContext);
            const contextData = parseResponseMessage<{ data?: { navigation?: { activeTabNavCurrentScreenId?: string; selectedTabId?: string } } }>(contextResponse);
            const nav = contextData?.data?.navigation;
            actual = nav?.activeTabNavCurrentScreenId || nav?.selectedTabId;
            passed = actual === expected;
            break;
          }

          case 'cv_position': {
            const cvResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView);
            const cvResult = parseResponseMessage<Array<{ focusedRowIndex?: number; focusedItemIndex?: number }>>(cvResponse);
            if (Array.isArray(cvResult) && cvResult.length > 0) {
              const cv = cvResult[0];
              actual = `${cv.focusedRowIndex},${cv.focusedItemIndex}`;
              passed = actual === expected;
            } else {
              error = 'No CollectionView found';
            }
            break;
          }

          case 'property': {
            if (!view_hid) {
              error = 'view_hid required for property check';
              break;
            }
            const propViewResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, { _hid: view_hid });
            const propViewData = parseResponseMessage(propViewResponse);
            // Navigate property path
            const parts = (property_path || '').split('.');
            let value: unknown = propViewData;
            for (const part of parts) {
              if (value && typeof value === 'object') {
                value = (value as Record<string, unknown>)[part];
              } else {
                value = undefined;
                break;
              }
            }
            actual = value;
            passed = String(actual) === expected;
            break;
          }
        }
      } catch (e) {
        error = String(e);
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({ passed, type, expected, actual, error }, null, 2),
        }],
      };
    }
  );

  server.tool(
    'logs',
    `Manage and analyze console logs. Actions:
- get: Get recent logs (optionally filtered by type or since timestamp)
- errors: Get only errors and warnings
- search: Search logs by pattern
- clear: Clear log buffer
- analyze: Get error summary with patterns and suggestions

Requires Roku device connection via connect_roku_logs first.`,
    {
      action: z.enum(['get', 'errors', 'search', 'clear', 'analyze']).describe('Action to perform'),
      pattern: z.string().optional().describe('Search pattern (for search action)'),
      since_ms: z.number().optional().describe('Get logs since timestamp in ms (for get action)'),
      limit: z.number().optional().describe('Max number of log entries to return (default: 50)'),
    },
    async ({ action, pattern, since_ms, limit = 50 }) => {
      const status = logClient.getStatus();

      if (!status.connected && action !== 'clear') {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              success: false,
              error: 'Log client not connected. Use connect_roku_logs first.',
              hint: 'connect_roku_logs({ device_ip: "192.168.x.x" })',
            }),
          }],
          isError: true,
        };
      }

      switch (action) {
        case 'get': {
          let logs = since_ms ? logClient.getLogsSince(since_ms) : logClient.getLogs();
          logs = logs.slice(-limit);
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                total: logs.length,
                logs: logs.map(l => ({
                  time: new Date(l.timestamp).toISOString(),
                  type: l.type,
                  message: l.message,
                  source: l.source,
                })),
              }, null, 2),
            }],
          };
        }

        case 'errors': {
          let errors = logClient.getErrors();
          errors = errors.slice(-limit);
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                total: errors.length,
                errors: errors.map(l => ({
                  time: new Date(l.timestamp).toISOString(),
                  type: l.type,
                  message: l.message,
                  source: l.source,
                })),
              }, null, 2),
            }],
          };
        }

        case 'search': {
          if (!pattern) {
            return {
              content: [{ type: 'text', text: JSON.stringify({ error: 'pattern required for search' }) }],
              isError: true,
            };
          }
          let matches = logClient.searchLogs(pattern);
          matches = matches.slice(-limit);
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                pattern,
                total: matches.length,
                matches: matches.map(l => ({
                  time: new Date(l.timestamp).toISOString(),
                  type: l.type,
                  message: l.message,
                  source: l.source,
                })),
              }, null, 2),
            }],
          };
        }

        case 'clear': {
          logClient.clearLogs();
          return {
            content: [{ type: 'text', text: JSON.stringify({ success: true, message: 'Log buffer cleared' }) }],
          };
        }

        case 'analyze': {
          const allLogs = logClient.getLogs();
          const errors = allLogs.filter(l => l.type === 'error');
          const warnings = allLogs.filter(l => l.type === 'warn');

          // Find error patterns
          const errorPatterns: Record<string, number> = {};
          for (const err of errors) {
            // Extract error type/pattern
            const match = err.message.match(/(?:Error|BRIGHTSCRIPT|Exception|TypeError|ReferenceError|null|undefined|invalid)[\s:]*([^\n]{0,50})/i);
            const key = match ? match[0].substring(0, 60) : err.message.substring(0, 60);
            errorPatterns[key] = (errorPatterns[key] || 0) + 1;
          }

          // Sort by frequency
          const topErrors = Object.entries(errorPatterns)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([pattern, count]) => ({ pattern, count }));

          // Find source files with most errors
          const sourceErrors: Record<string, number> = {};
          for (const err of errors) {
            if (err.source) {
              sourceErrors[err.source] = (sourceErrors[err.source] || 0) + 1;
            }
          }
          const topSources = Object.entries(sourceErrors)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([source, count]) => ({ source, count }));

          // Recent errors (last 5)
          const recentErrors = errors.slice(-5).map(l => ({
            time: new Date(l.timestamp).toISOString(),
            message: l.message.substring(0, 200),
            source: l.source,
          }));

          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                summary: {
                  total_logs: allLogs.length,
                  errors: errors.length,
                  warnings: warnings.length,
                  health: errors.length === 0 ? 'good' : errors.length < 5 ? 'fair' : 'poor',
                },
                top_error_patterns: topErrors,
                top_error_sources: topSources,
                recent_errors: recentErrors,
                suggestion: errors.length > 0
                  ? `Found ${errors.length} errors. Check ${topSources[0]?.source || 'recent errors'} first.`
                  : 'No errors found in log buffer.',
              }, null, 2),
            }],
          };
        }
      }
    }
  );

  // ============================================================================
  // App Structure Discovery Tools
  // These tools help agents discover and navigate app structure without reading code.
  // ============================================================================

  server.tool(
    'get_app_structure',
    `Get the app's navigation structure (springboard sections/buttons, tabs, screens).

USE THIS to discover what navigation targets exist in the app.
Returns:
- For springboard apps: list of sections with their buttons and target view classes
- For TabController apps: list of tabs with selection state and nav stack depth
- Current focus context (section index, button index, tab id, etc.)

Example response for springboard:
{
  "appType": "springboard",
  "springboard": {
    "sections": [
      { "index": 0, "title": "Sample Apps", "buttons": [
        { "index": 0, "label": "Details Screen", "viewClass": "DetailsScreen" },
        { "index": 1, "label": "Hosanna Channel", "viewClass": "HosannaChannelApp" }
      ]},
      { "index": 1, "title": "Debug", "buttons": [
        { "index": 0, "label": "Agentic Debugging Rig", "viewClass": "AgenticDebuggingRig" }
      ]}
    ],
    "selectedSectionIndex": 0
  },
  "currentFocus": { "sectionIndex": 0, "buttonIndex": null, "viewId": "sectionMenu" }
}`,
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ appId }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;
      const targetAppId = resolved.appId;

      try {
        const result = await executeWithRetryAndParse(targetAppId, RemoteDebugCommand.GetAppStructure);

        if ('error' in result) {
          return {
            content: [{
              type: 'text', text: JSON.stringify({
                error: result.error,
                hint: 'GetAppStructure may not be supported by this app version. Update hosanna-ui.',
              })
            }],
            isError: true,
          };
        }

        return {
          content: [{ type: 'text', text: JSON.stringify(result.data, null, 2) }],
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return {
          content: [{
            type: 'text', text: JSON.stringify({
              error: `Failed to get app structure: ${msg}`,
              hint: /timed out/i.test(msg)
                ? 'The app did not respond in time. Check that the app is running, not frozen, and connected to the debug proxy.'
                : /ECONNREFUSED/i.test(msg)
                  ? 'Could not connect to the debug proxy. Is hst debugger:start running?'
                  : 'Check the debug proxy logs for details.',
            })
          }],
          isError: true,
        };
      }
    }
  );



  // ============================================================================
  // NAVIGATION SAFETY TOOLS - Screen verification and session tracking
  // These tools help agents avoid wasting tokens on wrong screens
  // ============================================================================






  // ============================================================================
  // CONFIG BUG DETECTION TOOLS - Auto-detect common config bugs
  // These tools help agents find bugs that are often missed in app.config.json
  // ============================================================================




  // ============================================================================
  // LOW-LEVEL TOOLS (Use high-level tools above when possible)
  // ============================================================================

  // ============================================================================
  // Navigation Tools
  // ============================================================================





  // ============================================================================
  // Inspection Tools
  // ============================================================================

  server.tool(
    'get_view_hierarchy',
    `Get the Hosanna view tree (HS views).

Supports targeted retrieval for large apps:
- root_hid / root_id: Start from specific view instead of app root
- max_depth: Limit recursion depth (default: unlimited)
- max_children: Limit children per node (default: unlimited)
- skip_cv_expansion: Don't expand CollectionView rows/cells (faster for large CVs)

Examples:
  get_view_hierarchy({ root_id: "epgCV", max_depth: 2 })  # Just EPG CV with 2 levels
  get_view_hierarchy({ skip_cv_expansion: true })         # Full tree without CV details
  get_view_hierarchy({})                                   # Full tree (backwards compatible)`,
    {
      root_hid: z.string().optional().describe('Start from view with this _hid instead of app root'),
      root_id: z.string().optional().describe('Start from view with this id instead of app root'),
      max_depth: z.number().optional().describe('Max recursion depth (default: unlimited)'),
      max_children: z.number().optional().describe('Max children per node (default: unlimited)'),
      skip_cv_expansion: z.boolean().optional().describe('Skip CollectionView row/cell expansion (default: false)'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
      timeoutMs: z
        .number()
        .optional()
        .describe(
          'Timeout in milliseconds (default: HOSANNA_MCP_COMMAND_TIMEOUT_HEAVY_MS, default 30000 — large hierarchies need headroom)'
        ),
    },
    async ({ root_hid, root_id, max_depth, max_children, skip_cv_expansion, appId, timeoutMs }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      // Build payload for targeted retrieval (undefined = full tree, backwards compatible)
      const payload = (root_hid || root_id || max_depth != null || max_children != null || skip_cv_expansion != null)
        ? {
            rootHid: root_hid,
            rootId: root_id,
            maxDepth: max_depth,
            maxChildren: max_children,
            skipCVExpansion: skip_cv_expansion,
          }
        : undefined;

      const result = await client.executeCommand(
        targetAppId,
        RemoteDebugCommand.GetHsViews,
        payload,
        timeoutMs ?? getHeavyCommandTimeoutMs()
      );
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    'get_sg_hierarchy',
    'Get the SceneGraph node tree',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
      timeoutMs: z
        .number()
        .optional()
        .describe(
          'Timeout in milliseconds (default: HOSANNA_MCP_COMMAND_TIMEOUT_HEAVY_MS, default 30000 — large SG trees need headroom)'
        ),
    },
    async ({ appId, timeoutMs }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(
        targetAppId,
        RemoteDebugCommand.GetSGViews,
        undefined,
        timeoutMs ?? getHeavyCommandTimeoutMs()
      );
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );


  server.tool(
    'get_view_details',
    `Get detailed information about a specific Hosanna view by _hid or id.

Supports lookup by either:
- _hid: The internal unique identifier (e.g., "506")
- id: The user-defined view id (e.g., "epgRigTopIcon")

When include_history: true, also returns recent property changes from the handler trace (if trace_handlers was recently called). This shows:
- Property change history with timestamps
- Blame attribution (which handler made the change)
- Override detection (when a later handler overwrote a property)

Examples:
  get_view_details({ _hid: "506", include_history: true })
  get_view_details({ id: "epgRigTopIcon" })
  → Shows view details plus recent property changes with blame`,
    {
      _hid: z.string().optional().describe('Hosanna view _hid (internal identifier)'),
      id: z.string().optional().describe('Hosanna view id (user-defined identifier)'),
      path: z.string().optional().describe('Dot-separated path to the view (for tree location)'),
      isFullObject: z.boolean().optional().describe('Include full state and renderer details'),
      include_history: z.boolean().optional().describe('Include recent property change history from handler trace (default: false)'),
      format: z.enum(['json', 'markdown']).optional().describe('Output format: "json" (default) or "markdown"'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ _hid, id, path = '', isFullObject = true, include_history = false, format = 'json', appId }) => {
      if (!_hid && !id) {
        return {
          content: [{ type: 'text', text: 'Either _hid or id is required' }],
          isError: true,
        };
      }

      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      // Get view details - pass id if provided, otherwise _hid
      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
        ...(id ? { id } : { _hid }),
        path,
        isFullObject,
      });

      // Extract the resolved _hid from the result (needed when looking up by id)
      const viewData = (result as { data?: Record<string, unknown> })?.data ?? result;
      const resolvedHid = _hid ?? (viewData as Record<string, unknown>)?._hid as string;

      // If include_history is requested, also fetch handler trace
      const propertyHistory: Array<{
        timestamp: number;
        property: string;
        oldValue: unknown;
        newValue: unknown;
        blame: string;
        blameViewHid?: string;
        overriddenBy?: { eventIndex: number; handlerName: string };
      }> = [];

      if (include_history && resolvedHid) {
        try {
          // Get the handler trace (without clearing it)
          const traceResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHandlerTrace, { clear: false });
          const trace = parseResponseMessage<HandlerTrace>(traceResponse);

          if (trace?.events) {
            // Collect property changes that target this view
            for (let i = 0; i < trace.events.length; i++) {
              const event = trace.events[i];
              for (const change of event.propertyChanges) {
                if (change.targetHid === resolvedHid) {
                  // Check if this change was overridden
                  let overriddenBy: { eventIndex: number; handlerName: string } | undefined;
                  for (let j = i + 1; j < trace.events.length; j++) {
                    const laterEvent = trace.events[j];
                    for (const laterChange of laterEvent.propertyChanges) {
                      if (laterChange.targetHid === resolvedHid && laterChange.property === change.property) {
                        overriddenBy = { eventIndex: j, handlerName: laterEvent.handlerName };
                        break;
                      }
                    }
                    if (overriddenBy) break;
                  }

                  propertyHistory.push({
                    timestamp: event.timestamp - trace.startTime,
                    property: change.property,
                    oldValue: change.oldValue,
                    newValue: change.newValue,
                    blame: `${event.handlerName} on ${event.viewType}`,
                    blameViewHid: event.viewHid,
                    overriddenBy,
                  });
                }
              }
            }
          }
        } catch {
          // Handler trace not available - continue without history
        }
      }

      // Format output
      if (format === 'markdown') {
        const lines: string[] = [];

        lines.push(`## View Details: \`${id ?? resolvedHid}\``);
        lines.push('');

        // Basic info
        const viewId = (viewData as Record<string, unknown>)?.id;
        const type = (viewData as Record<string, unknown>)?.constructor;
        const typeName = typeof type === 'object' ? (type as { name?: string }).name : String(type ?? 'unknown');

        lines.push(`**ID:** \`${viewId ?? 'unknown'}\``);
        lines.push(`**Type:** \`${typeName}\``);
        lines.push(`**_hid:** \`${resolvedHid}\``);
        lines.push('');

        // Key properties
        const keyProps = ['visible', 'canReceiveFocus', 'viewStatus', 'translation', 'width', 'height', 'opacity', 'isAnimating'];
        lines.push('### Key Properties');
        lines.push('| Property | Value |');
        lines.push('|----------|-------|');
        for (const prop of keyProps) {
          const val = (viewData as Record<string, unknown>)?.[prop];
          if (val !== undefined) {
            lines.push(`| ${prop} | \`${JSON.stringify(val)}\` |`);
          }
        }
        lines.push('');

        // Property history
        if (include_history) {
          lines.push('### Property Change History');
          if (propertyHistory.length === 0) {
            lines.push('*No property changes recorded. Use trace_handlers first to capture changes.*');
          } else {
            lines.push('| Time | Property | Old → New | Blame | Notes |');
            lines.push('|------|----------|-----------|-------|-------|');

            for (const change of propertyHistory) {
              const oldVal = JSON.stringify(change.oldValue);
              const newVal = JSON.stringify(change.newValue);
              const notes = change.overriddenBy
                ? `⚠️ OVERRIDDEN by event ${change.overriddenBy.eventIndex + 1}`
                : '';
              lines.push(`| +${change.timestamp}ms | ${change.property} | ${oldVal} → **${newVal}** | ${change.blame} | ${notes} |`);
            }
          }
          lines.push('');
        }

        // Full state if requested
        if (isFullObject) {
          lines.push('### Full View Data');
          lines.push('```json');
          lines.push(JSON.stringify(viewData, null, 2));
          lines.push('```');
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      }

      // JSON output
      const output = {
        ...((result as object) ?? {}),
        ...(include_history && propertyHistory.length > 0 ? { property_history: propertyHistory } : {}),
        ...(include_history && propertyHistory.length === 0 ? { property_history_note: 'No changes recorded. Use trace_handlers first to capture changes.' } : {}),
      };

      return {
        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
      };
    }
  );

  server.tool(
    'get_sg_node_details',
    `Get detailed information about a specific SceneGraph node.

Uses the same WebSocket path as other debugger commands. Default timeout is HOSANNA_MCP_COMMAND_TIMEOUT_MS (default 5000ms).
On failure returns JSON with ok:false, error, pending_requests, and hints for agents — set HOSANNA_MCP_LOG_FILE for command_send/command_timeout/command_ok lines.`,
    {
      id: z.string().describe('SceneGraph node ID'),
      path: z.string().optional().describe('Dot-separated path to the node (for tree location)'),
      isFullObject: z.boolean().optional().describe('Include full properties'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
      timeoutMs: z
        .number()
        .optional()
        .describe('Override command timeout (ms). Default: client default, usually 5000 (see HOSANNA_MCP_COMMAND_TIMEOUT_MS).'),
    },
    async ({ id, path = '', isFullObject = true, appId, timeoutMs }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const effectiveTimeout = timeoutMs ?? client.getDefaultTimeoutMs();
      try {
        const result = await client.executeCommand(
          targetAppId,
          RemoteDebugCommand.GetSGViewById,
          {
            id,
            path,
            isFullObject,
          },
          effectiveTimeout
        );

        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  ok: false,
                  error: 'debugger_command_failed',
                  command: 'GetSGViewById',
                  message,
                  appId: targetAppId,
                  sgNodeId: id,
                  timeoutMs: effectiveTimeout,
                  pending_requests_after_error: client.getPendingRequestCount(),
                  hints: [
                    'If the message mentions "timed out", the app or debug extension did not answer in time.',
                    'Try: health (check pending_requests), reset_connection, or increase timeoutMs / HOSANNA_MCP_COMMAND_TIMEOUT_MS.',
                    'Append HOSANNA_MCP_LOG_FILE=/path/to/mcp.server.log to capture JSONL command_send, command_ok, command_timeout.',
                  ],
                },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_collection_view',
    'Get CollectionView metadata and rows. Each CV in the parsed `message` array may include `mcpSerializedRowCount` (data rows in this payload) and `mcpRowsTruncatedInPayload` (device/web row cap — more rows exist than listed). Use with focusedRowIndex: if mcpSerializedRowCount > 1 but Down does not change row, stop repeating Down and verify get_focused_view.',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
      format: z.enum(['table', 'markdown', 'json']).optional().default('table')
        .describe('Output format: "table" (ANSI colors, default), "markdown", or "json"'),
      show_cells: z.boolean().optional()
        .describe('table/markdown only: show cells for focused row. If omitted, derived from verbosity (compact=false, normal/full=true).'),
      verbosity: z.enum(['compact', 'normal', 'full']).optional().default('compact')
        .describe('compact (default): windowed rows (focused ±5), no cells shown. normal: windowed rows (±15), cells only on focused row (JSON: stripped item data). full: all rows, all cells, full item data.'),
    },
    async ({ appId, format = 'table', show_cells, verbosity = 'compact' }) => {
      // Derive show_cells from verbosity when not explicitly set
      const effectiveShowCells = show_cells ?? (verbosity !== 'compact');
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(
        targetAppId,
        RemoteDebugCommand.GetCollectionView,
        undefined,
        getHeavyCommandTimeoutMs()
      );
      const enriched = enrichGetCollectionViewMcpResult(result);

      // JSON format — apply verbosity filtering
      if (format === 'json') {
        // Parse the enriched result: message is a JSON string per enrich-get-collection-view.ts
        // (it does JSON.stringify(next) on the wire payload).
        let cvArray: Record<string, unknown>[] | null = null;
        const msg = (enriched as Record<string, unknown>)?.message;
        if (typeof msg === 'string') {
          try {
            const parsed: unknown = JSON.parse(msg);
            if (Array.isArray(parsed)) cvArray = parsed as Record<string, unknown>[];
          } catch { /* leave null */ }
        } else if (Array.isArray(enriched)) {
          cvArray = enriched as Record<string, unknown>[];
        } else if (Array.isArray(msg)) {
          cvArray = msg as Record<string, unknown>[];
        }

        let text: string;
        if (verbosity === 'full' || !cvArray) {
          // Full or couldn't parse — return raw enriched result
          text = JSON.stringify(enriched, null, 2);
        } else {
          const filtered = cvArray.map((cv: Record<string, unknown>) => {
            const focusedRowIndex = (cv.focusedRowIndex ?? 0) as number;
            const rows = (cv.rows ?? []) as Array<Record<string, unknown>>;
            const totalRowCount = (cv.totalRowCount ?? rows.length) as number;

            const { startIdx: startRow, endIdx: endRow, rowsAbove: rowsBefore, rowsBelow: rowsAfter } =
              computeCvRowWindow(rows, focusedRowIndex, verbosity);
            const windowedRows = rows.slice(startRow, endRow).map((row: Record<string, unknown>) => {
              const isFocused = row.index === focusedRowIndex;
              if (verbosity === 'compact') {
                return {
                  index: row.index,
                  _hid: row._hid,
                  rowLabel: row.rowLabel ?? row.label,
                  renderedCellCount: row.renderedCellCount ?? (row.cells as unknown[])?.length,
                  numberOfItems: row.numberOfItems,
                  isOnScreen: row.isOnScreen,
                  height: row.height,
                };
              }
              // Normal: strip cells for non-focused rows; focused row keeps cells (stripped of item payload)
              const cells = (row.cells as Array<Record<string, unknown>> | undefined);
              if (!isFocused) {
                // Non-focused row in normal mode: skip cells entirely
                // eslint-disable-next-line @typescript-eslint/no-unused-vars
                const { cells: _omit, ...rest } = row;
                return rest;
              }
              return {
                ...row,
                cells: cells?.map((c: Record<string, unknown>) => ({
                  index: c.index, _hid: c._hid, cellTitle: c.cellTitle,
                  cellContentId: c.cellContentId, viewStatus: c.viewStatus,
                })),
              };
            });

            return {
              id: cv.id, _hid: cv._hid,
              focusedRowIndex, focusedItemIndex: cv.focusedItemIndex,
              totalRowCount,
              mcpSerializedRowCount: cv.mcpSerializedRowCount,
              ...(rowsBefore > 0 ? { _rowsAbove: rowsBefore } : {}),
              rows: windowedRows,
              ...(rowsAfter > 0 ? { _rowsBelow: rowsAfter } : {}),
            };
          });

          // Re-wrap the filtered array back into the { command, message } shape
          // so callers still see the original result structure.
          if (typeof msg === 'string') {
            const wrapped = { ...(enriched as Record<string, unknown>), message: JSON.stringify(filtered) };
            text = JSON.stringify(wrapped, null, 2);
          } else {
            text = JSON.stringify(filtered, null, 2);
          }
        }
        return tracked('get_collection_view', text);
      }

      // Parse the enriched result
      const cvArray = Array.isArray(enriched) ? enriched : (enriched as { message?: unknown[] })?.message ?? [];
      if (cvArray.length === 0) {
        return {
          content: [{ type: 'text', text: format === 'table' ? 'No CollectionViews found' : '_No CollectionViews found_' }],
        };
      }

      // Helper for padding strings
      const pad = (s: string | undefined | null, len: number) => {
        const str = String(s ?? '');
        return str.length > len ? str.slice(0, len - 1) + '…' : str.padEnd(len);
      };
      const padL = (s: string | undefined | null, len: number) => {
        const str = String(s ?? '');
        return str.length > len ? str.slice(0, len - 1) + '…' : str.padStart(len);
      };

      // ANSI colors
      const C = {
        reset: '\x1b[0m',
        bold: '\x1b[1m',
        dim: '\x1b[2m',
        green: '\x1b[32m',
        yellow: '\x1b[33m',
        cyan: '\x1b[36m',
        magenta: '\x1b[35m',
        blue: '\x1b[34m',
        white: '\x1b[37m',
        bgBlue: '\x1b[44m',
      };

      // Table format
      if (format === 'table') {
        const lines: string[] = [];

        for (const cv of cvArray as Array<Record<string, unknown>>) {
          const cvId = (cv.id ?? cv._hid ?? 'unknown') as string;
          const cvHid = (cv._hid ?? '-') as string;
          const focusedRowIndex = (cv.focusedRowIndex ?? 0) as number;
          const focusedItemIndex = (cv.focusedItemIndex ?? 0) as number;
          const totalRowCount = (cv.totalRowCount ?? cv.mcpSerializedRowCount ?? 0) as number;
          const truncated = cv.mcpRowsTruncatedInPayload === true;
          const rows = (cv.rows ?? []) as Array<Record<string, unknown>>;

          // CV Header
          lines.push(`${C.bgBlue}${C.white}${C.bold} CollectionView: ${cvId} ${C.reset}`);
          lines.push(`${C.dim}_hid: ${cvHid}${C.reset}`);
          lines.push(`${C.bold}Position:${C.reset} row ${C.yellow}${focusedRowIndex}${C.reset}, cell ${C.yellow}${focusedItemIndex}${C.reset}`);
          lines.push(`${C.bold}Rows:${C.reset} ${rows.length} in payload${totalRowCount > rows.length ? ` (${totalRowCount} total)` : ''}${truncated ? ` ${C.dim}[truncated]${C.reset}` : ''}`);
          lines.push('');

          // Row table — window rows in compact mode
          if (rows.length > 0) {
            const { startIdx, endIdx, rowsAbove, rowsBelow } = computeCvRowWindow(rows, focusedRowIndex, verbosity);
            const displayRows = rows.slice(startIdx, endIdx) as Array<Record<string, unknown>>;

            lines.push(`${C.cyan}${C.bold}${pad('Row', 4)}│ ${pad('_hid', 8)}│ ${pad('Label', 25)}│ ${pad('OnScr', 6)}│ ${pad('Items', 6)}│ ${pad('FocIdx', 7)}│ ${pad('Height', 7)}${C.reset}`);
            lines.push(`${C.dim}${'─'.repeat(4)}┼${'─'.repeat(9)}┼${'─'.repeat(26)}┼${'─'.repeat(7)}┼${'─'.repeat(7)}┼${'─'.repeat(8)}┼${'─'.repeat(8)}${C.reset}`);

            if (rowsAbove > 0) lines.push(`${C.dim}    ... ${rowsAbove} rows above ...${C.reset}`);

            for (const row of displayRows) {
              const rowIndex = (row.index ?? row.dataSourceRowIndex ?? '-') as number | string;
              const rowHid = (row._hid ?? '-') as string;
              const rowLabel = (row.rowLabel ?? row.label ?? '') as string;
              const isOnScreen = row.isOnScreen;
              const numberOfItems = (row.numberOfItems ?? row.cellCount ?? '-') as number | string;
              const focusedIndex = (row.focusedIndex ?? '-') as number | string;
              const height = (row.height ?? '-') as number | string;
              const isFocused = rowIndex === focusedRowIndex;

              const onScreenStr = isOnScreen === true ? `${C.green}ON${C.reset}` :
                isOnScreen === false ? `${C.dim}off${C.reset}` : `${C.dim}-${C.reset}`;
              const focusMarker = isFocused ? ` ${C.green}◀${C.reset}` : '';

              lines.push(
                `${padL(String(rowIndex), 4)}│ ` +
                `${pad(rowHid, 8)}│ ` +
                `${pad(rowLabel.slice(0, 24), 25)}│ ` +
                `${pad(onScreenStr, 6 + (onScreenStr.includes('\x1b') ? 9 : 0))}│ ` +
                `${padL(String(numberOfItems), 6)}│ ` +
                `${padL(String(focusedIndex), 7)}│ ` +
                `${padL(String(height), 7)}` +
                `${focusMarker}`
              );
            }

            if (rowsBelow > 0) lines.push(`${C.dim}    ... ${rowsBelow} rows below ...${C.reset}`);

            // Show cells for focused row if requested
            if (effectiveShowCells) {
              const focusedRow = rows.find(r => (r.index ?? r.dataSourceRowIndex) === focusedRowIndex) as Record<string, unknown> | undefined;
              const cells = (focusedRow?.cells ?? []) as Array<Record<string, unknown>>;
              if (cells.length > 0) {
                lines.push('');
                lines.push(`${C.magenta}${C.bold}Cells in focused row ${focusedRowIndex}:${C.reset}`);
                lines.push(`${C.magenta}${pad('Idx', 4)}│ ${pad('_hid', 8)}│ ${pad('Title', 25)}│ ${pad('OnScr', 6)}│ ${pad('Status', 12)}│ ${pad('ContentId', 15)}${C.reset}`);
                lines.push(`${C.dim}${'─'.repeat(4)}┼${'─'.repeat(9)}┼${'─'.repeat(26)}┼${'─'.repeat(7)}┼${'─'.repeat(13)}┼${'─'.repeat(16)}${C.reset}`);

                for (const cell of cells) {
                  const cellIndex = (cell.index ?? '-') as number | string;
                  const cellHid = (cell._hid ?? '-') as string;
                  const cellTitle = (cell.cellTitle ?? cell.title ?? (cell.item as Record<string, unknown>)?.title ?? '') as string;
                  const cellOnScreen = cell.isOnScreen;
                  const viewStatus = (cell.viewStatus ?? '-') as string;
                  const contentId = (cell.contentId ?? (cell.item as Record<string, unknown>)?.contentId ?? '-') as string;
                  const isFocusedCell = cellIndex === focusedItemIndex;

                  const cellOnScreenStr = cellOnScreen === true ? `${C.green}ON${C.reset}` :
                    cellOnScreen === false ? `${C.dim}off${C.reset}` : `${C.dim}-${C.reset}`;
                  const cellFocusMarker = isFocusedCell ? ` ${C.green}◀${C.reset}` : '';

                  lines.push(
                    `${padL(String(cellIndex), 4)}│ ` +
                    `${pad(cellHid, 8)}│ ` +
                    `${pad(cellTitle.slice(0, 24), 25)}│ ` +
                    `${pad(cellOnScreenStr, 6 + (cellOnScreenStr.includes('\x1b') ? 9 : 0))}│ ` +
                    `${pad(viewStatus, 12)}│ ` +
                    `${pad(contentId.slice(0, 14), 15)}` +
                    `${cellFocusMarker}`
                  );
                }
              }
            }
          }
          lines.push('');
        }

        return tracked('get_collection_view', lines.join('\n'));
      }

      // Markdown format
      const mdLines: string[] = [];

      for (const cv of cvArray as Array<Record<string, unknown>>) {
        const cvId = (cv.id ?? cv._hid ?? 'unknown') as string;
        const cvHid = (cv._hid ?? '-') as string;
        const focusedRowIndex = (cv.focusedRowIndex ?? 0) as number;
        const focusedItemIndex = (cv.focusedItemIndex ?? 0) as number;
        const totalRowCount = (cv.totalRowCount ?? cv.mcpSerializedRowCount ?? 0) as number;
        const truncated = cv.mcpRowsTruncatedInPayload === true;
        const rows = (cv.rows ?? []) as Array<Record<string, unknown>>;

        mdLines.push(`## CollectionView: ${cvId}`);
        mdLines.push(`- **_hid:** \`${cvHid}\``);
        mdLines.push(`- **Position:** row ${focusedRowIndex}, cell ${focusedItemIndex}`);
        mdLines.push(`- **Rows:** ${rows.length} in payload${totalRowCount > rows.length ? ` (${totalRowCount} total)` : ''}${truncated ? ' _(truncated)_' : ''}`);
        mdLines.push('');

        if (rows.length > 0) {
          const {
            startIdx: mdStartIdx,
            endIdx: mdEndIdx,
            rowsAbove: mdRowsAbove,
            rowsBelow: mdRowsBelow,
          } = computeCvRowWindow(rows, focusedRowIndex, verbosity);
          const mdDisplayRows = rows.slice(mdStartIdx, mdEndIdx) as Array<Record<string, unknown>>;

          mdLines.push('### Rows');
          mdLines.push('| Row | _hid | Label | OnScreen | Items | FocIdx | Height |');
          mdLines.push('|-----|------|-------|----------|-------|--------|--------|');

          if (mdRowsAbove > 0) mdLines.push(`| | | _... ${mdRowsAbove} rows above ..._ | | | | |`);

          for (const row of mdDisplayRows) {
            const rowIndex = (row.index ?? row.dataSourceRowIndex ?? '-') as number | string;
            const rowHid = (row._hid ?? '-') as string;
            const rowLabel = (row.rowLabel ?? row.label ?? '') as string;
            const isOnScreen = row.isOnScreen === true ? 'ON' : row.isOnScreen === false ? 'off' : '-';
            const numberOfItems = (row.numberOfItems ?? row.cellCount ?? '-') as number | string;
            const focusedIndex = (row.focusedIndex ?? '-') as number | string;
            const height = (row.height ?? '-') as number | string;
            const isFocused = rowIndex === focusedRowIndex;
            const focusMarker = isFocused ? ' ◀' : '';

            mdLines.push(`| ${focusMarker}${rowIndex} | \`${rowHid}\` | ${rowLabel.slice(0, 20)} | ${isOnScreen} | ${numberOfItems} | ${focusedIndex} | ${height} |`);
          }

          if (mdRowsBelow > 0) mdLines.push(`| | | _... ${mdRowsBelow} rows below ..._ | | | | |`);

          // Show cells for focused row if requested
          if (effectiveShowCells) {
            const focusedRow = rows.find(r => (r.index ?? r.dataSourceRowIndex) === focusedRowIndex) as Record<string, unknown> | undefined;
            const cells = (focusedRow?.cells ?? []) as Array<Record<string, unknown>>;
            if (cells.length > 0) {
              mdLines.push('');
              mdLines.push(`### Cells in Row ${focusedRowIndex}`);
              mdLines.push('| Idx | _hid | Title | OnScreen | Status | ContentId |');
              mdLines.push('|-----|------|-------|----------|--------|-----------|');

              for (const cell of cells) {
                const cellIndex = (cell.index ?? '-') as number | string;
                const cellHid = (cell._hid ?? '-') as string;
                const cellTitle = (cell.cellTitle ?? cell.title ?? (cell.item as Record<string, unknown>)?.title ?? '') as string;
                const cellOnScreen = cell.isOnScreen === true ? 'ON' : cell.isOnScreen === false ? 'off' : '-';
                const viewStatus = (cell.viewStatus ?? '-') as string;
                const contentId = (cell.contentId ?? (cell.item as Record<string, unknown>)?.contentId ?? '-') as string;
                const isFocusedCell = cellIndex === focusedItemIndex;
                const cellFocusMarker = isFocusedCell ? ' ◀' : '';

                mdLines.push(`| ${cellFocusMarker}${cellIndex} | \`${cellHid}\` | ${cellTitle.slice(0, 20)} | ${cellOnScreen} | ${viewStatus} | ${contentId.slice(0, 12)} |`);
              }
            }
          }
        }
        mdLines.push('');
      }

      return tracked('get_collection_view', mdLines.join('\n'));
    }
  );

  server.tool(
    'get_collection_view_slice',
    `Return a subset of GetCollectionView in one round-trip (same rich cell payload as get_collection_view: item, fragment dataMap/dataMapValues, etc.).

- scope **row** + row_index: full row object including all cells currently in the payload for that row.
- scope **cell** + row_index + cell_index: one cell.
- scope **cells** + row_index + cell_indices: several cells in order; missing indices return null entries plus warnings.

If the app has more than one CollectionView, pass collection_view_hid from get_collection_view. Max 50 cells per cells request.`,
    {
      appId: z.string().optional().describe('Target app ID. If omitted, uses first connected app.'),
      collection_view_hid: z
        .string()
        .optional()
        .describe('CollectionView _hid or id; required when multiple CVs exist in the hierarchy.'),
      scope: z.enum(['row', 'cell', 'cells']).describe('row | cell | cells'),
      row_index: z.number().int().nonnegative().describe('Data-source row index (matches row.index in get_collection_view).'),
      cell_index: z
        .number()
        .int()
        .nonnegative()
        .optional()
        .describe('Required when scope is cell.'),
      cell_indices: z
        .array(z.number().int().nonnegative())
        .min(1)
        .max(50)
        .optional()
        .describe('Required when scope is cells: 1–50 cell indices.'),
    },
    async ({ appId, collection_view_hid, scope, row_index, cell_index, cell_indices }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ ok: false, error: 'No connected apps found' }) }],
          isError: true,
        };
      }
      if (scope === 'cell' && cell_index === undefined) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ ok: false, error: 'cell_index is required when scope is cell' }, null, 2),
            },
          ],
          isError: true,
        };
      }
      if (scope === 'cells' && (!cell_indices || cell_indices.length === 0)) {
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                { ok: false, error: 'cell_indices (non-empty) is required when scope is cells' },
                null,
                2
              ),
            },
          ],
          isError: true,
        };
      }
      try {
        const raw = await client.executeCommand(
          targetAppId,
          RemoteDebugCommand.GetCollectionView,
          undefined,
          getHeavyCommandTimeoutMs()
        );
        const enriched = enrichGetCollectionViewMcpResult(raw);
        const slice = sliceCollectionViewPayload({
          getCollectionViewResult: enriched,
          scope,
          rowIndex: row_index,
          cellIndex: cell_index,
          cellIndices: cell_indices,
          collectionViewHid: collection_view_hid,
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(slice, null, 2) }],
          isError: !slice.ok,
        };
      } catch (e) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ ok: false, error: String(e) }, null, 2) }],
          isError: true,
        };
      }
    }
  );



  // ============================================================================
  // Mutation Tools
  // ============================================================================

  server.tool(
    'set_view_property',
    'Set a property on a Hosanna view',
    {
      _hid: z.string().describe('Hosanna view _hid'),
      path: z.string().optional().describe('Path to the view'),
      field: z.string().describe('Property name to set'),
      value: z.unknown().describe('Value to set (JSON-compatible)'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ _hid, path = '', field, value, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.SetHSFields, {
        _hid,
        path,
        field,
        value,
      });

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    'set_sg_property',
    'Set a property on a SceneGraph node',
    {
      id: z.string().describe('SceneGraph node ID'),
      path: z.string().optional().describe('Path to the node'),
      field: z.string().describe('Property name to set'),
      value: z.unknown().describe('Value to set (JSON-compatible)'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ id, path = '', field, value, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.SetSGFields, {
        id,
        path,
        field,
        value,
      });

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    'highlight_view',
    'Highlight a view in the app for visual debugging',
    {
      _hid: z.string().optional().describe('Hosanna view _hid to highlight (omit to clear highlight)'),
      type: z.enum(['HS', 'SG']).optional().describe('View type: "HS" (Hosanna) or "SG" (SceneGraph)'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ _hid, type = 'HS', appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      await client.executeCommand(
        targetAppId,
        RemoteDebugCommand.HighlightElementByHid,
        { _hid, type }
      );

      return {
        content: [
          {
            type: 'text',
            text: _hid
              ? `Highlighted view "${_hid}" in app "${targetAppId}"`
              : `Cleared highlight in app "${targetAppId}"`,
          },
        ],
      };
    }
  );

  // ============================================================================
  // State Tools
  // ============================================================================

  server.tool(
    'get_registry',
    'Get app registry/config values',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.GetRegistry);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    'update_registry',
    'Update a registry value',
    {
      key: z.string().describe('Registry key to update'),
      value: z.unknown().describe('New value (JSON-compatible)'),
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ key, value, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.UpdateRegistry, {
        key,
        value,
      });

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );



  // ============================================================================
  // Logging Tools
  // ============================================================================


  // ============================================================================
  // Device Tools (Roku ECP)
  // ============================================================================

  server.tool(
    'post_to_device',
    'Send HTTP request to Roku device via ECP (External Control Protocol)',
    {
      deviceIp: z.string().describe('Roku device IP address (must be private LAN IP)'),
      query: z.string().describe('ECP query path (e.g., "/query/device-info", "/keypress/Home")'),
      method: z.enum(['GET', 'POST']).optional().describe('HTTP method (GET or POST, default: GET)'),
      params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe('Query parameters as key-value pairs'),
      appId: z.string().optional().describe('Target app ID for routing. If not specified, uses first connected app.'),
    },
    async ({ deviceIp, query, method = 'GET', params, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.PostToDevice, {
        type: 'http.fetch',
        deviceIp,
        query,
        method,
        params,
      });

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // ============================================================================
  // Text-to-Speech Tools
  // ============================================================================

  server.tool(
    'get_text_to_speech',
    'Get text-to-speech status and settings',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.GetTextToSpeech);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    'toggle_text_to_speech',
    'Toggle text-to-speech on or off',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      await client.executeCommandNoWait(targetAppId, RemoteDebugCommand.ToggleTextToSpeech);
      return {
        content: [{ type: 'text', text: `Toggled text-to-speech in app "${targetAppId}"` }],
      };
    }
  );

  // ============================================================================
  // Highlighting Tools
  // ============================================================================

  server.tool(
    'start_highlighting',
    'Enable interactive highlight mode (hover/click reveals view info)',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      await client.executeCommandNoWait(targetAppId, RemoteDebugCommand.StartHighlighting);
      return {
        content: [{ type: 'text', text: `Started highlighting mode in app "${targetAppId}"` }],
      };
    }
  );

  server.tool(
    'stop_highlighting',
    'Disable interactive highlight mode',
    {
      appId: z.string().optional().describe('Target app ID. If not specified, uses first connected app.'),
    },
    async ({ appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      await client.executeCommandNoWait(targetAppId, RemoteDebugCommand.StopHighlighting);
      return {
        content: [{ type: 'text', text: `Stopped highlighting mode in app "${targetAppId}"` }],
      };
    }
  );

  // ============================================================================
  // Text Input Tools
  // ============================================================================

  server.tool(
    'type_text',
    'Type text into a text input field by setting its text property directly',
    {
      viewHid: z.string().describe('The _hid of the text input view'),
      text: z.string().describe('Text to type into the field'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ viewHid, text, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      // Use SetHSFields to set the text property on the view
      const result = await client.executeCommand(targetAppId, RemoteDebugCommand.SetHSFields, {
        _hid: viewHid,
        path: '',
        field: 'text',
        value: text,
      });
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  server.tool(
    'type_literal_keys',
    'Type literal characters using Roku ECP-style Lit_ keys (for on-screen keyboards)',
    {
      text: z.string().describe('Text to type character by character'),
      delayMs: z.number().optional().describe('Delay between characters (default: 150)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ text, delayMs = 150, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      // Send each character as Lit_X key
      for (const char of text) {
        const key = `Lit_${char}`;
        await client.sendKeypress(targetAppId, key);
        if (delayMs > 0) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
      }
      return {
        content: [{ type: 'text', text: `Typed "${text}" (${text.length} characters) to app "${targetAppId}"` }],
      };
    }
  );

  // ============================================================================
  // Search and Wait Tools
  // ============================================================================



  server.tool(
    'wait_for_view',
    'Wait for a view with specific _hid to appear in the hierarchy (polling)',
    {
      viewHid: z.string().describe('The _hid to wait for'),
      timeoutMs: z.number().optional().describe('Timeout in milliseconds (default: 5000)'),
      pollIntervalMs: z.number().optional().describe('Poll interval in milliseconds (default: 500)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ viewHid, timeoutMs = 5000, pollIntervalMs = 500, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      const startTime = Date.now();

      while (Date.now() - startTime < timeoutMs) {
        try {
          const result = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
            _hid: viewHid,
            path: '',
          });

          if (result && typeof result === 'object' && 'data' in result) {
            return {
              content: [{
                type: 'text',
                text: `View "${viewHid}" found after ${Date.now() - startTime}ms\n${JSON.stringify(result, null, 2)}`,
              }],
            };
          }
        } catch {
          // View not found yet, continue polling
        }

        await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
      }

      return {
        content: [{ type: 'text', text: `Timeout: View "${viewHid}" not found after ${timeoutMs}ms` }],
        isError: true,
      };
    }
  );

  // ============================================================================
  // Error and Debug Tools
  // ============================================================================



  // ============================================================================
  // Performance and State Tools
  // ============================================================================



  // ============================================================================
  // Roku Console Log Tools (Telnet port 8085)
  // ============================================================================

  server.tool(
    'connect_roku_logs',
    'Connect to Roku device telnet console (port 8085) to capture logs, errors, and stack traces',
    {
      deviceIp: z.string().describe('Roku device IP address (e.g., "192.0.2.100")'),
      port: z.number().optional().describe('Telnet port (default: 8085)'),
    },
    async ({ deviceIp, port = 8085 }) => {
      try {
        await logClient.connect(deviceIp, port);
        return {
          content: [{
            type: 'text',
            text: `Connected to Roku console at ${deviceIp}:${port}. Use get_roku_logs to retrieve output.`,
          }],
        };
      } catch (err) {
        return {
          content: [{
            type: 'text',
            text: `Failed to connect to ${deviceIp}:${port}: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_roku_logs',
    'Get buffered console logs from connected Roku device',
    {
      type: z.enum(['all', 'error', 'warn', 'log', 'info', 'debug']).optional().describe('Filter by log type'),
      limit: z.number().optional().describe('Maximum number of logs to return (default: 100)'),
      sinceMs: z.number().optional().describe('Only logs from the last N milliseconds'),
    },
    async ({ type, limit = 100, sinceMs }) => {
      const status = logClient.getStatus();
      if (!status.connected) {
        return {
          content: [{
            type: 'text',
            text: 'Not connected to Roku device. Use connect_roku_logs first.',
          }],
          isError: true,
        };
      }

      let logs = type && type !== 'all'
        ? logClient.getLogsByType(type)
        : logClient.getLogs();

      if (sinceMs) {
        const since = Date.now() - sinceMs;
        logs = logs.filter(log => log.timestamp >= since);
      }

      // Get most recent logs up to limit
      logs = logs.slice(-limit);

      // Format for display
      const formatted = logs.map(log => {
        const time = new Date(log.timestamp).toISOString().substr(11, 12);
        const prefix = log.type === 'error' ? '❌' :
          log.type === 'warn' ? '⚠️' :
            log.type === 'info' ? 'ℹ️' : '  ';
        return `${time} ${prefix} ${log.message}`;
      }).join('\n');

      return {
        content: [{
          type: 'text',
          text: logs.length > 0
            ? `${logs.length} log entries:\n\n${formatted}`
            : 'No logs captured yet.',
        }],
      };
    }
  );

  server.tool(
    'get_roku_errors',
    'Get only error and warning logs from Roku device',
    {
      limit: z.number().optional().describe('Maximum number of errors to return (default: 50)'),
    },
    async ({ limit = 50 }) => {
      const status = logClient.getStatus();
      if (!status.connected) {
        return {
          content: [{
            type: 'text',
            text: 'Not connected to Roku device. Use connect_roku_logs first.',
          }],
          isError: true,
        };
      }

      const errors = logClient.getErrors().slice(-limit);

      if (errors.length === 0) {
        return {
          content: [{ type: 'text', text: 'No errors or warnings captured.' }],
        };
      }

      const formatted = errors.map(log => {
        const time = new Date(log.timestamp).toISOString().substr(11, 12);
        const prefix = log.type === 'error' ? '❌ ERROR' : '⚠️ WARN';
        const source = log.source ? ` [${log.source}]` : '';
        return `${time} ${prefix}${source}\n   ${log.message}`;
      }).join('\n\n');

      return {
        content: [{
          type: 'text',
          text: `${errors.length} error(s)/warning(s):\n\n${formatted}`,
        }],
      };
    }
  );

  server.tool(
    'search_roku_logs',
    'Search Roku console logs by pattern',
    {
      pattern: z.string().describe('Search pattern (regex supported)'),
      caseSensitive: z.boolean().optional().describe('Case-sensitive search (default: false)'),
      limit: z.number().optional().describe('Maximum results (default: 50)'),
    },
    async ({ pattern, caseSensitive = false, limit = 50 }) => {
      const status = logClient.getStatus();
      if (!status.connected) {
        return {
          content: [{
            type: 'text',
            text: 'Not connected to Roku device. Use connect_roku_logs first.',
          }],
          isError: true,
        };
      }

      const matches = logClient.searchLogs(pattern, caseSensitive).slice(-limit);

      if (matches.length === 0) {
        return {
          content: [{ type: 'text', text: `No logs matching "${pattern}"` }],
        };
      }

      const formatted = matches.map(log => {
        const time = new Date(log.timestamp).toISOString().substr(11, 12);
        return `${time} [${log.type}] ${log.message}`;
      }).join('\n');

      return {
        content: [{
          type: 'text',
          text: `${matches.length} matching entries:\n\n${formatted}`,
        }],
      };
    }
  );

  server.tool(
    'clear_roku_logs',
    'Clear the buffered Roku console logs',
    {},
    async () => {
      logClient.clearLogs();
      return {
        content: [{ type: 'text', text: 'Roku log buffer cleared.' }],
      };
    }
  );

  server.tool(
    'roku_log_status',
    'Get Roku log connection status',
    {},
    async () => {
      const status = logClient.getStatus();
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            connected: status.connected,
            deviceIp: status.deviceIp,
            bufferedLogs: status.logCount,
          }, null, 2),
        }],
      };
    }
  );

  server.tool(
    'send_debugger_command',
    'Send a command to the BrightScript debugger (e.g., "bt" for backtrace, "var" for variables)',
    {
      command: z.string().describe('Debugger command (bt, var, cont, step, over, out, etc.)'),
    },
    async ({ command }) => {
      const status = logClient.getStatus();
      if (!status.connected) {
        return {
          content: [{
            type: 'text',
            text: 'Not connected to Roku device. Use connect_roku_logs first.',
          }],
          isError: true,
        };
      }

      logClient.sendCommand(command);
      return {
        content: [{
          type: 'text',
          text: `Sent debugger command: ${command}\nUse get_roku_logs to see response.`,
        }],
      };
    }
  );

  // ============================================================================
  // App Log Tools (Roku and browser emulator, received via RemoteDebugCommand.SendLogs)
  // ============================================================================

  server.tool(
    'get_app_logs',
    'Get buffered app logs sent via remote.log() from the running Hosanna app (any platform). Filter by appId to isolate logs from a specific connected app, or by session ID for debug-session instrumentation.',
    {
      appId: z.string().optional().describe('Filter logs to a specific app by its appId (use get_connected_apps to list available IDs)'),
      level: z.enum(['info', 'warn', 'error', 'debug']).optional().describe('Filter by log level'),
      limit: z.number().optional().describe('Maximum number of logs to return (default: 100)'),
      sinceMs: z.number().optional().describe('Only logs from the last N milliseconds'),
      sessionId: z.string().optional().describe('Filter by debug session ID (matches data.sid field)'),
    },
    async ({ appId, level, limit = 100, sinceMs, sessionId }) => {
      const logs = await client.getAllAppLogs({ level, sinceMs, limit, sessionId, appId });

      if (logs.length === 0) {
        return {
          content: [{ type: 'text', text: sessionId ? `No app logs matching session "${sessionId}".` : 'No app logs captured yet.' }],
        };
      }

      const formatted = logs.map(log => {
        const time = new Date(log.timestamp).toISOString().substr(11, 12);
        const prefix = log.level === 'error' ? '❌' :
          log.level === 'warn' ? '⚠️' :
            log.level === 'debug' ? '🔍' : 'ℹ️';
        const appTag = log.appId ? ` [${log.appId}]` : '';
        const dataStr = log.data ? ` ${JSON.stringify(log.data)}` : '';
        return `${time}${appTag} ${prefix} ${log.message}${dataStr}`;
      }).join('\n');

      return {
        content: [{
          type: 'text',
          text: `${logs.length} app log entries:\n\n${formatted}`,
        }],
      };
    }
  );

  server.tool(
    'search_app_logs',
    'Search buffered app logs by regex pattern, optionally scoped to a specific app',
    {
      pattern: z.string().describe('Search pattern (regex supported)'),
      appId: z.string().optional().describe('Filter logs to a specific app by its appId'),
      caseSensitive: z.boolean().optional().describe('Case-sensitive search (default: false)'),
      limit: z.number().optional().describe('Maximum results (default: 50)'),
    },
    async ({ pattern, appId, caseSensitive = false, limit = 50 }) => {
      const flags = caseSensitive ? '' : 'i';
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, flags);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: 'text', text: `Invalid regex pattern "${pattern}": ${message}` }],
        };
      }
      const resultLimit = normalizeToolLimit(limit, 50);
      const logs = await client.getAllAppLogs({ appId, limit: resultLimit * 3 });
      const matches = logs.filter(l => regex.test(l.message) || regex.test(l.raw)).slice(-resultLimit);

      if (matches.length === 0) {
        return {
          content: [{ type: 'text', text: `No app logs matching "${pattern}"` }],
        };
      }

      const formatted = matches.map(log => {
        const time = new Date(log.timestamp).toISOString().substr(11, 12);
        const appTag = log.appId ? ` [${log.appId}]` : '';
        const dataStr = log.data ? ` ${JSON.stringify(log.data)}` : '';
        return `${time}${appTag} [${log.level}] ${log.message}${dataStr}`;
      }).join('\n');

      return {
        content: [{
          type: 'text',
          text: `${matches.length} matching entries:\n\n${formatted}`,
        }],
      };
    }
  );

  server.tool(
    'get_scroll_jank_telemetry',
    'Get structured scroll-jank telemetry emitted by Hosanna UI through remote.log(). Use after driving CollectionView scrolling to identify fragment churn, cell recalculation, SG add/remove, and animation duration hotspots.',
    {
      appId: z.string().optional().describe('Filter telemetry to a specific app by appId'),
      sinceMs: z.number().optional().describe('Only include telemetry from the last N milliseconds'),
      limit: z.number().optional().describe('Maximum number of raw telemetry events to return (default: 500)'),
      event: z.string().optional().describe('Optional exact event name filter, e.g. calculate-visible-cells-end'),
      clear: z.boolean().optional().describe('Clear app logs for the app after reading telemetry (default: false)'),
      sequence: z.array(z.string()).optional().describe('Optional human-readable key sequence steps to include in table/markdown reports'),
      format: z.enum(['table', 'markdown', 'json', 'summary']).optional()
        .describe('Output format: "table" or "markdown" for human review, "json" for raw events, or "summary" for concise text (default: table)'),
    },
    async ({ appId, sinceMs, limit = 500, event, clear = false, sequence, format = 'table' }) => {
      const resultLimit = normalizeToolLimit(limit, 500);
      const logs = await client.getAllAppLogs({ sinceMs, limit: resultLimit * 3, appId });
      let events = logs
        .map(parseScrollJankLog)
        .filter((entry): entry is ScrollJankTelemetryEvent => entry !== undefined);

      if (event) {
        events = events.filter((entry) => entry.event === event);
      }

      events = events.slice(-resultLimit);
      const summary = summarizeScrollJankEvents(events);

      if (clear) {
        await client.clearAllAppLogs(appId);
      }

      if (format === 'summary') {
        const durationLines = Object.entries(summary.durationSummary)
          .sort(([, a], [, b]) => b.max - a.max)
          .slice(0, 12)
          .map(([name, stats]) => `${name}: count=${stats.count} p50=${stats.p50}ms p95=${stats.p95}ms max=${stats.max}ms avg=${stats.avg}ms`);
        const eventLines = Object.entries(summary.byEvent)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 20)
          .map(([name, count]) => `${name}: ${count}`);
        const slowestLines = summary.slowest.slice(0, 10).map((entry) => {
          const row = typeof entry.fields.rowIndex === 'number' ? ` row=${entry.fields.rowIndex}` : '';
          const cell = typeof entry.fields.cellIndex === 'number' ? ` cell=${entry.fields.cellIndex}` : '';
          return `${entry.event}: ${String(entry.fields.durationMs)}ms${row}${cell} ${entry.details}`;
        });
        return tracked('get_scroll_jank_telemetry', [
          `Scroll-jank telemetry: ${summary.total} event(s)`,
          summary.firstTimestamp ? `Window: ${summary.firstTimestamp} -> ${summary.lastTimestamp}` : 'Window: empty',
          '',
          'Event counts:',
          eventLines.length ? eventLines.join('\n') : '(none)',
          '',
          'Duration hotspots:',
          durationLines.length ? durationLines.join('\n') : '(none)',
          '',
          'Slowest events:',
          slowestLines.length ? slowestLines.join('\n') : '(none)',
        ].join('\n'));
      }

      if (format === 'table' || format === 'markdown') {
        return tracked('get_scroll_jank_telemetry', renderScrollJankTelemetryReport(summary, events, {
          appId,
          event,
          limit,
          format,
          sequence,
        }));
      }

      return tracked('get_scroll_jank_telemetry', JSON.stringify({ summary, events }, null, 2));
    }
  );

  server.tool(
    'clear_app_logs',
    'Clear the buffered app logs. Pass appId to clear logs for a single app only.',
    {
      appId: z.string().optional().describe('Clear logs only for this appId (clears all if omitted)'),
    },
    async ({ appId }) => {
      await client.clearAllAppLogs(appId);
      return {
        content: [{ type: 'text', text: appId ? `App log buffer cleared for "${appId}".` : 'App log buffer cleared.' }],
      };
    }
  );

  // ============================================================================
  // Comprehensive Debug Tools
  // ============================================================================




  server.tool(
    'deep_link',
    'Navigate to a specific screen/content using deep link or by setting focus directly',
    {
      viewHid: z.string().optional().describe('View _hid to focus directly'),
      viewId: z.string().optional().describe('View id to search and focus'),
      contentId: z.string().optional().describe('Content ID to navigate to (app-specific)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ viewHid, viewId, contentId, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: 'No connected apps found' }],
          isError: true,
        };
      }

      // If viewHid provided, set focus directly
      if (viewHid) {
        try {
          await client.executeCommand(targetAppId, RemoteDebugCommand.SetFocusedView, {
            _hid: viewHid,
          });
          return {
            content: [{ type: 'text', text: `Focus set to view with _hid: ${viewHid}` }],
          };
        } catch (err) {
          return {
            content: [{ type: 'text', text: `Failed to set focus: ${err}` }],
            isError: true,
          };
        }
      }

      // If viewId provided, find it in hierarchy first
      if (viewId) {
        try {
          const hierarchy = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViews);
          const data = (hierarchy as { data?: unknown }).data;

          // Search for view with matching id
          let foundHid: string | null = null;
          const search = (node: Record<string, unknown>): boolean => {
            if (node.id === viewId) {
              foundHid = node._hid as string;
              return true;
            }
            const children = node.children as Array<Record<string, unknown>> | undefined;
            if (children) {
              for (const child of children) {
                if (search(child)) return true;
              }
            }
            return false;
          };

          if (data && typeof data === 'object') {
            search(data as Record<string, unknown>);
          }

          if (foundHid) {
            await client.executeCommand(targetAppId, RemoteDebugCommand.SetFocusedView, {
              _hid: foundHid,
            });
            return {
              content: [{ type: 'text', text: `Focus set to view "${viewId}" (_hid: ${foundHid})` }],
            };
          } else {
            return {
              content: [{ type: 'text', text: `View with id "${viewId}" not found` }],
              isError: true,
            };
          }
        } catch (err) {
          return {
            content: [{ type: 'text', text: `Failed to find/focus view: ${err}` }],
            isError: true,
          };
        }
      }

      // ContentId would be app-specific, return instructions
      if (contentId) {
        return {
          content: [{
            type: 'text',
            text: `Content deep linking requires app-specific implementation. ` +
              `Try using get_view_hierarchy to find views related to content "${contentId}"`,
          }],
        };
      }

      return {
        content: [{ type: 'text', text: 'Provide viewHid, viewId, or contentId to deep link' }],
        isError: true,
      };
    }
  );


  // ============================================================================
  // Roku Device Tools (ECP - External Control Protocol)
  // ============================================================================

  server.tool(
    'configure_roku_device',
    'Configure Roku device connection for ECP, screenshots, and media state',
    {
      deviceIp: z.string().describe('Roku device IP address'),
      devPassword: z.string().optional().describe('Developer password (required for screenshots)'),
    },
    async ({ deviceIp, devPassword }) => {
      deviceClient.configure(deviceIp, devPassword);
      return {
        content: [{
          type: 'text',
          text: `Roku device configured: ${deviceIp}${devPassword ? ' (with screenshot support)' : ''}`,
        }],
      };
    }
  );

  server.tool(
    'get_roku_device_info',
    'Get Roku device information (model, software version, memory level, etc.)',
    {},
    async () => {
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      try {
        const info = await deviceClient.getDeviceInfo();
        return {
          content: [{ type: 'text', text: JSON.stringify(info, null, 2) }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text', text: `Failed to get device info: ${err}` }],
          isError: true,
        };
      }
    }
  );




  server.tool(
    'take_screenshot',
    'Take a screenshot of the Roku device screen (requires configure_roku_device). For web apps, use take_web_screenshot instead.',
    {
      outputPath: z.string().optional().describe('Output file path (default: /tmp/roku-screenshot.png)'),
    },
    async ({ outputPath = '/tmp/roku-screenshot.png' }) => {
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      try {
        const savedPath = await deviceClient.takeScreenshot(outputPath);
        return {
          content: [{
            type: 'text',
            text: `Screenshot saved to: ${savedPath}`,
          }],
        };
      } catch (err) {
        return {
          content: [{
            type: 'text',
            text: `Screenshot failed: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'take_web_screenshot',
    `Web-only: save a PNG via **Playwright** (Chromium) — full browser raster, not in-app DOM capture.

**Live tab:** Omit \`url\`. Without \`cdpUrl\`, tries \`HOSANNA_PLAYWRIGHT_CDP\` (if set) then \`http://127.0.0.1:9223\` then \`http://127.0.0.1:9222\` — so a global env of :9222 still falls through to Edge on :9223. Pass \`cdpUrl\` for a single endpoint only. Use \`pageUrlIncludes\` (e.g. \`5170\`) to pick a tab.

**Headless:** pass \`url\` for a cold-loaded page (not the same session as a logged-in dev tab unless you encode that in the URL).

**Filenames:** If \`outputPath\` is omitted, default is a **unique** name: \`hosanna-web__{timestamp}__{screenId}__{viewId}__{shortViewName}.png\` under \`outputDirectory\` (or env \`HOSANNA_WEB_SCREENSHOT_DIR\`, else \`/tmp\`). Requires a **connected web app** for screen/focus parts; otherwise timestamp only. Set \`useUniqueFilename: false\` for legacy fixed \`/tmp/hosanna-web-screenshot.png\`.

Requires \`npx playwright install chromium\` once. Roku device screen: use \`take_screenshot\` after \`configure_roku_device\`.`,
    {
      outputPath: z
        .string()
        .optional()
        .describe(
          'Explicit output PNG path. If set, overrides unique naming. If omitted, see useUniqueFilename / outputDirectory.'
        ),
      outputDirectory: z
        .string()
        .optional()
        .describe('Directory when auto-naming (default: env HOSANNA_WEB_SCREENSHOT_DIR or /tmp).'),
      useUniqueFilename: z
        .boolean()
        .optional()
        .describe(
          'When outputPath omitted: if true (default), generate unique name with timestamp + optional context; if false, use /tmp/hosanna-web-screenshot.png.'
        ),
      includeContextInFilename: z
        .boolean()
        .optional()
        .describe(
          'When auto-naming: include GetDebugContext screen + GetFocusedView in the basename (default true).'
        ),
      appId: z
        .string()
        .optional()
        .describe(
          'If set, must be a connected web app. Used for validation and for context in auto filenames (also used when resolving first connected app).'
        ),
      cdpUrl: z
        .string()
        .optional()
        .describe(
          'CDP URL (e.g. http://127.0.0.1:9223 for Edge + CDP launch, or :9222 for Chrome). If omitted, tries 9223 then 9222. Env: HOSANNA_PLAYWRIGHT_CDP'
        ),
      pageUrlIncludes: z.string().optional().describe('CDP mode: prefer a tab whose URL contains this (e.g. "5170")'),
      url: z.string().optional().describe('Headless: full http(s) URL (cold load)'),
      fullPage: z.boolean().optional().describe('Full scrollable page (default: true)'),
    },
    async ({
      outputPath,
      outputDirectory,
      useUniqueFilename,
      includeContextInFilename,
      appId,
      cdpUrl,
      pageUrlIncludes,
      url,
      fullPage,
    }) => {
      if (appId) {
        const appInfo = await client.getAppStatus(appId);
        if (!appInfo) {
          return {
            content: [{ type: 'text', text: JSON.stringify({ error: `App "${appId}" not found` }) }],
            isError: true,
          };
        }
        if (appInfo.appType !== 'web') {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                error: 'take_web_screenshot is web-only. Use take_screenshot for Roku after configure_roku_device.',
                appType: appInfo.appType,
              }),
            }],
            isError: true,
          };
        }
      }

      const savePath = await resolveWebScreenshotOutputPath({
        outputPath,
        outputDirectory,
        useUniqueFilename,
        includeContextInFilename,
        explicitAppId: appId,
      });

      try {
        await takePlaywrightWebScreenshot({
          cdpUrl,
          pageUrlIncludes,
          url,
          fullPage: fullPage !== false,
          outputPath: savePath,
        });
        const uniqueNote =
          outputPath == null && useUniqueFilename !== false
            ? ' (unique filename; use outputPath for a fixed path)'
            : '';
        return {
          content: [
            {
              type: 'text',
              text: `Screenshot saved to: ${savePath} (web / Playwright)${uniqueNote}`,
            },
          ],
        };
      } catch (err) {
        return {
          content: [{
            type: 'text',
            text: `Playwright screenshot failed: ${err instanceof Error ? err.message : String(err)}`,
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_active_channel',
    'Get information about the currently active Roku channel',
    {},
    async () => {
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      try {
        const channel = await deviceClient.getActiveChannel();
        if (channel) {
          return {
            content: [{ type: 'text', text: JSON.stringify(channel, null, 2) }],
          };
        } else {
          return {
            content: [{ type: 'text', text: 'No active channel (home screen or screensaver)' }],
          };
        }
      } catch (err) {
        return {
          content: [{ type: 'text', text: `Failed to get active channel: ${err}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_installed_channels',
    'List all installed Roku channels',
    {},
    async () => {
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      try {
        const channels = await deviceClient.getInstalledChannels();
        return {
          content: [{
            type: 'text',
            text: `${channels.length} installed channels:\n${JSON.stringify(channels, null, 2)}`,
          }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text', text: `Failed to get channels: ${err}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'launch_channel',
    'Launch a Roku channel by ID with optional deep link parameters',
    {
      channelId: z.string().describe('Channel ID to launch (use "dev" for sideloaded app)'),
      params: z.record(z.string(), z.string()).optional().describe('Deep link parameters'),
    },
    async ({ channelId, params }) => {
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      try {
        await deviceClient.launchChannel(channelId, params as Record<string, string> | undefined);
        return {
          content: [{
            type: 'text',
            text: `Launched channel ${channelId}${params ? ` with params: ${JSON.stringify(params)}` : ''}`,
          }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text', text: `Failed to launch channel: ${err}` }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'send_ecp_key',
    'Send a key press directly to Roku via ECP (bypasses debug proxy)',
    {
      key: z.string().describe('Key to send (Home, Rev, Fwd, Play, Select, Left, Right, Down, Up, Back, etc.)'),
    },
    async ({ key }) => {
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      try {
        await deviceClient.sendKey(key);
        return {
          content: [{ type: 'text', text: `Sent ECP key: ${key}` }],
        };
      } catch (err) {
        return {
          content: [{ type: 'text', text: `Failed to send key: ${err}` }],
          isError: true,
        };
      }
    }
  );

  // ============================================================================
  // Roku Build & Deploy Tools
  // ============================================================================

  server.tool(
    'roku_build',
    `Build the Hosanna Roku app (runs \`npm run roku:build\` in the hosanna-ui project).

Use this to verify code changes compile to BrightScript before deploying to a device.
The project path is auto-detected from HOSANNA_PROJECT_PATH env or by searching upward from cwd.`,
    {
      projectPath: z
        .string()
        .optional()
        .describe('Override hosanna-ui project path (auto-detected if omitted)'),
    },
    async ({ projectPath: overridePath }) => {
      const resolvedPath = overridePath ?? projectPath;
      if (!resolvedPath) {
        return {
          content: [{
            type: 'text',
            text: 'Cannot find hosanna-ui project. Set HOSANNA_PROJECT_PATH env var or pass projectPath parameter.',
          }],
          isError: true,
        };
      }

      const result = await rokuBuild(resolvedPath);
      const summary = result.success
        ? `Build succeeded in ${(result.durationMs / 1000).toFixed(1)}s`
        : `Build failed after ${(result.durationMs / 1000).toFixed(1)}s: ${result.error}`;

      // Truncate output to avoid overwhelming the response
      const maxOutputLen = 4000;
      const output = result.output.length > maxOutputLen
        ? `...${result.output.slice(-maxOutputLen)}`
        : result.output;

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: result.success,
            summary,
            durationMs: result.durationMs,
            ...(result.error ? { error: result.error } : {}),
            output,
          }, null, 2),
        }],
        isError: !result.success,
      };
    }
  );

  server.tool(
    'deploy_roku',
    `Build and deploy the Hosanna app to a configured Roku device.

Requires \`configure_roku_device\` to have been called first (provides device IP and password).
By default runs \`npm run roku:build\` before deploying. Set \`build: false\` to deploy the existing build output.

This tool enables a full debug-fix-deploy loop without leaving the MCP session:
1. Debug issue on device via MCP tools
2. Fix code
3. \`deploy_roku()\` to rebuild & deploy
4. Continue debugging`,
    {
      build: z
        .boolean()
        .default(true)
        .describe('Run npm run roku:build before deploying (default: true)'),
      sourceRoot: z
        .string()
        .optional()
        .describe('Source root relative to project (default: "platforms/roku/src")'),
      projectPath: z
        .string()
        .optional()
        .describe('Override hosanna-ui project path (auto-detected if omitted)'),
    },
    async ({ build, sourceRoot, projectPath: overridePath }) => {
      // Require device configuration
      if (!deviceClient.isConfigured()) {
        return {
          content: [{ type: 'text', text: 'Roku device not configured. Use configure_roku_device first.' }],
          isError: true,
        };
      }

      const ip = deviceClient.getDeviceIp()!;
      const password = deviceClient.getDevPassword();
      if (!password) {
        return {
          content: [{
            type: 'text',
            text: 'Roku developer password not set. Use configure_roku_device with devPassword parameter.',
          }],
          isError: true,
        };
      }

      const resolvedPath = overridePath ?? projectPath;
      if (!resolvedPath) {
        return {
          content: [{
            type: 'text',
            text: 'Cannot find hosanna-ui project. Set HOSANNA_PROJECT_PATH env var or pass projectPath parameter.',
          }],
          isError: true,
        };
      }

      const steps: string[] = [];

      // Step 1: Build (optional)
      if (build) {
        const buildResult = await rokuBuild(resolvedPath);
        if (!buildResult.success) {
          // Truncate build output
          const maxOutputLen = 4000;
          const output = buildResult.output.length > maxOutputLen
            ? `...${buildResult.output.slice(-maxOutputLen)}`
            : buildResult.output;

          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                success: false,
                step: 'build',
                summary: `Build failed after ${(buildResult.durationMs / 1000).toFixed(1)}s`,
                error: buildResult.error,
                output,
              }, null, 2),
            }],
            isError: true,
          };
        }
        steps.push(`Build: OK (${(buildResult.durationMs / 1000).toFixed(1)}s)`);
      } else {
        steps.push('Build: skipped');
      }

      // Step 2: Deploy
      const deployResult = await rokuDeploy({
        ip,
        password,
        projectPath: resolvedPath,
        sourceRoot,
      });

      steps.push(deployResult.success
        ? `Deploy: OK (${(deployResult.durationMs / 1000).toFixed(1)}s) → ${ip}`
        : `Deploy: FAILED (${(deployResult.durationMs / 1000).toFixed(1)}s)`);

      const totalSuccess = deployResult.success;

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: totalSuccess,
            steps,
            summary: totalSuccess
              ? `App deployed to ${ip}`
              : `Deploy failed: ${deployResult.error}`,
            ...(deployResult.sourceRoot ? { sourceRoot: deployResult.sourceRoot } : {}),
            ...(deployResult.error ? { error: deployResult.error } : {}),
          }, null, 2),
        }],
        isError: !totalSuccess,
      };
    }
  );

  // ============================================================================
  // Session Capture Tools (for learning from experience)
  // ============================================================================












  // ============================================================================
  // Assertion Tools
  // ============================================================================









  // ============================================================================
  // Batch Commands
  // ============================================================================

  server.tool(
    'batch_commands',
    'Execute multiple debug commands in a single call. Reduces round-trips for complex inspections.',
    {
      commands: z.array(z.object({
        command: z.string().describe('RemoteDebugCommand name (e.g., "GetFocusedView", "GetDebugContext")'),
        payload: z.record(z.string(), z.unknown()).optional().describe('Optional payload for the command'),
        id: z.string().optional().describe('Optional ID to identify this command in results'),
      })).describe('Array of commands to execute'),
      continue_on_error: z.boolean().optional().describe('Continue executing commands even if one fails (default: true)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ commands, continue_on_error = true, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: false, error: 'No connected apps found', results: [] }),
          }],
          isError: true,
        };
      }

      const results: Array<{
        id?: string;
        command: string;
        success: boolean;
        data?: unknown;
        error?: string;
        durationMs: number;
      }> = [];
      let totalDurationMs = 0;
      let successCount = 0;
      let failureCount = 0;

      for (const cmd of commands) {
        if (!continue_on_error && failureCount > 0) {
          results.push({
            id: cmd.id,
            command: cmd.command,
            success: false,
            error: 'Skipped due to previous failure',
            durationMs: 0,
          });
          failureCount++;
          continue;
        }

        const startTime = Date.now();
        try {
          // Map string command name to enum value
          const commandEnum = cmd.command as RemoteDebugCommand;
          const data = await client.executeCommand(targetAppId, commandEnum, cmd.payload);
          const durationMs = Date.now() - startTime;
          totalDurationMs += durationMs;
          successCount++;

          results.push({
            id: cmd.id,
            command: cmd.command,
            success: true,
            data,
            durationMs,
          });
        } catch (e) {
          const durationMs = Date.now() - startTime;
          totalDurationMs += durationMs;
          failureCount++;

          results.push({
            id: cmd.id,
            command: cmd.command,
            success: false,
            error: e instanceof Error ? e.message : String(e),
            durationMs,
          });
        }
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: failureCount === 0,
            totalCommands: commands.length,
            successCount,
            failureCount,
            totalDurationMs,
            results,
          }, null, 2),
        }],
      };
    }
  );

  server.tool(
    'export_rasp_capture',
    'Convert a saved RASP input capture into a Roku Automation Scripting Platform (RASP) ' +
    'YAML script for cert testing. Maps captured keypresses, auto-detects pauses from ' +
    'inter-step gaps, inserts the default RFI credential flow when OK lands on login/password ' +
    'TextInputViews (script-login / script-password by default, enabled by default), and emits a launch ' +
    'step from explicit options or capture.debugContext.channel. Returns the YAML; ' +
    'optionally writes it to disk.',
    {
      capture_id: z.string().describe('ID of the capture to export'),
      out_path: z.string().optional().describe('If set, write the YAML to this path. Default: do not write.'),
      channel_name: z.string().optional().describe('Channel name for the launch step. Overrides capture.debugContext.channel.name.'),
      channel_mode: z.string().optional().describe('Channel mode (default "dev" for sideloaded apps).'),
      content_id: z.string().optional().describe('Optional content_id (deep-link target) for the launch step.'),
      media_type: z.string().optional().describe('Optional media_type for the launch step (e.g. "movie", "episode").'),
      default_keypress_wait: z.number().optional().describe('RASP default_keypress_wait, in seconds. Default 2.'),
      initial_pause: z.number().optional().describe('Pause (seconds) emitted right after the launch step. Default 3.'),
      auto_pauses: z.boolean().optional().describe('Auto-detect pauses from inter-step gaps. Default true.'),
      pause_threshold_ms: z.number().optional().describe('Inter-step gap (ms) above which an auto-pause is inserted. Default 1500.'),
      auto_verify_focus: z.boolean().optional().describe('Emit verify_element_focused_by_tag (or _label) after each press. Default false.'),
      use_with_rfi: z.boolean().optional().describe(
        'Insert RFI credential flow when OK lands on a login/password TextInputView. Default true. Set false for literal keypress export.'
      ),
      login_text: z.string().optional().describe('Substitute for LOGIN inside the inserted RFI credential flow. Default script-login.'),
      password_text: z.string().optional().describe('Substitute for PASSWORD inside the inserted RFI credential flow. Default script-password.'),
      credential_flow: z.array(z.union([
        z.object({ kind: z.literal('press'), key: z.string() }),
        z.object({ kind: z.literal('text'), text: z.string() }),
      ])).optional().describe(
        'Optional RFI credential flow override. Auto-split at { kind:"text", text:"PASSWORD" }.'
      ),
      auto_detect_credentials: z.boolean().optional().describe('Auto-map login/email/password fields to script-login/script-password placeholders. Default true.'),
      text_fields: z.record(z.string(), z.string()).optional().describe(
        'Explicit map of focused-view id → RASP text payload. Use "script-login" / "script-password" ' +
        'for cert placeholders, or any literal string. Wins over auto-detection.'
      ),
    },
    async ({
      capture_id,
      out_path,
      channel_name,
      channel_mode,
      content_id,
      media_type,
      default_keypress_wait,
      initial_pause,
      auto_pauses,
      pause_threshold_ms,
      auto_verify_focus,
      use_with_rfi,
      login_text,
      password_text,
      credential_flow,
      auto_detect_credentials,
      text_fields,
    }) => {
      const capture = loadRaspCapture(capture_id);
      if (!capture) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ success: false, error: `Capture "${capture_id}" not found.` }),
          }],
          isError: true,
        };
      }

      const { exportRaspFromCapture } = await import('./rasp-exporter.js');
      const result = exportRaspFromCapture(capture, {
        channelName: channel_name,
        channelMode: channel_mode,
        contentId: content_id,
        launchMediaType: media_type,
        defaultKeypressWait: default_keypress_wait,
        initialPause: initial_pause,
        autoPauses: auto_pauses,
        pauseThresholdMs: pause_threshold_ms,
        autoVerifyFocus: auto_verify_focus,
        useWithRfi: use_with_rfi,
        loginText: login_text,
        passwordText: password_text,
        credentialFlow: credential_flow,
        autoDetectCredentials: auto_detect_credentials,
        textFields: text_fields,
      });

      if (out_path) {
        try {
          fs.writeFileSync(out_path, result.yaml, 'utf-8');
        } catch (err) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                success: false,
                error: `Failed to write ${out_path}: ${err instanceof Error ? err.message : String(err)}`,
                yaml: result.yaml,
                warnings: result.warnings,
                stats: result.stats,
              }),
            }],
            isError: true,
          };
        }
      }

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            capture_id,
            out_path: out_path ?? null,
            yaml: result.yaml,
            warnings: result.warnings,
            stats: result.stats,
          }, null, 2),
        }],
      };
    }
  );

  server.tool(
    'validate_rasp_script',
    'Validate a RASP (Roku Automation Scripting Platform) YAML script against the known ' +
    'grammar: checks params section, op types, key names, required fields, and value formats. ' +
    'Returns { valid, errors, warnings }. No device or network required.',
    {
      yaml: z.string().describe('The RASP YAML string to validate.'),
    },
    async ({ yaml }) => {
      const { validateRaspYaml } = await import('./rasp-exporter.js');
      const result = validateRaspYaml(yaml);
      return {
        content: [{
          type: 'text',
          text: JSON.stringify(result, null, 2),
        }],
        isError: !result.valid,
      };
    }
  );

  // ============================================================================
  // Diagnostic Tools - Automated Issue Detection
  // ============================================================================

  server.tool(
    'diagnose',
    `Automatically detect common issues in the current app state.

Analyzes:
- View lifecycle issues (_viewPhase stuck at 0)
- CollectionView problems (empty cells, inconsistent rows, missing data, stuck animations)
- Data binding mismatches (cell expects field that doesn't exist)
- Focus index bounds errors (focusedRowIndex >= totalRowCount)
- Row/cell render issues (rows with items but no rendered cells, zero-dimension cells)
- Focus traps and dead ends (views with no navigation escape)
- One-way navigation (can enter but can't exit)
- Render errors (font loading, etc.)

Scopes:
- all: Run all checks (default)
- focused_view: Only check focused view lifecycle
- collection_view: Only check CollectionView issues
- animation: Only check animation states
- focus_graph: Only check focus navigation issues
- errors: Only check render errors

Parameters:
- deep: Enable expensive checks (all cells, full hierarchy) - slower but more thorough
- include_healthy: Include "OK" systems in response for confirmation

Use this when "something is wrong" but you don't know what to look for.`,
    {
      scope: z.enum(['all', 'focused_view', 'collection_view', 'animation', 'focus_graph', 'errors']).optional()
        .describe('What to analyze (default: all)'),
      deep: z.boolean().optional().describe('Enable expensive checks - all cells, full hierarchy (default: false)'),
      include_healthy: z.boolean().optional().describe('Include healthy systems in output (default: false)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ scope = 'all', deep = false, include_healthy = false, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      const issues: Array<{
        severity: 'error' | 'warning' | 'info';
        type: string;
        location?: string;
        message: string;
        details?: Record<string, unknown>;
        suggested_fix?: string;
      }> = [];

      const healthy: string[] = [];

      // Helper to check if a scope should run
      const shouldRunScope = (targetScope: string): boolean => {
        return scope === 'all' || scope === targetScope;
      };

      try {
        // Gather data based on scope
        const [focusResponse, cvResponse, hierarchyResponse, focusGraphResponse] = await Promise.all([
          (shouldRunScope('focused_view'))
            ? client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView).catch(() => null)
            : Promise.resolve(null),
          (shouldRunScope('collection_view') || shouldRunScope('animation'))
            ? client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView).catch(() => null)
            : Promise.resolve(null),
          (shouldRunScope('errors'))
            ? client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViews).catch(() => null)
            : Promise.resolve(null),
          (shouldRunScope('focus_graph'))
            ? client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusGraph).catch(() => null)
            : Promise.resolve(null),
        ]);

        const focusData = parseResponseMessage<Record<string, unknown>>(focusResponse);
        const cvData = parseResponseMessage<Array<Record<string, unknown>>>(cvResponse);
        // GetHsViews returns { data: ..., errorsData: [...] } directly (not wrapped in message)
        const hierarchyData = hierarchyResponse as { errorsData?: Array<Record<string, unknown>> } | null;
        const focusGraphData = parseResponseMessage<FocusGraphResponse>(focusGraphResponse);

        // ========================================
        // Pattern 1: View Phase Stuck
        // ========================================
        if (focusData && shouldRunScope('focused_view')) {
          const viewPhase = focusData._viewPhase as number | undefined;
          const children = focusData.children as unknown[] | undefined;

          if (viewPhase === 0 && (!children || children.length === 0)) {
            issues.push({
              severity: 'error',
              type: 'view_phase_stuck',
              location: `${focusData.id ?? focusData._hid}`,
              message: 'View stuck at _viewPhase: 0 with no children - view never initialized',
              details: { _viewPhase: viewPhase, childCount: children?.length ?? 0 },
              suggested_fix: 'Check for @state private fields (must be public), or complex objects in @state (use plain property instead)',
            });
          } else if (viewPhase !== undefined && viewPhase > 0 && (!children || children.length === 0)) {
            issues.push({
              severity: 'warning',
              type: 'view_no_children',
              location: `${focusData.id ?? focusData._hid}`,
              message: 'View initialized but has no children - may be empty/skeleton',
              details: { _viewPhase: viewPhase, childCount: 0 },
            });
          } else {
            healthy.push('view_lifecycle');
          }

          // ----------------------------------------
          // Check 1b: Invalid references (defaultSelectedTab, initialFocusId, etc.)
          // ----------------------------------------
          const checkReferenceValidity = (
            view: Record<string, unknown>,
            knownIds: Set<string>
          ): void => {
            const viewId = (view.id ?? view._hid) as string;

            // Check defaultSelectedTab
            const defaultSelectedTab = view.defaultSelectedTab as string | undefined;
            if (defaultSelectedTab && !knownIds.has(defaultSelectedTab)) {
              issues.push({
                severity: 'error',
                type: 'invalid_reference',
                location: viewId,
                message: `defaultSelectedTab "${defaultSelectedTab}" references non-existent tab`,
                details: { reference_type: 'defaultSelectedTab', target: defaultSelectedTab, available: [...knownIds].slice(0, 5) },
                suggested_fix: `Check spelling of "${defaultSelectedTab}" or ensure the tab exists`,
              });
            }

            // Check initialFocusId
            const initialFocusId = view.initialFocusId as string | undefined;
            if (initialFocusId && !knownIds.has(initialFocusId)) {
              issues.push({
                severity: 'warning',
                type: 'invalid_reference',
                location: viewId,
                message: `initialFocusId "${initialFocusId}" references non-existent view`,
                details: { reference_type: 'initialFocusId', target: initialFocusId },
                suggested_fix: `Check if "${initialFocusId}" is the correct ID`,
              });
            }

            // Recursively check children
            const viewChildren = view.children as Array<Record<string, unknown>> | undefined;
            if (viewChildren) {
              // Build known IDs from children
              for (const child of viewChildren) {
                const childId = child.id as string | undefined;
                if (childId) knownIds.add(childId);
              }
              // Check each child
              for (const child of viewChildren) {
                checkReferenceValidity(child, knownIds);
              }
            }
          };

          // Build initial known IDs set from focused view's children
          const knownViewIds = new Set<string>();
          const focusedChildren = focusData.children as Array<Record<string, unknown>> | undefined;
          if (focusedChildren) {
            for (const child of focusedChildren) {
              const childId = child.id as string | undefined;
              if (childId) knownViewIds.add(childId);
            }
          }
          if (deep) {
            checkReferenceValidity(focusData, knownViewIds);
          }
        }

        // ========================================
        // Pattern 2: CollectionView Issues
        // ========================================
        if (cvData && Array.isArray(cvData) && cvData.length > 0 && shouldRunScope('collection_view')) {
          for (const cv of cvData) {
            const rows = cv.rows as Array<Record<string, unknown>> | undefined;
            const cvId = cv.id ?? cv._hid;
            const totalRowCount = cv.totalRowCount as number | undefined;
            const focusedRowIndex = cv.focusedRowIndex as number | undefined;
            const focusedItemIndex = cv.focusedItemIndex as number | undefined;

            if (!rows || rows.length === 0) {
              issues.push({
                severity: 'error',
                type: 'empty_collection_view',
                location: `CollectionView ${cvId}`,
                message: 'CollectionView has no rows',
                suggested_fix: 'Check if dataSource is populated before getViews() runs',
              });
              continue;
            }

            // ----------------------------------------
            // Check 2a: Focus index bounds
            // ----------------------------------------
            if (focusedRowIndex !== undefined && totalRowCount !== undefined) {
              if (focusedRowIndex >= totalRowCount) {
                issues.push({
                  severity: 'error',
                  type: 'focus_index_out_of_bounds',
                  location: `CollectionView ${cvId}`,
                  message: `focusedRowIndex (${focusedRowIndex}) >= totalRowCount (${totalRowCount})`,
                  details: { focusedRowIndex, totalRowCount },
                  suggested_fix: 'Focus index is invalid - check dataSource updates and focus restoration logic',
                });
              }
            }

            // Check if focusedItemIndex exceeds row item count
            if (focusedRowIndex !== undefined && focusedItemIndex !== undefined && rows[focusedRowIndex]) {
              const row = rows[focusedRowIndex];
              const itemCount = row.itemCount as number | undefined;
              if (itemCount !== undefined && focusedItemIndex >= itemCount) {
                issues.push({
                  severity: 'error',
                  type: 'focus_item_out_of_bounds',
                  location: `CollectionView ${cvId}, row ${focusedRowIndex}`,
                  message: `focusedItemIndex (${focusedItemIndex}) >= itemCount (${itemCount})`,
                  details: { focusedItemIndex, itemCount, focusedRowIndex },
                  suggested_fix: 'Item focus index is invalid - check cell deletion or data updates',
                });
              }
            }

            // ----------------------------------------
            // Check 2b: Row/cell render detection
            // ----------------------------------------
            const settingsKeys = new Map<string, number[]>();
            const emptyRows: Array<{ index: number; itemCount: number }> = [];
            const zeroDimensionCells: Array<{ row: number; cell: number; width: number; height: number }> = [];

            rows.forEach((row, rowIndex) => {
              const key = row.settingsKey as string ?? 'default';
              if (!settingsKeys.has(key)) {
                settingsKeys.set(key, []);
              }
              settingsKeys.get(key)!.push(rowIndex);

              // Check for rows with items but no rendered cells
              const cells = row.cells as Array<Record<string, unknown>> | undefined;
              const itemCount = row.itemCount as number | undefined;

              if ((!cells || cells.length === 0) && itemCount && itemCount > 0) {
                emptyRows.push({ index: rowIndex, itemCount });
              }

              // Deep check: individual cell dimensions
              if (deep && cells && Array.isArray(cells)) {
                // Also check row-level cellSize config
                const rowCellSize = row.cellSize as [number, number] | undefined;
                const rowCellWidth = rowCellSize?.[0] ?? (row.cellWidth as number | undefined);
                const rowCellHeight = rowCellSize?.[1] ?? (row.cellHeight as number | undefined);

                cells.forEach((cell, cellIndex) => {
                  // Check cellSize array [width, height] - this is how CV serializes dimensions
                  // Fall back to row-level cellSize if cell doesn't have its own
                  const cellSize = cell.cellSize as [number, number] | undefined;
                  const width = cellSize?.[0] ?? (cell.width as number | undefined) ?? rowCellWidth;
                  const height = cellSize?.[1] ?? (cell.height as number | undefined) ?? rowCellHeight;
                  if ((width !== undefined && width === 0) || (height !== undefined && height === 0)) {
                    zeroDimensionCells.push({
                      row: rowIndex,
                      cell: cellIndex,
                      width: width ?? 0,
                      height: height ?? 0,
                    });
                  }
                });

                // Also flag if row config itself has zero dimensions
                if ((rowCellWidth !== undefined && rowCellWidth === 0) || (rowCellHeight !== undefined && rowCellHeight === 0)) {
                  const rowLabel = row.rowLabel as string | undefined;
                  const rowId = row.dataSourceRowId as string | undefined;
                  issues.push({
                    severity: 'warning',
                    type: 'row_zero_cell_dimensions',
                    location: `CollectionView ${cvId}, row ${rowIndex}${rowLabel ? ` "${rowLabel}"` : ''}`,
                    message: `Row has zero cell dimensions in config: width=${rowCellWidth ?? 'unset'}, height=${rowCellHeight ?? 'unset'}`,
                    details: { row_index: rowIndex, row_id: rowId, row_label: rowLabel, cell_width: rowCellWidth, cell_height: rowCellHeight },
                    suggested_fix: 'Check row settingsKey and ensure cellSize has non-zero width and height',
                  });
                }
              }
            });

            // Report rows with items but no cells
            if (emptyRows.length > 0) {
              issues.push({
                severity: 'error',
                type: 'row_not_rendered',
                location: `CollectionView ${cvId}`,
                message: `Row(s) have items but 0 rendered cells: ${emptyRows.map(r => `row ${r.index} (${r.itemCount} items)`).join(', ')}`,
                details: { rows_with_items_no_cells: emptyRows },
                suggested_fix: 'Check row settingsKey exists in config, verify data binding, check cell component initialization',
              });
            }

            // Report zero-dimension cells (deep mode only)
            if (zeroDimensionCells.length > 0) {
              issues.push({
                severity: 'warning',
                type: 'cell_zero_dimensions',
                location: `CollectionView ${cvId}`,
                message: `${zeroDimensionCells.length} cell(s) have zero width or height - may not be visible`,
                details: { cells: zeroDimensionCells.slice(0, 5) }, // Limit to first 5
                suggested_fix: 'Check cell config dimensions or poster image loading',
              });
            }

            // Detect inconsistent settingsKey (one row different from others)
            if (settingsKeys.size > 1) {
              const sorted = [...settingsKeys.entries()].sort((a, b) => b[1].length - a[1].length);
              const majority = sorted[0];
              const outliers = sorted.slice(1);

              for (const [key, rowIndices] of outliers) {
                if (rowIndices.length < majority[1].length) {
                  issues.push({
                    severity: 'warning',
                    type: 'inconsistent_settings_key',
                    location: `CollectionView ${cvId}, row(s) ${rowIndices.join(', ')}`,
                    message: `Row(s) use different settingsKey "${key}" while most rows use "${majority[0]}"`,
                    details: { outlier_key: key, majority_key: majority[0], outlier_rows: rowIndices },
                    suggested_fix: `Check if "${key}" exists in config, or if this should be "${majority[0]}"`,
                  });
                }
              }
            }

            // ----------------------------------------
            // Check 2c: Data binding issues (all cells in deep mode, focused cell otherwise)
            // ----------------------------------------
            const checkCellDataBinding = (
              row: Record<string, unknown>,
              rowIndex: number,
              cellIndex: number
            ) => {
              const cells = row.cells as Array<Record<string, unknown>> | undefined;

              if (!cells || !cells[cellIndex]) return;

              const cell = cells[cellIndex];
              const item = cell.item as Record<string, unknown> | undefined;
              const children = cell.children as Array<Record<string, unknown>> | undefined;

              // Method 1: Check dataMapValues in cell children (fragment structure)
              // Structure: cell.children[0].dataMapValues.titleLabel.text.value
              let foundViaDataMapValues = false;
              if (children && children.length > 0) {
                for (const child of children) {
                  const dataMapValues = child.dataMapValues as Record<string, Record<string, { path?: string; value?: unknown }>> | undefined;
                  if (!dataMapValues) continue;

                  for (const [viewId, mappings] of Object.entries(dataMapValues)) {
                    if (viewId.includes('Label') || viewId.includes('title') || viewId.includes('text')) {
                      const textMapping = mappings.text;
                      // If path exists but value is missing/undefined, it's a data binding mismatch
                      if (textMapping && textMapping.path && (textMapping.value === undefined || textMapping.value === '')) {
                        // Check if item has data that could have been bound
                        const itemFields = item ? Object.keys(item).filter(k => typeof item[k] === 'string') : [];
                        if (itemFields.length > 0) {
                          foundViaDataMapValues = true;
                          issues.push({
                            severity: 'warning',
                            type: 'empty_title_with_data',
                            location: `Row ${rowIndex}, Cell ${cellIndex}, view "${viewId}"`,
                            message: `Data binding mismatch: config uses \${data.${textMapping.path}} but item has: ${itemFields.slice(0, 3).join(', ')}${itemFields.length > 3 ? '...' : ''}`,
                            details: {
                              view_id: viewId,
                              expected_field: textMapping.path,
                              available_fields: itemFields,
                              item_sample: item
                            },
                            suggested_fix: `Change config binding from \${data.${textMapping.path}} to \${data.${itemFields[0]}}`,
                          });
                        }
                      }
                    }
                  }
                }
              }

              // Method 2: Fallback - check if item has string data but cellTitle is empty
              // This works even when dataMapValues isn't serialized
              if (!foundViaDataMapValues && item) {
                const itemStringFields = Object.entries(item)
                  .filter(([k, v]) => typeof v === 'string' && k !== 'id' && k !== 'imageUrl' && (v as string).length > 0)
                  .map(([k]) => k);

                const cellTitle = cell.cellTitle as string | undefined;
                const cellContentId = cell.cellContentId as string | undefined;

                // If item has title/name/text fields but cellTitle is empty, likely a binding mismatch
                if (itemStringFields.length > 0 && (cellTitle === undefined || cellTitle === '')) {
                  // Check if item has common title fields that should have been bound
                  const commonTitleFields = itemStringFields.filter(f =>
                    ['title', 'name', 'label', 'text', 'headline', 'subject'].includes(f.toLowerCase())
                  );

                  if (commonTitleFields.length > 0) {
                    issues.push({
                      severity: 'warning',
                      type: 'empty_title_with_data',
                      location: `Row ${rowIndex}, Cell ${cellIndex}`,
                      message: `Cell has empty title but item has data fields: ${itemStringFields.slice(0, 4).join(', ')}${itemStringFields.length > 4 ? '...' : ''}`,
                      details: {
                        cell_title: cellTitle,
                        cell_content_id: cellContentId,
                        available_fields: itemStringFields,
                        item_sample: item
                      },
                      suggested_fix: `Check config binding - item has: ${commonTitleFields.join(', ')}`,
                    });
                  }
                }
              }
            };

            if (deep) {
              // Deep mode: check all cells in all rows
              rows.forEach((row, rowIndex) => {
                const cells = row.cells as unknown[] | undefined;
                if (cells) {
                  cells.forEach((_, cellIndex) => {
                    checkCellDataBinding(row, rowIndex, cellIndex);
                  });
                }
              });
            } else if (focusedRowIndex !== undefined && rows[focusedRowIndex]) {
              // Normal mode: only check focused cell
              if (focusedItemIndex !== undefined) {
                checkCellDataBinding(rows[focusedRowIndex], focusedRowIndex, focusedItemIndex);
              }
            }

            // ----------------------------------------
            // Check 2d: Duplicate row IDs
            // ----------------------------------------
            const rowIds = new Map<string, number[]>();
            rows.forEach((row, rowIndex) => {
              // Use dataSourceRowId (the actual data row ID) not row.id (widget ID which is always unique)
              const rowId = (row.dataSourceRowId ?? row.id) as string | undefined;
              if (rowId) {
                if (!rowIds.has(rowId)) {
                  rowIds.set(rowId, []);
                }
                rowIds.get(rowId)!.push(rowIndex);
              }
            });
            for (const [rowId, indices] of rowIds) {
              if (indices.length > 1) {
                issues.push({
                  severity: 'error',
                  type: 'duplicate_row_id',
                  location: `CollectionView ${cvId}`,
                  message: `Duplicate row ID "${rowId}" found at row indices: ${indices.join(', ')}`,
                  details: { row_id: rowId, row_indices: indices },
                  suggested_fix: 'Row IDs must be unique - use unique identifiers from data or generated IDs',
                });
              }
            }

            // ----------------------------------------
            // Check 2e: isVariableWidth without callback
            // ----------------------------------------
            rows.forEach((row, rowIndex) => {
              const isVariableWidth = row.isVariableWidth as boolean | undefined;
              const hasWidthCallback = row.getWidthForIndex !== undefined || row.widthForIndexCallback !== undefined;

              if (isVariableWidth === true && !hasWidthCallback) {
                issues.push({
                  severity: 'error',
                  type: 'missing_variable_width_callback',
                  location: `CollectionView ${cvId}, row ${rowIndex}`,
                  message: 'Row has isVariableWidth=true but no width callback defined',
                  details: { row_index: rowIndex, row_id: row.id },
                  suggested_fix: 'Add getWidthForIndex callback or set isVariableWidth=false',
                });
              }
            });

            // ----------------------------------------
            // Check 2f: Dependent row screenPosition validation
            // ----------------------------------------
            // Dependent rows must have correct screenPosition based on previous rows
            let expectedScreenY = 0;
            rows.forEach((row, rowIndex) => {
              const screenPosition = row.screenPosition as [number, number] | undefined;
              const rowHeight = row.height as number ?? row.rowHeight as number ?? 0;
              const rowSpacing = row.itemSpacing as number ?? cv.rowSpacing as number ?? 0;

              if (screenPosition && rowIndex > 0) {
                const actualY = screenPosition[1];
                // Allow some tolerance for floating point
                const tolerance = 5;
                if (Math.abs(actualY - expectedScreenY) > tolerance) {
                  issues.push({
                    severity: 'warning',
                    type: 'incorrect_dependent_row_position',
                    location: `CollectionView ${cvId}, row ${rowIndex}`,
                    message: `Row screenPosition.y=${actualY} but expected ~${expectedScreenY} based on previous rows`,
                    details: {
                      row_index: rowIndex,
                      actual_y: actualY,
                      expected_y: expectedScreenY,
                      row_height: rowHeight,
                      row_spacing: rowSpacing
                    },
                    suggested_fix: 'Check row height calculations or dependent row configuration',
                  });
                }
              }
              expectedScreenY += rowHeight + rowSpacing;
            });

            // ----------------------------------------
            // Check 2g: Binding path validation (nested paths)
            // ----------------------------------------
            if (deep) {
              rows.forEach((row, rowIndex) => {
                const cells = row.cells as Array<Record<string, unknown>> | undefined;
                if (!cells) return;

                cells.forEach((cell, cellIndex) => {
                  const item = cell.item as Record<string, unknown> | undefined;
                  const children = cell.children as Array<Record<string, unknown>> | undefined;
                  if (!children || !item) return;

                  for (const child of children) {
                    const dataMapValues = child.dataMapValues as Record<string, Record<string, { path?: string; value?: unknown }>> | undefined;
                    if (!dataMapValues) continue;

                    for (const [viewId, mappings] of Object.entries(dataMapValues)) {
                      for (const [prop, mapping] of Object.entries(mappings)) {
                        if (mapping.path && mapping.value === undefined) {
                          // Check if path has nested dots (e.g., "metadata.title")
                          if (mapping.path.includes('.')) {
                            const pathParts = mapping.path.split('.');
                            let current: unknown = item;
                            let failedAt = '';
                            for (const part of pathParts) {
                              if (current && typeof current === 'object' && part in (current as Record<string, unknown>)) {
                                current = (current as Record<string, unknown>)[part];
                              } else {
                                failedAt = part;
                                break;
                              }
                            }
                            if (failedAt) {
                              issues.push({
                                severity: 'warning',
                                type: 'binding_to_undefined_nested',
                                location: `Row ${rowIndex}, Cell ${cellIndex}, view "${viewId}.${prop}"`,
                                message: `Nested binding \${data.${mapping.path}} fails at "${failedAt}"`,
                                details: {
                                  view_id: viewId,
                                  property: prop,
                                  path: mapping.path,
                                  failed_at: failedAt,
                                  available_keys: Object.keys(item)
                                },
                                suggested_fix: `Check if item has nested structure or use flat path: \${data.${Object.keys(item)[0]}}`,
                              });
                            }
                          }
                        }
                      }
                    }
                  }
                });
              });
            }

            if (!issues.some(i => i.location?.includes(String(cvId)))) {
              healthy.push(`collection_view_${cvId}`);
            }
          }
        }

        // ========================================
        // Pattern 3: Animation Stuck Detection
        // ========================================
        // Note: GetCollectionView doesn't include isAnimating/currentTimeToNextRow,
        // we need to fetch each CV's view details via GetHsViewByHid
        if (cvData && Array.isArray(cvData) && cvData.length > 0 && shouldRunScope('animation')) {
          for (const cv of cvData) {
            const cvId = cv.id ?? cv._hid;
            const cvHid = cv._hid as string | undefined;

            if (!cvHid) continue;

            // Fetch CV view details to get animation state
            try {
              const viewResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHsViewByHid, {
                _hid: cvHid,
                isFullObject: false, // We only need state fields
              }).catch(() => null);

              const viewData = parseResponseMessage<Record<string, unknown>>(viewResponse);
              if (!viewData) continue;

              // Animation state is in the view's state or directly on the view
              const stateObj = viewData.state as Record<string, unknown> | undefined;
              const isAnimating = (viewData.isAnimating ?? stateObj?.isAnimating) as boolean | undefined;
              const currentTimeToNextRow = (viewData.currentTimeToNextRow ?? stateObj?.currentTimeToNextRow) as number | undefined;

              // Stuck animation: isAnimating=true but timer=0
              if (isAnimating === true && currentTimeToNextRow === 0) {
                issues.push({
                  severity: 'error',
                  type: 'cv_animation_stuck',
                  location: `CollectionView ${cvId}`,
                  message: 'CollectionView animation stuck: isAnimating=true but currentTimeToNextRow=0 (timer lost)',
                  details: { isAnimating, currentTimeToNextRow, _hid: cvHid },
                  suggested_fix: 'Add recovery in onKeyEvent(): if isAnimating && currentTimeToNextRow===0, reset isAnimating and re-register with timerService',
                });
              } else if (isAnimating === true) {
                healthy.push(`animation_${cvId}`);
              }
            } catch {
              // Skip if we can't fetch view details
            }
          }
        }

        // ========================================
        // Pattern 4: Focus Trap / Dead End Detection
        // ========================================
        if (focusGraphData && focusGraphData.nodes && shouldRunScope('focus_graph')) {
          const nodes = focusGraphData.nodes;
          const nodeMap = new Map(nodes.map(n => [n._hid, n]));

          // Build edge map for one-way detection
          const incomingEdges = new Map<string, string[]>();
          const outgoingEdges = new Map<string, string[]>();

          for (const node of nodes) {
            if (!node.canReceiveFocus || !node.visible) continue;

            outgoingEdges.set(node._hid, []);

            // Check nextFocusMap for explicit targets
            if (node.nextFocusMap) {
              for (const targetId of Object.values(node.nextFocusMap)) {
                if (targetId && targetId !== 'None' && targetId !== 'Maintain' && targetId !== node.id) {
                  // Find target node by id
                  const targetNode = nodes.find(n => n.id === targetId);
                  if (targetNode) {
                    outgoingEdges.get(node._hid)!.push(targetNode._hid);
                    if (!incomingEdges.has(targetNode._hid)) {
                      incomingEdges.set(targetNode._hid, []);
                    }
                    incomingEdges.get(targetNode._hid)!.push(node._hid);
                  }
                }
              }
            }

            // Check focusable children as outgoing
            for (const childHid of node.focusableChildHids) {
              outgoingEdges.get(node._hid)!.push(childHid);
              if (!incomingEdges.has(childHid)) {
                incomingEdges.set(childHid, []);
              }
              incomingEdges.get(childHid)!.push(node._hid);
            }
          }

          // Detect focus traps and dead ends
          for (const node of nodes) {
            if (!node.canReceiveFocus || !node.visible) continue;
            if (node.focusableChildHids.length > 0) continue; // Skip containers

            const directions = ['left', 'right', 'up', 'down'];
            const blockedDirections: string[] = [];

            for (const dir of directions) {
              const target = node.nextFocusMap?.[dir];
              // Direction is blocked if: no target, explicit None, explicit Maintain, or points to self
              if (!target || target === 'None' || target === 'Maintain' || target === node.id) {
                blockedDirections.push(dir);
              }
            }

            // Focus trap: ALL 4 directions blocked on a leaf focusable
            if (blockedDirections.length === 4) {
              // But only if there's no parent that could handle navigation
              const parent = node.parentHid ? nodeMap.get(node.parentHid) : undefined;
              const parentCanNavigate = parent && (
                parent.layoutType === 'hgroup' ||
                parent.layoutType === 'vgroup' ||
                parent.layoutType === 'gridgroup'
              );

              if (!parentCanNavigate) {
                issues.push({
                  severity: 'error',
                  type: 'focus_trap',
                  location: node.id,
                  message: 'View is a focus trap - no navigation escape in any direction',
                  details: { _hid: node._hid, blockedDirections, type: node.type },
                  suggested_fix: 'Add nextFocusMap entries or ensure parent handles navigation',
                });
              }
            }

            // Dead end: 3 directions blocked (warning, not error)
            if (blockedDirections.length === 3) {
              const openDirection = directions.find(d => !blockedDirections.includes(d));
              issues.push({
                severity: 'warning',
                type: 'focus_dead_end',
                location: node.id,
                message: `Only ${openDirection} navigation works from this view`,
                details: { _hid: node._hid, blockedDirections, openDirection, type: node.type },
              });
            }
          }

          // Detect one-way navigation (can enter but can't exit)
          for (const node of nodes) {
            if (!node.canReceiveFocus || !node.visible) continue;
            if (node.focusableChildHids.length > 0) continue; // Skip containers

            const incoming = incomingEdges.get(node._hid) ?? [];
            const outgoing = outgoingEdges.get(node._hid) ?? [];

            if (incoming.length > 0 && outgoing.length === 0) {
              // Has incoming but no outgoing - one-way
              issues.push({
                severity: 'warning',
                type: 'focus_one_way',
                location: node.id,
                message: 'View can receive focus but has no outgoing navigation targets',
                details: { _hid: node._hid, incomingCount: incoming.length, type: node.type },
                suggested_fix: 'Add nextFocusMap or ensure view has focusable children',
              });
            }
          }

          // ----------------------------------------
          // Check 4b: nextFocusMap invalid targets
          // ----------------------------------------
          const allNodeIds = new Set(nodes.map(n => n.id).filter(Boolean));
          for (const node of nodes) {
            if (!node.nextFocusMap) continue;

            for (const [dir, targetId] of Object.entries(node.nextFocusMap)) {
              if (!targetId || targetId === 'None' || targetId === 'Maintain') continue;
              // Check if target exists
              if (!allNodeIds.has(targetId)) {
                issues.push({
                  severity: 'error',
                  type: 'nextFocusMap_invalid_target',
                  location: node.id,
                  message: `nextFocusMap.${dir} points to non-existent view "${targetId}"`,
                  details: { _hid: node._hid, direction: dir, target: targetId, type: node.type },
                  suggested_fix: `Check if "${targetId}" is spelled correctly or if the target view exists in the hierarchy`,
                });
              }
            }
          }

          // ----------------------------------------
          // Check 4c: Focus on invisible views
          // ----------------------------------------
          for (const node of nodes) {
            if (node.canReceiveFocus && !node.visible) {
              issues.push({
                severity: 'warning',
                type: 'focus_on_invisible',
                location: node.id,
                message: 'View has canReceiveFocus=true but visible=false',
                details: { _hid: node._hid, type: node.type },
                suggested_fix: 'Either set visible=true or canReceiveFocus=false to prevent focus getting stuck',
              });
            }
          }

          if (!issues.some(i => i.type.startsWith('focus_') || i.type.startsWith('nextFocusMap'))) {
            healthy.push('focus_navigation');
          }
        }

        // ========================================
        // Pattern 5: Render Errors
        // ========================================
        if (hierarchyData?.errorsData && hierarchyData.errorsData.length > 0 && shouldRunScope('errors')) {
          const errorsByType = new Map<string, number>();

          for (const errorEntry of hierarchyData.errorsData) {
            const errors = errorEntry.errors as Array<{ errorType?: string; error?: { message?: string } }> | undefined;
            if (errors) {
              for (const err of errors) {
                const errType = err.errorType ?? 'unknown';
                const msg = err.error?.message ?? 'Unknown error';

                errorsByType.set(errType, (errorsByType.get(errType) ?? 0) + 1);

                // Report first occurrence of each type
                if (errorsByType.get(errType) === 1) {
                  issues.push({
                    severity: msg.includes('Font') ? 'warning' : 'error',
                    type: 'render_error',
                    location: errorEntry.id as string ?? errorEntry._hid as string,
                    message: msg,
                    details: { error_type: errType, view_hid: errorEntry._hid },
                    suggested_fix: msg.includes('Font')
                      ? 'Check fontKey format - should be "pkg:/assets/fonts/..." or valid theme reference'
                      : 'Check the view configuration and data',
                  });
                }
              }
            }
          }

          // Summarize if many errors
          const totalErrors = [...errorsByType.values()].reduce((a, b) => a + b, 0);
          if (totalErrors > 5) {
            issues.push({
              severity: 'info',
              type: 'error_summary',
              message: `${totalErrors} total render errors across ${errorsByType.size} error types`,
              details: Object.fromEntries(errorsByType),
            });
          }
        } else if (shouldRunScope('errors')) {
          healthy.push('no_render_errors');
        }

      } catch (err) {
        issues.push({
          severity: 'error',
          type: 'diagnostic_error',
          message: `Failed to gather diagnostic data: ${err instanceof Error ? err.message : String(err)}`,
        });
      }

      const errorCount = issues.filter(i => i.severity === 'error').length;
      const warningCount = issues.filter(i => i.severity === 'warning').length;

      const result: Record<string, unknown> = {
        issues_found: issues.length,
        issues,
        summary: issues.length === 0
          ? 'No issues detected'
          : `Found ${errorCount} error(s), ${warningCount} warning(s)`,
      };

      // Only include healthy if requested or if there are issues (for context)
      if (include_healthy || issues.length === 0) {
        result.healthy = healthy;
      }

      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    }
  );

  // ============================================================================
  // FOCUS GRAPH TOOLS - Runtime focus graph for generic navigation planning
  // ============================================================================

  server.tool(
    'get_focus_graph',
    `Get the runtime focus graph of the app. Returns every mounted view with layout type, focus state, directional overrides, and focusable children.

Use this to understand focus navigation structure on ANY screen — not just springboard or TabController.

The graph can be used with plan_key_path to compute directional key sequences to any target.

Returns:
- nodes: array of all views with _hid, id, type, layout info, focusable children, nextFocusMap
- focusedHid: currently focused node
- rootHid: root of the view tree`,
    {
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return { content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps' }) }], isError: true };
      }

      const graph = await fetchFocusGraph(targetAppId);
      if (!graph) {
        return {
          content: [{
            type: 'text', text: JSON.stringify({
              error: 'GetFocusGraph not supported by this app. Update hosanna-ui to latest.',
            })
          }],
          isError: true,
        };
      }

      const focusableCount = graph.nodes.filter(n => n.canReceiveFocus && n.visible).length;
      const leafCount = graph.nodes.filter(n => n.canReceiveFocus && n.visible && n.focusableChildHids.length === 0).length;

      return {
        content: [{
          type: 'text', text: JSON.stringify({
            ...graph,
            summary: {
              total_nodes: graph.nodes.length,
              focusable_nodes: focusableCount,
              leaf_focusable_nodes: leafCount,
              focused_hid: graph.focusedHid,
            },
          }, null, 2)
        }],
      };
    }
  );

  server.tool(
    'find_views',
    `Search the focus graph for views matching a text query. Searches view text, id, and type name.

Lighter than get_hs_views (full hierarchy) — only returns focus-relevant nodes with layout info.

Use this to find navigation targets before calling plan_key_path or navigate_to_target.`,
    {
      query: z.string().describe('Text to search for (case-insensitive, partial match)'),
      maxResults: z.number().optional().describe('Max results (default: 20)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ query, maxResults = 20, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return { content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps' }) }], isError: true };
      }

      const graph = await fetchFocusGraph(targetAppId);
      if (!graph) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'GetFocusGraph not supported. Update hosanna-ui.' }) }],
          isError: true,
        };
      }

      const matches = findNodesInGraph(graph, query, maxResults);

      return {
        content: [{
          type: 'text', text: JSON.stringify({
            query,
            matchCount: matches.length,
            matches: matches.map(m => ({
              _hid: m._hid,
              id: m.id,
              type: m.type,
              text: m.text,
              canReceiveFocus: m.canReceiveFocus,
              visible: m.visible,
              layoutType: m.layoutType,
              isFocused: m.isFocused,
            })),
          }, null, 2)
        }],
      };
    }
  );

  // ============================================================================
  // NEW PHASE 2 TOOLS: High-Value Debugging
  // ============================================================================

  server.tool(
    'trace_render',
    `Trace state mutations and view re-renders during key navigation.

Shows:
- Which @state properties changed
- What triggered the rebuild (setState, mount, parent)
- How many children were rebuilt
- Timing of each operation

Use when:
- Views rebuild unexpectedly
- Performance issues during navigation
- Need to understand re-render cascade`,
    {
      keys: z.array(z.string()).describe('Keys to send while tracing (e.g., ["Right", "Down"])'),
      delay_ms: z.number().optional().default(300).describe('Delay after each key in ms (default: 300)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ keys, delay_ms = 300, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

      // Auto-detect views to watch: focused view + any CollectionViews
      const watch_hids: string[] = [];

      // Get focused view
      const focusResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetFocusedView);
      const focusData = parseResponseMessage<{ _hid?: string }>(focusResponse);
      if (focusData?._hid) {
        watch_hids.push(focusData._hid);
      }

      // Get CollectionViews
      const cvResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetCollectionView);
      const cvData = parseResponseMessage<Array<{ _hid?: string }>>(cvResponse);
      if (Array.isArray(cvData)) {
        for (const cv of cvData) {
          if (cv._hid && !watch_hids.includes(cv._hid)) {
            watch_hids.push(cv._hid);
          }
        }
      }

      // Enable render tracing with auto-detected views
      await client.executeCommand(targetAppId, RemoteDebugCommand.SetRenderTracing, {
        enabled: true,
        watch_hids: watch_hids.length > 0 ? watch_hids : undefined,
      });

      try {
        // Send keys
        for (const key of keys) {
          await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
          await delay(50);
          await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });
          await delay(delay_ms);
        }

        // Get the trace
        const traceResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetRenderTrace);
        const trace = parseResponseMessage<{
          enabled: boolean;
          startTime: number;
          endTime?: number;
          mutations: Array<{
            timestamp: number;
            viewHid: string;
            viewId: string;
            viewType: string;
            property: string;
            oldValue: unknown;
            newValue: unknown;
            triggeredRebuild: boolean;
          }>;
          rebuilds: Array<{
            timestamp: number;
            viewHid: string;
            viewId: string;
            viewType: string;
            duration_ms: number;
            childrenRebuilt: number;
            trigger: string;
            triggerProperty?: string;
          }>;
        }>(traceResponse);

        // Format output
        const lines: string[] = [];
        lines.push(`## trace_render: ${keys.join(' → ')}`);
        lines.push('');

        if (!trace) {
          lines.push('*No trace data available. Framework instrumentation may be required.*');
        } else {
          lines.push(`**Duration:** ${(trace.endTime ?? Date.now()) - trace.startTime}ms`);
          lines.push(`**Mutations:** ${trace.mutations.length}`);
          lines.push(`**Rebuilds:** ${trace.rebuilds.length}`);
          lines.push('');

          if (trace.mutations.length > 0) {
            lines.push('### State Mutations');
            for (const m of trace.mutations) {
              const time = m.timestamp - trace.startTime;
              const rebuildMark = m.triggeredRebuild ? ' → **rebuild**' : '';
              lines.push(`- +${time}ms \`${m.viewType}.${m.property}\`: ${JSON.stringify(m.oldValue)} → ${JSON.stringify(m.newValue)}${rebuildMark}`);
            }
            lines.push('');
          }

          if (trace.rebuilds.length > 0) {
            lines.push('### Rebuilds');
            for (const r of trace.rebuilds) {
              const time = r.timestamp - trace.startTime;
              const triggerInfo = r.triggerProperty ? `${r.trigger}(${r.triggerProperty})` : r.trigger;
              lines.push(`- +${time}ms \`${r.viewType}\` (${r.duration_ms}ms) - ${triggerInfo}, ${r.childrenRebuilt} children`);
            }
          }
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      } finally {
        // Disable render tracing
        await client.executeCommand(targetAppId, RemoteDebugCommand.SetRenderTracing, { enabled: false });
      }
    }
  );

  server.tool(
    'inspect_lifecycle',
    `Get view lifecycle debugging information.

Shows:
- _viewPhase (0=init, 1=mounting, 2=mounted, 3=unmounting)
- Mount time and render count
- Children count
- Stuck views (phase < 2 for >1s)

Use when:
- View doesn't render (_viewPhase stuck at 0)
- Mount/unmount issues
- Need to understand view lifecycle`,
    {
      _hid: z.string().optional().describe('View _hid to inspect (uses root if not specified)'),
      include_children: z.boolean().optional().default(true).describe('Check children for stuck views'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ _hid, include_children = true, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      const response = await client.executeCommand(targetAppId, RemoteDebugCommand.GetViewLifecycle, {
        _hid,
        include_children,
      });

      const lifecycle = parseResponseMessage<{
        _hid: string;
        id: string;
        type: string;
        viewPhase: number;
        viewPhaseName: string;
        tracingEnabled: boolean;
        currentPhaseDuration_ms?: number;
        childrenCount: number;
        stuckViews: Array<{ _hid: string; id: string; viewPhase: number; viewPhaseName: string; stuckDuration_ms?: number }>;
        // NEW: Renderer attachment state
        rendererAttached: boolean;
        rendererParentHid?: string;
        // NEW: CV row state
        isOnScreen?: boolean;
        rowIndex?: number;
        // NEW: CustomViewRow inner view state
        customViewInfo?: {
          viewPhase: number;
          viewPhaseName: string;
          rendererAttached: boolean;
          _hid: string;
          id: string;
          type: string;
        };
      }>(response);

      if (!lifecycle) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'Failed to get lifecycle info' }) }],
          isError: true,
        };
      }

      // Format output
      const lines: string[] = [];
      const phaseName = lifecycle.viewPhaseName ?? 'unknown';

      lines.push(`## inspect_lifecycle: ${lifecycle.type}`);
      lines.push('');
      lines.push(`| Property | Value |`);
      lines.push(`|----------|-------|`);
      lines.push(`| _hid | ${lifecycle._hid} |`);
      lines.push(`| id | ${lifecycle.id} |`);
      lines.push(`| type | ${lifecycle.type} |`);
      lines.push(`| viewPhase | ${lifecycle.viewPhase} (${phaseName}) |`);
      lines.push(`| childrenCount | ${lifecycle.childrenCount} |`);
      lines.push(`| rendererAttached | ${lifecycle.rendererAttached} |`);
      if (lifecycle.rendererParentHid) {
        lines.push(`| rendererParentHid | ${lifecycle.rendererParentHid} |`);
      }
      if (lifecycle.isOnScreen !== undefined) {
        lines.push(`| isOnScreen | ${lifecycle.isOnScreen} |`);
      }
      if (lifecycle.rowIndex !== undefined) {
        lines.push(`| rowIndex | ${lifecycle.rowIndex} |`);
      }
      if (lifecycle.tracingEnabled && lifecycle.currentPhaseDuration_ms !== undefined) {
        lines.push(`| phaseDuration | ${lifecycle.currentPhaseDuration_ms}ms |`);
      }
      lines.push('');

      // Warning for renderer not attached but view is mounted
      if (!lifecycle.rendererAttached && lifecycle.viewPhase === 2) {
        lines.push(`⚠️ **WARNING:** View is Mounted but renderer is DETACHED!`);
        lines.push('');
        lines.push('This is a hibernation/restoration bug:');
        lines.push('- Renderer was released during hibernation');
        lines.push('- Renderer was not recreated/reattached during wake');
        lines.push('');
      }

      // CustomViewRow inner view state
      if (lifecycle.customViewInfo) {
        lines.push(`### CustomViewRow Inner View`);
        lines.push('');
        lines.push(`| Property | Value |`);
        lines.push(`|----------|-------|`);
        lines.push(`| _hid | ${lifecycle.customViewInfo._hid} |`);
        lines.push(`| id | ${lifecycle.customViewInfo.id} |`);
        lines.push(`| type | ${lifecycle.customViewInfo.type} |`);
        lines.push(`| viewPhase | ${lifecycle.customViewInfo.viewPhase} (${lifecycle.customViewInfo.viewPhaseName}) |`);
        lines.push(`| rendererAttached | ${lifecycle.customViewInfo.rendererAttached} |`);
        lines.push('');

        if (!lifecycle.customViewInfo.rendererAttached && lifecycle.customViewInfo.viewPhase === 2) {
          lines.push(`⚠️ **WARNING:** CustomView is Mounted but renderer is DETACHED!`);
          lines.push('');
        }
      }

      if (lifecycle.viewPhase < 2) {
        lines.push(`⚠️ **WARNING:** View stuck in ${phaseName} phase!`);
        lines.push('');
        lines.push('Common causes:');
        lines.push('- `@state` property is `private` (must be public)');
        lines.push('- Error in `getViews()` or `onMount()`');
        lines.push('- Missing dependency injection');
        lines.push('');
      }

      if (lifecycle.stuckViews.length > 0) {
        lines.push(`### Stuck Views (${lifecycle.stuckViews.length})`);
        lines.push('');
        for (const stuck of lifecycle.stuckViews) {
          const stuckPhaseName = stuck.viewPhaseName ?? 'unknown';
          const duration = stuck.stuckDuration_ms !== undefined ? ` for ${stuck.stuckDuration_ms}ms` : '';
          lines.push(`- **${stuck.id || stuck._hid}**: ${stuckPhaseName}${duration}`);
        }
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    }
  );

  server.tool(
    'validate_data',
    `Validate data bindings in a CollectionView cell.

Compares config bindings (e.g., \${data.title}) with actual item data fields.

Shows:
- Config bindings used
- Item fields available
- Mismatches with suggestions
- Unused fields

Use when:
- Cell shows empty/wrong data
- Need to understand data binding
- Debugging cell configuration`,
    {
      cv_hid: z.string().optional().describe('CollectionView _hid (uses first CV if not specified)'),
      row_index: z.number().int().nonnegative().optional().default(0).describe('Row index (default: 0)'),
      cell_index: z.number().int().nonnegative().optional().default(0).describe('Cell index (default: 0)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ cv_hid, row_index = 0, cell_index = 0, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      const response = await client.executeCommand(targetAppId, RemoteDebugCommand.ValidateDataBindings, {
        cv_hid,
        row_index,
        cell_index,
      });

      const validation = parseResponseMessage<{
        cellHid: string;
        settingsKey: string;
        configBindings: string[];
        itemFields: string[];
        mismatches: Array<{ binding: string; expectedField: string; suggestion?: string }>;
        unusedFields: string[];
      }>(response);

      if (!validation) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'Failed to validate data bindings' }) }],
          isError: true,
        };
      }

      // Format output
      const lines: string[] = [];
      lines.push(`## validate_data: row ${row_index}, cell ${cell_index}`);
      lines.push('');
      lines.push(`**Cell:** ${validation.cellHid}`);
      lines.push(`**Settings Key:** ${validation.settingsKey || 'none'}`);
      lines.push('');

      lines.push('### Config Bindings');
      if (validation.configBindings.length > 0) {
        for (const binding of validation.configBindings) {
          lines.push(`- \`\${data.${binding}}\``);
        }
      } else {
        lines.push('*No bindings found*');
      }
      lines.push('');

      lines.push('### Item Fields');
      if (validation.itemFields.length > 0) {
        lines.push(`\`${validation.itemFields.join('`, `')}\``);
      } else {
        lines.push('*No item data*');
      }
      lines.push('');

      if (validation.mismatches.length > 0) {
        lines.push('### ❌ Mismatches');
        for (const m of validation.mismatches) {
          lines.push(`- **${m.binding}**: field \`${m.expectedField}\` not found`);
          if (m.suggestion) {
            lines.push(`  - ${m.suggestion}`);
          }
        }
        lines.push('');
      }

      if (validation.unusedFields.length > 0) {
        lines.push('### Unused Fields');
        lines.push(`\`${validation.unusedFields.join('`, `')}\``);
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    }
  );

  // ============================================================================
  // trace_handlers - Handler Execution Tracing Tool
  // ============================================================================

  server.tool(
    'trace_handlers',
    `Trace event handler execution during key navigation.

Shows:
- Which handlers were called (onFocusedChildChange, onKeyEvent, onFocus, onBlur, etc.)
- event.view vs event.focusTarget (common confusion source)
- getSubView calls with deepSearch flag
- Property changes made by each handler
- Override detection (when parent handler overwrites child's changes)
- **Hibernation state** (viewPhase, rendererAttached before/after for hibernateView/wakeView)

Available handlers:
- Focus: onFocusedChildChange, onKeyEvent, onFocus, onBlur
- Lifecycle: onMount, onUnmount, onAppear, onDisappear
- **Hibernation**: hibernateView, wakeView (captures renderer attachment state!)
- **Pool reuse**: onWillRelease, onWillReuse (captures property writes during pool release/pop — use to debug stale-field leaks in pooled views)

KEY INSIGHT: In onFocusedChildChange:
- event.view = the PARENT view that detected the change (NOT the focused view!)
- event.focusTarget = the actual view that now has focus

Formats:
- "json": Structured data for programmatic use
- "table": ANSI-colored table with box-drawing (best for terminal)
- "markdown": Clean markdown for chat UI (default)

Use when:
- Focus indicator shows incorrectly
- Handler logic seems wrong (checking event.view instead of event.focusTarget)
- Parent handler overriding child handler effects
- **View not rendering after Back/navigation** (use hibernateView, wakeView)
- **Pooled view shows stale state on second presentation** (use onWillRelease, onWillReuse — the propertyChanges list shows exactly what the override wrote, so you can see if firstPlayback/firstRender/etc. were actually reset)
- Need to understand getSubView call patterns

**Hibernation debugging example:**
\`\`\`
trace_handlers({
  watch_hids: ["<view_hid>"],
  keys: ["Back"],
  handlers: ["hibernateView", "wakeView"]
})
\`\`\`

**Pool-reuse debugging example:**
\`\`\`
// Dismiss then re-present a pooled screen, see what onWillReuse actually resets
trace_handlers({
  watch_hids: ["<playerScreenHid>"],
  keys: ["Back", "Select"],  // dismiss + re-present
  handlers: ["onWillRelease", "onWillReuse"]
})
// propertyChanges in the trace = every field the override wrote.
// If firstPlayback isn't in the list, the override forgot to reset it.
\`\`\``,
    {
      watch_hids: z.array(z.string()).describe('View _hids to trace (e.g., ["1234"])'),
      keys: z.array(z.string()).describe('Keys to send while tracing (e.g., ["Right", "Down"])'),
      handlers: z.array(z.enum([
        'onFocusedChildChange', 'onKeyEvent', 'onFocus', 'onBlur',
        'onMount', 'onUnmount', 'onAppear', 'onDisappear',
        'hibernateView', 'wakeView',
        'onWillRelease', 'onWillReuse'
      ]))
        .optional()
        .default(['onFocusedChildChange'])
        .describe('Which handlers to trace. For hibernation: ["hibernateView", "wakeView"]. For pooled-view state leaks: ["onWillRelease", "onWillReuse"]'),
      track_property_changes: z.boolean().optional().default(true)
        .describe('Track property changes during handler execution'),
      track_getSubView: z.boolean().optional().default(true)
        .describe('Track getSubView calls during handler execution'),
      format: z.enum(['json', 'table', 'markdown']).optional().default('markdown')
        .describe('Output format: "json", "table" (ANSI colors), or "markdown" (default)'),
      delay_ms: z.number().optional().default(300).describe('Delay after each key in ms (default: 300)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ watch_hids, keys, handlers = ['onFocusedChildChange'], track_property_changes = true, track_getSubView = true, format = 'markdown', delay_ms = 300, appId }) => {
      const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
      if (!targetAppId) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'No connected apps found' }) }],
          isError: true,
        };
      }

      if (watch_hids.length === 0) {
        return {
          content: [{ type: 'text', text: JSON.stringify({ error: 'watch_hids is required - specify at least one view _hid to trace' }) }],
          isError: true,
        };
      }

      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

      // Enable handler tracing
      await client.executeCommand(targetAppId, RemoteDebugCommand.SetHandlerTracing, {
        enabled: true,
        watch_hids,
        handlers,
        track_property_changes,
        track_getSubView,
      });

      try {
        // Send keys
        for (const key of keys) {
          await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key, pressed: true });
          await delay(50);
          await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key, pressed: false });
          await delay(delay_ms);
        }

        // Get the trace
        const traceResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.GetHandlerTrace, { clear: true });
        const trace = parseResponseMessage<HandlerTrace>(traceResponse);

        // Detect property overrides (when a later handler writes to same property)
        interface PropertyWriteRecord {
          eventIndex: number;
          handlerName: string;
          viewId: string;
          property: string;
          targetHid: string;
          oldValue: unknown;
          newValue: unknown;
        }
        const propertyWrites: PropertyWriteRecord[] = [];
        const overrideMarkers = new Map<string, { overriddenBy: number; originalValue: unknown }>();

        if (trace?.events) {
          // Collect all property writes
          for (let i = 0; i < trace.events.length; i++) {
            const event = trace.events[i];
            for (const change of event.propertyChanges) {
              propertyWrites.push({
                eventIndex: i,
                handlerName: event.handlerName,
                viewId: event.viewId,
                property: change.property,
                targetHid: change.targetHid,
                oldValue: change.oldValue,
                newValue: change.newValue,
              });
            }
          }

          // Detect overrides: later write to same targetHid.property
          for (let i = 0; i < propertyWrites.length; i++) {
            const write = propertyWrites[i];
            for (let j = i + 1; j < propertyWrites.length; j++) {
              const laterWrite = propertyWrites[j];
              if (laterWrite.targetHid === write.targetHid && laterWrite.property === write.property) {
                // This write was overridden by laterWrite
                const key = `${write.eventIndex}:${write.targetHid}:${write.property}`;
                overrideMarkers.set(key, {
                  overriddenBy: laterWrite.eventIndex,
                  originalValue: write.newValue,
                });
              }
            }
          }
        }

        // ─────────────────────────────────────────────────────────────────────────
        // JSON format
        // ─────────────────────────────────────────────────────────────────────────
        if (format === 'json') {
          const result = {
            keys,
            trace: trace ?? null,
            overrides: overrideMarkers.size > 0 ? Object.fromEntries(overrideMarkers) : undefined,
          };
          return {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          };
        }

        // ─────────────────────────────────────────────────────────────────────────
        // Table format (ANSI colors, box-drawing)
        // ─────────────────────────────────────────────────────────────────────────
        if (format === 'table') {
          const lines: string[] = [];
          const C = {
            reset: '\x1b[0m',
            bold: '\x1b[1m',
            dim: '\x1b[2m',
            red: '\x1b[31m',
            green: '\x1b[32m',
            yellow: '\x1b[33m',
            blue: '\x1b[34m',
            magenta: '\x1b[35m',
            cyan: '\x1b[36m',
            white: '\x1b[37m',
            bgRed: '\x1b[41m',
            bgYellow: '\x1b[43m',
          };

          const line78 = '═'.repeat(78);
          lines.push('');
          lines.push(`╔${line78}╗`);
          lines.push(`║ ${C.bold}trace_handlers: ${keys.join(' → ')}${C.reset}`.padEnd(87) + '║');
          lines.push(`╚${line78}╝`);

          if (!trace || trace.events.length === 0) {
            lines.push('');
            lines.push(`${C.yellow}No handler events recorded.${C.reset}`);
            lines.push(`${C.dim}Possible reasons:`);
            lines.push(`  - The watched views did not have the traced handlers called`);
            lines.push(`  - The _hids may be incorrect (use get_view_details to verify)`);
            lines.push(`  - The handlers may not be defined on these views${C.reset}`);
          } else {
            lines.push('');
            lines.push(`${C.dim}Watched Views:${C.reset} ${trace.watchedHids.join(', ')}`);
            lines.push(`${C.dim}Handlers:${C.reset} ${trace.watchedHandlers.join(', ')}`);
            lines.push('');
            lines.push(`┌${'─'.repeat(78)}┐`);
            lines.push(`│ ${C.bold}Handler Chain (child → parent bubbling)${C.reset}`.padEnd(87) + '│');
            lines.push(`├${'─'.repeat(78)}┤`);

            for (let i = 0; i < trace.events.length; i++) {
              const event = trace.events[i];
              const relTime = event.timestamp - trace.startTime;

              // Handler header
              lines.push(`│ ${C.cyan}${i + 1}.${C.reset} ${C.yellow}+${relTime}ms${C.reset}  │ ${C.bold}${event.handlerName}${C.reset} on ${event.viewType} (${event.viewHid})`.padEnd(93) + '│');

              // Event data
              if (event.handlerName === 'onFocusedChildChange') {
                if (event.eventData.view) {
                  lines.push(`│          │   ${C.red}event.view${C.reset} = ${event.eventData.view.id} (${event.eventData.view._hid}) ${C.dim}← NOT the focused view!${C.reset}`.padEnd(100) + '│');
                }
                if (event.eventData.focusTarget) {
                  lines.push(`│          │   ${C.green}event.focusTarget${C.reset} = ${event.eventData.focusTarget.id} (${event.eventData.focusTarget._hid}) ${C.dim}← actually focused${C.reset}`.padEnd(100) + '│');
                }
              } else if (event.handlerName === 'onKeyEvent') {
                lines.push(`│          │   Key: ${event.eventData.key} (pressed: ${event.eventData.pressed})`.padEnd(87) + '│');
              } else if (event.handlerName === 'hibernateView' || event.handlerName === 'wakeView') {
                // Hibernation handler - show before/after renderer state
                const phaseBefore = event.eventData.viewPhaseBefore ?? '?';
                const phaseAfter = event.eventData.viewPhaseAfter ?? '?';
                const rendererBefore = event.eventData.rendererAttachedBefore ? '✓' : '✗';
                const rendererAfter = event.eventData.rendererAttachedAfter ? '✓' : '✗';
                lines.push(`│          │   viewPhase: ${phaseBefore} → ${phaseAfter}`.padEnd(87) + '│');
                lines.push(`│          │   renderer: ${rendererBefore} → ${rendererAfter}`.padEnd(87) + '│');
                // Warn if renderer detached after wake
                if (event.handlerName === 'wakeView' && !event.eventData.rendererAttachedAfter) {
                  lines.push(`│          │   ${C.red}⚠️ RENDERER NOT ATTACHED AFTER WAKE!${C.reset}`.padEnd(100) + '│');
                }
              } else if (event.eventData.focusTarget) {
                lines.push(`│          │   focusTarget: ${event.eventData.focusTarget.id} (${event.eventData.focusTarget._hid})`.padEnd(87) + '│');
              }

              // getSubView calls
              for (const call of event.getSubViewCalls) {
                const deepFlag = call.deepSearch ? ', deep=true' : '';
                const result = call.found ? `${C.green}found${C.reset} (${call.resultHid})` : `${C.red}NOT FOUND${C.reset}`;
                lines.push(`│          │   getSubView("${call.id}"${deepFlag}) → ${result}`.padEnd(100) + '│');
              }

              // Property changes with override detection
              for (const change of event.propertyChanges) {
                const overrideKey = `${i}:${change.targetHid}:${change.property}`;
                const override = overrideMarkers.get(overrideKey);
                const oldVal = JSON.stringify(change.oldValue);
                const newVal = JSON.stringify(change.newValue);

                if (override) {
                  lines.push(`│          │   ${C.bgYellow}${C.red}WROTE:${C.reset} ${change.property} = ${oldVal} → ${newVal} ${C.red}← OVERRIDDEN by event ${override.overriddenBy + 1}!${C.reset}`.padEnd(115) + '│');
                } else {
                  lines.push(`│          │   ${C.magenta}WROTE:${C.reset} ${change.property} = ${oldVal} → ${newVal} (on ${change.targetHid})`.padEnd(100) + '│');
                }
              }

              if (i < trace.events.length - 1) {
                lines.push(`│          │`.padEnd(87) + '│');
              }
            }

            lines.push(`└${'─'.repeat(78)}┘`);

            // Summary if overrides detected
            if (overrideMarkers.size > 0) {
              lines.push('');
              lines.push(`${C.bgRed}${C.white} WARNING ${C.reset} ${C.red}${overrideMarkers.size} property override(s) detected!${C.reset}`);
              lines.push(`${C.dim}A parent handler is overwriting what a child handler set.${C.reset}`);
              lines.push(`${C.dim}This often causes bugs like focus indicators staying visible when they shouldn't.${C.reset}`);
            }
          }

          return {
            content: [{ type: 'text', text: lines.join('\n') }],
          };
        }

        // ─────────────────────────────────────────────────────────────────────────
        // Markdown format (default)
        // ─────────────────────────────────────────────────────────────────────────
        const lines: string[] = [];
        lines.push(`## trace_handlers: ${keys.join(' → ')}`);
        lines.push('');

        if (!trace || trace.events.length === 0) {
          lines.push('*No handler events recorded.*');
          lines.push('');
          lines.push('Possible reasons:');
          lines.push('- The watched views did not have the traced handlers called');
          lines.push('- The _hids may be incorrect (use get_view_details to verify)');
          lines.push('- The handlers may not be defined on these views');
        } else {
          lines.push(`**Watched Views:** ${trace.watchedHids.join(', ')}`);
          lines.push(`**Traced Handlers:** ${trace.watchedHandlers.join(', ')}`);
          lines.push(`**Events Recorded:** ${trace.events.length}`);

          if (overrideMarkers.size > 0) {
            lines.push('');
            lines.push(`> ⚠️ **${overrideMarkers.size} property override(s) detected!** A parent handler overwrote a child's changes.`);
          }

          lines.push('');
          lines.push('### Handler Chain (child → parent bubbling)');
          lines.push('');

          for (let i = 0; i < trace.events.length; i++) {
            const event = trace.events[i];
            const relTime = event.timestamp - trace.startTime;

            lines.push(`#### ${i + 1}. \`${event.handlerName}\` +${relTime}ms`);
            lines.push(`**View:** \`${event.viewType}\` (id: \`${event.viewId}\`, _hid: \`${event.viewHid}\`)`);
            lines.push('');

            // Event data section
            if (event.handlerName === 'onFocusedChildChange') {
              lines.push('**Event Properties (IMPORTANT):**');
              if (event.eventData.view) {
                lines.push(`- \`event.view\` = **${event.eventData.view.id}** (\`${event.eventData.view._hid}\`) — *the PARENT, not focused view!*`);
              }
              if (event.eventData.focusTarget) {
                lines.push(`- \`event.focusTarget\` = **${event.eventData.focusTarget.id}** (\`${event.eventData.focusTarget._hid}\`) — *the actually focused view*`);
              }
              lines.push('');
            } else if (event.handlerName === 'onKeyEvent') {
              lines.push(`**Key:** \`${event.eventData.key}\` (pressed: ${event.eventData.pressed})`);
              lines.push('');
            } else if (event.handlerName === 'hibernateView' || event.handlerName === 'wakeView') {
              // Hibernation handler - show before/after state
              const phaseBefore = event.eventData.viewPhaseBefore ?? '?';
              const phaseAfter = event.eventData.viewPhaseAfter ?? '?';
              const rendererBefore = event.eventData.rendererAttachedBefore ? '✓ attached' : '✗ detached';
              const rendererAfter = event.eventData.rendererAttachedAfter ? '✓ attached' : '✗ detached';

              lines.push(`**Hibernation State:**`);
              lines.push(`| Property | Before | After |`);
              lines.push(`|----------|--------|-------|`);
              lines.push(`| viewPhase | ${phaseBefore} | ${phaseAfter} |`);
              lines.push(`| renderer | ${rendererBefore} | ${rendererAfter} |`);

              // Warn if renderer detached after wake
              if (event.handlerName === 'wakeView' && !event.eventData.rendererAttachedAfter) {
                lines.push('');
                lines.push(`⚠️ **BUG DETECTED:** Renderer not attached after \`wakeView()\`!`);
                lines.push(`The view is awake but its renderer is missing - content will not render.`);
              }
              lines.push('');
            } else if (event.eventData.focusTarget) {
              lines.push(`**Focus Target:** \`${event.eventData.focusTarget.id}\` (\`${event.eventData.focusTarget._hid}\`)`);
              lines.push('');
            }

            // getSubView calls
            if (event.getSubViewCalls.length > 0) {
              lines.push('**getSubView Calls:**');
              for (const call of event.getSubViewCalls) {
                const deepFlag = call.deepSearch ? ', **deep: true**' : '';
                const result = call.found ? `✓ found (\`${call.resultHid}\`)` : '✗ **NOT FOUND**';
                lines.push(`- \`getSubView("${call.id}"${deepFlag})\` ${result}`);
              }
              lines.push('');
            }

            // Property changes with override detection
            if (event.propertyChanges.length > 0) {
              lines.push('**Property Changes:**');
              for (const change of event.propertyChanges) {
                const overrideKey = `${i}:${change.targetHid}:${change.property}`;
                const override = overrideMarkers.get(overrideKey);
                const oldVal = JSON.stringify(change.oldValue);
                const newVal = JSON.stringify(change.newValue);

                if (override) {
                  lines.push(`- \`${change.property}\`: ${oldVal} → **${newVal}** (on \`${change.targetHid}\`) ⚠️ **OVERRIDDEN by event ${override.overriddenBy + 1}!**`);
                } else {
                  lines.push(`- \`${change.property}\`: ${oldVal} → **${newVal}** (on \`${change.targetHid}\`)`);
                }
              }
              lines.push('');
            }

            lines.push(`*Duration: ${event.duration_ms}ms*`);
            lines.push('');
          }
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      } finally {
        // Disable handler tracing
        await client.executeCommand(targetAppId, RemoteDebugCommand.SetHandlerTracing, { enabled: false });
      }
    }
  );

  // ============================================================================
  // Render Frequency Tracing Tool
  // ============================================================================

  server.tool(
    'render_frequency',
    `Detect render performance hotspots at both View and Renderer levels.

Tracks two layers of the Hosanna stack:
- **RENDERER**: SG node render() calls, @sgField triggers (rotation, opacity, etc.)
- **STATE CYCLES**: Detects rapid A→B→A value oscillations (e.g., loadStatus: ready→loading→ready)

**What It Detects:**
| Pattern | Example | Detection |
|---------|---------|-----------|
| High-frequency renders | animation → 60 render()/sec | Count > threshold |
| State cycling | loadStatus: ready→loading→ready | Value oscillation within 250ms window |
| Trigger fields | rotation causing all renders | Field → render() correlation |

**Use When:**
- Images/text flicker during scroll or animation
- Performance issues in CollectionView cells
- Animation causing unnecessary re-renders
- WebSGPoster (image) continuously reloads

**Example Output:**
\`\`\`
🔥 HOTSPOTS: 1 renderer

WebSGPoster (node: _sg_456, bound: epgRigTopIcon)
  62 renders/sec ⚠️ HIGH FREQUENCY
  Trigger Fields:
    rotation: 60 calls (97%)
    opacity: 2 calls (3%)
  State Cycles:
    loadStatus cycling at 31Hz (ready→loading→ready)
  DIAGNOSIS: @sgField 'rotation' triggers render() which clears/reloads image
\`\`\``,
    {
      watch_hids: z.array(z.string()).optional()
        .describe('View _hids to watch (auto-detects their renderers). If omitted, watches by type.'),
      watch_renderer_types: z.array(z.string()).optional().default(['WebSGPoster'])
        .describe('Renderer types to auto-watch (e.g., ["WebSGPoster", "WebSGLabel"])'),
      duration_ms: z.number().optional().default(1000)
        .describe('Trace duration in ms (default: 1000). Longer = more data.'),
      hotspot_threshold: z.number().optional().default(10)
        .describe('Calls/sec to flag as hotspot (default: 10). Animation is typically 60fps.'),
      keys: z.array(z.string()).optional()
        .describe('Keys to send during trace to trigger animation/navigation'),
      delay_ms: z.number().optional().default(300)
        .describe('Delay after each key in ms (default: 300)'),
      format: z.enum(['table', 'json', 'markdown']).optional().default('markdown')
        .describe('Output format'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ watch_hids, watch_renderer_types = ['WebSGPoster'], duration_ms = 1000, hotspot_threshold = 10, keys, delay_ms = 300, format = 'markdown', appId }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;
      const targetAppId = resolved.appId;

      const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

      try {
        // Enable tracing
        const enableResult = await executeWithRetryAndParse<{
          success: boolean;
          enabled: boolean;
          watchedRendererHids: string[];
          watchedViewHids: string[];
        }>(targetAppId, RemoteDebugCommand.SetRenderFrequencyTracing, {
          enabled: true,
          watch_hids: watch_hids ?? [],
          watch_renderer_types,
          hotspot_threshold,
        });

        if ('error' in enableResult) {
          return {
            content: [{ type: 'text', text: JSON.stringify({ error: enableResult.error }) }],
            isError: true,
          };
        }

        // Send keys if provided
        if (keys && keys.length > 0) {
          for (const key of keys) {
            await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, { key });
            await delay(delay_ms);
          }
        } else {
          // Just wait for duration
          await delay(duration_ms);
        }

        // Get trace results
        const traceResult = await executeWithRetryAndParse<{
          enabled: boolean;
          durationMs: number;
          startTime: number;
          hotspotThreshold: number;
          rendererStats: Array<{
            nodeHid: string;
            nodeType: string;
            boundViewHid?: string;
            boundViewId?: string;
            renderCount: number;
            rendersPerSecond: number;
            triggerFields: Record<string, number>;
            isHotspot: boolean;
            diagnosis?: string;
          }>;
          rendererHotspots: Array<{
            nodeHid: string;
            nodeType: string;
            boundViewHid?: string;
            renderCount: number;
            rendersPerSecond: number;
            triggerFields: Record<string, number>;
            isHotspot: boolean;
            diagnosis?: string;
          }>;
          rendererEventCount: number;
          viewStats: Array<{
            viewHid: string;
            viewType: string;
            setStateCount: number;
            setStatePerSecond: number;
            getViewsCount: number;
            getViewsPerSecond: number;
            isHotspot: boolean;
            diagnosis?: string;
          }>;
          viewHotspots: Array<{
            viewHid: string;
            viewType: string;
            isHotspot: boolean;
            diagnosis?: string;
          }>;
          viewEventCount: number;
          stateCycles: Array<{
            targetHid: string;
            targetType: 'renderer' | 'view';
            field: string;
            valueSequence: unknown[];
            frequencyHz: number;
            cycleCount: number;
          }>;
        }>(targetAppId, RemoteDebugCommand.GetRenderFrequencyTrace, { clear: true });

        // Disable tracing
        await client.executeCommand(targetAppId, RemoteDebugCommand.SetRenderFrequencyTracing, { enabled: false });

        if ('error' in traceResult) {
          return {
            content: [{ type: 'text', text: JSON.stringify({ error: traceResult.error }) }],
            isError: true,
          };
        }

        const trace = traceResult.data;

        // JSON format
        if (format === 'json') {
          return {
            content: [{ type: 'text', text: JSON.stringify(trace, null, 2) }],
          };
        }

        // Build formatted output
        const lines: string[] = [];
        const hasHotspots = trace.rendererHotspots.length > 0 || trace.viewHotspots.length > 0;
        const hasCycles = trace.stateCycles.length > 0;

        // Header
        if (format === 'table') {
          const C = { bold: '\x1b[1m', reset: '\x1b[0m', red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', dim: '\x1b[2m' };
          lines.push('╔════════════════════════════════════════════════════════════════════════════════════════╗');
          lines.push(`║ ${C.bold}render_frequency${C.reset}: ${trace.durationMs}ms trace`.padEnd(96) + '║');
          lines.push(`║ Watched: ${trace.rendererStats.length} renderers | Threshold: >${trace.hotspotThreshold}/sec`.padEnd(87) + '║');
          lines.push('╚════════════════════════════════════════════════════════════════════════════════════════╝');
          lines.push('');

          if (hasHotspots) {
            lines.push(`${C.red}🔥 HOTSPOTS DETECTED: ${trace.rendererHotspots.length} renderer(s), ${trace.viewHotspots.length} view(s)${C.reset}`);
            lines.push('');
          } else {
            lines.push(`${C.green}✓ No hotspots detected (all < ${trace.hotspotThreshold}/sec)${C.reset}`);
            lines.push('');
          }

          // Renderer stats
          if (trace.rendererStats.length > 0) {
            lines.push(`${C.bold}┌─ RENDERERS ────────────────────────────────────────────────────────────────────────┐${C.reset}`);
            for (const stat of trace.rendererStats) {
              const hotspotMarker = stat.isHotspot ? `${C.red}⚠️ HIGH${C.reset}` : `${C.green}✓${C.reset}`;
              lines.push(`│ ${C.cyan}${stat.nodeType}${C.reset} (${stat.nodeHid})`.padEnd(100) + '│');
              lines.push(`│   ${stat.renderCount} renders (${stat.rendersPerSecond}/sec) ${hotspotMarker}`.padEnd(91) + '│');

              if (Object.keys(stat.triggerFields).length > 0) {
                lines.push(`│   ${C.dim}Triggers: ${Object.entries(stat.triggerFields).map(([f, c]) => `${f}:${c}`).join(', ')}${C.reset}`.padEnd(100) + '│');
              }

              if (stat.diagnosis) {
                lines.push(`│   ${C.yellow}⚡ ${stat.diagnosis}${C.reset}`.padEnd(100) + '│');
              }
            }
            lines.push('└────────────────────────────────────────────────────────────────────────────────────────┘');
            lines.push('');
          }

          // State cycles
          if (hasCycles) {
            lines.push(`${C.bold}┌─ STATE CYCLES ─────────────────────────────────────────────────────────────────────┐${C.reset}`);
            for (const cycle of trace.stateCycles) {
              lines.push(`│ ${C.yellow}${cycle.field}${C.reset} on ${cycle.targetHid} (${cycle.targetType})`.padEnd(100) + '│');
              lines.push(`│   ${cycle.cycleCount} cycles at ${cycle.frequencyHz}Hz`.padEnd(91) + '│');
              lines.push(`│   Values: ${JSON.stringify(cycle.valueSequence).slice(0, 50)}...`.padEnd(91) + '│');
            }
            lines.push('└────────────────────────────────────────────────────────────────────────────────────────┘');
          }
        } else {
          // Markdown format
          lines.push(`## render_frequency: ${trace.durationMs}ms trace`);
          lines.push('');
          lines.push(`- **Renderers tracked:** ${trace.rendererStats.length}`);
          lines.push(`- **Hotspot threshold:** >${trace.hotspotThreshold}/sec`);
          lines.push(`- **Events captured:** ${trace.rendererEventCount} renderer, ${trace.viewEventCount} view`);
          lines.push('');

          if (hasHotspots) {
            lines.push(`### 🔥 Hotspots: ${trace.rendererHotspots.length} renderer(s), ${trace.viewHotspots.length} view(s)`);
            lines.push('');
          } else {
            lines.push(`### ✓ No hotspots detected`);
            lines.push('');
          }

          // Renderer stats table
          if (trace.rendererStats.length > 0) {
            lines.push('### Renderer Stats');
            lines.push('');
            lines.push('| Type | Renders | /sec | Hotspot | Top Trigger |');
            lines.push('|------|---------|------|---------|-------------|');

            for (const stat of trace.rendererStats) {
              const hotspotMarker = stat.isHotspot ? '⚠️ YES' : '✓ no';
              const topTrigger = Object.entries(stat.triggerFields).sort((a, b) => b[1] - a[1])[0];
              const triggerStr = topTrigger ? `${topTrigger[0]} (${topTrigger[1]})` : '-';
              lines.push(`| ${stat.nodeType} | ${stat.renderCount} | ${stat.rendersPerSecond} | ${hotspotMarker} | ${triggerStr} |`);
            }
            lines.push('');

            // Diagnoses
            const diagnoses = trace.rendererStats.filter(s => s.diagnosis);
            if (diagnoses.length > 0) {
              lines.push('**Diagnoses:**');
              for (const stat of diagnoses) {
                lines.push(`- **${stat.nodeType}**: ${stat.diagnosis}`);
              }
              lines.push('');
            }
          }

          // State cycles
          if (hasCycles) {
            lines.push('### State Cycles Detected');
            lines.push('');
            lines.push('| Field | Target | Cycles | Frequency |');
            lines.push('|-------|--------|--------|-----------|');

            for (const cycle of trace.stateCycles) {
              lines.push(`| ${cycle.field} | ${cycle.targetHid} | ${cycle.cycleCount} | ${cycle.frequencyHz}Hz |`);
            }
            lines.push('');
            lines.push('> State cycling indicates a value is oscillating rapidly (A→B→A pattern).');
            lines.push('> This often causes visual flicker, especially with `loadStatus` on images.');
          }

          if (!hasHotspots && !hasCycles) {
            lines.push('No performance issues detected during the trace period.');
            lines.push('');
            lines.push('**Tips:**');
            lines.push('- Try a longer `duration_ms` for intermittent issues');
            lines.push('- Send keys that trigger animation (e.g., scroll in CollectionView)');
            lines.push('- Lower `hotspot_threshold` to catch subtle issues');
          }
        }

        return {
          content: [{ type: 'text', text: lines.join('\n') }],
        };
      } catch (e) {
        // Ensure tracing is disabled even on error
        try {
          await client.executeCommand(targetAppId, RemoteDebugCommand.SetRenderFrequencyTracing, { enabled: false });
        } catch { /* ignore cleanup error */ }

        return {
          content: [{ type: 'text', text: JSON.stringify({ error: String(e) }) }],
          isError: true,
        };
      }
    }
  );

  // ============================================================================
  // Performance Tracking Tools
  // ============================================================================

  server.tool(
    'perf_tracking',
    `Enable or disable performance tracking to measure frame timing, pool utilization, and detect slow frames.

When enabled, the system tracks:
- Frame timing (via CollectionView._tick)
- Slow frames exceeding the threshold (default: 16ms for 60fps)
- Instance/Node pool hit/miss rates per view type
- setState calls during animation (potential performance issues)

Use get_perf_report to retrieve the collected data.

Examples:
- Enable tracking: perf_tracking({ enabled: true })
- Enable with custom threshold: perf_tracking({ enabled: true, threshold_ms: 32 }) (for 30fps)
- Disable tracking: perf_tracking({ enabled: false })`,
    {
      appId: z.string().optional().describe('Target app ID (auto-selects if omitted)'),
      enabled: z.boolean().describe('Enable (true) or disable (false) performance tracking'),
      threshold_ms: z.number().positive().optional().describe('Slow frame threshold in milliseconds (default: 16ms for 60fps)'),
    },
    async ({ appId, enabled, threshold_ms }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;
      const targetAppId = resolved.appId;

      const response = await client.executeCommand(targetAppId, RemoteDebugCommand.SetPerfTracing, {
        enabled,
        threshold_ms,
      });

      const data = parseResponseMessage<{ success: boolean; enabled: boolean; threshold: number }>(response);
      if (!data) {
        return {
          content: [{ type: 'text', text: 'Failed to set performance tracking state' }],
          isError: true,
        };
      }

      const status = data.enabled ? 'enabled' : 'disabled';
      const thresholdInfo = data.enabled ? ` (threshold: ${data.threshold}ms)` : '';
      return {
        content: [{ type: 'text', text: `Performance tracking ${status}${thresholdInfo}` }],
      };
    }
  );

  server.tool(
    'get_perf_report',
    `Get the performance report with frame timing, pool utilization, and slow frame details.

Returns a report containing:
- totalDuration: Total tracking duration in ms
- totalFrames: Number of frames tracked
- slowFrameCount: Number of frames exceeding threshold
- slowFramePercent: Percentage of slow frames
- threshold: The slow frame threshold in ms
- poolStats: Per-view-type pool hit/miss rates
- slowFrames: Detailed records of each slow frame

Example:
  get_perf_report() → {
    "totalDuration": 5000,
    "totalFrames": 300,
    "slowFrameCount": 5,
    "slowFramePercent": 1.67,
    "threshold": 16,
    "poolStats": [
      { "viewType": "ContentCell", "hits": 150, "misses": 10, "hitRate": 0.94 }
    ],
    "slowFrames": [
      { "timestamp": 1234567890, "duration_ms": 24, "details": {...} }
    ]
  }`,
    {
      appId: z.string().optional().describe('Target app ID (auto-selects if omitted)'),
    },
    async ({ appId }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;
      const targetAppId = resolved.appId;

      const response = await client.executeCommand(targetAppId, RemoteDebugCommand.GetPerfReport);
      const report = parseResponseMessage<{
        totalDuration: number;
        totalFrames: number;
        slowFrameCount: number;
        slowFramePercent: number;
        threshold: number;
        poolStats: Array<{ viewType: string; hits: number; misses: number; hitRate: number }>;
        slowFrames: unknown[];
      }>(response);

      if (!report) {
        return {
          content: [{ type: 'text', text: 'Failed to get performance report. Is tracking enabled?' }],
          isError: true,
        };
      }

      // Format a readable summary
      const lines: string[] = [];
      lines.push('## Performance Report');
      lines.push('');
      lines.push('### Summary');
      lines.push(`- **Duration:** ${report.totalDuration.toFixed(0)}ms`);
      lines.push(`- **Total Frames:** ${report.totalFrames}`);
      lines.push(`- **Slow Frames:** ${report.slowFrameCount} (${report.slowFramePercent.toFixed(2)}%)`);
      lines.push(`- **Threshold:** ${report.threshold}ms`);

      if (report.poolStats && report.poolStats.length > 0) {
        lines.push('');
        lines.push('### Pool Statistics');
        lines.push('| View Type | Hits | Misses | Hit Rate |');
        lines.push('|-----------|------|--------|----------|');
        for (const stat of report.poolStats) {
          lines.push(`| ${stat.viewType} | ${stat.hits} | ${stat.misses} | ${(stat.hitRate * 100).toFixed(1)}% |`);
        }
      }

      if (report.slowFrames && report.slowFrames.length > 0) {
        lines.push('');
        lines.push(`### Slow Frames (${report.slowFrames.length} captured)`);
        lines.push('```json');
        lines.push(JSON.stringify(report.slowFrames.slice(0, 10), null, 2)); // Show first 10
        if (report.slowFrames.length > 10) {
          lines.push(`... and ${report.slowFrames.length - 10} more`);
        }
        lines.push('```');
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    }
  );

  server.tool(
    'reset_perf_data',
    `Reset all collected performance data without disabling tracking.

Use this to clear accumulated data and start fresh measurements.
Tracking remains enabled/disabled as it was before the reset.`,
    {
      appId: z.string().optional().describe('Target app ID (auto-selects if omitted)'),
    },
    async ({ appId }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;
      const targetAppId = resolved.appId;

      const response = await client.executeCommand(targetAppId, RemoteDebugCommand.ResetPerfData);
      const data = parseResponseMessage<{ success: boolean }>(response);

      if (!data?.success) {
        return {
          content: [{ type: 'text', text: 'Failed to reset performance data' }],
          isError: true,
        };
      }

      return {
        content: [{ type: 'text', text: 'Performance data reset successfully' }],
      };
    }
  );

  // ─────────────────────────────────────────────────────────────────────────
  // trace_cv_rows - CollectionView Row Lifecycle Tracing Tool
  // ─────────────────────────────────────────────────────────────────────────

  server.tool(
    'trace_cv_rows',
    `Trace CollectionView row lifecycle events during navigation.

Captures onEnterScreen/onExitScreen events for watched rows.
For CustomViewRow, also captures inner view hibernation/wake events.

**Use when:**
- Row disappears after navigation (Back → return)
- CustomViewRow not rendering after restoration
- Debugging hibernation/wake issues
- Verifying row visibility during scroll
- **Intermittent bugs** that only appear after N attempts (use \`rounds\`)

**Parameters:**
- \`rounds\`: Number of times to repeat the key sequence (default: 1)
- \`keys\`: Keys to press each round, OR use \`round_keys\` for per-round sequences
- \`round_keys\`: Array of key sequences, one per round (overrides \`keys\`)

**Output shows:**
- Per-round timeline with timestamped lifecycle events
- CustomViewRow inner view state (viewPhase, rendererAttached)
- Round comparison: detects which round first shows the bug
- Missing onEnterScreen calls (bug detection)

**Example for intermittent bug (appears on 3rd try):**
\`\`\`
trace_cv_rows({
  row_indices: [0],
  rounds: 5,
  keys: ["Back"],           // Same keys each round
  delay_between_rounds_ms: 1000
})
\`\`\`

**Example for navigation cycle (Back → return):**
\`\`\`
trace_cv_rows({
  row_indices: [0],
  rounds: 3,
  round_keys: [
    ["Back"],               // Round 1: exit
    ["Down", "Select"],     // Round 2: return
    ["Back"],               // Round 3: exit again
  ]
})
\`\`\``,
    {
      cv_hid: z.string().optional().describe('CollectionView _hid (uses first CV if not specified)'),
      row_indices: z
        .array(z.number().int().nonnegative())
        .optional()
        .describe('Row indices to watch (watches all rows if not specified)'),
      keys: z
        .array(z.string())
        .optional()
        .describe('Keys to press each round (e.g., ["Back", "Select"])'),
      round_keys: z
        .array(z.array(z.string()))
        .optional()
        .describe('Per-round key sequences (overrides keys). E.g., [["Back"], ["Down", "Select"]]'),
      rounds: z.number().int().positive().optional().default(1).describe('Number of rounds to execute (default: 1)'),
      delay_ms: z.number().int().positive().optional().default(300).describe('Delay between keys (default: 300ms)'),
      delay_between_rounds_ms: z.number().int().nonnegative().optional().default(500).describe('Delay between rounds (default: 500ms)'),
      appId: z.string().optional().describe('Target app ID'),
    },
    async ({ cv_hid, row_indices, keys, round_keys, rounds = 1, delay_ms = 300, delay_between_rounds_ms = 500, appId }) => {
      const resolved = await resolveAppId(appId);
      if ('error' in resolved) return resolved.error;
      const targetAppId = resolved.appId;

      // Determine key sequences for each round
      const keySequences: string[][] = [];
      if (round_keys && round_keys.length > 0) {
        // Use explicit per-round keys
        for (let i = 0; i < rounds; i++) {
          keySequences.push(round_keys[i % round_keys.length] || []);
        }
      } else if (keys && keys.length > 0) {
        // Repeat same keys for each round
        for (let i = 0; i < rounds; i++) {
          keySequences.push(keys);
        }
      } else {
        // No keys - just capture state
        keySequences.push([]);
      }

      // Trace event type
      type TraceEvent = {
        timestamp: number;
        rowIndex: number;
        rowHid: string;
        rowType: string;
        event: 'enterScreen' | 'exitScreen' | 'mount' | 'unmount' | 'hibernate' | 'wake';
        customViewState?: {
          viewPhase: number;
          viewPhaseName: string;
          rendererAttached: boolean;
          event?: 'mount' | 'unmount' | 'hibernate' | 'wake';
        };
      };

      // Round result type
      type RoundResult = {
        roundNumber: number;
        keys: string[];
        startTime: number;
        endTime: number;
        events: TraceEvent[];
        hasDetachmentBug: boolean;
        hasMissingEnterScreen: boolean;
      };

      const roundResults: RoundResult[] = [];
      let cvHid = cv_hid || '';
      let watchedRowIndices: number[] = row_indices || [];

      // Execute each round
      for (let roundIndex = 0; roundIndex < rounds; roundIndex++) {
        const roundKeys = keySequences[roundIndex] || [];
        const roundStartTime = Date.now();

        // 1. Enable CV row lifecycle tracing
        const enableResponse = await client.executeCommand(targetAppId, RemoteDebugCommand.SetCVRowLifecycleTracing, {
          enabled: true,
          cv_hid: cvHid || undefined,
          watch_row_indices: row_indices,
        });

        const enableResult = parseResponseMessage<{
          success: boolean;
          enabled: boolean;
          cvHid: string;
          watchedRowIndices: number[];
        }>(enableResponse);

        if (!enableResult?.success) {
          return {
            content: [{ type: 'text', text: JSON.stringify({ error: `Failed to enable CV row lifecycle tracing on round ${roundIndex + 1}` }) }],
            isError: true,
          };
        }

        // Capture cvHid from first successful enable
        if (!cvHid) cvHid = enableResult.cvHid;
        if (watchedRowIndices.length === 0) watchedRowIndices = enableResult.watchedRowIndices;

        // 2. Execute keys for this round
        if (roundKeys.length > 0) {
          for (const key of roundKeys) {
            await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, {
              key,
              pressed: true,
            });
            await client.executeCommand(targetAppId, RemoteDebugCommand.SendKeyEvent, {
              key,
              pressed: false,
            });
            await new Promise((resolve) => setTimeout(resolve, delay_ms));
          }
        }

        // 3. Get the trace for this round
        const traceResponse = await client.executeCommand(
          targetAppId,
          RemoteDebugCommand.GetCVRowLifecycleTrace,
          { clear: true }
        );

        // 4. Disable tracing
        await client.executeCommand(targetAppId, RemoteDebugCommand.SetCVRowLifecycleTracing, {
          enabled: false,
        });

        const trace = parseResponseMessage<{
          enabled: boolean;
          cvHid: string;
          watchedRowIndices: number[];
          startTime: number;
          endTime?: number;
          events: TraceEvent[];
        }>(traceResponse);

        const events = trace?.events || [];
        const roundEndTime = Date.now();

        // Analyze round for bugs
        const detachmentBugs = events.filter(
          (e) => e.customViewState && !e.customViewState.rendererAttached && e.customViewState.viewPhase === 2
        );
        const enterScreenEvents = events.filter((e) => e.event === 'enterScreen');
        const exitScreenEvents = events.filter((e) => e.event === 'exitScreen');

        roundResults.push({
          roundNumber: roundIndex + 1,
          keys: roundKeys,
          startTime: roundStartTime,
          endTime: roundEndTime,
          events,
          hasDetachmentBug: detachmentBugs.length > 0,
          hasMissingEnterScreen: exitScreenEvents.length > 0 && enterScreenEvents.length === 0,
        });

        // Wait between rounds
        if (roundIndex < rounds - 1 && delay_between_rounds_ms > 0) {
          await new Promise((resolve) => setTimeout(resolve, delay_between_rounds_ms));
        }
      }

      // Format output
      const lines: string[] = [];
      const totalRounds = roundResults.length;
      const keySummary = round_keys
        ? `${round_keys.length} sequences × ${rounds} rounds`
        : keys?.join(' → ') || '(no keys)';

      lines.push(`## trace_cv_rows: ${keySummary}`);
      lines.push('');
      lines.push(`| Property | Value |`);
      lines.push(`|----------|-------|`);
      lines.push(`| cvHid | ${cvHid} |`);
      lines.push(`| watchedRowIndices | [${watchedRowIndices.join(', ')}] |`);
      lines.push(`| rounds | ${totalRounds} |`);
      lines.push('');

      // Summary table
      lines.push(`### Round Summary`);
      lines.push('');
      lines.push(`| Round | Keys | Events | Detachment Bug | Missing EnterScreen |`);
      lines.push(`|-------|------|--------|----------------|---------------------|`);

      let firstBugRound: number | null = null;
      for (const round of roundResults) {
        const detachIcon = round.hasDetachmentBug ? '⚠️ YES' : '-';
        const enterIcon = round.hasMissingEnterScreen ? '⚠️ YES' : '-';
        const statusIcon = round.hasDetachmentBug || round.hasMissingEnterScreen ? '⚠️' : '✓';
        lines.push(`| ${statusIcon} ${round.roundNumber} | ${round.keys.join('→') || '-'} | ${round.events.length} | ${detachIcon} | ${enterIcon} |`);

        if (firstBugRound === null && (round.hasDetachmentBug || round.hasMissingEnterScreen)) {
          firstBugRound = round.roundNumber;
        }
      }
      lines.push('');

      // Highlight first bug round
      if (firstBugRound !== null) {
        lines.push(`### ⚠️ Bug First Appeared: Round ${firstBugRound}`);
        lines.push('');
        if (firstBugRound > 1) {
          lines.push(`The bug is **intermittent** - it only appeared after ${firstBugRound - 1} successful cycle(s).`);
          lines.push('This suggests state accumulation or incomplete cleanup between cycles.');
        }
        lines.push('');
      }

      // Per-round details
      for (const round of roundResults) {
        const hasBug = round.hasDetachmentBug || round.hasMissingEnterScreen;
        const roundIcon = hasBug ? '⚠️' : '✓';

        lines.push(`### Round ${round.roundNumber} ${roundIcon}`);
        lines.push(`Keys: ${round.keys.join(' → ') || '(none)'}`);
        lines.push('');

        if (round.events.length === 0) {
          lines.push('*No events captured.*');
          lines.push('');
        } else {
          lines.push(`| Time | Row | Event | Type | CustomView State |`);
          lines.push(`|------|-----|-------|------|------------------|`);

          const startTime = round.events[0]?.timestamp || round.startTime;
          for (const event of round.events) {
            const relTime = `+${event.timestamp - startTime}ms`;
            const rowInfo = `Row ${event.rowIndex}`;
            const eventName = event.event;
            const rowType = event.rowType.replace('Row', '');

            let cvState = '-';
            if (event.customViewState) {
              const cv = event.customViewState;
              const rendererIcon = cv.rendererAttached ? '✓' : '✗';
              cvState = `${cv.viewPhaseName}, renderer=${rendererIcon}`;
              if (!cv.rendererAttached && cv.viewPhase === 2) {
                cvState += ' ⚠️';
              }
            }

            lines.push(`| ${relTime} | ${rowInfo} | ${eventName} | ${rowType} | ${cvState} |`);
          }
          lines.push('');
        }

        // Bug details for this round
        if (round.hasDetachmentBug) {
          lines.push(`**⚠️ Renderer Detachment Bug:** CustomView is Mounted but renderer is DETACHED.`);
          lines.push('');
        }
        if (round.hasMissingEnterScreen) {
          lines.push(`**⚠️ Missing onEnterScreen:** Rows exited but never re-entered.`);
          lines.push('');
        }
      }

      // Comparison across rounds
      if (totalRounds > 1) {
        lines.push(`### Round Comparison`);
        lines.push('');

        const bugRounds = roundResults.filter((r) => r.hasDetachmentBug || r.hasMissingEnterScreen);
        const cleanRounds = roundResults.filter((r) => !r.hasDetachmentBug && !r.hasMissingEnterScreen);

        if (bugRounds.length === 0) {
          lines.push(`✓ All ${totalRounds} rounds completed without bugs.`);
        } else if (bugRounds.length === totalRounds) {
          lines.push(`⚠️ Bug appears in ALL ${totalRounds} rounds - consistent reproduction.`);
        } else {
          lines.push(`⚠️ Bug appears in ${bugRounds.length}/${totalRounds} rounds:`);
          lines.push(`  - Clean rounds: ${cleanRounds.map((r) => r.roundNumber).join(', ')}`);
          lines.push(`  - Bug rounds: ${bugRounds.map((r) => r.roundNumber).join(', ')}`);
        }
        lines.push('');
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
      };
    }
  );

  // ============================================================================
  // CV Capture Tools (Passive Observation Debugging)
  // ============================================================================

  // Set up event listener for batch notifications - auto-pull when notified
  client.on('cvBatchReady', async (notification: CVBatchNotification) => {
    // Mark batch as pending first
    cvRecordingManager.onBatchNotification(notification);

    // Auto-pull the batch data from the extension
    try {
      const result = await client.executeCommand(
        notification.appId,
        RemoteDebugCommand.GetCVBatch,
        { batchId: notification.batchId },
        10000
      );

      const batch = parseResponseMessage<CVRecordingBatch>(result);
      if (batch) {
        cvRecordingManager.storeBatch(batch);
        // Log for debugging (stderr safe for MCP)
        if (process.env.HOSANNA_MCP_DEBUG === '1' || process.env.HOSANNA_VERBOSE === '1') {
          console.error(`[CV Capture] Auto-pulled batch ${notification.batchId}: ${batch.snapshots?.length ?? 0} snapshots`);
        }
      }
    } catch (e) {
      console.error(`[CV Capture] Failed to auto-pull batch ${notification.batchId}:`, e);
    }
  });

  // Handle capture stopped notification - auto-end session
  client.on('cvRecordingStopped', (notification: CVRecordingStoppedNotification) => {
    const session = cvRecordingManager.getSession(notification.sessionId);
    if (session && !session.isEnded()) {
      cvRecordingManager.endSession(notification.sessionId);
      if (process.env.HOSANNA_MCP_DEBUG === '1' || process.env.HOSANNA_VERBOSE === '1') {
        console.error(`[CV Capture] Capture stopped by human: session=${notification.sessionId}, reason=${notification.reason}, snapshots=${notification.totalSnapshots}, batches=${notification.totalBatches}`);
      }
    }
  });

  server.tool(
    'get_cv_diagnostic_report',
    `Get the latest CV diagnostic report from the debug proxy.

The report is generated when a developer clicks **Investigate** in the browser extension.
It contains: diagnostic issues (deduped, with confidence levels), affected row details
(type, label, item counts), key snapshots, and suggested MCP tools to investigate further.

Use this as your starting point when investigating CV issues — it gives you full context
without needing to run initial discovery tools. Then follow up with the suggested tools
(validate_data, trace_cv_rows, diff_state) for deeper investigation.

Returns 404 if no diagnostic report is available (developer hasn't clicked Diagnose yet).`,
    {},
    async () => {
      try {
        const port = client.getManagementPort();
        const resp = await fetch(`http://localhost:${port}/tools/cv_diagnostic_report`);

        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: 'No report available' }));
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                status: 'no_report',
                hint: 'No CV diagnostic report available. Ask the developer to click Diagnose in the browser extension first.',
                ...err,
              }, null, 2),
            }],
            isError: true,
          };
        }

        const report = await resp.json();
        return {
          content: [{ type: 'text', text: JSON.stringify(report, null, 2) }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              status: 'error',
              error: String(e),
              hint: 'Is the debug proxy running? Start it with: hst debugger:start',
            }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'start_cv_listener',
    `Start listening for CV capture batches from the browser extension.

When the human enables "Stream to MCP" in the extension and starts capture,
batches of CV snapshots will be streamed to this listener.

Use this to begin a passive observation debugging session where:
- Human drives navigation in the CollectionView
- Agent receives batches of state snapshots
- Agent can analyze for issues (orphan containers, recycling bugs, position errors)

Returns the session ID to use for subsequent calls.

NOTE: This does NOT start capture - the human must enable "Stream to MCP" and
click "Start Capture" in the extension UI.`,
    {
      appId: z.string().optional().describe('App ID to listen for. Defaults to first connected app.'),
    },
    async ({ appId }) => {
      try {
        const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
        if (!targetAppId) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({ error: 'No connected app found' }, null, 2),
            }],
            isError: true,
          };
        }

        // Create a session for this app
        const session = cvRecordingManager.createSession(targetAppId);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              status: 'listening',
              sessionId: session.sessionId,
              appId: targetAppId,
              hint: 'Waiting for batches. Human must enable "Stream to MCP" and start capture in the extension.',
            }, null, 2),
          }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ error: String(e) }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'stop_cv_listener',
    `Stop listening for CV capture batches and end the session.

The session data is preserved for analysis - use get_cv_recording or analyze_cv_recording
to examine the captured data.`,
    {
      sessionId: z.string().describe('Session ID from start_cv_listener'),
    },
    async ({ sessionId }) => {
      try {
        const session = cvRecordingManager.getSession(sessionId);
        if (!session) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({ error: `Session ${sessionId} not found` }, null, 2),
            }],
            isError: true,
          };
        }

        cvRecordingManager.endSession(sessionId);
        const summary = session.getSummary();

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              status: 'stopped',
              sessionId,
              summary,
              hint: 'Use get_cv_recording or analyze_cv_recording to examine the captured data.',
            }, null, 2),
          }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ error: String(e) }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_cv_recording',
    `Get CV capture session data.

Returns captured snapshots, diffs, and summary. Use format parameter to control output:
- "summary": Just counts and high-level stats (default)
- "timeline": Step-by-step timeline of key presses and state changes
- "full": Complete raw data (large)`,
    {
      sessionId: z.string().optional().describe('Session ID. If omitted, uses most recent session for the app.'),
      appId: z.string().optional().describe('App ID to find session for. Defaults to first connected app.'),
      format: z.enum(['summary', 'timeline', 'full']).optional().default('summary').describe('Output format'),
    },
    async ({ sessionId, appId, format }) => {
      try {
        let session: CVRecordingSession | null = null;

        if (sessionId) {
          session = cvRecordingManager.getSession(sessionId);
        } else {
          const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
          if (targetAppId) {
            session = cvRecordingManager.getActiveSessionForApp(targetAppId);
          }
        }

        if (!session) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                error: 'No session found',
                hint: 'Use start_cv_listener first, then have human start capture with "Stream to MCP" enabled.',
              }, null, 2),
            }],
            isError: true,
          };
        }

        const summary = session.getSummary();

        if (format === 'summary') {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                sessionId: session.sessionId,
                appId: session.appId,
                isEnded: session.isEnded(),
                durationMs: session.getDurationMs(),
                summary,
                pendingBatches: session.getPendingBatchIds().length,
              }, null, 2),
            }],
          };
        }

        if (format === 'timeline') {
          const snapshots = session.getAllSnapshots();
          const diffs = session.getAllDiffs();

          const timeline = snapshots.map((s, i) => {
            const diff = diffs.find((d) => d.step === s.step);
            return {
              step: s.step,
              trigger: s.trigger,
              focusedRow: s.focusedRowIndex,
              focusedCell: s.focusedItemIndex,
              virtualY: s.virtualY,
              cvIsAnimating: s.cvIsAnimating,
              rowsOnScreen: s.rows.filter((r) => r.isOnScreen).length,
              errorLogs: s.logs.filter((l) => l.level === 'error').length,
              ...(diff ? {
                focusChanged: diff.focusChanged,
                virtualYDelta: diff.virtualYDelta,
                rowsEntered: diff.rowChanges.filter((r) => r.enteredScreen).length,
                rowsExited: diff.rowChanges.filter((r) => r.exitedScreen).length,
              } : {}),
            };
          });

          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                sessionId: session.sessionId,
                summary,
                timeline,
              }, null, 2),
            }],
          };
        }

        // format === 'full'
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              sessionId: session.sessionId,
              appId: session.appId,
              isEnded: session.isEnded(),
              durationMs: session.getDurationMs(),
              summary,
              batches: session.getBatches(),
            }, null, 2),
          }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ error: String(e) }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'analyze_cv_recording',
    `Run diagnostic analysis on CV capture data.

Detects common CollectionView issues:

**Priority 1 - Visibility Issues:**
- orphan-container: Row has items but no rendered cells
- row-not-appearing: Row should be visible but isn't
- cells-not-showing: Row rendering <50% of expected cells

**Priority 2 - Cell Recycling Issues:**
- cell-not-updating: Cell shows same content after focus change
- stale-data-after-recycling: Cell shows old data after scrolling back

**Priority 3 - Row Positioning:**
- row-at-wrong-position: Row Y doesn't match virtual position
- gap-between-rows: Unexpected gap between rows
- row-overlap: Two rows occupy same position

Returns list of detected issues with suggested fixes.`,
    {
      sessionId: z.string().optional().describe('Session ID. If omitted, uses most recent session for the app.'),
      appId: z.string().optional().describe('App ID to find session for. Defaults to first connected app.'),
    },
    async ({ sessionId, appId }) => {
      try {
        let session: CVRecordingSession | null = null;

        if (sessionId) {
          session = cvRecordingManager.getSession(sessionId);
        } else {
          const targetAppId = appId ?? (await client.getFirstConnectedApp())?.appId;
          if (targetAppId) {
            session = cvRecordingManager.getActiveSessionForApp(targetAppId);
          }
        }

        if (!session) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                error: 'No session found',
                hint: 'Use start_cv_listener and capture some data first.',
              }, null, 2),
            }],
            isError: true,
          };
        }

        const snapshots = session.getAllSnapshots();
        if (snapshots.length === 0) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                sessionId: session.sessionId,
                status: 'no_data',
                hint: 'No snapshots captured yet. Have human navigate in the CV with capture enabled.',
              }, null, 2),
            }],
          };
        }

        const engine = cvDiagnosticEngine;

        const results = engine.analyzeSession(session);

        // Group by type for summary
        const byType: Record<string, CVDiagnosticResult[]> = {};
        for (const r of results) {
          byType[r.type] = byType[r.type] || [];
          byType[r.type].push(r);
        }

        const summary = {
          totalIssues: results.length,
          errors: results.filter((r) => r.severity === 'error').length,
          warnings: results.filter((r) => r.severity === 'warning').length,
          info: results.filter((r) => r.severity === 'info').length,
          byType: Object.fromEntries(
            Object.entries(byType).map(([type, issues]) => [type, issues.length])
          ),
        };

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              sessionId: session.sessionId,
              snapshotsAnalyzed: snapshots.length,
              summary,
              issues: results,
            }, null, 2),
          }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ error: String(e) }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'get_cv_recording_stats',
    `Get statistics about all CV capture sessions.

Useful for checking if batches are being received and sessions are active.`,
    {},
    async () => {
      try {
        const stats = cvRecordingManager.getStats();
        const sessions = cvRecordingManager.getAllSessions();

        const sessionList = sessions.map((s) => ({
          sessionId: s.sessionId,
          appId: s.appId,
          isEnded: s.isEnded(),
          durationMs: s.getDurationMs(),
          batchCount: s.getBatches().length,
          snapshotCount: s.getAllSnapshots().length,
          pendingBatches: s.getPendingBatchIds().length,
        }));

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              stats,
              sessions: sessionList,
            }, null, 2),
          }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ error: String(e) }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

  server.tool(
    'pull_cv_batch',
    `Manually pull a CV batch from the extension by batch ID.

Use this to retrieve a specific batch that was notified via NotifyBatchReady.
The batch will be stored in the session for later analysis.

Normally batches are pulled automatically, but this tool is useful for debugging
or when you need to manually fetch a specific batch.`,
    {
      appId: z.string().describe('App ID to pull batch from'),
      batchId: z.string().describe('Batch ID from the notification'),
      sessionId: z.string().optional().describe('Session ID to store batch in. Auto-detected if omitted.'),
    },
    async ({ appId, batchId, sessionId }) => {
      try {
        // Request the batch from the extension
        const result = await client.executeCommand(
          appId,
          RemoteDebugCommand.GetCVBatch,
          { batchId },
          10000
        );

        const batch = parseResponseMessage<CVRecordingBatch>(result);
        if (!batch) {
          return {
            content: [{
              type: 'text',
              text: JSON.stringify({
                error: 'No batch data returned',
                hint: 'Batch may have already been pulled or expired.',
              }, null, 2),
            }],
            isError: true,
          };
        }

        // Store in the session
        const targetSessionId = sessionId ?? batch.sessionId;
        let session = cvRecordingManager.getSession(targetSessionId);
        if (!session) {
          session = cvRecordingManager.createSession(appId, targetSessionId);
        }
        session.addBatch(batch);

        return {
          content: [{
            type: 'text',
            text: JSON.stringify({
              status: 'batch_stored',
              batchId: batch.batchId,
              sessionId: session.sessionId,
              snapshotCount: batch.snapshots.length,
              summary: batch.summary,
            }, null, 2),
          }],
        };
      } catch (e) {
        return {
          content: [{
            type: 'text',
            text: JSON.stringify({ error: String(e) }, null, 2),
          }],
          isError: true,
        };
      }
    }
  );

}
