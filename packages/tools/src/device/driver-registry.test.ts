import { describe, it, expect } from 'vitest';
import type { Device, DeviceDriver } from './types';

describe('driver-registry', () => {
  function driver(devices: Device[]): DeviceDriver {
    return {
      types: ['roku'],
      discover: async () => devices,
      deploy: async () => {},
      launch: async () => {},
      streamLogs: () => ({ stop: () => {} }),
    };
  }

  it('resolves an explicit selector by id, ip, or case-insensitive name substring before defaults', async () => {
    const { createDriverRegistry } = await import('./driver-registry');
    const registry = createDriverRegistry([driver([
      { type: 'roku', id: '192.0.2.50', ip: '192.0.2.50', name: 'Living Room Roku', source: 'discovered', online: true, isDefault: true },
      { type: 'roku', id: '192.0.2.51', ip: '192.0.2.51', name: 'Bedroom Roku', source: 'discovered', online: true },
    ])]);

    await expect(registry.resolveDevice({ type: 'roku', device: 'bedroom', cwd: process.cwd(), env: {} }))
      .resolves.toMatchObject({ id: '192.0.2.51' });
  });

  it('resolves platform environment variables before default file devices', async () => {
    const { createDriverRegistry } = await import('./driver-registry');
    const registry = createDriverRegistry([driver([
      { type: 'roku', id: '192.0.2.50', ip: '192.0.2.50', name: 'Default Roku', source: 'discovered', online: true, isDefault: true },
      { type: 'roku', id: '192.0.2.52', ip: '192.0.2.52', name: 'Env Roku', source: 'discovered', online: true },
    ])]);

    await expect(registry.resolveDevice({ type: 'roku', cwd: process.cwd(), env: { ROKU_IP: '192.0.2.52' } }))
      .resolves.toMatchObject({ id: '192.0.2.52' });
  });

  it('accepts an explicit Roku IP without SSDP discovery while rejecting unknown names', async () => {
    const { createDriverRegistry } = await import('./driver-registry');
    const registry = createDriverRegistry([driver([])]);
    await expect(registry.resolveDevice({ type: 'roku', device: '192.0.2.28', cwd: process.cwd(), env: {} }))
      .resolves.toMatchObject({ id: '192.0.2.28', ip: '192.0.2.28', source: 'explicit' });
    for (const device of ['typo-roku', '999.168.1.28']) {
      await expect(registry.resolveDevice({ type: 'roku', device, cwd: process.cwd(), env: {} }))
        .rejects.toThrow('No roku device matched');
    }
  });

  it('falls through offline defaults and auto-selects a single online discovered device', async () => {
    const { createDriverRegistry } = await import('./driver-registry');
    const registry = createDriverRegistry([driver([
      { type: 'roku', id: '192.0.2.50', ip: '192.0.2.50', name: 'Offline Default', source: 'devices-file', online: false, isDefault: true },
      { type: 'roku', id: '192.0.2.52', ip: '192.0.2.52', name: 'Only Online', source: 'discovered', online: true },
    ])]);

    await expect(registry.resolveDevice({ type: 'roku', cwd: process.cwd(), env: {} }))
      .resolves.toMatchObject({ id: '192.0.2.52' });
  });

  it('throws with guidance in non-tty mode when multiple devices are available', async () => {
    const { createDriverRegistry } = await import('./driver-registry');
    const registry = createDriverRegistry([driver([
      { type: 'roku', id: '192.0.2.50', ip: '192.0.2.50', name: 'Living Room', source: 'discovered', online: true },
      { type: 'roku', id: '192.0.2.51', ip: '192.0.2.51', name: 'Bedroom', source: 'discovered', online: true },
    ])]);

    await expect(registry.resolveDevice({ type: 'roku', cwd: process.cwd(), env: {}, isTTY: false }))
      .rejects.toThrow(/Multiple roku devices found/);
  });

});
