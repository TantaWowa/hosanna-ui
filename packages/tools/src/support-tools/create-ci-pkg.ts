import path from 'path';
import fs from 'fs';
import { rekeyDevice, deployAndSignPackage } from 'roku-deploy';
import os from 'os';
import { createReadStream } from 'fs';
import AdmZip from 'adm-zip';

export type CreateCiPkgOptions = {
  inputPkg: string;
  outputDir?: string;
  ip?: string;
  installerPassword?: string;
  devId?: string;
  signingPassword?: string;
  quiet?: boolean;
  dotenv?: boolean;
  base64Only?: boolean;
};

function mask(val?: string) {
  if (!val) return '';
  return val.length <= 4 ? '****' : `${val.slice(0, 1)}***${val.slice(-1)}`;
}

function getMinimalRokuAppPath(): string {
  // The minimal app zip is embedded in the dist directory
  const distPath = path.dirname(__dirname);
  const minimalAppPath = path.join(distPath, 'support-tools', 'minimal-roku-app.zip');
  return minimalAppPath;
}

function extractMinimalApp(minimalAppPath: string, tempDir: string): string {
  const zip = new AdmZip(minimalAppPath);
  zip.extractAllTo(tempDir, true);

  // The zip now contains files directly (manifest, source/), so return tempDir as rootDir
  return tempDir;
}

async function generateBase64(pkgPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const stream = createReadStream(pkgPath);

    stream.on('data', (chunk: string | Buffer) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on('error', reject);
    stream.on('end', () => {
      const buffer = Buffer.concat(chunks);
      resolve(buffer.toString('base64'));
    });
  });
}

export async function createCiPkg(opts: CreateCiPkgOptions): Promise<{ pkgPath: string; base64: string }> {
  const cwd = process.cwd();

  if (opts.dotenv !== false) { // Default to true
    try {
      const dotenv = await import('dotenv');
      dotenv.config({ path: path.resolve(cwd, '.env') });
    } catch {
      // dotenv is optional
    }
  }

  const get = (cli?: string, envName?: string) => cli || (envName ? process.env[envName] : undefined);

  const ip = get(opts.ip, 'ROKU_IP');
  const installerPassword = get(opts.installerPassword, 'ROKU_DEVPASSWORD');
  const devId = get(opts.devId, 'ROKU_DEV_ID');
  const signingPassword = get(opts.signingPassword, 'ROKU_DEV_PASSWORD');

  const missing: string[] = [];
  if (!ip) missing.push('ip/ROKU_IP');
  if (!installerPassword) missing.push('installer-password/ROKU_DEVPASSWORD');
  if (!devId) missing.push('dev-id/ROKU_DEV_ID');
  if (!signingPassword) missing.push('signing-password/ROKU_DEV_PASSWORD');

  if (missing.length) {
    throw new Error(`Missing required values: ${missing.join(', ')}`);
  }

  // Validate input pkg exists
  const inputPkgPath = path.isAbsolute(opts.inputPkg) ? opts.inputPkg : path.resolve(cwd, opts.inputPkg);
  if (!fs.existsSync(inputPkgPath)) {
    throw new Error(`Input package file not found: ${inputPkgPath}`);
  }

  const outputDir = opts.outputDir ? path.resolve(cwd, opts.outputDir) : cwd;
  fs.mkdirSync(outputDir, { recursive: true });

  // Create temp directory for minimal app extraction
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'create-ci-pkg-'));

  try {
    // Get minimal app path and extract it
    const minimalAppPath = getMinimalRokuAppPath();
    if (!fs.existsSync(minimalAppPath)) {
      throw new Error(`Minimal Roku app not found in distribution: ${minimalAppPath}`);
    }

    const extractedAppDir = extractMinimalApp(minimalAppPath, tempDir);

    if (!opts.quiet) {
      console.info('Creating CI package...');
      console.info(`  - Roku IP: ${ip}`);
      console.info(`  - Dev ID: ${devId}`);
      console.info(`  - Installer password: ${mask(installerPassword)}`);
      console.info(`  - Signing password: ${mask(signingPassword)}`);
      console.info(`  - Input package: ${inputPkgPath}`);
      console.info(`  - Output directory: ${outputDir}`);
      console.info(`  - Minimal app directory: ${extractedAppDir}`);
      console.info(`  - Base64 only: ${opts.base64Only ? 'yes' : 'no'}`);
    }

    if (!opts.quiet) {
      console.info('🔑 Rekeying device with input package...');
    }

    // Rekey device with input package
    await rekeyDevice({
      host: ip!,
      password: installerPassword!,
      signingPassword: signingPassword!,
      devId: devId!,
      rekeySignedPackage: inputPkgPath,
    });

    if (!opts.quiet) {
      console.info('📦 Packaging minimal Roku app...');
    }

    // Generate output filename
    const timestamp = Date.now();
    const outFile = `ci-pkg-${timestamp}`;
    const pkgPath = await deployAndSignPackage({
      host: ip!,
      password: installerPassword!,
      signingCert: inputPkgPath,
      signingPassword: signingPassword!,
      devId: devId!,
      rootDir: extractedAppDir,
      outDir: outputDir,
      outFile,
      incrementBuildNumber: true,
      files: ['**/*', '**/*.*', '*.*', '*'],
    });

    // Generate base64
    if (!opts.quiet) {
      console.info('🔄 Generating base64 encoding...');
    }
    const base64 = await generateBase64(pkgPath);

    // Clean up package file if base64Only is true
    if (opts.base64Only) {
      try {
        fs.unlinkSync(pkgPath);
        if (!opts.quiet) {
          console.info('🗑️  Cleaned up package file (base64-only mode)');
        }
      } catch {
        // Ignore cleanup errors
      }
    }

    if (!opts.quiet) {
      if (!opts.base64Only) {
        console.info(`✅ CI package created at: ${pkgPath}`);
      }
      console.info(`✅ Base64 length: ${base64.length} characters`);
    }

    return { pkgPath: opts.base64Only ? undefined : pkgPath, base64 };

  } finally {
    // Cleanup temp directory
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
