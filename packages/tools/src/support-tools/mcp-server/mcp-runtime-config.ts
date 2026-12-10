/**
 * MCP server runtime: timeouts, optional log file (stderr stays MCP-safe).
 *
 * Env:
 * - HOSANNA_MCP_COMMAND_TIMEOUT_MS — default per-command timeout (default 5000). Was 30000; lower = fail fast when the app/extension stalls.
 * - HOSANNA_MCP_COMMAND_TIMEOUT_HEAVY_MS — GetCollectionView / GetHsViews / GetSGHierarchy / large trees (default 30000).
 * - HOSANNA_MCP_LOG_FILE — append timestamped lines (JSONL-style) for timeouts and optional verbose command trace.
 * - HOSANNA_MCP_DEBUG / HOSANNA_VERBOSE — stderr debug (existing); if HOSANNA_MCP_LOG_FILE is set, same events also append to file.
 */

import * as fs from 'fs';

let logFilePath: string | null = null;

function getLogFilePath(): string | null {
  if (logFilePath !== null) {
    return logFilePath;
  }
  const p = process.env.HOSANNA_MCP_LOG_FILE?.trim();
  logFilePath = p && p.length > 0 ? p : null;
  return logFilePath;
}

export function appendMcpLogFile(record: Record<string, unknown>): void {
  const path = getLogFilePath();
  if (!path) {
    return;
  }
  const line = JSON.stringify({ ts: new Date().toISOString(), ...record }) + '\n';
  try {
    fs.appendFileSync(path, line, 'utf8');
  } catch (e) {
    console.error('[hosanna-mcp] appendMcpLogFile failed:', e instanceof Error ? e.message : e);
  }
}

export function getDefaultCommandTimeoutMs(): number {
  const raw = process.env.HOSANNA_MCP_COMMAND_TIMEOUT_MS;
  if (raw === undefined || raw === '') {
    return 5000;
  }
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 500 ? n : 5000;
}

/** Large hierarchy / full CV payloads — keep higher unless user overrides. */
export function getHeavyCommandTimeoutMs(): number {
  const raw = process.env.HOSANNA_MCP_COMMAND_TIMEOUT_HEAVY_MS;
  if (raw === undefined || raw === '') {
    return 30000;
  }
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 500 ? n : 30000;
}
