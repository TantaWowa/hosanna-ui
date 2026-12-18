import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import readline from 'readline';
import { deploy, publish, deleteInstalledChannel as deleteRokuChannel, type RokuDeployOptions as LibraryDeployOptions } from 'roku-deploy';
import { LogLevel } from 'roku-deploy/dist/Logger';
import type { Device, DeviceDiscoveryOptions, DeviceDriver, DeviceRunOptions, LogStreamHandle } from '../types.js';
import { loadDevicesFile, mergeDevices } from '../devices-file.js';
import { killExistingTcpConnections, startTcpLogOutput } from '../log-stream.js';
import { discoverRokus, fetchRokuDeviceInfo } from '../discovery/roku-ssdp.js';
import { rokuFrameworkNotices } from '../../lib/roku-framework-notices.js';

const ROKU_TELNET_PORT = 8085;
const DEFAULT_ROKU_DEPLOY_TIMEOUT_MS = 30_000;
const UPDATE_CHECK_REQUIRED_MSG = `Your device needs to check for updates before accepting connections. Please navigate to System Settings and check for updates and then try again.

https://support.roku.com/article/208755668.`;
const CONNECTION_RESET_MSG = `The Roku device ended the connection unexpectedly and may need to check for updates before accepting connections. Please navigate to System Settings and check for updates and then try again.

https://support.roku.com/article/208755668.`;

export interface RokuDeployOptions {
  ip?: string;
  installerPassword?: string;
  appPackage?: string;
  sourceRoot?: string;
  sourceMapRoot?: string;
  files?: string[];
  logs?: boolean;
  logOutput?: boolean;
  applySourceMapToPaths?: boolean;
  dotenv?: boolean;
  deployTimeoutMs?: number;
  logConnectTimeoutMs?: number;
  deleteInstalledChannel?: boolean;
}

export type ResolvedDeployParams = {
  ip: string;
  installerPassword: string;
  cwd: string;
  opts: RokuDeployOptions;
};

type RokuDeployRequestOptions = LibraryDeployOptions;

export function mask(val?: string) {
  if (!val) return '';
  return val.length <= 4 ? '****' : `${val.slice(0, 1)}***${val.slice(-1)}`;
}

export function formatDeployError(err: unknown): string {
  if (err instanceof Error) {
    const name = err.constructor?.name ?? '';
    const errAny = err as Error & { results?: unknown; rokuMessages?: { errors?: string[] } };

    if (name === 'UpdateCheckRequiredError') return UPDATE_CHECK_REQUIRED_MSG;
    if (name === 'ConnectionResetError') return CONNECTION_RESET_MSG;

    if (name === 'UnauthorizedDeviceResponseError') {
      return `Invalid credentials. The Roku device rejected the installer password.\n` +
        `  → Verify ROKU_DEVPASSWORD (or --installer-password) is correct.\n` +
        `  → Ensure Developer Application Installer is enabled on the device (Settings > System > Developer options).`;
    }
    if (name === 'EcpNetworkAccessModeDisabledError') {
      return `ECP network access is disabled on the Roku device.\n` +
        `  → Enable Developer Application Installer in Settings > System > Developer options.`;
    }
    if (name === 'CompileError') {
      const rokuErrors = errAny.rokuMessages?.errors;
      const details = Array.isArray(rokuErrors) && rokuErrors.length > 0
        ? `\n  Device reported: ${rokuErrors.join('; ')}`
        : '';
      return `Compilation failed on the Roku device.${details}`;
    }
    if (name === 'FailedDeviceResponseError') {
      return `Device returned error: ${err.message}`;
    }
    if (name === 'InvalidDeviceResponseCodeError') {
      return `Invalid response from device: ${err.message}`;
    }
    if (name === 'UnparsableDeviceResponseError') {
      return `Could not parse device response: ${err.message}`;
    }
    if (name === 'UnknownDeviceResponseError') {
      return `Unknown device error: ${err.message}`;
    }

    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOTFOUND') {
      return `Cannot reach Roku device: host not found. Check that ROKU_IP (or --ip) is correct and the device is on the network.`;
    }
    if (code === 'ECONNREFUSED') {
      return `Connection refused. The Roku device may be off, unreachable, or Developer Application Installer is disabled.`;
    }
    if (code === 'ETIMEDOUT') {
      return `Connection timed out. The Roku device may be off or unreachable on the network.`;
    }
    if (code === 'ESOCKETTIMEDOUT') {
      return `Connection timed out while deploying to the Roku device. Check that the device is on the network and Developer Application Installer is enabled.`;
    }

    return `Deploy failed: ${err.message}`;
  }

  return `Deploy failed: ${String(err)}`;
}

export async function performDeploy(params: ResolvedDeployParams): Promise<void> {
  const { ip, installerPassword, cwd, opts } = params;
  const deployTimeoutMs = opts.deployTimeoutMs ?? DEFAULT_ROKU_DEPLOY_TIMEOUT_MS;
  const deleteInstalledChannel = opts.deleteInstalledChannel ?? false;

  if (opts.appPackage) {
    const appPackage = path.resolve(cwd, opts.appPackage);
    if (!fs.existsSync(appPackage)) {
      throw new Error(`App package not found: ${appPackage}`);
    }

    const stats = fs.statSync(appPackage);
    console.info(`  - Source: ${appPackage}`);

    if (stats.isDirectory()) {
      const files = opts.files || ['*', '*.*', '**/*.*'];
      console.info(`  - Deploying folder with:`);
      console.info(`    - Root directory: ${appPackage}`);
      console.info(`    - File patterns: ${files.join(', ')}`);

      const deployOptions: RokuDeployRequestOptions = {
        host: ip,
        password: installerPassword,
        rootDir: appPackage,
        files: files,
        timeout: deployTimeoutMs,
        deleteInstalledChannel,
      };
      if (opts.logs) {
        deployOptions.logLevel = LogLevel.debug;
      }
      await deploy(deployOptions);
    } else if (appPackage.toLowerCase().endsWith('.zip')) {
      console.info(`  - Deploying zip file`);
      const deployOptions: RokuDeployRequestOptions = {
        host: ip,
        password: installerPassword,
        outDir: path.dirname(appPackage),
        outFile: path.basename(appPackage),
        retainDeploymentArchive: true,
        timeout: deployTimeoutMs,
        deleteInstalledChannel,
      };
      if (opts.logs) {
        deployOptions.logLevel = LogLevel.debug;
      }
      // deploy() creates a new package; publish() uploads this exact archive.
      if (deleteInstalledChannel) {
        try {
          await deleteRokuChannel(deployOptions);
        } catch {
          // Match roku-deploy's best-effort deletion before a source deployment.
        }
      }
      await publish(deployOptions);
    } else {
      throw new Error(`Unsupported file type. Expected a .zip file or a directory. Got: ${appPackage}`);
    }
  } else if (opts.sourceRoot) {
    const sourceRoot = opts.sourceRoot;
    const rootDir = path.resolve(cwd, sourceRoot);

    if (!fs.existsSync(rootDir)) {
      throw new Error(`Source root directory not found: ${rootDir}`);
    }

    const files = opts.files || ['*', '*.*', '**/*.*'];
    console.info(`  - Deploying from source root:`);
    console.info(`    - Root directory: ${rootDir}`);
    console.info(`    - File patterns: ${files.join(', ')}`);

    const deployOptions: RokuDeployRequestOptions = {
      host: ip,
      password: installerPassword,
      rootDir: rootDir,
      files: [...files, ...rokuFrameworkNotices(cwd)],
      timeout: deployTimeoutMs,
      deleteInstalledChannel,
    };
    if (opts.logs) {
      deployOptions.logLevel = LogLevel.debug;
    }
    await deploy(deployOptions);
  }
}

export class RokuDriver implements DeviceDriver {
  readonly types = ['roku'] as const;

  async discover(opts: DeviceDiscoveryOptions): Promise<Device[]> {
    const { devices: fileDevices, warnings } = loadDevicesFile({ cwd: opts.cwd });
    for (const warning of warnings) {
      console.warn(`⚠️  ${warning}`);
    }

    const responses = await discoverRokus();
    const discovered = await Promise.all(responses.map(async response => {
      const info = await fetchRokuDeviceInfo(response.ip);
      return {
        type: 'roku' as const,
        id: response.ip,
        ip: response.ip,
        name: info?.name ?? response.ip,
        source: 'discovered' as const,
        online: true,
        raw: {
          ssdp: response,
          deviceInfo: info,
        },
      };
    }));

    return mergeDevices(discovered, fileDevices.filter(device => device.type === 'roku'));
  }

  async build(_device: Device, opts: DeviceRunOptions): Promise<void> {
    const command = opts.buildCmd ?? 'npm run roku:build';
    const result = spawnSync(command, {
      cwd: opts.cwd,
      shell: true,
      stdio: 'inherit',
      env: { ...process.env, ...opts.env },
    });
    if (result.status !== 0) {
      throw new Error(`Roku build failed with exit code ${result.status ?? 'unknown'}: ${command}`);
    }
  }

  async deploy(device: Device, opts: DeviceRunOptions): Promise<void> {
    const ip = device.ip ?? device.id;
    const installerPassword = opts.installerPassword || opts.env?.ROKU_DEVPASSWORD || process.env.ROKU_DEVPASSWORD ||
      device.password || await promptForRokuPassword(device);
    try {
      await performDeploy({
        ip,
        installerPassword,
        cwd: opts.cwd,
        opts: {
          ip,
          installerPassword,
          appPackage: opts.appPackage,
          sourceRoot: opts.sourceRoot ?? 'platforms/roku/src',
          sourceMapRoot: opts.sourceMapRoot,
          files: opts.files,
          logs: opts.logs,
          logOutput: opts.logOutput,
          applySourceMapToPaths: opts.applySourceMapToPaths,
          deployTimeoutMs: opts.deployTimeoutMs,
          logConnectTimeoutMs: opts.logConnectTimeoutMs,
          dotenv: false,
        },
      });
    } catch (err) {
      throw new Error(formatDeployError(err));
    }
  }

  async launch(_device: Device, _opts: DeviceRunOptions): Promise<void> {
    // roku-deploy installs and launches as part of deploy.
  }

  streamLogs(device: Device): LogStreamHandle {
    const ip = device.ip ?? device.id;
    killExistingTcpConnections(ip, ROKU_TELNET_PORT);
    const connection = startTcpLogOutput(ip, ROKU_TELNET_PORT);
    return {
      stop: () => connection.cleanup(),
    };
  }
}

async function promptForRokuPassword(device: Device): Promise<string> {
  if (!process.stdin.isTTY) {
    throw new Error('Roku installer password is required. Set ROKU_DEVPASSWORD or add password to .hosanna-tools/devices.json.');
  }

  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`Installer password for ${device.name}: `, answer => {
      rl.close();
      resolve(answer);
    });
  });
}
