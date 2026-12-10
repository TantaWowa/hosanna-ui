import type { DeviceSource } from '../device/types.js';

/** Native Roku or the browser emulator for Roku. */
export type RunPlatform = 'browser' | 'roku';
export type RunPlatformAlias = 'web';
export type RunPlatformInput = RunPlatform | RunPlatformAlias;
export type RunTargetKind = 'web' | 'device';
export type RunTargetAlias = 'browser' | 'emulator' | 'sim' | 'simulator' | 'simulated' | 'emulated';
export type RunTargetInput = RunTargetKind | RunTargetAlias;
export type RunFormFactor = 'tv';
export type RunTargetSource = 'builtin' | DeviceSource;
export type RunSessionLiveness = 'process' | 'device';

export interface RunTarget {
  platform: RunPlatform;
  target: RunTargetKind;
  id: string;
  name: string;
  formFactor: RunFormFactor;
  source: RunTargetSource;
  online?: boolean;
  isDefault?: boolean;
  isPreferred?: boolean;
  model?: string;
  state?: string;
  runtime?: string;
  raw?: unknown;
}

export interface RunSession {
  id: string;
  cwd: string;
  appName: string;
  platform: RunPlatform;
  target: RunTargetKind;
  pid: number;
  liveness?: RunSessionLiveness;
  deviceId?: string;
  deviceName?: string;
  ports: {
    vite?: number;
    webApp?: number;
    deviceApp?: number;
    extension?: number;
    management?: number;
  };
  url?: string;
  startedAt: string;
}

export interface RunResult {
  status: 'started' | 'reused';
  platform: RunPlatform;
  target: RunTargetKind;
  appName?: string;
  url?: string;
  artifactPath?: string;
  session?: RunSession;
  surfaceSession?: {
    state: 'display-requested' | 'external-connection-required' | 'host-started';
    verified: false;
    message: string;
  };
}

export const RUN_PLATFORMS: readonly RunPlatform[] = ['browser', 'roku'] as const;
export const RUN_PLATFORM_ALIASES: Readonly<Record<RunPlatformAlias, RunPlatform>> = { web: 'browser' };
export const RUN_TARGET_KINDS: readonly RunTargetKind[] = ['web', 'device'] as const;
export const RUN_TARGET_INPUTS: readonly RunTargetInput[] = ['web', 'device', 'sim', 'browser', 'emulator', 'simulator', 'simulated', 'emulated'] as const;
export const RUN_FORM_FACTORS: readonly RunFormFactor[] = ['tv'] as const;

export function resolveRokuWebPreset(value?: string | null): string {
  const preset = value?.trim() || 'rokufhd';
  if (preset !== 'rokufhd' && preset !== 'rokuhd') {
    throw new Error('Roku browser emulation supports only the rokufhd and rokuhd device presets.');
  }
  return preset;
}

export function isRunPlatform(value: unknown): value is RunPlatform {
  return typeof value === 'string' && (RUN_PLATFORMS as readonly string[]).includes(value);
}

export function isRunPlatformInput(value: unknown): value is RunPlatformInput {
  return isRunPlatform(value) || (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(RUN_PLATFORM_ALIASES, value)
  );
}

export function canonicalizeRunPlatform(value: unknown): RunPlatform | undefined {
  if (typeof value !== 'string') return undefined;
  const alias = RUN_PLATFORM_ALIASES[value as RunPlatformAlias];
  if (alias) return alias;
  return (RUN_PLATFORMS as readonly string[]).includes(value) ? value as RunPlatform : undefined;
}

export function isRunTargetKind(value: unknown): value is RunTargetKind {
  return typeof value === 'string' && (RUN_TARGET_KINDS as readonly string[]).includes(value);
}

export function isRunTargetInput(value: unknown): value is RunTargetInput {
  return typeof value === 'string' && (RUN_TARGET_INPUTS as readonly string[]).includes(value);
}

export function canonicalizeRunTargetKind(value: RunTargetInput): RunTargetKind {
  if (value === 'browser') return 'web';
  if (value === 'emulator' || value === 'emulated') return 'web';
  if (value === 'sim' || value === 'simulator' || value === 'simulated') return 'web';
  return value;
}

export function isRunFormFactor(value: unknown): value is RunFormFactor {
  return typeof value === 'string' && (RUN_FORM_FACTORS as readonly string[]).includes(value);
}
