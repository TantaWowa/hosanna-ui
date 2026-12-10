import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

describe('devices-file', () => {
  let cwd: string;
  let homeDir: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-devices-project-'));
    homeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-devices-home-'));
  });

  afterEach(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(homeDir, { recursive: true, force: true });
  });

  function writeJson(filePath: string, value: unknown): void {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf8');
  }

  it('loads global and project devices with project entries winning by type/id key', async () => {
    writeJson(path.join(homeDir, '.hs-devices.json'), {
      devices: [
        { name: 'Global Living Room', type: 'roku', ip: '192.0.2.50', password: 'global', default: true },
        { name: 'Global Office', type: 'roku', id: '192.0.2.60' },
      ],
    });
    writeJson(path.join(cwd, '.hs-devices.json'), {
      devices: [
        { name: 'Project Living Room', type: 'roku', ip: '192.0.2.50', password: 'project' },
        { name: 'Project Bedroom', type: 'roku', ip: '192.0.2.51', default: true },
      ],
    });

    const { loadDevicesFile } = await import('./devices-file');
    const result = loadDevicesFile({ cwd, homeDir });

    expect(result.devices).toEqual([
      expect.objectContaining({
        type: 'roku',
        id: '192.0.2.50',
        ip: '192.0.2.50',
        name: 'Project Living Room',
        password: 'project',
        isPreferred: true,
        isDefault: false,
        source: 'devices-file',
      }),
      expect.objectContaining({
        type: 'roku',
        id: '192.0.2.60',
        name: 'Global Office',
        isPreferred: true,
      }),
      expect.objectContaining({
        type: 'roku',
        id: '192.0.2.51',
        name: 'Project Bedroom',
        isDefault: true,
      }),
    ]);
  });

  it('loads canonical .hosanna-tools devices before legacy .hs-devices files', async () => {
    writeJson(path.join(homeDir, '.hs-devices.json'), {
      devices: [
        { name: 'Legacy Global Roku', type: 'roku', ip: '192.0.2.50', password: 'legacy-global' },
      ],
    });
    writeJson(path.join(homeDir, '.hosanna-tools', 'devices.json'), {
      devices: [
        { name: 'Canonical Global Roku', type: 'roku', ip: '192.0.2.50', password: 'canonical-global' },
        { name: 'Canonical Office', type: 'roku', id: '192.0.2.61' },
      ],
    });
    writeJson(path.join(cwd, '.hs-devices.json'), {
      devices: [
        { name: 'Legacy Project Roku', type: 'roku', ip: '192.0.2.50', password: 'legacy-project' },
      ],
    });
    writeJson(path.join(cwd, '.hosanna-tools', 'devices.json'), {
      devices: [
        { name: 'Canonical Project Roku', type: 'roku', ip: '192.0.2.50', password: 'canonical-project', default: true },
      ],
    });

    const { loadDevicesFile } = await import('./devices-file');
    const result = loadDevicesFile({ cwd, homeDir });

    expect(result.devices).toEqual([
      expect.objectContaining({
        type: 'roku',
        id: '192.0.2.50',
        name: 'Canonical Project Roku',
        password: 'canonical-project',
        isDefault: true,
      }),
      expect.objectContaining({
        type: 'roku',
        id: '192.0.2.61',
        name: 'Canonical Office',
      }),
    ]);
  });

  it('warns and uses the first default for a type', async () => {
    writeJson(path.join(cwd, '.hs-devices.json'), {
      devices: [
        { name: 'Living Room', type: 'roku', ip: '192.0.2.50', default: true },
        { name: 'Bedroom', type: 'roku', ip: '192.0.2.51', default: true },
      ],
    });

    const { loadDevicesFile } = await import('./devices-file');
    const result = loadDevicesFile({ cwd, homeDir });

    expect(result.warnings).toEqual([
      expect.stringContaining('Multiple default devices configured for type roku'),
    ]);
    expect(result.devices.map(device => [device.name, device.isDefault])).toEqual([
      ['Living Room', true],
      ['Bedroom', false],
    ]);
  });

  it('rejects removed platform devices from saved inventories', async () => {
    writeJson(path.join(cwd, '.hosanna-tools', 'devices.json'), {
      devices: [
        { name: 'Samsung TV', type: 'tizen', id: '192.0.2.20:26101', password: 'do-not-store' },
        { name: 'LG TV', type: 'webos', id: 'living-room', password: 'do-not-store' },
      ],
    });

    const { loadDevicesFile } = await import('./devices-file');
    const result = loadDevicesFile({ cwd, homeDir });

    expect(result.devices).toEqual([]);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings.join('\n')).toContain('invalid type');
  });

  it('merges discovered devices with preferred entries first and marks missing file devices offline', async () => {
    const { mergeDevices } = await import('./devices-file');

    const merged = mergeDevices(
      [
        { type: 'roku', id: '192.0.2.60', ip: '192.0.2.60', name: 'Office Roku', source: 'discovered' },
        { type: 'roku', id: '192.0.2.50', ip: '192.0.2.50', name: 'Roku Ultra', source: 'discovered' },
      ],
      [
        {
          type: 'roku',
          id: '192.0.2.50',
          ip: '192.0.2.50',
          name: 'Living Room',
          source: 'devices-file',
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
          isPreferred: true,
        },
      ],
    );

    expect(merged).toEqual([
      expect.objectContaining({
        id: '192.0.2.50',
        name: 'Living Room',
        source: 'discovered',
        isPreferred: true,
        isDefault: true,
        online: true,
        password: 'secret',
      }),
      expect.objectContaining({
        id: '192.0.2.51',
        name: 'Bedroom',
        source: 'devices-file',
        isPreferred: true,
        online: false,
      }),
      expect.objectContaining({
        id: '192.0.2.60',
        name: 'Office Roku',
        isPreferred: false,
        online: true,
      }),
    ]);
  });

  it('preserves an offline discovered state when a configured device alias matches', async () => {
    const { mergeDevices } = await import('./devices-file');

    const [device] = mergeDevices(
      [{
        type: 'roku',
        id: '192.0.2.20',
        ip: '192.0.2.20',
        name: 'Roku TV',
        source: 'discovered',
        online: false,
        raw: { state: 'offline' },
      }],
      [{
        type: 'roku',
        id: '192.0.2.20',
        ip: '192.0.2.20',
        name: 'Living Room',
        source: 'devices-file',
        isPreferred: true,
        isDefault: true,
      }],
    );

    expect(device).toEqual(expect.objectContaining({
      name: 'Living Room',
      isDefault: true,
      isPreferred: true,
      online: false,
      source: 'discovered',
      raw: { state: 'offline' },
    }));
  });
});
