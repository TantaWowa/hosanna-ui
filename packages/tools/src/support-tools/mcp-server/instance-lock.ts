/**
 * Prevents multiple Hosanna MCP server processes for the same management port.
 * The MCP server uses stdio only, so there is no TCP bind to detect duplicates.
 */

import { unlinkSync } from 'fs';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';

export class McpAlreadyRunningError extends Error {
  readonly code = 'MCP_ALREADY_RUNNING' as const;

  constructor(
    readonly lockPath: string,
    readonly existingPid: number
  ) {
    super(
      `Another Hosanna MCP server is already running (PID ${existingPid}). ` +
        `Stop it first, or remove the lock file if it exited uncleanly: ${lockPath}`
    );
    this.name = 'McpAlreadyRunningError';
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export interface McpLockPathOptions {
  managementPort: number;
  /** Override for tests (default: ~/.hosanna-tools) */
  lockDir?: string;
}

export function getMcpLockFilePath(options: McpLockPathOptions): string {
  const dir = options.lockDir ?? path.join(os.homedir(), '.hosanna-tools');
  return path.join(dir, `mcp-server-${options.managementPort}.lock`);
}

export type AcquireMcpLockOptions = McpLockPathOptions;

/**
 * Creates an exclusive lock file. If another live process holds the lock, throws McpAlreadyRunningError.
 */
export interface McpInstanceLock {
  lockPath: string;
  release: () => Promise<void>;
}

export async function acquireMcpSingleInstanceLock(options: AcquireMcpLockOptions): Promise<McpInstanceLock> {
  const lockPath = getMcpLockFilePath(options);

  await fs.mkdir(path.dirname(lockPath), { recursive: true });

  const payload = JSON.stringify({ pid: process.pid, startedAt: Date.now() }) + '\n';

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await fs.writeFile(lockPath, payload, { flag: 'wx' });
      return {
        lockPath,
        release: async () => {
          try {
            await fs.unlink(lockPath);
          } catch {
            // ignore
          }
        },
      };
    } catch (e: unknown) {
      const err = e as NodeJS.ErrnoException;
      if (err.code !== 'EEXIST') {
        throw e;
      }

      let existingPid: number | undefined;
      try {
        const raw = await fs.readFile(lockPath, 'utf8');
        const data = JSON.parse(raw) as { pid?: number };
        if (typeof data.pid === 'number') {
          existingPid = data.pid;
        }
      } catch {
        // corrupt or empty — treat as stale
      }

      if (existingPid !== undefined && isProcessAlive(existingPid)) {
        throw new McpAlreadyRunningError(lockPath, existingPid);
      }

      try {
        await fs.unlink(lockPath);
      } catch {
        // another process may have recreated; retry
      }
    }
  }

  throw new Error(`Could not acquire MCP lock after retries: ${lockPath}`);
}

export type StopMcpByLockResult =
  | { status: 'no_lock' }
  | { status: 'stale_lock_removed'; reason: 'missing_pid' | 'dead_pid' | 'invalid_json' }
  | { status: 'stopped'; pid: number };

export interface StopMcpByLockOptions extends McpLockPathOptions {
  /** If true, send SIGKILL immediately (default: SIGTERM, then SIGKILL if still alive). */
  force?: boolean;
  /** Ms to wait after SIGTERM before SIGKILL (default 3000). */
  termWaitMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Stops the Hosanna MCP server process recorded in the lock file (same file as `acquireMcpSingleInstanceLock`).
 */
export async function stopMcpByLock(options: StopMcpByLockOptions): Promise<StopMcpByLockResult> {
  const lockPath = getMcpLockFilePath(options);
  const termWaitMs = options.termWaitMs ?? 3000;
  const force = Boolean(options.force);

  let raw: string;
  try {
    raw = await fs.readFile(lockPath, 'utf8');
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') {
      return { status: 'no_lock' };
    }
    throw e;
  }

  let pid: number | undefined;
  try {
    const data = JSON.parse(raw) as { pid?: number };
    if (typeof data.pid === 'number' && Number.isInteger(data.pid) && data.pid > 0) {
      pid = data.pid;
    }
  } catch {
    await fs.unlink(lockPath).catch(() => {});
    return { status: 'stale_lock_removed', reason: 'invalid_json' };
  }

  if (pid === undefined) {
    await fs.unlink(lockPath).catch(() => {});
    return { status: 'stale_lock_removed', reason: 'missing_pid' };
  }

  if (!isProcessAlive(pid)) {
    await fs.unlink(lockPath).catch(() => {});
    return { status: 'stale_lock_removed', reason: 'dead_pid' };
  }

  const tryKill = (signal: NodeJS.Signals): void => {
    try {
      process.kill(pid!, signal);
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      if (err.code !== 'ESRCH') {
        throw e;
      }
    }
  };

  const waitUntilDead = async (timeoutMs: number): Promise<void> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (!isProcessAlive(pid!)) {
        return;
      }
      await sleep(100);
    }
  };

  if (force) {
    tryKill('SIGKILL');
    await waitUntilDead(2000);
  } else {
    tryKill('SIGTERM');
    await waitUntilDead(termWaitMs);
    if (isProcessAlive(pid)) {
      tryKill('SIGKILL');
      await waitUntilDead(2000);
    }
  }

  if (isProcessAlive(pid)) {
    throw new Error(
      `Could not stop Hosanna MCP (PID ${pid}). Try hst mcp:stop --force, or kill the process manually.`
    );
  }

  await fs.unlink(lockPath).catch(() => {});

  return { status: 'stopped', pid };
}

/** Synchronous unlink for process 'exit' handler (async cleanup is unreliable there). */
export function removeMcpLockFileSync(lockPath: string): void {
  try {
    unlinkSync(lockPath);
  } catch {
    // ignore
  }
}
