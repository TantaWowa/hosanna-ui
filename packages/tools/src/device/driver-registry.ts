import readline from 'readline';
import { isIPv4 } from 'net';
import type { Device, DeviceDriver, DeviceType, ResolveDeviceOptions } from './types.js';

const ENV_DEVICE_KEYS: Record<DeviceType, string[]> = { roku: ['ROKU_IP'] };

export interface DriverRegistry {
  getDriver(type: DeviceType): DeviceDriver;
  discover(type: DeviceType, options: { cwd: string; env?: NodeJS.ProcessEnv | Record<string, string | undefined> }): Promise<Device[]>;
  resolveDevice(options: ResolveDeviceOptions): Promise<Device>;
}

export function createDriverRegistry(drivers: DeviceDriver[]): DriverRegistry {
  const byType = new Map<DeviceType, DeviceDriver>();
  for (const driver of drivers) {
    for (const type of driver.types) {
      byType.set(type, driver);
    }
  }

  function getDriver(type: DeviceType): DeviceDriver {
    const driver = byType.get(type);
    if (!driver) throw new Error(`No device driver registered for type ${type}.`);
    return driver;
  }

  async function discover(type: DeviceType, options: { cwd: string; env?: NodeJS.ProcessEnv | Record<string, string | undefined> }): Promise<Device[]> {
    return getDriver(type).discover({ cwd: options.cwd, env: options.env });
  }

  async function resolveDevice(options: ResolveDeviceOptions): Promise<Device> {
    const env = options.env ?? process.env;
    const devices = await discover(options.type, { cwd: options.cwd, env });
    const explicit = options.device?.trim();
    if (explicit) {
      const match = findDevice(devices, explicit);
      if (match) return match;
      // SSDP broadcasts may be unavailable across a VPN or while a Roku is
      // stopped in its debugger. An explicit IP still identifies the target.
      if (options.type === 'roku' && isIPv4(explicit)) {
        return { type: 'roku', id: explicit, ip: explicit, name: explicit, source: 'explicit' };
      }
      throw new Error(`No ${options.type} device matched "${explicit}".\n${formatDeviceList(devices)}`);
    }

    for (const key of ENV_DEVICE_KEYS[options.type]) {
      const value = env[key]?.trim();
      if (!value) continue;
      const match = findDevice(devices, value);
      if (match) {
        const onlineMatch = match;
        return { ...onlineMatch, source: onlineMatch.source === 'discovered' ? onlineMatch.source : 'env' };
      }
      return {
        type: options.type,
        id: value,
        ip: options.type === 'roku' ? value : undefined,
        name: value,
        source: 'env',
        online: true,
      };
    }

    const defaultDevice = devices.find(device => device.isDefault && device.online !== false);
    if (defaultDevice) return defaultDevice;

    const onlineDevices = devices.filter(device => device.online !== false);
    if (onlineDevices.length === 1) return onlineDevices[0]!;

    if (onlineDevices.length > 1 && options.isTTY !== false && process.stdin.isTTY) {
      return promptForDevice(options.type, onlineDevices);
    }

    if (onlineDevices.length > 1) {
      throw new Error(`Multiple ${options.type} devices found. Re-run with --device <id|ip|name>.\n${formatDeviceList(devices)}`);
    }

    throw new Error(`No online ${options.type} devices found.\n${formatDeviceList(devices)}`);
  }

  return { getDriver, discover, resolveDevice };
}

export function findDevice(devices: Device[], selector: string): Device | undefined {
  const needle = selector.toLowerCase();
  return devices.find(device =>
    device.id.toLowerCase() === needle ||
    device.ip?.toLowerCase() === needle ||
    device.name.toLowerCase().includes(needle)
  );
}

export function formatDeviceList(devices: Device[]): string {
  if (devices.length === 0) return '  (none)';
  return devices.map(device => {
    const markers = `${device.isPreferred ? '★' : ' '} ${device.isDefault ? '✓' : ' '}`;
    const status = device.online === false ? 'offline' : 'online';
    const address = device.ip && device.ip !== device.id ? `${device.id} ${device.ip}` : device.id;
    return `  ${markers} ${device.type} ${address} ${device.name} (${status})`;
  }).join('\n');
}

async function promptForDevice(type: DeviceType, devices: Device[]): Promise<Device> {
  console.info(`Select a ${type} device:`);
  devices.forEach((device, index) => {
    console.info(`  ${index + 1}. ${device.name} (${device.ip ?? device.id})`);
  });

  const answer = await new Promise<string>((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Device number: ', value => {
      rl.close();
      resolve(value);
    });
  });
  const index = Number(answer) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= devices.length) {
    throw new Error(`Invalid ${type} device selection: ${answer}`);
  }
  return devices[index]!;
}
