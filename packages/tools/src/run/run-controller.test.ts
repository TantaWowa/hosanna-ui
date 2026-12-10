import { describe, expect, it, vi } from 'vitest';

describe('run controller', () => {
  it('requires a platform for launch commands', async () => {
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      startDev: vi.fn(),
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => false),
    })).rejects.toThrow(/--platform is required/);
  });

  it('starts a web run and records a session', async () => {
    const startDev = vi.fn(async () => {});
    const recordSession = vi.fn();
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'browser',
      appName: 'demo',
      vitePort: 5170,
      startDev,
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => false),
      recordSession,
    })).resolves.toMatchObject({
      platform: 'browser',
      target: 'web',
      status: 'started',
      url: 'http://localhost:5170/?device=rokufhd',
    });

    expect(startDev).toHaveBeenCalledWith(expect.objectContaining({
      vitePort: 5170,
      appName: 'demo',
      defaultClientType: 'web',
    }));
    expect(recordSession).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      appName: 'demo',
      platform: 'browser',
      target: 'web',
      pid: process.pid,
    }));
  });

  it('delegates Roku device runs to the existing device layer', async () => {
    const runDevice = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target: 'device',
      device: 'living room',
      noBuild: true,
      noLogs: true,
      deployTimeoutMs: 120_000,
      startDev: vi.fn(),
      runDevice,
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      resolveDevice: vi.fn(async () => ({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        online: true,
      })),
    })).resolves.toMatchObject({
      platform: 'roku',
      target: 'device',
      status: 'started',
    });

    expect(runDevice).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      type: 'roku',
      device: 'living room',
      noBuild: true,
      noLogs: true,
    }));
  });

  it.each(['emulator', 'web', 'browser', 'emulated'] as const)('normalizes Roku %s targets to the web emulator', async (target) => {
    const startDev = vi.fn(async () => {});
    const recordSession = vi.fn();
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target,
      appName: 'demo',
      vitePort: 5170,
      startDev,
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => false),
      recordSession,
    })).resolves.toMatchObject({
      platform: 'roku',
      target: 'web',
      status: 'started',
      url: 'http://localhost:5170/?device=rokufhd',
    });

    expect(startDev).toHaveBeenCalledWith(expect.objectContaining({
      vitePort: 5170,
      appName: 'demo',
      defaultClientType: 'web',
    }));
    expect(recordSession).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      appName: 'demo',
      platform: 'roku',
      target: 'web',
      pid: process.pid,
    }));
  });

  it.each(['sim', 'simulator', 'simulated'] as const)('runs Roku %s aliases in the browser emulator', async (target) => {
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target,
      appName: 'demo',
      vitePort: 5170,
      startDev: vi.fn(),
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => false),
      recordSession: vi.fn(),
    })).resolves.toMatchObject({ platform: 'roku', target: 'web', url: 'http://localhost:5170/?device=rokufhd' });
  });

  it('fails non-interactively when a Roku device session already exists without --replace', async () => {
    const runDevice = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target: 'device',
      device: '192.0.2.50',
      appName: 'demo',
      nonInteractive: true,
      noBuild: true,
      noLogs: true,
      startDev: vi.fn(),
      runDevice,
      checkPortInUse: vi.fn(async () => false),
      resolveDevice: vi.fn(async () => ({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        online: true,
      })),
      findSession: () => ({
        id: 'demo-roku-device',
        cwd: '/project',
        appName: 'demo',
        platform: 'roku',
        target: 'device',
        pid: 999999,
        deviceId: '192.0.2.50',
        deviceName: 'Living Room',
        liveness: 'device',
        ports: {},
        startedAt: new Date().toISOString(),
      } as any),
    })).rejects.toThrow(/already has a recorded run session/);

    expect(runDevice).not.toHaveBeenCalled();
  });

  it('records Roku device sessions using the resolved device identity', async () => {
    const runDevice = vi.fn(async () => {});
    const recordSession = vi.fn();
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target: 'device',
      device: 'living room',
      appName: 'demo',
      noBuild: true,
      noLogs: true,
      deployTimeoutMs: 120_000,
      startDev: vi.fn(),
      runDevice,
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      recordSession,
      resolveDevice: vi.fn(async () => ({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        online: true,
      })),
    } as any)).resolves.toMatchObject({
      platform: 'roku',
      target: 'device',
      status: 'started',
    });

    expect(runDevice).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      type: 'roku',
      device: 'living room',
      resolvedDevice: expect.objectContaining({
        id: '192.0.2.50',
        name: 'Living Room',
      }),
      deployTimeoutMs: 120_000,
    }));
    expect(recordSession).toHaveBeenCalledWith(expect.objectContaining({
      cwd: '/project',
      appName: 'demo',
      platform: 'roku',
      target: 'device',
      deviceId: '192.0.2.50',
      deviceName: 'Living Room',
      liveness: 'device',
    }));
  });

  it('fails non-interactively when Roku telnet resources are in use without --replace', async () => {
    const runDevice = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target: 'device',
      device: '192.0.2.50',
      appName: 'demo',
      nonInteractive: true,
      noBuild: true,
      noLogs: false,
      startDev: vi.fn(),
      runDevice,
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      resolveDevice: vi.fn(async () => ({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        online: true,
      })),
      findDeviceResourceOwners: vi.fn(() => [1234]),
    } as any)).rejects.toThrow(/telnet.*in use/i);

    expect(runDevice).not.toHaveBeenCalled();
  });

  it('restarts Roku telnet resources and redeploys when --replace is explicit', async () => {
    const runDevice = vi.fn(async () => {});
    const killDeviceResourceOwners = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      target: 'device',
      device: '192.0.2.50',
      appName: 'demo',
      replace: true,
      noBuild: true,
      noLogs: false,
      startDev: vi.fn(),
      runDevice,
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      resolveDevice: vi.fn(async () => ({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        online: true,
      })),
      findDeviceResourceOwners: vi.fn(() => [1234]),
      killDeviceResourceOwners,
    } as any)).resolves.toMatchObject({
      platform: 'roku',
      target: 'device',
      status: 'started',
    });

    expect(killDeviceResourceOwners).toHaveBeenCalledWith([1234]);
    expect(runDevice).toHaveBeenCalled();
  });

  it('uses .hosanna-tools run defaults when CLI flags are omitted', async () => {
    const runDevice = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'roku',
      startDev: vi.fn(),
      runDevice,
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      resolveDevice: vi.fn(async () => ({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        online: true,
      })),
      loadConfig: () => ({
        schemaVersion: 1,
        defaults: {
          appName: 'project-app',
          platforms: {
            roku: { target: 'device', device: 'living room' },
          },
        },
      }),
    })).resolves.toMatchObject({
      platform: 'roku',
      target: 'device',
      appName: 'project-app',
    });

    expect(runDevice).toHaveBeenCalledWith(expect.objectContaining({
      device: 'living room',
    }));
  });

  it('reuses a live matching web session before starting services', async () => {
    const startDev = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'web',
      appName: 'demo',
      startDev,
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => true),
      findSession: () => ({
        id: 'demo-web-web',
        cwd: '/project',
        appName: 'demo',
        platform: 'web',
        target: 'web',
        pid: process.pid,
        ports: { vite: 5173 },
        url: 'http://localhost:5173/?device=rokufhd',
        startedAt: new Date().toISOString(),
      }),
    })).resolves.toMatchObject({
      status: 'reused',
      url: 'http://localhost:5173/?device=rokufhd',
    });
    expect(startDev).not.toHaveBeenCalled();
  });

  it('restarts a matching web session when --replace is explicit', async () => {
    const startDev = vi.fn(async () => {});
    const killPortOwners = vi.fn(async () => {});
    const terminateSessionProcess = vi.fn(async () => {});
    const waitForPortRelease = vi.fn(async () => {});
    const checkPortInUse = vi.fn(async () => true);
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'web',
      appName: 'demo',
      replace: true,
      startDev,
      runDevice: vi.fn(),
      checkPortInUse,
      findSession: () => ({
        id: 'demo-web-web',
        cwd: '/project',
        appName: 'demo',
        platform: 'web',
        target: 'web',
        pid: 999999,
        ports: { vite: 5173 },
        url: 'http://localhost:5173/?device=rokufhd',
        startedAt: new Date().toISOString(),
      }),
      findPortOwners: vi.fn(() => [1234]),
      killPortOwners,
      terminateSessionProcess,
      waitForPortRelease,
      recordSession: vi.fn(),
    })).resolves.toMatchObject({
      status: 'started',
      url: 'http://localhost:5173/?device=rokufhd',
    });

    expect(killPortOwners).toHaveBeenCalledWith([1234]);
    expect(terminateSessionProcess).toHaveBeenCalledWith(999999);
    expect(waitForPortRelease).toHaveBeenCalledWith(5173);
    expect(checkPortInUse).toHaveBeenCalledWith(5173);
    expect(startDev).toHaveBeenCalled();
  });

  it('fails non-interactively when the dev server port is occupied by an unknown process', async () => {
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'web',
      appName: 'demo',
      nonInteractive: true,
      startDev: vi.fn(),
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => true),
      findSession: () => undefined,
    })).rejects.toThrow(/Port 5173 is already in use/);
  });

  it('replaces unknown dev server port owners only when --replace is explicit', async () => {
    const startDev = vi.fn(async () => {});
    const killPortOwners = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'web',
      appName: 'demo',
      replace: true,
      startDev,
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => true),
      findSession: () => undefined,
      findPortOwners: vi.fn(() => [1234]),
      killPortOwners,
      waitForPortRelease: vi.fn(async () => {}),
    })).resolves.toMatchObject({
      status: 'started',
      url: 'http://localhost:5173/?device=rokufhd',
    });

    expect(killPortOwners).toHaveBeenCalledWith([1234]);
    expect(startDev).toHaveBeenCalled();
  });

  it('replaces the recorded web session when switching app names on the same port', async () => {
    const startDev = vi.fn(async () => {});
    const killPortOwners = vi.fn(async () => {});
    const terminateSessionProcess = vi.fn(async () => {});
    const waitForPortRelease = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'web',
      appName: 'client3-kids',
      vitePort: 5174,
      replace: true,
      startDev,
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      findWebSessionByPort: () => ({
        id: 'client3-web-web',
        cwd: '/project',
        appName: 'client3',
        platform: 'web',
        target: 'web',
        pid: 4321,
        ports: { vite: 5174, management: 59150 },
        url: 'http://localhost:5174/?device=rokufhd',
        startedAt: new Date().toISOString(),
      }),
      findPortOwners: vi.fn(() => [1234]),
      killPortOwners,
      terminateSessionProcess,
      waitForPortRelease,
      recordSession: vi.fn(),
    })).resolves.toMatchObject({
      status: 'started',
      appName: 'client3-kids',
      url: 'http://localhost:5174/?device=rokufhd',
    });

    expect(killPortOwners).toHaveBeenCalledWith([1234]);
    expect(terminateSessionProcess).toHaveBeenCalledWith(4321);
    expect(waitForPortRelease).toHaveBeenCalledWith(5174);
    expect(startDev).toHaveBeenCalled();
    expect(terminateSessionProcess.mock.invocationCallOrder[0]).toBeLessThan(startDev.mock.invocationCallOrder[0]);
    expect(waitForPortRelease.mock.invocationCallOrder[0]).toBeLessThan(startDev.mock.invocationCallOrder[0]);
  });

  it('does not terminate a recorded web session from another working directory', async () => {
    const killPortOwners = vi.fn(async () => {});
    const terminateSessionProcess = vi.fn(async () => {});
    const { runHosanna } = await import('./run-controller');

    await expect(runHosanna({
      cwd: '/project',
      platform: 'web',
      appName: 'client3-kids',
      vitePort: 5174,
      replace: true,
      startDev: vi.fn(async () => {}),
      runDevice: vi.fn(),
      checkPortInUse: vi.fn(async () => false),
      findSession: () => undefined,
      findWebSessionByPort: () => ({
        id: 'other-web-web',
        cwd: '/other-project',
        appName: 'other',
        platform: 'web',
        target: 'web',
        pid: 4321,
        ports: { vite: 5174 },
        url: 'http://localhost:5174/?device=rokufhd',
        startedAt: new Date().toISOString(),
      }),
      findPortOwners: vi.fn(() => [1234]),
      killPortOwners,
      terminateSessionProcess,
      waitForPortRelease: vi.fn(async () => {}),
      recordSession: vi.fn(),
    })).resolves.toMatchObject({
      status: 'started',
      appName: 'client3-kids',
    });

    expect(killPortOwners).toHaveBeenCalledWith([1234]);
    expect(terminateSessionProcess).not.toHaveBeenCalled();
  });
});
