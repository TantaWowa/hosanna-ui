import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { launchHosannaTestApp } from './launcher';
import { envSecret } from './config';
import type { HosannaTestConfig, HosannaTestRuntime } from './types';

const device = vi.hoisted(() => ({
  running: false,
  args: {} as Record<string, string>,
  events: [] as string[],
  deploymentCode: 0,
  debuggerClose: vi.fn(async () => undefined),
  log: undefined as ((entry: { timestamp: number; message: string; type: string; source: string }) => void) | undefined,
}));

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  spawn: vi.fn(() => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(), stderr: new EventEmitter(),
      exitCode: null as number | null, signalCode: null,
    });
    queueMicrotask(() => {
      // The installer starts a non-test instance before its process exits.
      device.running = device.deploymentCode === 0;
      device.args = {};
      device.events.push('deployment-exit');
      child.exitCode = device.deploymentCode;
      child.emit('exit', device.deploymentCode, null);
    });
    return child;
  }),
}));
vi.mock('../lib/port-utils.js', () => ({ checkPortInUse: async () => false }));
vi.mock('../support-tools/command-debugger.js', () => ({
  startCommandDebugger: () => ({ close: device.debuggerClose }),
}));
vi.mock('../support-tools/mcp-server/roku-log-client.js', () => ({
  RokuLogClient: class {
    onLog(callback: typeof device.log) { device.log = callback; }
    async connect() {
      device.log?.({ timestamp: 1, message: 'startup test-secret-value', type: 'log', source: 'console' });
    }
    close() { device.log = undefined; }
  },
}));
vi.mock('../support-tools/mcp-server/roku-device-client.js', () => ({
  RokuDeviceClient: class {
    configure() {}
    async exitChannel(channel: string) {
      device.events.push(`exit:${channel}`);
      device.running = false;
    }
    async sendKey(key: string) {
      device.events.push(`key:${key}`);
      if (key === 'Home') device.running = false;
    }
    async launchChannel(channel: string, args: Record<string, string>) {
      device.events.push(`launch:${channel}`);
      if (device.running) return; // ECP accepts launch but ignores new arguments.
      device.running = true;
      device.args = { ...args };
    }
  },
}));
vi.mock('../support-tools/mcp-server/client.js', () => ({
  HosannaDebuggerClient: class {
    async getConnectedApps() {
      return [{
        appId: 'client2', connected: device.running,
        metadata: { testRunId: device.args.hsTestRunId },
      }];
    }
    async executeCommand(_appId: string, command: string) {
      device.events.push(command);
      return {
        appId: 'client2', testRunId: device.args.hsTestRunId,
        platform: 'roku', phase: 'ready',
      };
    }
    close() {}
  },
}));

describe('initial Roku test launch', () => {
  let cwd: string;
  let runtime: HosannaTestRuntime | undefined;
  const config = (): HosannaTestConfig => ({
    cwd, appName: 'client2', platform: 'roku', target: 'device',
    roku: { ip: '192.0.2.10' }, timeoutMs: 1_000, video: false,
    artifactDirectory: 'artifacts', secrets: { password: envSecret('HOSANNA_TEST_STARTUP_SECRET') },
    ports: { management: 49120, webApp: 49121, deviceApp: 49122, extension: 49140 },
  });

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-roku-launcher-test-'));
    device.events = [];
    device.args = {};
    device.running = false;
    device.deploymentCode = 0;
    device.debuggerClose.mockClear();
    vi.stubEnv('HS_TEST_DEBUG_HOST', '192.0.2.20');
    vi.stubEnv('HS_TEST_TIMEOUT_MS', '1000');
    vi.stubEnv('HOSANNA_TEST_STARTUP_SECRET', 'test-secret-value');
    const existsSync = fs.existsSync.bind(fs);
    // Source tests have no adjacent built CLI; the spawned process is simulated.
    vi.spyOn(fs, 'existsSync').mockImplementation(file =>
      file === path.resolve(__dirname, '../cli.js') || existsSync(file));
  });

  afterEach(async () => {
    await runtime?.stop();
    runtime = undefined;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('replaces the installer-started instance with the current test session', async () => {
    runtime = await launchHosannaTestApp(config());

    expect(device.events.slice(0, 4)).toEqual(['deployment-exit', 'exit:dev', 'key:Home', 'launch:dev']);
    expect(device.args).toEqual({
      hsTestMode: 'true', hsTestRunId: runtime.descriptor.testRunId,
      hsTestPlatform: 'roku', hsTestDebugHost: '192.0.2.20',
      hsTestWebAppPort: '49121', hsTestDeviceAppPort: '49122', hsTestManagementPort: '49120',
    });
    expect(device.events).toContain('GetTestStatus');
  });

  it('clears the deployment timeout timer once hst run exits so Vitest teardown does not hang', async () => {
    vi.stubEnv('HS_TEST_TIMEOUT_MS', '90000');
    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');

    runtime = await launchHosannaTestApp({ ...config(), timeoutMs: 90_000 });

    const deployTimerCallIndex = setTimeoutSpy.mock.calls.findIndex(([, ms]) => ms === 90_000);
    expect(deployTimerCallIndex).toBeGreaterThanOrEqual(0);
    const deployTimerHandle = setTimeoutSpy.mock.results[deployTimerCallIndex]?.value;
    expect(clearTimeoutSpy).toHaveBeenCalledWith(deployTimerHandle);
  });

  it('preserves redacted native diagnostics on failed deployment without launching', async () => {
    device.deploymentCode = 1;
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(launchHosannaTestApp(config())).rejects.toThrow('hst failed to deploy');

    expect(device.events).toEqual(['deployment-exit']);
    expect(device.debuggerClose).toHaveBeenCalledOnce();
    expect(device.log).toBeUndefined();
    const artifactRoot = path.join(cwd, 'artifacts');
    const runIds = fs.readdirSync(artifactRoot);
    expect(runIds).toHaveLength(1);
    const logPath = path.join(artifactRoot, runIds[0], 'roku-device', 'startup-logs.jsonl');
    expect(fs.readFileSync(logPath, 'utf8')).toContain('startup <secret:HOSANNA_TEST_STARTUP_SECRET>');
    expect(fs.readFileSync(logPath, 'utf8')).not.toContain('test-secret-value');
    expect(fs.statSync(logPath).mode & 0o777).toBe(0o600);
    expect(warning).toHaveBeenCalledWith(expect.stringContaining(logPath));
  });

  it('keeps the deployment error and closes the debugger if saving diagnostics fails', async () => {
    device.deploymentCode = 1;
    const openSync = fs.openSync.bind(fs);
    vi.spyOn(fs, 'openSync').mockImplementation((file, flags, mode) => {
      if (String(file).endsWith('startup-logs.jsonl')) throw new Error('artifact write denied');
      return openSync(file, flags, mode);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(launchHosannaTestApp(config())).rejects.toThrow('hst failed to deploy');
    expect(device.debuggerClose).toHaveBeenCalledOnce();
    expect(device.log).toBeUndefined();
    expect(fs.existsSync(path.join(os.tmpdir(), 'hosanna-vitest-49120.lock'))).toBe(false);
  });
});
