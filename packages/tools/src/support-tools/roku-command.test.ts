import { describe, expect, it, vi } from 'vitest';

import type { DriverRegistry } from '../device/driver-registry';
import type { Device } from '../device/types';
import {
  buildRokuCommandUrl,
  DEFAULT_ROKU_COMMAND_APP_ID,
  runRokuCommand,
  type RokuCommandRequest,
} from './roku-command';

describe('buildRokuCommandUrl', () => {
  it('uses dev by default and encodes the Hosanna launch contract', () => {
    expect(buildRokuCommandUrl('192.0.2.215', 'clear Registry')).toBe(
      'http://192.0.2.215:8060/launch/dev?contentId=clear+Registry&mediaType=hosannaCommand'
    );
    expect(DEFAULT_ROKU_COMMAND_APP_ID).toBe('dev');
  });

  it('accepts an explicit installed app ID', () => {
    expect(buildRokuCommandUrl('192.0.2.215', 'clearRegistry', '8518')).toContain('/launch/8518?');
  });

  it('rejects app IDs that could change the ECP path', () => {
    expect(() => buildRokuCommandUrl('192.0.2.215', 'clearRegistry', '../dev')).toThrow('Invalid Roku app ID');
  });
});

describe('runRokuCommand', () => {
  it('sends a POST directly to an explicit IP without device discovery', async () => {
    const request = successfulRequest();
    const registry = registryThatMustNotResolve();

    const result = await runRokuCommand({
      command: 'refreshConfig',
      device: '192.0.2.215',
      registry,
      request,
    });

    expect(result).toEqual(expect.objectContaining({
      appId: 'dev',
      deviceIp: '192.0.2.215',
      dryRun: false,
    }));
    expect(registry.resolveDevice).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith(result.url, expect.objectContaining({ method: 'POST' }));
  });

  it('uses ROKU_IP without device discovery', async () => {
    const request = successfulRequest();
    const registry = registryThatMustNotResolve();

    const result = await runRokuCommand({
      command: 'refreshConfig',
      env: { ROKU_IP: '192.0.2.216' },
      registry,
      request,
    });

    expect(result.deviceIp).toBe('192.0.2.216');
    expect(registry.resolveDevice).not.toHaveBeenCalled();
  });

  it('resolves named devices through the shared device registry', async () => {
    const device = rokuDevice('192.0.2.217', 'Office Roku');
    const registry = registryResolving(device);

    const result = await runRokuCommand({
      command: 'refreshConfig',
      device: 'office',
      registry,
      request: successfulRequest(),
    });

    expect(result.deviceIp).toBe('192.0.2.217');
    expect(registry.resolveDevice).toHaveBeenCalledWith(expect.objectContaining({
      type: 'roku',
      device: 'office',
    }));
  });

  it('requires --yes for destructive commands in non-interactive mode', async () => {
    const request = successfulRequest();

    await expect(runRokuCommand({
      command: 'clearRegistry',
      device: '192.0.2.215',
      nonInteractive: true,
      request,
    })).rejects.toThrow('Re-run with --yes');

    expect(request).not.toHaveBeenCalled();
  });

  it('sends destructive commands when explicitly confirmed', async () => {
    const request = successfulRequest();

    await runRokuCommand({
      command: 'clearRegistry',
      device: '192.0.2.215',
      yes: true,
      request,
    });

    expect(request).toHaveBeenCalledOnce();
  });

  it('supports interactive confirmation and cancellation', async () => {
    const request = successfulRequest();
    const confirm = vi.fn(async () => false);

    await expect(runRokuCommand({
      command: 'clearRegistry',
      device: '192.0.2.215',
      confirm,
      request,
    })).rejects.toThrow('cancelled');

    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('app "dev"'));
    expect(request).not.toHaveBeenCalled();
  });

  it('keeps dry-run side-effect free', async () => {
    const request = successfulRequest();
    const confirm = vi.fn(async () => true);

    const result = await runRokuCommand({
      command: 'clearRegistry',
      device: '192.0.2.215',
      dryRun: true,
      confirm,
      request,
    });

    expect(result.dryRun).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('reports non-successful ECP responses', async () => {
    const request = vi.fn<RokuCommandRequest>(async () => ({ ok: false, status: 404, statusText: 'Not Found' }));

    await expect(runRokuCommand({
      command: 'refreshConfig',
      device: '192.0.2.215',
      request,
    })).rejects.toThrow('Roku ECP returned HTTP 404 Not Found');
  });
});

function successfulRequest(): ReturnType<typeof vi.fn<RokuCommandRequest>> {
  return vi.fn<RokuCommandRequest>(async () => ({ ok: true, status: 200 }));
}

function rokuDevice(ip: string, name: string): Device {
  return {
    type: 'roku',
    id: ip,
    ip,
    name,
    source: 'devices-file',
    online: true,
  };
}

function registryResolving(device: Device): DriverRegistry {
  return {
    getDriver: vi.fn(),
    discover: vi.fn(),
    resolveDevice: vi.fn(async () => device),
  };
}

function registryThatMustNotResolve(): DriverRegistry {
  return registryResolving(rokuDevice('192.0.2.1', 'Unused'));
}
