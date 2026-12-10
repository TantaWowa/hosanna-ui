import path from 'path';
import fs from 'fs';
import readline from 'readline';
import { createStackResolverTransform } from './roku-stack-resolver.js';
import {
  killExistingTcpConnections,
  startTcpLogOutput,
  type TcpLogStreamConnection,
} from '../device/log-stream.js';
import type { LineTransform } from '../device/types.js';
import {
  formatDeployError,
  mask,
  performDeploy,
  type ResolvedDeployParams,
} from '../device/drivers/roku-driver.js';
export { formatDeployError, mask, performDeploy };
export type { ResolvedDeployParams };

export type RunRokuOptions = {
  cwd?: string;
  ip?: string;
  installerPassword?: string; // ROKU_DEVPASSWORD
  appPackage?: string; // path to existing .zip file OR folder to deploy
  sourceRoot?: string; // default: 'src' - used when deploying a folder
  sourceMapRoot?: string; // override for source map resolution (pkg:/ path root); defaults derived from sourceRoot/appPackage
  files?: string[]; // default: ['*', '*.*', '**/*.*'] - used when deploying a folder
  logs?: boolean; // pipe logs to terminal (if supported)
  logOutput?: boolean; // connect to telnet and pipe log output
  applySourceMapToPaths?: boolean; // when logOutput is true, resolve stack traces via source maps (default: true)
  dotenv?: boolean; // load .env from cwd if present
  deployTimeoutMs?: number; // timeout passed to roku-deploy
  logConnectTimeoutMs?: number; // telnet log socket connect timeout
  deleteInstalledChannel?: boolean; // delete before deployment when true; defaults to false
};

const LOG_MODE_HINT = 'Press r to redeploy, CTRL+C to quit.';

export async function runRoku(opts: RunRokuOptions): Promise<void> {
  const cwd = opts.cwd ?? process.cwd();

  // Detect test environment to skip infinite waits and allow errors to propagate
  const isTestEnv = process.env.VITEST !== undefined ||
                    process.env.NODE_ENV === 'test' ||
                    process.env.CI === 'true' ||
                    process.argv.some(arg => arg.includes('vitest') || arg.includes('jest'));

  if (opts.dotenv) {
    try {
      const dotenv = await import('dotenv');
      dotenv.config({ path: path.resolve(cwd, '.env') });
    } catch {
      // dotenv is optional
    }
  }

  // Resolve environment variables
  const ip = opts.ip || process.env.ROKU_IP;
  const installerPassword = opts.installerPassword || process.env.ROKU_DEVPASSWORD;

  // Validate required parameters
  if (!ip) {
    throw new Error('Roku device IP is required. Set ROKU_IP environment variable or use --ip flag.');
  }
  if (!installerPassword) {
    throw new Error('Roku installer password is required. Set ROKU_DEVPASSWORD environment variable or use --installer-password flag.');
  }

  // Validate that only one of appPackage or sourceRoot is provided
  if (opts.appPackage && opts.sourceRoot) {
    throw new Error('Cannot specify both appPackage and sourceRoot. Use only one.');
  }
  if (!opts.appPackage && !opts.sourceRoot) {
    throw new Error('Must specify either appPackage or sourceRoot.');
  }

  // Enable verbose logging if requested
  if (opts.logs) {
    process.env.DEBUG = 'roku-deploy:*';
    // Also try setting log level if roku-deploy supports it
    process.env.ROKU_DEPLOY_LOG_LEVEL = 'debug';
  }

  console.info('🚀 Deploying Roku app...');
  console.info(`  - Device IP: ${ip}`);
  console.info(`  - Password: ${mask(installerPassword)}`);
  if (opts.logs) {
    console.info(`  - Logging: enabled`);
  }
  if (opts.logOutput) {
    console.info(`  - Log output: enabled (telnet to ${ip}:8085)`);
  }

  // Handle telnet log output if requested
  let telnetCleanup: (() => void) | null = null;
  let telnetSocket: TcpLogStreamConnection['socket'] | null = null;
  let telnetConnected = false;
  const ROKU_TELNET_PORT = 8085;
  let lineTransform: LineTransform | undefined;
  let signalHandler: (() => void) | null = null;
  let deploySucceeded = false;

  const removeSignalHandlers = () => {
    if (!signalHandler) return;
    process.removeListener('SIGINT', signalHandler);
    process.removeListener('SIGTERM', signalHandler);
    signalHandler = null;
  };

  if (opts.logOutput) {
    // Resolve source root for source map resolution (when applySourceMapToPaths is true)
    // pkg:/components/foo.brs maps to sourceRootForMaps/components/foo.brs
    let sourceRootForMaps: string | undefined;
    if (opts.applySourceMapToPaths !== false) {
      if (opts.sourceMapRoot) {
        sourceRootForMaps = path.isAbsolute(opts.sourceMapRoot)
          ? opts.sourceMapRoot
          : path.resolve(cwd, opts.sourceMapRoot);
      } else if (opts.sourceRoot) {
        sourceRootForMaps = path.resolve(cwd, opts.sourceRoot);
      } else if (opts.appPackage) {
        const appPath = path.resolve(cwd, opts.appPackage);
        if (fs.existsSync(appPath) && fs.statSync(appPath).isDirectory()) {
          const srcSubdir = path.join(appPath, 'src');
          const componentsInSrc = path.join(srcSubdir, 'components');
          const hasMapsInSrc =
            fs.existsSync(componentsInSrc) &&
            fs.readdirSync(componentsInSrc).some(f => f.endsWith('.brs.map'));
          sourceRootForMaps = hasMapsInSrc ? srcSubdir : appPath;
        } else {
          sourceRootForMaps = path.resolve(cwd, 'platforms/roku/src');
        }
      } else {
        sourceRootForMaps = path.resolve(cwd, 'platforms/roku/src');
      }
    }
    if (sourceRootForMaps) {
      console.info(`  - Source map root: ${sourceRootForMaps}`);
    }
    lineTransform = sourceRootForMaps ? createStackResolverTransform(sourceRootForMaps) : undefined;

    // Kill any existing telnet connections first
    killExistingTcpConnections(ip, ROKU_TELNET_PORT);

    // Start telnet connection
    const telnet = startTcpLogOutput(ip, ROKU_TELNET_PORT, {
      lineTransform,
      connectTimeoutMs: opts.logConnectTimeoutMs,
    });
    telnetCleanup = telnet.cleanup;
    telnetSocket = telnet.socket;
    telnetSocket.on('connect', () => { telnetConnected = true; });
    telnetSocket.on('close', () => { telnetConnected = false; });
    telnetSocket.on('end', () => { telnetConnected = false; });

    // Set up signal handlers for cleanup
    signalHandler = () => {
      if (telnetCleanup) {
        console.info('\n📡 Stopping log output...');
        telnetCleanup();
        telnetCleanup = null;
        telnetSocket = null;
        telnetConnected = false;
        // Remove signal handlers after cleanup to prevent double cleanup
        removeSignalHandlers();
        // Exit the process after cleanup (skip in test environments)
        if (!isTestEnv) {
          process.exit(0);
        }
      }
    };

    process.on('SIGINT', signalHandler);
    process.on('SIGTERM', signalHandler);
  }

  const deployParams: ResolvedDeployParams = {
    ip,
    installerPassword,
    cwd,
    opts,
  };

  try {
    await performDeploy(deployParams);
    deploySucceeded = true;
    console.info('✅ App deployed successfully!');
  } catch (err) {
    const formatted = formatDeployError(err);
    // If logOutput is enabled, continue running logs even after deployment failure
    // In test environments, still throw the error so tests can verify error handling
    if (opts.logOutput && telnetCleanup && telnetSocket && telnetConnected && signalHandler && !isTestEnv) {
      console.error(`❌ Deploy failed\n\n${formatted}`);
      console.info(`\n📡 Continuing log output despite deployment failure. ${LOG_MODE_HINT}`);
      await enterLogMode({
        deployParams,
        ip,
        ROKU_TELNET_PORT,
        lineTransform,
        telnetRef: { get: () => ({ cleanup: telnetCleanup, socket: telnetSocket }), set: (t) => { telnetCleanup = t.cleanup; telnetSocket = t.socket; } },
        signalHandler,
      });
      return;
    }
    throw new Error(formatted);
  } finally {
    // If logOutput is enabled, keep the telnet connection open and wait for Ctrl+C
    // Skip in test environments to allow errors to propagate
    if (deploySucceeded && opts.logOutput && telnetCleanup && telnetSocket && signalHandler && !isTestEnv) {
      console.info(`\n📡 Running in log mode. ${LOG_MODE_HINT}`);

      await enterLogMode({
        deployParams,
        ip,
        ROKU_TELNET_PORT,
        lineTransform,
        telnetRef: { get: () => ({ cleanup: telnetCleanup, socket: telnetSocket }), set: (t) => { telnetCleanup = t.cleanup; telnetSocket = t.socket; } },
        signalHandler,
      });
      // eslint-disable-next-line no-unsafe-finally
      return;
    }

    // Clean up telnet connection if it was started (only if not in log mode)
    removeSignalHandlers();
    if (telnetCleanup) {
      telnetCleanup();
      telnetCleanup = null;
      telnetSocket = null;
      telnetConnected = false;
    }
  }
}

type LogModeParams = {
  deployParams: ResolvedDeployParams;
  ip: string;
  ROKU_TELNET_PORT: number;
  lineTransform: LineTransform | undefined;
  telnetRef: {
    get: () => { cleanup: (() => void) | null; socket: TcpLogStreamConnection['socket'] | null };
    set: (t: { cleanup: (() => void) | null; socket: TcpLogStreamConnection['socket'] | null }) => void;
  };
  signalHandler: () => void;
};

async function enterLogMode(params: LogModeParams): Promise<void> {
  const { deployParams, ip, ROKU_TELNET_PORT, lineTransform, telnetRef } = params;
  let keypressListener: ((str: string, key: readline.Key) => void) | null = null;
  let isRedeploying = false;

  const reconnectTelnet = () => {
    try {
      killExistingTcpConnections(ip, ROKU_TELNET_PORT);
      const telnet = startTcpLogOutput(ip, ROKU_TELNET_PORT, {
        lineTransform,
        connectTimeoutMs: deployParams.opts.logConnectTimeoutMs,
      });
      telnetRef.set({ cleanup: telnet.cleanup, socket: telnet.socket });
      telnet.socket.on('close', handleSocketClose);
      telnet.socket.on('error', () => {});
    } catch (err) {
      console.error(`  - Failed to reconnect: ${err}`);
      setTimeout(reconnectTelnet, 5000);
    }
  };

  const handleSocketClose = () => {
    if (isRedeploying) return; // Intentional close during redeploy
    const ref = telnetRef.get();
    if (!ref.cleanup) return; // Already cleaned up (e.g. user exited)
    console.info('  - Telnet connection closed. Reconnecting...');
    setTimeout(reconnectTelnet, 2000);
  };

  const ref = telnetRef.get();
  ref.socket?.on('close', handleSocketClose);

  if (process.stdin.isTTY) {
    process.stdin.resume();
    readline.emitKeypressEvents(process.stdin);
    if (process.stdin.setRawMode) {
      process.stdin.setRawMode(true);
    }
  }

  const waitForKeypress = (): Promise<'exit' | 'rerun'> =>
    new Promise((resolve) => {
      keypressListener = (str: string, key: readline.Key) => {
        if (key?.ctrl && key?.name === 'c') {
          resolve('exit');
        } else if (key?.name === 'r' || str === 'r' || str === 'R') {
          resolve('rerun');
        }
      };
      process.stdin.on('keypress', keypressListener);
    });

  while (true) {
    const action = await waitForKeypress();

    if (keypressListener) {
      process.stdin.off('keypress', keypressListener);
      keypressListener = null;
    }

    if (action === 'exit') {
      if (process.stdin.setRawMode) {
        process.stdin.setRawMode(false);
      }
      params.signalHandler();
      return;
    }

    // Redeploy
    isRedeploying = true;
    const refBefore = telnetRef.get();
    if (refBefore.cleanup) {
      refBefore.cleanup();
      telnetRef.set({ cleanup: null, socket: null });
    }

    console.info('\n🔄 Redeploying...');
    try {
      await performDeploy(deployParams);
      console.info('✅ App deployed successfully!');
    } catch (err) {
      console.error(formatDeployError(err));
    }

    // Reconnect telnet
    isRedeploying = false;
    reconnectTelnet();
    const refAfter = telnetRef.get();
    refAfter.socket?.on('close', handleSocketClose);

    console.info(`\n📡 Running in log mode. ${LOG_MODE_HINT}`);
  }
}
