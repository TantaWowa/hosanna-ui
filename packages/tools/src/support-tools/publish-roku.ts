import path from 'path';
import fs from 'fs';
import os from 'os';
import { execSync } from 'child_process';
import { deployAndSignPackage, rekeyDevice } from 'roku-deploy';
import { rokuFrameworkNotices } from '../lib/roku-framework-notices.js';

export type PublishRokuOptions = {
  ip?: string;
  installerPassword?: string; // ROKU_DEVPASSWORD
  devId?: string;
  signingPassword?: string;
  keyPkg?: string; // path or filename
  keyPkgBase64?: string; // base64-encoded pkg content
  env?: string;
  rootDir?: string;
  outDir?: string;
  prebuild?: string;
  maxPkgSizeMb?: number;
  ignorePkgTooBig?: boolean;
  quiet?: boolean;
  dotenv?: boolean; // load .env from cwd if present
};

const SAFE_PACKAGE_ENV = /^[A-Za-z0-9_-]+$/;
export const DEFAULT_ROKU_PACKAGE_SIZE_LIMIT_MB = 4;

type ArtifactKind = 'zip' | 'pkg';

function packageSizeLimitBytes(maxPkgSizeMb = DEFAULT_ROKU_PACKAGE_SIZE_LIMIT_MB): number {
  if (!Number.isFinite(maxPkgSizeMb) || maxPkgSizeMb <= 0) {
    throw new Error(`Invalid Roku package size limit: ${maxPkgSizeMb}. Use a positive number of MiB.`);
  }
  return Math.floor(maxPkgSizeMb * 1024 * 1024);
}

function formatArtifactSize(bytes: number): string {
  return `${bytes.toLocaleString('en-US')} bytes (${(bytes / 1024 / 1024).toFixed(2)} MiB)`;
}

export function validateRokuArtifactSize(options: {
  artifactPath: string;
  kind: ArtifactKind;
  maxPkgSizeMb?: number;
  ignorePkgTooBig?: boolean;
}): void {
  const { artifactPath, kind, ignorePkgTooBig = false } = options;
  const limitMb = options.maxPkgSizeMb ?? DEFAULT_ROKU_PACKAGE_SIZE_LIMIT_MB;
  const limitBytes = packageSizeLimitBytes(limitMb);
  const sizeBytes = fs.statSync(artifactPath).size;

  if (sizeBytes <= limitBytes) return;

  const details = [
    `Roku ${kind === 'pkg' ? 'signed package' : 'source zip'} exceeds the ${limitMb} MiB size limit.`,
    `  File: ${artifactPath}`,
    `  Size: ${formatArtifactSize(sizeBytes)}`,
    `  Limit: ${formatArtifactSize(limitBytes)}`,
  ].join('\n');

  if (kind === 'zip') {
    console.warn(`⚠️ ${details}\n  This zip warning does not fail packaging; the signed .pkg is authoritative.`);
    return;
  }

  if (ignorePkgTooBig) {
    console.warn(`⚠️ ${details}\n  Continuing because --ignorePkgTooBig was provided.`);
    return;
  }

  throw new Error(`${details}\nPass --ignorePkgTooBig to override this failure explicitly.`);
}

function validatePackageEnvironment(value: string): string {
  if (!SAFE_PACKAGE_ENV.test(value)) {
    throw new Error(`Invalid Roku package environment: ${value}. Use only letters, numbers, underscores, and hyphens.`);
  }
  return value;
}

function mask(val?: string) {
  if (!val) return '';
  return val.length <= 4 ? '****' : `${val.slice(0, 1)}***${val.slice(-1)}`;
}

function readBuildInfo(cwd: string): { version?: string; buildNumber?: string | number; gitCommit?: string } {
  const p = path.resolve(cwd, 'assets/meta/build-info.json');
  try {
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf-8'));
    }
  } catch {
    // ignore
  }
  return {};
}

export async function publishRoku(opts: PublishRokuOptions): Promise<{ outPath: string }> {
  const cwd = process.cwd();
  const env = validatePackageEnvironment(opts.env ?? 'prod');
  packageSizeLimitBytes(opts.maxPkgSizeMb);

  if (opts.dotenv) {
    try {
      const dotenv = await import('dotenv');
      const envPath = path.resolve(cwd, '.env');
      if (fs.existsSync(envPath)) {
        dotenv.config({ path: envPath });
      }
    } catch {
      // dotenv is optional
    }
  }

  let tempKeyPkgPath: string | undefined;

  try {
    const get = (cli?: string, envName?: string) => {
      if (cli) return cli.trim();
      if (!envName) return undefined;
      const val = process.env[envName];
      if (val) {
        // Trim whitespace/newlines that might have been picked up from shell
        return val.trim();
      }
      return undefined;
    };

  const ip = get(opts.ip, 'ROKU_IP');
  const installerPassword = get(opts.installerPassword, 'ROKU_DEVPASSWORD');
  const devId = get(opts.devId, 'ROKU_DEV_ID');
  const signingPassword = get(opts.signingPassword, 'ROKU_DEV_PASSWORD');
    const keyPkgInput = get(opts.keyPkg, 'ROKU_PKG_NAME');
    const keyPkgBase64 = get(opts.keyPkgBase64, 'ROKU_PKG_KEY_BASE64');

    // Handle base64 input - create temporary file
    if (keyPkgBase64) {
      try {
        // Validate base64 format - should only contain valid base64 chars
        if (!/^[A-Za-z0-9+/]*={0,2}$/.test(keyPkgBase64)) {
          throw new Error('Invalid base64 format');
        }

        const pkgBuffer = Buffer.from(keyPkgBase64, 'base64');

        // Check if decoding was successful (base64 should decode to something)
        if (pkgBuffer.length === 0) {
          throw new Error('Base64 decoded to empty buffer');
        }

        const tempDir = os.tmpdir();
        tempKeyPkgPath = path.join(tempDir, `roku-key-${Date.now()}.pkg`);
        fs.writeFileSync(tempKeyPkgPath, pkgBuffer);
        if (!opts.quiet) console.info(`📄 Decoded base64 key package to temporary file`);
      } catch (err) {
        throw new Error(`Failed to decode base64 key package: ${err}`);
      }
    }

    // Use temp file if available, otherwise use regular keyPkg
    const effectiveKeyPkgInput = tempKeyPkgPath || keyPkgInput;

    const missing: Array<{ cli: string; env: string; description?: string; found?: string }> = [];
    if (!ip) missing.push({ cli: '--ip', env: 'ROKU_IP', found: process.env.ROKU_IP ? 'found' : 'not found' });
    if (!installerPassword) missing.push({ cli: '--installer-password', env: 'ROKU_DEVPASSWORD', found: process.env.ROKU_DEVPASSWORD ? 'found' : 'not found' });
    if (!devId) missing.push({ cli: '--dev-id', env: 'ROKU_DEV_ID', found: process.env.ROKU_DEV_ID ? 'found' : 'not found' });
    if (!signingPassword) missing.push({ cli: '--signing-password', env: 'ROKU_DEV_PASSWORD', found: process.env.ROKU_DEV_PASSWORD ? 'found' : 'not found' });
    if (!effectiveKeyPkgInput) {
      const pkgFound = process.env.ROKU_PKG_NAME ? 'ROKU_PKG_NAME found' : (process.env.ROKU_PKG_KEY_BASE64 ? 'ROKU_PKG_KEY_BASE64 found' : 'both not found');
      missing.push({
        cli: '--key-pkg or --key-pkg-base64',
        env: 'ROKU_PKG_NAME or ROKU_PKG_KEY_BASE64',
        description: 'Signing key package file or base64-encoded package',
        found: pkgFound
      });
    }

  if (missing.length) {
    const lines = missing.map(m => {
      const foundInfo = m.found ? ` [${m.found}]` : '';
      return `  • ${m.cli} (or set ${m.env}${m.description ? ` - ${m.description}` : ''})${foundInfo}`;
    });

    // Debug: Show ALL ROKU_* variables that Node.js can see
    const allRokuVars = Object.keys(process.env)
      .filter(k => k.startsWith('ROKU_'))
      .map(k => `  ${k}: ${process.env[k] ? `"${String(process.env[k]).substring(0, 30)}..." (length: ${String(process.env[k]).length})` : 'undefined'}`)
      .join('\n');

    const debugInfo = [
      `\nDebug: What Node.js sees in process.env:`,
      allRokuVars || `  (no ROKU_* variables found)`,
      `\nSpecifically checking:`,
      `  ROKU_DEV_ID: ${process.env.ROKU_DEV_ID ? `"${String(process.env.ROKU_DEV_ID).substring(0, 20)}..." (length: ${String(process.env.ROKU_DEV_ID).length})` : 'undefined'}`,
      `  ROKU_DEV_PASSWORD: ${process.env.ROKU_DEV_PASSWORD ? `"${String(process.env.ROKU_DEV_PASSWORD).substring(0, 10)}..." (length: ${String(process.env.ROKU_DEV_PASSWORD).length})` : 'undefined'}`,
      `  ROKU_PKG_KEY_BASE64: ${process.env.ROKU_PKG_KEY_BASE64 ? `"${String(process.env.ROKU_PKG_KEY_BASE64).substring(0, 20)}..." (length: ${String(process.env.ROKU_PKG_KEY_BASE64).length})` : 'undefined'}`,
      `\nNote: If these show 'undefined', run 'env | grep ROKU' in your shell to verify they're exported.`,
      `If they show up there but not here, there may be a shell configuration issue.`
    ].join('\n');

    const envCheck = `\n\nEnvironment check: Make sure variables are exported (use 'export VAR=value' in your git secrets).\nCurrent working directory: ${cwd}${debugInfo}`;
    throw new Error(`Missing required values:\n${lines.join('\n')}${envCheck}`);
  }

  const rootDir = opts.rootDir ? path.resolve(cwd, opts.rootDir) : path.resolve(cwd, 'platforms/roku/src');
  const outDir = opts.outDir ? path.resolve(cwd, opts.outDir) : path.resolve(cwd, 'build');
  fs.mkdirSync(outDir, { recursive: true });

  if (opts.prebuild) {
    if (!opts.quiet) console.info(`Running prebuild: ${opts.prebuild}`);
    execSync(opts.prebuild, { stdio: 'inherit' });
  }

  const { version, buildNumber, gitCommit } = readBuildInfo(cwd);
  const base = version && gitCommit && (buildNumber || buildNumber === 0)
    ? `${version}-${gitCommit}-${buildNumber}-${env}`
    : `roku-${Date.now()}-${env}`;
  const outFile = base;

    const keyPkg = path.isAbsolute(effectiveKeyPkgInput!) ? effectiveKeyPkgInput! : path.resolve(cwd, effectiveKeyPkgInput!);

  if (!opts.quiet) {
    console.info(`Packaging Roku app`);
    console.info(`  - Roku IP: ${ip}`);
    console.info(`  - Dev ID: ${devId}`);
    console.info(`  - Installer password: ${mask(installerPassword)}`);
    console.info(`  - Signing password: ${mask(signingPassword)}`);
    console.info(`  - Key package: ${keyPkg}`);
    console.info(`  - Root dir: ${rootDir}`);
    console.info(`  - Out dir: ${outDir}`);
  }

  const notices = rokuFrameworkNotices(cwd);
  await rekeyDevice({
    host: ip!,
    password: installerPassword!,
    signingPassword: signingPassword!,
    devId: devId!,
    rekeySignedPackage: keyPkg,
  });

  const pkgPath = await deployAndSignPackage({
    host: ip!,
    password: installerPassword!,
    signingCert: keyPkg,
    signingPassword: signingPassword!,
    devId: devId!,
    rootDir,
    outDir,
    outFile,
    incrementBuildNumber: true,
    files: ['**/*', '**/*.*', '*.*', '*', '!**/*.map', ...notices],
  });

    const zipPath = path.resolve(outDir, `${outFile}.zip`);
    if (fs.existsSync(zipPath)) {
      validateRokuArtifactSize({
        artifactPath: zipPath,
        kind: 'zip',
        maxPkgSizeMb: opts.maxPkgSizeMb,
      });
    }
    validateRokuArtifactSize({
      artifactPath: pkgPath,
      kind: 'pkg',
      maxPkgSizeMb: opts.maxPkgSizeMb,
      ignorePkgTooBig: opts.ignorePkgTooBig,
    });

    if (!opts.quiet) console.info(`Signed package created at: ${pkgPath}`);
    return { outPath: pkgPath };
  } finally {
    // Clean up temp file if it was created
    if (tempKeyPkgPath && fs.existsSync(tempKeyPkgPath)) {
      try {
        fs.unlinkSync(tempKeyPkgPath);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
