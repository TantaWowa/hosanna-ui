#!/usr/bin/env node
/**
 * Hosanna UI Debugger MCP Server
 *
 * An MCP server that enables AI agents to control and debug Hosanna UI applications.
 *
 * Features:
 * - Send remote control commands (navigation)
 * - Inspect view hierarchy and state
 * - Get logs and debug information
 * - Modify view properties for testing
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HosannaDebuggerClient } from './client.js';
import {
  acquireMcpSingleInstanceLock,
  McpAlreadyRunningError,
  removeMcpLockFileSync,
} from './instance-lock.js';
import { RokuLogClient } from './roku-log-client.js';
import { RokuDeviceClient } from './roku-device-client.js';
import { registerTools } from './tools.js';
import * as fs from 'fs';
import * as path from 'path';
import { videoCaptureManager } from '../../capture/video-capture.js';

interface DebugFlags {
  mcp?: {
    isEnabled?: boolean;
  };
}

/**
 * Find and read debug-flags file from hosanna-ui project.
 * Searches upward from cwd or uses HOSANNA_PROJECT_PATH env var.
 */
function checkMcpEnabled(): { enabled: boolean; reason: string } {
  // Check env var override first
  if (process.env.HOSANNA_MCP_ENABLED === 'false') {
    return { enabled: false, reason: 'HOSANNA_MCP_ENABLED=false' };
  }
  if (process.env.HOSANNA_MCP_ENABLED === 'true') {
    return { enabled: true, reason: 'HOSANNA_MCP_ENABLED=true' };
  }

  // Find project path (resolve relative paths against cwd)
  let projectPath = process.env.HOSANNA_PROJECT_PATH;
  if (projectPath) {
    projectPath = path.resolve(process.cwd(), projectPath);
  } else {
    projectPath = findHosannaProject() ?? undefined;
  }

  if (!projectPath) {
    // No project found, default to enabled (graceful degradation)
    return { enabled: true, reason: 'No hosanna-ui project found, defaulting to enabled' };
  }

  // Read debug-flags file
  const debugFlagsPath = path.join(projectPath, 'assets', 'meta', 'debug-flags.dev.json');
  if (!fs.existsSync(debugFlagsPath)) {
    return { enabled: true, reason: `No debug-flags.dev.json found at ${debugFlagsPath}, defaulting to enabled` };
  }

  try {
    const content = fs.readFileSync(debugFlagsPath, 'utf-8');
    const flags: DebugFlags = JSON.parse(content);

    if (flags.mcp?.isEnabled === false) {
      return { enabled: false, reason: `mcp.isEnabled=false in ${debugFlagsPath}` };
    }

    return { enabled: true, reason: `mcp.isEnabled=true in ${debugFlagsPath}` };
  } catch (err) {
    return { enabled: true, reason: `Error reading debug-flags: ${err}, defaulting to enabled` };
  }
}

/**
 * Walk up from cwd to find hosanna-ui project root (contains package.json with "hosanna-ui" name).
 */
function findHosannaProject(): string | null {
  let dir = process.cwd();
  const root = path.parse(dir).root;

  while (dir !== root) {
    const pkgPath = path.join(dir, 'package.json');
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
        // Check if this is a hosanna-ui project (by name or by having debug-flags)
        if (pkg.name === 'hosanna-ui' || fs.existsSync(path.join(dir, 'assets', 'meta', 'debug-flags.dev.json'))) {
          return dir;
        }
      } catch {
        // Continue searching
      }
    }
    dir = path.dirname(dir);
  }

  return null;
}

export { getMcpLockFilePath, McpAlreadyRunningError, stopMcpByLock } from './instance-lock.js';
export type { StopMcpByLockResult, StopMcpByLockOptions } from './instance-lock.js';

export interface McpServerOptions {
  managementPort?: number;
  managementHost?: string;
  /** Debugger extension WebSocket port (default 59153, env HOSANNA_EXTENSION_PORT). Must match hst debugger:start. */
  extensionPort?: number;
  /**
   * Skip single-instance lock (default: true).
   * Multiple MCP servers can safely connect to the same debug proxy.
   * Set to false only if you need to enforce single-instance behavior.
   */
  skipSingleInstanceLock?: boolean;
  /**
   * Preserve CLI-style process exits. Defaults to true for backwards compatibility.
   * Programmatic callers should pass false so disabled/lock/shutdown paths return or throw.
   */
  exitOnCompletion?: boolean;
}

export type McpStartResult = {
  started: boolean;
  reason?: string;
};

/**
 * If `HOSANNA_ROKU_DEVICE_IP` or `ROKU_DEVICE_IP` is set, configures Roku ECP/screenshots at MCP
 * startup (same as the `configure_roku_device` tool). Optional: `HOSANNA_ROKU_DEV_PASSWORD` or
 * `ROKU_DEV_PASSWORD` for screenshot support.
 */
function applyRokuDeviceEnvConfig(deviceClient: RokuDeviceClient): void {
  const ip = (process.env.HOSANNA_ROKU_DEVICE_IP || process.env.ROKU_DEVICE_IP || '').trim();
  if (!ip) {
    return;
  }
  const password = (
    process.env.HOSANNA_ROKU_DEV_PASSWORD ||
    process.env.ROKU_DEV_PASSWORD ||
    ''
  ).trim();
  deviceClient.configure(ip, password || undefined);
  console.error(
    `[hosanna-mcp] Roku device auto-configured from env: ${ip}${password ? ' (developer password set)' : ''}`
  );
}

/**
 * Start the MCP server.
 * Can be called programmatically or run as a standalone script.
 */
export async function startMcpServer(options: McpServerOptions = {}): Promise<McpStartResult> {
  const exitOnCompletion = options.exitOnCompletion !== false;
  // Check if MCP is enabled via debug-flags or env var
  const mcpCheck = checkMcpEnabled();
  if (!mcpCheck.enabled) {
    console.error(`Hosanna MCP disabled: ${mcpCheck.reason}`);
    console.error('To enable: set mcp.isEnabled=true in debug-flags.dev.json or HOSANNA_MCP_ENABLED=true');
    if (exitOnCompletion) {
      process.exit(0);
    }
    return { started: false, reason: mcpCheck.reason };
  }

  const managementPort = options.managementPort ?? parseInt(process.env.HOSANNA_MANAGEMENT_PORT ?? '59150', 10);
  const managementHost = options.managementHost ?? process.env.HOSANNA_MANAGEMENT_HOST ?? 'localhost';
  const extensionPort =
    options.extensionPort ?? parseInt(process.env.HOSANNA_EXTENSION_PORT ?? '59153', 10);

  let releaseLock: (() => Promise<void>) | undefined;
  let lockPath: string | undefined;

  // Default to skipping lock - multiple MCP servers can safely share the debug proxy
  const skipLock = options.skipSingleInstanceLock ?? true;

  if (!skipLock) {
    try {
      const lock = await acquireMcpSingleInstanceLock({ managementPort });
      releaseLock = lock.release;
      lockPath = lock.lockPath;
    } catch (e) {
      if (e instanceof McpAlreadyRunningError) {
        console.error(`hosanna-mcp: ${e.message}`);
        if (exitOnCompletion) {
          process.exit(1);
        }
      }
      throw e;
    }
  }

  const shutdown = async (exitCode: number): Promise<void> => {
    if (releaseLock) {
      await releaseLock();
      releaseLock = undefined;
    }
    if (exitOnCompletion) {
      process.exit(exitCode);
    }
  };

  if (lockPath) {
    process.on('exit', () => {
      if (lockPath) {
        removeMcpLockFileSync(lockPath);
      }
    });
  }

  // Create MCP server
  const server = new McpServer({
    name: 'hosanna-debugger',
    version: '1.0.0',
  });

  // Create Hosanna debugger client
  const client = new HosannaDebuggerClient(managementPort, managementHost, extensionPort);

  // Create Roku log client for telnet console capture
  const logClient = new RokuLogClient();

  // Create Roku device client for ECP and screenshots
  const deviceClient = new RokuDeviceClient();
  applyRokuDeviceEnvConfig(deviceClient);

  // Resolve hosanna-ui project path for build/deploy tools
  const projectPath = process.env.HOSANNA_PROJECT_PATH
    ? path.resolve(process.cwd(), process.env.HOSANNA_PROJECT_PATH)
    : findHosannaProject() ?? undefined;

  // Register all tools
  registerTools(server, client, logClient, deviceClient, projectPath);

  // Handle graceful shutdown
  process.on('SIGINT', () => {
    void (async () => {
      await videoCaptureManager.stopAll('shutdown');
      client.close();
      logClient.close();
      await shutdown(0);
    })();
  });

  process.on('SIGTERM', () => {
    void (async () => {
      await videoCaptureManager.stopAll('shutdown');
      client.close();
      logClient.close();
      await shutdown(0);
    })();
  });

  // Start server with stdio transport
  const transport = new StdioServerTransport();
  try {
    await server.connect(transport);
  } catch (err) {
    if (releaseLock) {
      await releaseLock();
    }
    throw err;
  }

  // Log startup (to stderr so it doesn't interfere with MCP protocol on stdout)
  const cmdT = process.env.HOSANNA_MCP_COMMAND_TIMEOUT_MS ?? '(default 5000)';
  const heavyT = process.env.HOSANNA_MCP_COMMAND_TIMEOUT_HEAVY_MS ?? '(default 30000)';
  const logFile = process.env.HOSANNA_MCP_LOG_FILE?.trim();
  console.error(
    `Hosanna Debugger MCP Server started (management: ${managementHost}:${managementPort}, extension ws: ${managementHost}:${extensionPort})`
  );
  console.error(
    `[hosanna-mcp] HOSANNA_MCP_COMMAND_TIMEOUT_MS=${cmdT} HOSANNA_MCP_COMMAND_TIMEOUT_HEAVY_MS=${heavyT}` +
      (logFile ? ` HOSANNA_MCP_LOG_FILE=${logFile}` : '')
  );
  if (process.env.HOSANNA_MCP_DEBUG === '1' || process.env.HOSANNA_VERBOSE === '1') {
    console.error('[hosanna-mcp] Verbose: stderr debug enabled (HOSANNA_MCP_DEBUG / HOSANNA_VERBOSE)');
  }

  return { started: true };
}

// Run as standalone script if this file is executed directly
// Check if we're the main module (works in both ESM and CJS contexts)
const isMain = typeof require !== 'undefined' && require.main === module;

if (isMain) {
  startMcpServer().catch((error) => {
    console.error('Failed to start MCP server:', error);
    process.exit(1);
  });
}
