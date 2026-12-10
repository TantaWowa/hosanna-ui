import type { Device, DeviceRunOptions, DeviceRunResult, DeviceType } from './types.js';
import type { DriverRegistry } from './driver-registry.js';
import { createDriverRegistry } from './driver-registry.js';
import { loadDevicesFile } from './devices-file.js';
import { RokuDriver } from './drivers/roku-driver.js';

export const DEVICE_TYPES: readonly DeviceType[] = ['roku'] as const;

export interface DeviceListCommandOptions {
  cwd: string;
  type?: DeviceType;
  json?: boolean;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  registry?: DriverRegistry;
}

export interface DeviceRunCommandOptions extends Omit<DeviceRunOptions, 'cwd'> {
  cwd: string;
  registry?: DriverRegistry;
}

export interface DeviceActionCommandOptions {
  cwd: string;
  type: DeviceType;
  device?: string;
  appId?: string;
  sourceRoot?: string;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  registry?: DriverRegistry;
}

type DeviceListMap = Map<string, Device[]>;

export function createDefaultDriverRegistry(): DriverRegistry {
  return createDriverRegistry([
    new RokuDriver(),
  ]);
}

export async function runDeviceListCommand(options: DeviceListCommandOptions): Promise<void> {
  const grouped = await collectDevices(options);
  if (options.json) {
    console.info(JSON.stringify(formatDeviceListJson(grouped), null, 2));
  } else {
    console.info(formatDeviceListText(grouped));
  }
}

export async function collectDevices(options: DeviceListCommandOptions): Promise<Map<DeviceType, Device[]>> {
  const registry = options.registry ?? createDefaultDriverRegistry();
  const types = options.type ? [options.type] : DEVICE_TYPES;
  const fileDevices = loadDevicesFile({ cwd: options.cwd }).devices;
  const grouped = new Map<DeviceType, Device[]>();

  for (const type of types) {
    try {
      grouped.set(type, await registry.discover(type, { cwd: options.cwd, env: options.env }));
    } catch {
      grouped.set(type, fileDevices
        .filter(device => device.type === type)
        .map(device => ({ ...device, online: false })));
    }
  }

  return grouped;
}

export async function runDeviceRunCommand(options: DeviceRunCommandOptions): Promise<DeviceRunResult> {
  if (options.type !== 'roku') throw new Error('Hosanna device commands support Roku only.');
  const registry = options.registry ?? createDefaultDriverRegistry();
  const driver = registry.getDriver(options.type);
  const device = options.resolvedDevice ?? await registry.resolveDevice({
    type: options.type,
    cwd: options.cwd,
    device: options.device,
    env: options.env,
  });

  if (!options.noBuild && driver.build) {
    await driver.build(device, {
      ...options,
      cwd: options.cwd,
    });
  }

  if (options.type === 'roku') {
    const mod = await import('../support-tools/run-roku.js');
    await mod.runRoku({
      cwd: options.cwd,
      ip: device.ip ?? device.id,
      installerPassword: options.installerPassword || options.env?.ROKU_DEVPASSWORD || process.env.ROKU_DEVPASSWORD || device.password,
      appPackage: options.appPackage,
      sourceRoot: options.sourceRoot ?? (options.appPackage ? undefined : 'platforms/roku/src'),
      sourceMapRoot: options.sourceMapRoot,
      files: options.files,
      logs: options.logs,
      logOutput: !options.noLogs,
      applySourceMapToPaths: options.applySourceMapToPaths,
      deployTimeoutMs: options.deployTimeoutMs,
      logConnectTimeoutMs: options.logConnectTimeoutMs,
      dotenv: true,
    });
    return { device };
  }

  throw new Error('Hosanna device commands support Roku only.');
}

export async function runDeviceInspectCommand(options: DeviceActionCommandOptions): Promise<DeviceRunResult> {
  return runOptionalDeviceAction(options, 'inspect');
}

export async function runDeviceTerminateCommand(options: DeviceActionCommandOptions): Promise<DeviceRunResult> {
  return runOptionalDeviceAction(options, 'terminate');
}

async function runOptionalDeviceAction(
  options: DeviceActionCommandOptions,
  action: 'inspect' | 'terminate',
): Promise<DeviceRunResult> {
  const registry = options.registry ?? createDefaultDriverRegistry();
  const driver = registry.getDriver(options.type);
  const handler = driver[action];
  if (!handler) throw new Error(`${action} is not supported for ${options.type} devices.`);
  const device = await registry.resolveDevice({
    type: options.type,
    cwd: options.cwd,
    device: options.device,
    env: options.env,
  });
  await handler.call(driver, device, {
    cwd: options.cwd,
    type: options.type,
    appId: options.appId,
    sourceRoot: options.sourceRoot,
    env: options.env,
  });
  return { device };
}

export function formatDeviceListText(grouped: DeviceListMap): string {
  const lines: string[] = [];
  for (const [type, devices] of grouped.entries()) {
    lines.push(`${type}`);
    if (devices.length === 0) {
      lines.push('  (none)');
      continue;
    }
    for (const device of devices) {
      const preferred = device.isPreferred ? '★' : ' ';
      const defaultMarker = device.isDefault ? '✓' : ' ';
      const status = device.online === false ? 'offline' : 'online';
      const source = device.source === 'devices-file' ? 'file' : device.source;
      lines.push(`  ${preferred}${defaultMarker} ${device.ip ?? device.id}  ${device.name}  ${status}  ${source}`);
    }
  }
  return lines.join('\n');
}

export function formatDeviceListJson(grouped: DeviceListMap): Record<string, Array<Omit<Device, 'password' | 'raw'>>> {
  const result: Record<string, Array<Omit<Device, 'password' | 'raw'>>> = {};
  for (const [type, devices] of grouped.entries()) {
    result[type] = devices.map(device => ({
      type: device.type,
      id: device.id,
      ip: device.ip,
      name: device.name,
      source: device.source,
      online: device.online,
      isDefault: device.isDefault,
      isPreferred: device.isPreferred,
    }));
  }
  return result;
}
