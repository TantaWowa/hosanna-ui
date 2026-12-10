import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Device, DeviceType } from './types.js';

const DEVICE_TYPES = new Set<DeviceType>(['roku']);

export interface LoadDevicesFileOptions {
  cwd: string;
  homeDir?: string;
}

export interface LoadDevicesFileResult {
  devices: Device[];
  warnings: string[];
}

type RawDeviceEntry = {
  name?: unknown;
  type?: unknown;
  id?: unknown;
  ip?: unknown;
  password?: unknown;
  default?: unknown;
};

export function loadDevicesFile(options: LoadDevicesFileOptions): LoadDevicesFileResult {
  const cwd = options.cwd;
  const homeDir = options.homeDir ?? os.homedir();
  const warnings: string[] = [];
  const devicesByKey = new Map<string, Device>();

  for (const filePath of getDeviceFilePaths(homeDir, cwd)) {
    if (!fs.existsSync(filePath)) continue;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { devices?: RawDeviceEntry[] };
    if (!Array.isArray(parsed.devices)) {
      warnings.push(`${filePath} does not contain a devices array.`);
      continue;
    }
    for (const entry of parsed.devices) {
      const device = normalizeFileEntry(entry, filePath, warnings);
      if (!device) continue;
      devicesByKey.set(deviceKey(device), device);
    }
  }

  const devices = Array.from(devicesByKey.values());
  const firstDefaultByType = new Set<DeviceType>();
  for (const device of devices) {
    if (!device.isDefault) continue;
    if (firstDefaultByType.has(device.type)) {
      device.isDefault = false;
      warnings.push(`Multiple default devices configured for type ${device.type}; using the first.`);
    } else {
      firstDefaultByType.add(device.type);
    }
  }

  return { devices, warnings };
}

function getDeviceFilePaths(homeDir: string, cwd: string): string[] {
  return [
    path.join(homeDir, '.hs-devices.json'),
    path.join(homeDir, '.hosanna-tools', 'devices.json'),
    path.join(cwd, '.hs-devices.json'),
    path.join(cwd, '.hosanna-tools', 'devices.json'),
  ];
}

export function mergeDevices(discoveredDevices: Device[], fileDevices: Device[]): Device[] {
  const discoveredByKey = new Map<string, Device>();
  const matchedKeys = new Set<string>();

  for (const discovered of discoveredDevices) {
    const normalized: Device = {
      ...discovered,
      id: discovered.id || discovered.ip || discovered.name,
      online: discovered.online ?? true,
      isPreferred: discovered.isPreferred ?? false,
    };
    discoveredByKey.set(deviceKey(normalized), normalized);
  }

  const merged: Device[] = [];
  for (const fileDevice of fileDevices) {
    const key = deviceKey(fileDevice);
    const discovered = discoveredByKey.get(key);
    if (discovered) {
      matchedKeys.add(key);
      merged.push({
        ...discovered,
        name: fileDevice.name || discovered.name,
        ip: fileDevice.ip ?? discovered.ip,
        password: fileDevice.password,
        isDefault: Boolean(fileDevice.isDefault),
        isPreferred: true,
        online: discovered.online ?? true,
        source: 'discovered',
        raw: discovered.raw,
      });
    } else {
      merged.push({
        ...fileDevice,
        online: false,
        isPreferred: true,
      });
    }
  }

  for (const discovered of discoveredByKey.values()) {
    if (matchedKeys.has(deviceKey(discovered))) continue;
    merged.push({
      ...discovered,
      online: discovered.online ?? true,
      isPreferred: discovered.isPreferred ?? false,
    });
  }

  return merged.sort((a, b) => {
    if (Boolean(a.isPreferred) !== Boolean(b.isPreferred)) return a.isPreferred ? -1 : 1;
    if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function deviceKey(device: Pick<Device, 'type' | 'id' | 'ip'>): string {
  const id = device.ip ?? device.id;
  return `${device.type}:${String(id).toLowerCase()}`;
}

function normalizeFileEntry(entry: RawDeviceEntry, filePath: string, warnings: string[]): Device | null {
  const type = typeof entry.type === 'string' ? entry.type as DeviceType : undefined;
  if (!type || !DEVICE_TYPES.has(type)) {
    warnings.push(`Ignoring device in ${filePath} with invalid type: ${String(entry.type)}`);
    return null;
  }

  const ip = typeof entry.ip === 'string' && entry.ip.trim() ? entry.ip.trim() : undefined;
  const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : ip;
  if (!id) {
    warnings.push(`Ignoring ${type} device in ${filePath} without id or ip.`);
    return null;
  }

  const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : id;
  const password = typeof entry.password === 'string' ? entry.password : undefined;

  return {
    type,
    id,
    ip,
    name,
    password,
    source: 'devices-file',
    isPreferred: true,
    isDefault: entry.default === true,
  };
}
