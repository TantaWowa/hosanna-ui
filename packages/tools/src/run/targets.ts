import type { Device, DeviceType } from '../device/types.js';
import { collectDevices as collectDeviceInventory } from '../device/device-cli.js';
import type { RunFormFactor, RunPlatform, RunTarget, RunTargetInput, RunTargetKind } from './types.js';
import { canonicalizeRunPlatform, canonicalizeRunTargetKind, isRunFormFactor, isRunTargetInput } from './types.js';

export interface CollectRunTargetsOptions {
  cwd: string;
  platform?: RunPlatform;
  target?: RunTargetKind;
  formFactor?: RunFormFactor;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  collectDevices?: (options: { cwd: string; type?: DeviceType; env?: NodeJS.ProcessEnv | Record<string, string | undefined> }) => Promise<Map<DeviceType, Device[]>>;
}

type PublicRunTargetKind = 'emulator' | 'device';
type RunTargetJson = Omit<RunTarget, 'raw' | 'target'> & { target: PublicRunTargetKind };

export async function collectRunTargets(options: CollectRunTargetsOptions): Promise<RunTarget[]> {
  if (options.platform !== undefined && !canonicalizeRunPlatform(options.platform)) {
    throw new Error('Hosanna launches only Roku or Roku emulated in web.');
  }
  const targets: RunTarget[] = [];
  if (options.target !== 'device') {
    targets.push({ platform: options.platform ?? 'roku', target: 'web', id: 'roku-web', name: 'Roku browser emulator', formFactor: 'tv', source: 'builtin', online: true, model: 'rokufhd', isDefault: true });
  }
  if (options.platform !== 'browser' && options.target !== 'web') {
    const devices = await (options.collectDevices ?? collectDeviceInventory)({ cwd: options.cwd, type: 'roku', env: options.env });
    targets.push(...(devices.get('roku') ?? []).filter(device => device.type === 'roku').map(deviceToRunTarget));
  }
  return targets.filter(item => !options.formFactor || item.formFactor === options.formFactor).sort(compareTargets);
}

export function formatRunTargetsJson(targets: RunTarget[]): RunTargetJson[] {
  return targets.map(({ raw: _raw, ...target }) => ({
    ...target,
    target: publicTargetKind(target.target),
  }));
}

export function formatRunTargetsText(targets: RunTarget[]): string {
  if (targets.length === 0) return '(none)';
  return targets.map(target => {
    const preferred = target.isPreferred ? '★' : ' ';
    const defaultMarker = target.isDefault ? '✓' : ' ';
    const status = target.online === false ? 'offline' : 'online';
    return `${preferred}${defaultMarker} ${target.platform}/${publicTargetKind(target.target)}  ${target.id}  ${target.name}  ${target.formFactor}  ${status}  ${target.source}`;
  }).join('\n');
}

function publicTargetKind(target: RunTargetKind): PublicRunTargetKind {
  return target === 'web' ? 'emulator' : target;
}

export function parseRunTargetFilters(input: {
  platform?: unknown;
  target?: unknown;
  formFactor?: unknown;
}): { platform?: RunPlatform; target?: RunTargetKind; formFactor?: RunFormFactor } {
  const rawPlatform = input.platform === undefined ? undefined : input.platform;
  const platform = canonicalizeRunPlatform(rawPlatform);
  const target = input.target === undefined ? undefined : input.target;
  const formFactor = input.formFactor === undefined ? undefined : input.formFactor;

  if (rawPlatform !== undefined && platform === undefined) {
    throw new Error(`Invalid platform "${String(rawPlatform)}".`);
  }
  if (target !== undefined && !isRunTargetInput(target)) {
    throw new Error(`Invalid target "${String(target)}".`);
  }
  if (formFactor !== undefined && !isRunFormFactor(formFactor)) {
    throw new Error(`Invalid form factor "${String(formFactor)}".`);
  }
  return {
    platform: platform as RunPlatform | undefined,
    target: target === undefined ? undefined : canonicalizeRunTargetKind(target as RunTargetInput),
    formFactor: formFactor as RunFormFactor | undefined,
  };
}

function deviceToRunTarget(device: Device): RunTarget {
  return {
    platform: 'roku',
    target: 'device',
    id: device.ip ?? device.id,
    name: device.name,
    formFactor: 'tv',
    source: device.source,
    online: device.online,
    isDefault: device.isDefault,
    isPreferred: device.isPreferred,
    state: device.online === false ? 'offline' : undefined,
    raw: device.raw,
  };
}

function compareTargets(a: RunTarget, b: RunTarget): number {
  const targetOrder: Record<RunTargetKind, number> = { web: 0, device: 1 };
  if (a.platform !== b.platform) return a.platform.localeCompare(b.platform);
  if (targetOrder[a.target] !== targetOrder[b.target]) return targetOrder[a.target] - targetOrder[b.target];
  if (Boolean(a.isPreferred) !== Boolean(b.isPreferred)) return a.isPreferred ? -1 : 1;
  if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
  return a.name.localeCompare(b.name);
}
