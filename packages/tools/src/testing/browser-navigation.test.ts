import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HosannaTestClient } from './client';
import { launchHosannaTestApp } from './launcher';
import type { HosannaTestConfig, HosannaTestRuntime } from './types';

const navigation = vi.hoisted(() => ({ loadMs: 0, url: 'http://localhost:49290/', completed: 0 }));

vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(),
  spawn: () => Object.assign(new EventEmitter(), {
    stdout: new EventEmitter(), stderr: new EventEmitter(), exitCode: null, signalCode: null,
  }),
}));
vi.mock('../lib/port-utils.js', () => ({ checkPortInUse: async () => false }));
vi.mock('../support-tools/dev-runner.js', () => ({ waitForPort: async () => {} }));
vi.mock('../support-tools/command-debugger.js', () => ({
  startCommandDebugger: () => ({ close: async () => {} }),
}));
vi.mock('../support-tools/mcp-server/client.js', () => ({
  HosannaDebuggerClient: class {
    async getConnectedApps() {
      return [{
        appId: 'navigation-test', connected: true,
        metadata: { testRunId: new URL(navigation.url).searchParams.get('hsTestRunId') },
      }];
    }
    async executeCommand() {
      return {
        appId: 'navigation-test', phase: 'ready',
        testRunId: new URL(navigation.url).searchParams.get('hsTestRunId'),
      };
    }
    close() {}
  },
}));
vi.mock('playwright', () => {
  const page = {
    url: () => navigation.url,
    isClosed: () => false,
    on: () => {},
    video: () => undefined,
    // A controlled Page transport models Playwright's 30s default and waits
    // for load. Fake time proves caller policy without requiring a browser
    // binary in the tools unit suite or spending 40s on each navigation.
    goto: (url: string, options?: { timeout?: number }) => new Promise<void>((resolve, reject) => {
      const timeoutMs = options?.timeout ?? 30_000;
      const timeout = setTimeout(() => {
        clearTimeout(load);
        reject(new Error(`Navigation timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      const load = setTimeout(() => {
        clearTimeout(timeout);
        navigation.url = url;
        navigation.completed++;
        resolve();
      }, navigation.loadMs);
    }),
  };
  const context = { pages: () => [page], close: async () => {} };
  return { chromium: {
    launchPersistentContext: async () => context,
    connectOverCDP: async () => ({ contexts: () => [context], close: async () => {} }),
  } };
});

describe('browser lifecycle navigation timeout', () => {
  let cwd: string;
  let runtime: HosannaTestRuntime | undefined;
  let client: HosannaTestClient | undefined;
  const config = (timeoutMs?: number): HosannaTestConfig => ({
    cwd, appName: 'navigation-test', platform: 'browser', target: 'web',
    timeoutMs, video: false,
    ports: { management: 49250, webApp: 49251, deviceApp: 49252, extension: 49280, vite: 49290, browser: 49300 },
  });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('HS_TEST_TIMEOUT_MS', '');
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-navigation-test-'));
    navigation.loadMs = 0;
    navigation.completed = 0;
    const existsSync = fs.existsSync.bind(fs);
    vi.spyOn(fs, 'existsSync').mockImplementation(file =>
      file === path.resolve(__dirname, '../cli.js') || existsSync(file));
  });

  afterEach(async () => {
    await vi.runAllTimersAsync();
    await client?.close();
    await runtime?.stop();
    client = undefined;
    runtime = undefined;
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.useRealTimers();
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  async function start(config: HosannaTestConfig): Promise<HosannaTestRuntime> {
    runtime = await launchHosannaTestApp(config);
    return runtime;
  }

  async function prepare(stage: string, config: HosannaTestConfig): Promise<() => Promise<unknown>> {
    if (stage === 'initial launch') return () => start(config);
    const started = start(config);
    await vi.runAllTimersAsync();
    await started;
    if (stage === 'runtime relaunch') return () => runtime!.relaunch({ deepLink: { rig: 'next' } });
    client = new HosannaTestClient(runtime!.descriptor, config);
    return () => client!.app.deepLink({ rig: 'next' });
  }

  for (const stage of ['initial launch', 'runtime relaunch', 'client deep link']) {
    it.each([
      { label: 'configured 90s', configured: 90_000, environment: '' },
      { label: 'default 60s', configured: undefined, environment: '' },
      { label: 'environment override', configured: 250, environment: '90000' },
    ])(`${stage} honors $label beyond Playwright's default`, async ({ configured, environment }) => {
      vi.stubEnv('HS_TEST_TIMEOUT_MS', environment);
      const navigate = await prepare(stage, config(configured));
      navigation.loadMs = 40_000;
      let result: 'pending' | 'loaded' | Error = 'pending';
      const pending = navigate().then(() => { result = 'loaded'; }, error => { result = error; });
      await vi.advanceTimersByTimeAsync(30_001);
      expect(result).toBe('pending');
      await vi.advanceTimersByTimeAsync(9_999);
      await vi.runAllTimersAsync();
      await pending;
      expect(result).toBe('loaded');
    });

    it(`${stage} rejects at a smaller configured limit without completing load`, async () => {
      const navigate = await prepare(stage, config(250));
      const completed = navigation.completed;
      navigation.loadMs = 1_000;
      let error: Error | undefined;
      const pending = navigate().catch(value => { error = value; });
      await vi.advanceTimersByTimeAsync(249);
      expect(error).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(error?.message).toBe('Navigation timed out after 250ms');
      await pending;
      expect(navigation.completed).toBe(completed);
    });
  }
});
