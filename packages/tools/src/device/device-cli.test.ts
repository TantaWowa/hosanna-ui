import { beforeEach, describe, it, expect, vi } from 'vitest';
import type { DriverRegistry } from './driver-registry';
import type { Device, DeviceDriver } from './types';

vi.mock('../support-tools/run-roku.js', () => ({
  runRoku: vi.fn(async () => {}),
}));

describe('device-cli formatting', () => {
  const devices: Device[] = [
    {
      type: 'roku',
      id: '192.0.2.50',
      ip: '192.0.2.50',
      name: 'Living Room',
      source: 'discovered',
      online: true,
      isPreferred: true,
      isDefault: true,
      password: 'secret',
    },
    {
      type: 'roku',
      id: '192.0.2.51',
      ip: '192.0.2.51',
      name: 'Bedroom',
      source: 'devices-file',
      online: false,
      isPreferred: true,
    },
  ];

  it('formats grouped text with preferred/default/status markers and without passwords', async () => {
    const { formatDeviceListText } = await import('./device-cli');

    const text = formatDeviceListText(new Map([['roku', devices]]));

    expect(text).toContain('roku');
    expect(text).toContain('★✓ 192.0.2.50');
    expect(text).toContain('Living Room');
    expect(text).toContain('offline');
    expect(text).not.toContain('secret');
  });

  it('formats json without password fields', async () => {
    const { formatDeviceListJson } = await import('./device-cli');

    const json = formatDeviceListJson(new Map([['roku', devices]]));

    expect(JSON.stringify(json)).not.toContain('secret');
    expect(json).toEqual({
      roku: [
        expect.objectContaining({ id: '192.0.2.50', name: 'Living Room', isDefault: true, isPreferred: true }),
        expect.objectContaining({ id: '192.0.2.51', name: 'Bedroom', online: false }),
      ],
    });
  });
});

describe('runDeviceRunCommand', () => {
  const rokuDevice: Device = {
    type: 'roku',
    id: '192.0.2.50',
    ip: '192.0.2.50',
    name: 'Living Room',
    source: 'devices-file',
    online: true,
    password: 'file-pass',
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not pass a default sourceRoot when Roku appPackage is set', async () => {
    const registry = createRegistry(rokuDevice);
    const { runDeviceRunCommand } = await import('./device-cli');
    const { runRoku } = await import('../support-tools/run-roku.js');

    await runDeviceRunCommand({
      cwd: '/project',
      type: 'roku',
      noBuild: true,
      noLogs: true,
      appPackage: 'dist/channel.zip',
      registry,
    });

    expect(runRoku).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runRoku).mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      cwd: '/project',
      appPackage: 'dist/channel.zip',
      sourceRoot: undefined,
    }));
  });

  it('passes the default Roku sourceRoot when appPackage is not set', async () => {
    const registry = createRegistry(rokuDevice);
    const { runDeviceRunCommand } = await import('./device-cli');
    const { runRoku } = await import('../support-tools/run-roku.js');

    await runDeviceRunCommand({
      cwd: '/project',
      type: 'roku',
      noBuild: true,
      noLogs: true,
      registry,
    });

    expect(runRoku).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runRoku).mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      cwd: '/project',
      appPackage: undefined,
      sourceRoot: 'platforms/roku/src',
    }));
  });

  it('passes Roku deploy timeout to runRoku', async () => {
    const registry = createRegistry(rokuDevice);
    const { runDeviceRunCommand } = await import('./device-cli');
    const { runRoku } = await import('../support-tools/run-roku.js');

    await runDeviceRunCommand({
      cwd: '/project',
      type: 'roku',
      noBuild: true,
      noLogs: true,
      deployTimeoutMs: 120_000,
      logConnectTimeoutMs: 10_000,
      registry,
    });

    expect(runRoku).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runRoku).mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      deployTimeoutMs: 120_000,
      logConnectTimeoutMs: 10_000,
    }));
  });
});

function createRegistry(device: Device): DriverRegistry {
  const driver: DeviceDriver = {
    types: ['roku'],
    discover: vi.fn(async () => [device]),
    deploy: vi.fn(async () => {}),
    launch: vi.fn(async () => {}),
    streamLogs: vi.fn(() => ({ stop: vi.fn() })),
  };

  return {
    getDriver: vi.fn(() => driver),
    discover: vi.fn(async () => [device]),
    resolveDevice: vi.fn(async () => device),
  };
}
