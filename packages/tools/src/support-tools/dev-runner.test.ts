import { describe, it, expect, afterAll, afterEach, beforeEach, vi } from 'vitest';
import fs from 'fs';
import net from 'net';
import path from 'path';
import os from 'os';
import { EventEmitter } from 'events';
import type { ChildProcess } from 'child_process';
import { startCommandDebugger } from './command-debugger';
import {
  checkExistingDebugger,
  resolveViteDevCommand,
  runDevProcesses,
  runStructuredDevCommand,
} from './dev-runner';

// Mock chokidar (support both default.watch and named watch for ESM/CJS)
vi.mock('chokidar', () => {
  const watchFn = vi.fn(() => ({ on: vi.fn() }));
  return {
    default: { watch: watchFn },
    watch: watchFn,
  };
});

// Mock generation functions
vi.mock('../generation/generation-utils', () => ({
  generateAll: vi.fn(() => Promise.resolve()),
  debounceHandler: vi.fn((fn) => fn),
  handleFileChange: vi.fn(),
  ChangeType: {
    Add: 'add',
    Change: 'change',
    Unlink: 'unlink',
  },
}));

// Use a different port range than command-debugger.test.ts (59250-59253) to avoid EADDRINUSE
const DEV_RUNNER_MANAGEMENT_PORT = 59150;
const MANAGEMENT_PORT = 59350;
const BASE_URL = `http://localhost:${MANAGEMENT_PORT}`;

describe('dev-runner', () => {
  let debuggerInstance: ReturnType<typeof startCommandDebugger> | null = null;

  afterAll(async () => {
    if (debuggerInstance?.close) {
      await debuggerInstance.close();
      debuggerInstance = null;
    }
  });
  describe('checkExistingDebugger', () => {
    it('should return false when management API is not available', async () => {
      const portNoDebugger = 59999;
      const result = await checkExistingDebugger(portNoDebugger);
      expect(result).toBe(false);
    });

    it('should not detect debugger when management API is not available (fetch)', async () => {
      const portNoDebugger = 59999;
      try {
        const response = await fetch(`http://localhost:${portNoDebugger}/connected-apps`, {
          signal: AbortSignal.timeout(500),
        });
        expect(response.ok).toBe(false);
      } catch (error) {
        expect(error).toBeDefined();
      }
    });

    it('should detect existing debugger when management API responds', async () => {
      debuggerInstance = startCommandDebugger({
        managementPort: MANAGEMENT_PORT,
        webAppPort: 59351,
        deviceAppPort: 59352,
        extensionPort: 59353,
      });

      await new Promise((resolve) => setTimeout(resolve, 100));

      const response = await fetch(`${BASE_URL}/connected-apps`);
      expect(response.ok).toBe(true);
    });

    it('should return true when debugger is running (checkExistingDebugger)', async () => {
      const result = await checkExistingDebugger(MANAGEMENT_PORT);
      expect(result).toBe(true);
    });
  });

  describe('multi-app mode detection', () => {
    it('should use existing debugger when detected', async () => {
      // Assumes "should detect existing debugger" ran first and started the debugger.
      // Just verify the management API is accessible.
      const response = await fetch(`${BASE_URL}/connected-apps`, {
        signal: AbortSignal.timeout(2000),
      });
      expect(response.ok).toBe(true);
    });
  });

  describe('target Vite composition', () => {
    it('resolves the app-local Vite executable and target config as structured arguments', () => {
      const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-runner-vite-config-'));
      try {
        fs.writeFileSync(path.join(cwd, 'vite.web.config.ts'), 'export default {};');
        expect(resolveViteDevCommand({
          cwd,
          vitePort: 5173,
          viteConfig: 'vite.web.config.ts',
          resolveViteExecutable: () => '/project/node_modules/vite/bin/vite.js',
        })).toEqual({
          command: process.execPath,
          args: [
            '/project/node_modules/vite/bin/vite.js',
            '--config', 'vite.web.config.ts',
            '--port', '5173',
          ],
        });
        expect(() => resolveViteDevCommand({
          cwd,
          vitePort: 5173,
          viteConfig: '../untrusted.config.ts',
        })).toThrow(/safe project-relative path/);
      } finally {
        fs.rmSync(cwd, { recursive: true, force: true });
      }
    });

    it('keeps a normalized planner override as one executable and argument vector', () => {
      expect(resolveViteDevCommand({
        vitePort: 5173,
        devCommand: {
          command: 'npm',
          args: ['run', 'dev:web', '--', '--mode', 'a; touch must-not-run'],
        },
      })).toEqual({
        command: 'npm',
        args: ['run', 'dev:web', '--', '--mode', 'a; touch must-not-run'],
      });
    });

    it('spawns the command with shell:false and preserves argument boundaries', async () => {
      const child = new EventEmitter() as unknown as ChildProcess;
      const spawnProcess = vi.fn(() => {
        queueMicrotask(() => child.emit('exit', 0, null));
        return child;
      });

      await runStructuredDevCommand(
        'npm',
        ['run', 'dev:web', '--', 'value with spaces; still one argument'],
        { cwd: '/project', env: { HS_PLATFORM: 'web' } },
        spawnProcess,
      );

      expect(spawnProcess).toHaveBeenCalledWith(
        'npm',
        ['run', 'dev:web', '--', 'value with spaces; still one argument'],
        expect.objectContaining({
          cwd: '/project',
          shell: false,
          stdio: 'inherit',
          env: expect.objectContaining({ HS_PLATFORM: 'web' }),
        }),
      );
    });
  });

  describe('TCP fallback when management port is in use', () => {
    const originalCwd = process.cwd();
    let tmpDir: string;
    let tcpServer: net.Server | null = null;

    beforeEach(() => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dev-runner-tcp-fallback-'));
      fs.mkdirSync(path.join(tmpDir, 'build-config'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, 'build-config', 'dev.web.json'),
        JSON.stringify({ remoteDebug: { isStartServerByDefault: true } }),
        'utf8'
      );
      process.chdir(tmpDir);
    });

    afterEach(async () => {
      process.chdir(originalCwd);
      if (tcpServer) {
        await new Promise<void>((resolve) => { tcpServer!.close(() => resolve()); });
        tcpServer = null;
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    it('should use TCP fallback when port 59150 is in use but does not speak HTTP', async () => {
      // Simulate: port in use by something that doesn't respond to HTTP (e.g. debugger still starting).
      // _testOverrideCheckExisting returns false (HTTP check); checkPortInUse(59150) returns true.
      tcpServer = net.createServer((socket) => socket.end());
      await new Promise<void>((resolve, reject) => {
        tcpServer!.listen(DEV_RUNNER_MANAGEMENT_PORT, '127.0.0.1', () => resolve());
        tcpServer!.on('error', reject);
      });

      const consoleSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
      // runDevProcesses ends with concurrently().result.then(() => process.exit(0)); mock exit so the test can assert
      const mockExit = vi.spyOn(process, 'exit').mockImplementation(() => {});

      await runDevProcesses({
        cwd: tmpDir,
        vitePort: 5180,
        _testOverrideCheckExisting: async () => false, // Force TCP fallback path
        _testResolveViteExecutable: () => '/project/node_modules/vite/bin/vite.js',
        _testRunDevCommand: vi.fn(async () => undefined),
      });

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('Debugger port 59150 is in use')
      );
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('This app will use that debugger')
      );

      consoleSpy.mockRestore();
      mockExit.mockRestore();
    });
  });
});
