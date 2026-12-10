/* eslint-disable @typescript-eslint/no-explicit-any */
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import {
  acquireMcpSingleInstanceLock,
  McpAlreadyRunningError,
  stopMcpByLock,
} from './instance-lock.js';

describe('instance-lock', () => {
  it('allows sequential acquire after release', async () => {
    const lockDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-mcp-lock-'));
    const a = await acquireMcpSingleInstanceLock({ managementPort: 59999, lockDir });
    await a.release();
    const b = await acquireMcpSingleInstanceLock({ managementPort: 59999, lockDir });
    await b.release();
  });

  it('throws McpAlreadyRunningError when same port lock held by live PID', async () => {
    const lockDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-mcp-lock-'));
    const first = await acquireMcpSingleInstanceLock({ managementPort: 59998, lockDir });

    try {
      await expect(acquireMcpSingleInstanceLock({ managementPort: 59998, lockDir })).rejects.toThrow(
        McpAlreadyRunningError
      );
    } finally {
      await first.release();
    }
  });

  it('stopMcpByLock returns no_lock when file missing', async () => {
    const lockDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-mcp-lock-'));
    const r = await stopMcpByLock({ managementPort: 59997, lockDir });
    expect(r).toEqual({ status: 'no_lock' });
  });

  it('stopMcpByLock removes stale lock for dead PID', async () => {
    const lockDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hosanna-mcp-lock-'));
    const lockPath = path.join(lockDir, 'mcp-server-59996.lock');
    await fs.writeFile(lockPath, JSON.stringify({ pid: 999999999, startedAt: 0 }) + '\n', 'utf8');
    const r = await stopMcpByLock({ managementPort: 59996, lockDir });
    expect(r.status).toBe('stale_lock_removed');
    expect(r).toMatchObject({ reason: 'dead_pid' });
    await expect(fs.access(lockPath)).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
