import path from 'path';
import fs from 'fs';
import net from 'net';
import { spawn, type ChildProcess } from 'child_process';
import * as chokidar from 'chokidar';
import { generateAll, debounceHandler, handleFileChange, ChangeType } from '../generation/generation-utils.js';
import { GenerationMode } from '../generation/struct-generator.js';
import { startCommandDebugger } from './command-debugger.js';
import { checkPortInUse } from '../lib/port-utils.js';
import { checkExistingDebugger } from '../lib/debugger-probe.js';
import { resolveBuildConfig } from './build-config-resolver.js';
import { splitCommandLine, type StructuredRunCommand } from '../run/planner.js';
import { resolveAppLocalViteExecutable } from '../run/web-build.js';

export interface DevCommandRunOptions {
  cwd: string;
  env: NodeJS.ProcessEnv | Record<string, string | undefined>;
}

export type DevCommandRunner = (
  command: string,
  args: string[],
  options: DevCommandRunOptions,
) => Promise<void>;

type SpawnProcess = (
  command: string,
  args: readonly string[],
  options: Parameters<typeof spawn>[2],
) => ChildProcess;

function shouldStartProxy(
  cwd: string,
  env: NodeJS.ProcessEnv | Record<string, string | undefined>,
): boolean {
  try {
    const cfg = resolveBuildConfig({
      cwd,
      env: env.HS_ENV ?? 'dev',
      platform: env.HS_PLATFORM ?? 'web',
      profile: env.HS_BUILD_PROFILE,
      allowProfileInProd: env.HS_ALLOW_PROFILE_IN_PROD === 'true',
      processEnv: env,
    }).config as { remoteDebug?: { isStartServerByDefault?: boolean } };
    return cfg.remoteDebug?.isStartServerByDefault ?? false;
  } catch {
    return false;
  }
}

export async function runDevProcesses(options?: {
  cwd?: string;
  vitePort?: number;
  webAppPort?: number;
  deviceAppPort?: number;
  extensionPort?: number;
  managementPort?: number;
  defaultClientType?: 'web' | 'device';
  appName?: string;
  /** Target-specific config that selects compile-time platform aliases. */
  viteConfig?: string;
  /** Parsed once by the run planner. When provided, this command owns its Vite config and port arguments. */
  devCommand?: StructuredRunCommand;
  env?: NodeJS.ProcessEnv | Record<string, string | undefined>;
  /** Defaults to true for CLI compatibility. Programmatic callers should pass false. */
  exitOnCompletion?: boolean;
  /** @internal For tests: override existing-debugger check (return false to force TCP fallback path) */
  _testOverrideCheckExisting?: () => Promise<boolean>;
  /** @internal For tests: replace the long-running structured command executor. */
  _testRunDevCommand?: DevCommandRunner;
  /** @internal For tests: replace app-local Vite resolution. */
  _testResolveViteExecutable?: (cwd: string) => string;
}) {
  const exitOnCompletion = options?.exitOnCompletion !== false;
  const cwd = path.resolve(options?.cwd ?? process.cwd());
  const devEnv: Record<string, string | undefined> = {
    ...process.env,
    ...options?.env,
    ...(options?.appName ? { VITE_HOSANNA_APP_NAME: options.appName } : {}),
  };
  // 1) Ensure initial generation completes before starting the dev server/debugger
  console.info('[run] Performing initial generation...');
  const rootFolder = path.resolve(cwd, 'src');
  const generatedFolder = path.resolve(cwd, 'src-generated');

  try {
    // Set quiet mode for generation
    process.env.HOSANNA_GENERATE_QUIET = '1';
    generateAll(rootFolder, generatedFolder, { mode: GenerationMode.Runtime });
    console.info('[run] Initial generation completed.');
  } catch (err) {
    console.error('[run] Initial generation failed. Aborting.', err);
    if (exitOnCompletion) {
      process.exit(1);
    }
    throw err;
  }

  // 2) Start watch mode directly (non-blocking)
  console.info('[generate] Initial generation completed. Watching for changes in ' + rootFolder + '...');
  const watcher = chokidar.watch(rootFolder, {
    persistent: true,
    ignoreInitial: true,
    ignored: [
      /(^|[/\\])\../, // ignore dotfiles
      /(^|[/\\])node_modules[/\\]/,
      /(^|[/\\])dist[/\\]/,
      /(^|[/\\])coverage[/\\]/,
      /(^|[/\\])\.git[/\\]/,
      /(^|[/\\])\.DS_Store$/,
      /\.d\.ts$/ // ignore type definition files
    ]
  });

  const watchOptions = {
    mode: GenerationMode.Runtime,
    generatedFolder,
  };

  watcher.on('add', (filePath: string) => debounceHandler(handleFileChange)(filePath, ChangeType.Add, rootFolder, watchOptions));
  watcher.on('change', (filePath: string) => debounceHandler(handleFileChange)(filePath, ChangeType.Change, rootFolder, watchOptions));
  watcher.on('unlink', (filePath: string) => debounceHandler(handleFileChange)(filePath, ChangeType.Unlink, rootFolder, watchOptions));

  // Expose app name to the app so it can use it when calling assign-port (multi-app; can use same value for appId and appName)
  if (options?.appName) {
    process.env.VITE_HOSANNA_APP_NAME = options.appName;
    console.info('[run] App name for multi-app: ' + options.appName + ' (VITE_HOSANNA_APP_NAME)');
  }

  // 3) Resolve one executable/argument vector. No shell parses this command.
  const vitePort = Number(options?.vitePort ?? devEnv.HOSANNA_VITE_PORT ?? 5173);
  const devCommand = resolveViteDevCommand({
    cwd,
    vitePort,
    viteConfig: options?.viteConfig,
    devCommand: options?.devCommand,
    resolveViteExecutable: options?._testResolveViteExecutable,
    viteCommand: devEnv.HOSANNA_VITE_CMD,
  });

  const wantsProxy = shouldStartProxy(cwd, devEnv);
  const webAppPort = options?.webAppPort ?? 59151;
  const deviceAppPort = options?.deviceAppPort ?? 59152;
  const extensionPort = options?.extensionPort ?? 59153;
  const managementPort = options?.managementPort ?? 59150;

  // Check if an existing debugger is already running (for multi-app support)
  let useExistingDebugger = false;
  let startProxy = wantsProxy;

  if (wantsProxy) {
    const existingDebugger = options?._testOverrideCheckExisting
      ? await options._testOverrideCheckExisting()
      : await checkExistingDebugger(managementPort);
    if (existingDebugger) {
      console.info('[run] ✅ Existing command debugger detected on port ' + managementPort);
      console.info('[run]    This app will connect to the existing debugger (multi-app mode)');
      useExistingDebugger = true;
      startProxy = false; // Don't start a new debugger, use existing one
    } else if (await checkPortInUse(managementPort)) {
      // TCP fallback: management port in use (e.g. debugger still starting) — assume debugger is running
      console.info('[run] Debugger port ' + managementPort + ' is in use — a debugger is already running.');
      console.info('[run] This app will use that debugger (multi-app mode).');
      useExistingDebugger = true;
      startProxy = false;
    }
  }

  // Check if any required ports are already in use
  const portsToCheck: Array<{ port: number; name: string }> = [
    { port: vitePort, name: 'Vite dev server' }
  ];
  // Only check debugger ports if we're starting our own debugger (not using existing)
  if (startProxy) {
    portsToCheck.push(
      { port: managementPort, name: 'Command debugger (Management API)' },
      { port: webAppPort, name: 'Command debugger (Web - base)' },
      { port: deviceAppPort, name: 'Command debugger (Device - base)' },
      { port: extensionPort, name: 'Command debugger (Extension)' }
    );
  }

  const portsInUse: Array<{ port: number; name: string }> = [];
  for (const { port, name } of portsToCheck) {
    if (await checkPortInUse(port)) {
      portsInUse.push({ port, name });
    }
  }

  if (portsInUse.length > 0) {
    console.error('[run] ❌ Error: One or more ports are already in use:');
    for (const { port, name } of portsInUse) {
      console.error(`[run]    • Port ${port} (${name})`);
    }
    console.error('[run] Please free these ports or use different ports and try again.');
    if (exitOnCompletion) {
      process.exit(1);
      return;
    }
    throw new Error(`One or more required ports are already in use: ${portsInUse.map(({ port }) => port).join(', ')}`);
  }

  console.info('[run] Starting development environment...');
  console.info('[run] • Web app: starting Vite dev server (see "vite" logs for URL)');
  console.info('[run] • Generator: starting in watch mode');
  if (startProxy) {
    console.info('[run] • Command debugger: enabled (starting WebSocket proxy with multi-app support)');
  } else if (useExistingDebugger) {
    console.info('[run] • Command debugger: using existing debugger at http://localhost:' + managementPort);
  } else {
    console.info('[run] • Command debugger: disabled (set assets/meta/debug-flags.dev.json -> remoteDebug.isStartServerByDefault = true to enable)');
  }

  if (startProxy) {
    console.info('[dev] Starting command debugger proxy...');
    const defaultClientType = options?.defaultClientType ?? 'web';
    // Start debugger directly (non-blocking)
    startCommandDebugger({
      webAppPort,
      deviceAppPort,
      extensionPort,
      managementPort,
      defaultClientType,
      defaultAppName: options?.appName,
    });
  }

  // 4) Start readiness waiters in background
  const readiness: Promise<void>[] = [];
  const viteReady = waitForPort(vitePort, '127.0.0.1', 60000)
    .then(() => console.info(`[run] Web app ready: http://localhost:${vitePort}`))
    .catch(() => console.info(`[run] Web app not ready yet (still waiting on port ${vitePort})`));
  readiness.push(viteReady);

  if (startProxy) {
    // Starting our own debugger - wait for all ports
    const ports = [managementPort, webAppPort, deviceAppPort, extensionPort];
    const labels = ['Management API', 'Web (base)', 'Device (base)', 'Extension'];
    const protocols = ['http', 'ws', 'ws', 'ws'];
    ports.forEach((p, i) => {
      const pReady = waitForPort(p, '127.0.0.1', 60000)
        .then(() => console.info(`[run] Command debugger ${labels[i]} endpoint ready: ${protocols[i]}://localhost:${p}`))
        .catch(() => console.info(`[run] Command debugger ${labels[i]} endpoint not ready yet (waiting on port ${p})`));
      readiness.push(pReady);
    });
  } else if (useExistingDebugger) {
    // Using existing debugger - it's already ready, just log the management endpoint
    console.info(`[run] Command debugger Management API already available: http://localhost:${managementPort}`);
  }

  // 5) Once everything we care about is ready, log a single summary line
  Promise.allSettled(readiness).then(() => {
    if (startProxy) {
      console.info('[run] All dev services ready: generator (watch), web app, and command debugger.');
    } else if (useExistingDebugger) {
      console.info('[run] All dev services ready: generator (watch), web app (using existing command debugger).');
    } else {
      console.info('[run] Dev services ready: generator (watch) and web app.');
    }
  });

  // 6) Launch Vite/custom dev command directly with shell:false. The generator
  // watcher and debugger already run in this process.
  const result = (options?._testRunDevCommand ?? runStructuredDevCommand)(
    devCommand.command,
    devCommand.args,
    { cwd, env: devEnv },
  );

  if (!exitOnCompletion) {
    return result;
  }

  result
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

export function resolveViteDevCommand(options: {
  vitePort: number;
  viteConfig?: string;
  cwd?: string;
  devCommand?: StructuredRunCommand;
  resolveViteExecutable?: (cwd: string) => string;
  /** Back-compatible direct override. Parsed into executable/arguments without a shell. */
  viteCommand?: string;
}): StructuredRunCommand {
  if (!Number.isInteger(options.vitePort) || options.vitePort < 1 || options.vitePort > 65_535) {
    throw new Error(`Invalid Vite port: ${String(options.vitePort)}`);
  }
  if (options.devCommand) {
    const command = options.devCommand.command.trim();
    if (!command) throw new Error('The development command must contain an executable.');
    return { command, args: [...options.devCommand.args] };
  }
  const config = options.viteConfig?.trim();
  const cwd = path.resolve(options.cwd ?? process.cwd());
  if (config) {
    if (
      path.isAbsolute(config) ||
      !/^[A-Za-z0-9._/-]+$/.test(config) ||
      config.split(/[\\/]/).includes('..')
    ) {
      throw new Error(`Vite config must be a safe project-relative path: ${config}`);
    }
    const configPath = path.resolve(cwd, config);
    const relative = path.relative(cwd, configPath);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Vite config must stay inside the host project: ${config}`);
    }
    if (!fs.existsSync(configPath)) {
      throw new Error(`Target Vite config does not exist: ${config}`);
    }
  }

  const viteArgs = [
    ...(config ? ['--config', config] : []),
    '--port', String(options.vitePort),
  ];
  const legacyCommand = options.viteCommand ?? process.env.HOSANNA_VITE_CMD;
  if (legacyCommand?.trim()) {
    const tokens = splitCommandLine(legacyCommand);
    if (tokens.length === 0) throw new Error('HOSANNA_VITE_CMD must contain an executable.');
    return { command: tokens[0]!, args: [...tokens.slice(1), ...viteArgs] };
  }

  const viteExecutable = (options.resolveViteExecutable ?? resolveAppLocalViteExecutable)(cwd);
  return {
    command: process.execPath,
    args: [viteExecutable, ...viteArgs],
  };
}

export function runStructuredDevCommand(
  command: string,
  args: string[],
  options: DevCommandRunOptions,
  spawnProcess: SpawnProcess = spawn,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawnProcess(command, args, {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      stdio: 'inherit',
      shell: false,
    });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(
        `${path.basename(command)} exited ${signal ? `after signal ${signal}` : `with code ${String(code)}`}.`,
      ));
    });
  });
}

// Re-export for tests and other code that import from dev-runner (CLI imports from debugger-probe directly)
export { checkExistingDebugger } from '../lib/debugger-probe.js';

export function waitForPort(port: number, host = '127.0.0.1', timeoutMs = 30000): Promise<void> {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const tryConnect = () => {
      const socket = net.connect({ port, host }, () => {
        socket.end();
        resolve();
      });
      socket.on('error', () => {
        socket.destroy();
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error('timeout'));
        } else {
          setTimeout(tryConnect, 500);
        }
      });
    };
    tryConnect();
  });
}
