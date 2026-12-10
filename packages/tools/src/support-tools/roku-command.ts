import { isIP } from 'net';
import readline from 'readline';

import type { DriverRegistry } from '../device/driver-registry.js';
import { createDefaultDriverRegistry } from '../device/device-cli.js';

export const DEFAULT_ROKU_COMMAND_APP_ID = 'dev';
export const DEFAULT_ROKU_COMMAND_TIMEOUT_MS = 10_000;

const DESTRUCTIVE_COMMANDS = new Set(['clearregistry']);

export interface RokuCommandRequestInit {
  method: 'POST';
  signal: AbortSignal;
}

export interface RokuCommandResponse {
  ok: boolean;
  status: number;
  statusText?: string;
}

export type RokuCommandRequest = (url: string, init: RokuCommandRequestInit) => Promise<RokuCommandResponse>;
export type RokuCommandConfirm = (message: string) => Promise<boolean> | boolean;

export interface RokuCommandOptions {
  command: string;
  cwd?: string;
  device?: string;
  appId?: string;
  timeoutMs?: number;
  yes?: boolean;
  dryRun?: boolean;
  nonInteractive?: boolean;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  registry?: DriverRegistry;
  request?: RokuCommandRequest;
  confirm?: RokuCommandConfirm;
}

export interface RokuCommandResult {
  command: string;
  appId: string;
  deviceIp: string;
  url: string;
  dryRun: boolean;
}

export function buildRokuCommandUrl(deviceIp: string, command: string, appId = DEFAULT_ROKU_COMMAND_APP_ID): string {
  const normalizedIp = requiredValue(deviceIp, 'Roku device IP');
  const normalizedCommand = requiredValue(command, 'Hosanna command');
  const normalizedAppId = requiredValue(appId, 'Roku app ID');
  if (!/^[A-Za-z0-9._-]+$/.test(normalizedAppId)) {
    throw new Error(`Invalid Roku app ID "${normalizedAppId}". Use an installed channel ID such as dev or 8518.`);
  }

  const host = isIP(normalizedIp) === 6 ? `[${normalizedIp}]` : normalizedIp;
  const url = new URL(`http://${host}:8060/launch/${normalizedAppId}`);
  url.searchParams.set('contentId', normalizedCommand);
  url.searchParams.set('mediaType', 'hosannaCommand');
  return url.toString();
}

export async function runRokuCommand(options: RokuCommandOptions): Promise<RokuCommandResult> {
  const command = requiredValue(options.command, 'Hosanna command');
  const appId = requiredValue(options.appId ?? DEFAULT_ROKU_COMMAND_APP_ID, 'Roku app ID');
  const timeoutMs = options.timeoutMs ?? DEFAULT_ROKU_COMMAND_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`Roku command timeout must be greater than zero. Received: ${timeoutMs}`);
  }

  const deviceIp = await resolveRokuCommandDeviceIp(options);
  const url = buildRokuCommandUrl(deviceIp, command, appId);
  const result: RokuCommandResult = {
    command,
    appId,
    deviceIp,
    url,
    dryRun: Boolean(options.dryRun),
  };

  if (options.dryRun) return result;

  if (DESTRUCTIVE_COMMANDS.has(command.toLowerCase()) && !options.yes) {
    if (options.nonInteractive) {
      throw new Error(`Roku command "${command}" is destructive. Re-run with --yes to confirm non-interactively.`);
    }
    const message = `Send destructive command "${command}" to app "${appId}" on Roku ${deviceIp}?`;
    const confirmed = options.confirm
      ? await options.confirm(message)
      : await promptForConfirmation(message);
    if (!confirmed) throw new Error('Roku command cancelled.');
  }

  const request = options.request ?? defaultRequest;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await request(url, { method: 'POST', signal: controller.signal });
    if (!response.ok) {
      const suffix = response.statusText ? ` ${response.statusText}` : '';
      throw new Error(`Roku ECP returned HTTP ${response.status}${suffix}.`);
    }
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Roku command timed out after ${timeoutMs}ms. Check that ${deviceIp}:8060 is reachable.`);
    }
    if (error instanceof Error && error.message.startsWith('Roku ECP returned')) throw error;
    throw new Error(`Failed to send Roku command to ${deviceIp}: ${formatRequestError(error)}`);
  } finally {
    clearTimeout(timeout);
  }

  return result;
}

async function resolveRokuCommandDeviceIp(options: RokuCommandOptions): Promise<string> {
  const explicitDevice = options.device?.trim();
  if (explicitDevice && isIP(explicitDevice)) return explicitDevice;

  const env = options.env ?? process.env;
  const envIp = !explicitDevice ? env.ROKU_IP?.trim() : undefined;
  if (envIp && isIP(envIp)) return envIp;

  const registry = options.registry ?? createDefaultDriverRegistry();
  const device = await registry.resolveDevice({
    type: 'roku',
    cwd: options.cwd ?? process.cwd(),
    device: explicitDevice,
    env,
    isTTY: options.nonInteractive ? false : undefined,
  });
  const deviceIp = device.ip ?? device.id;
  if (!deviceIp) throw new Error(`Resolved Roku device "${device.name}" has no IP address.`);
  return deviceIp;
}

async function defaultRequest(url: string, init: RokuCommandRequestInit): Promise<RokuCommandResponse> {
  return fetch(url, init);
}

async function promptForConfirmation(message: string): Promise<boolean> {
  if (!process.stdin.isTTY) {
    throw new Error(`${message} Re-run with --yes to confirm in a non-interactive shell.`);
  }

  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`${message} [y/N] `, answer => {
      rl.close();
      resolve(answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes');
    });
  });
}

function requiredValue(value: string, label: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${label} is required.`);
  return normalized;
}

function formatRequestError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause as NodeJS.ErrnoException | undefined;
  const code = (error as NodeJS.ErrnoException).code ?? cause?.code;
  if (code === 'ECONNREFUSED') return 'connection refused; verify Roku ECP network access is enabled.';
  if (code === 'ENETUNREACH' || code === 'EHOSTUNREACH') return 'device is unreachable; verify it is online and on the same network.';
  return error.message;
}
