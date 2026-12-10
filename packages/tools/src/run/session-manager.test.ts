import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('run session manager', () => {
  let sessionDir: string;

  beforeEach(() => {
    sessionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-run-sessions-'));
  });

  afterEach(() => {
    fs.rmSync(sessionDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it('records and finds a live matching app session', async () => {
    const { recordRunSession, findMatchingRunSession } = await import('./session-manager');

    const session = recordRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'web',
      target: 'web',
      pid: process.pid,
      ports: { vite: 5173 },
      url: 'http://localhost:5173',
    });

    expect(session.id).toContain('demo');
    expect(findMatchingRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'web',
      target: 'web',
    })).toMatchObject({
      id: session.id,
      url: 'http://localhost:5173',
    });
  });

  it('removes stale sessions while searching', async () => {
    const { recordRunSession, findMatchingRunSession } = await import('./session-manager');
    const killSpy = vi.spyOn(process, 'kill').mockImplementation(((pid: number, signal?: string | number) => {
      if (pid === 999999 && signal === 0) {
        throw new Error('not running');
      }
      return true;
    }) as typeof process.kill);

    recordRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'web',
      target: 'web',
      pid: 999999,
      ports: { vite: 5173 },
      url: 'http://localhost:5173',
    });

    expect(findMatchingRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'web',
      target: 'web',
    })).toBeUndefined();
    expect(fs.readdirSync(sessionDir)).toEqual([]);
    expect(killSpy).toHaveBeenCalledWith(999999, 0);
  });

  it('matches device sessions by device id without requiring a live CLI process', async () => {
    const { recordRunSession, findMatchingRunSession } = await import('./session-manager');

    const session = recordRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'roku',
      target: 'device',
      deviceId: '192.0.2.50',
      deviceName: 'Living Room',
      liveness: 'device',
      pid: 999999,
    } as any);

    expect(session).toMatchObject({
      deviceId: '192.0.2.50',
      deviceName: 'Living Room',
      liveness: 'device',
    });
    expect(findMatchingRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'roku',
      target: 'device',
      deviceId: '192.0.2.50',
    } as any)).toMatchObject({
      id: session.id,
      deviceId: '192.0.2.50',
    });
    expect(findMatchingRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'demo',
      platform: 'roku',
      target: 'device',
      deviceId: '192.0.2.51',
    } as any)).toBeUndefined();
  });

  it('finds a live web session by Vite port across app names', async () => {
    const { findWebRunSessionByPort, recordRunSession } = await import('./session-manager');

    recordRunSession({
      sessionDir,
      cwd: '/project',
      appName: 'client3',
      platform: 'web',
      target: 'web',
      pid: process.pid,
      ports: { vite: 5174 },
      url: 'http://localhost:5174',
    });

    expect(findWebRunSessionByPort({
      sessionDir,
      cwd: '/project',
      vitePort: 5174,
    })).toMatchObject({
      appName: 'client3',
      pid: process.pid,
    });
    expect(findWebRunSessionByPort({
      sessionDir,
      cwd: '/other-project',
      vitePort: 5174,
    })).toBeUndefined();
  });
});
