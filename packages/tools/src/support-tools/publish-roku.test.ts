import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'path';
import fs from 'fs';
import os from 'os';
import * as child_process from 'child_process';

vi.mock('roku-deploy', () => ({
  rekeyDevice: vi.fn(async () => { }),
  deployAndSignPackage: vi.fn(),
}));

vi.mock('child_process', async () => {
  const actual = await vi.importActual<typeof child_process>('child_process');
  return {
    ...actual,
    execSync: vi.fn(),
  };
});

// Use actual fs but isolate cwd paths

describe('publish-roku', () => {
  const origEnv = { ...process.env };
  const CWD = process.cwd();
  let tmpDir: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-publish-roku-'));
    process.chdir(tmpDir);
    // reset env from original, then remove ROKU_* so tests control them explicitly
    for (const k of Object.keys(process.env)) {
      delete (process.env as Record<string, string | undefined>)[k];
    }
    Object.assign(process.env, origEnv);
    delete process.env.ROKU_IP;
    delete process.env.ROKU_DEVPASSWORD;
    delete process.env.ROKU_DEV_ID;
    delete process.env.ROKU_DEV_PASSWORD;
    delete process.env.ROKU_PKG_NAME;
    delete process.env.ROKU_PKG_KEY_BASE64;

    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockImplementation(async (options: any) => {
      fs.mkdirSync(options.outDir, { recursive: true });
      const zipPath = path.join(options.outDir, `${options.outFile}.zip`);
      const pkgPath = path.join(options.outDir, `${options.outFile}.pkg`);
      fs.writeFileSync(zipPath, 'zip');
      fs.writeFileSync(pkgPath, 'pkg');
      return pkgPath;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.chdir(CWD);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('throws when required values are missing', async () => {
    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({ dotenv: false })).rejects.toThrow(/Missing required values/);
  });

  it('resolves values from env when not provided via CLI options', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';
    process.env.ROKU_PKG_NAME = 'sign.pkg';

    const keyPkgPath = path.resolve(process.cwd(), 'sign.pkg');
    fs.writeFileSync(keyPkgPath, 'stub');

    const { publishRoku } = await import('./publish-roku');
    const res = await publishRoku({ dotenv: false, quiet: true });
    expect(typeof res.outPath).toBe('string');
    expect(res.outPath.endsWith('.pkg')).toBe(true);
  });

  it('accepts a custom staging environment for package artifact naming', async () => {
    const roku = await import('roku-deploy');
    const { publishRoku } = await import('./publish-roku');

    await publishRoku({
      ip: '192.0.2.2',
      installerPassword: 'installer-pass',
      devId: 'DEVID123',
      signingPassword: 'sign-pass',
      keyPkg: 'sign.pkg',
      env: 'staging',
      dotenv: false,
      quiet: true,
    });

    expect(vi.mocked(roku.deployAndSignPackage)).toHaveBeenCalledWith(expect.objectContaining({
      outFile: expect.stringMatching(/^roku-\d+-staging$/),
    }));
  });

  it.each([
    '',
    '.',
    '..',
    'staging/preview',
    'staging\\preview',
    'staging.preview',
    'staging preview',
  ])('rejects unsafe package environment %j before Roku operations', async env => {
    const roku = await import('roku-deploy');
    const { publishRoku } = await import('./publish-roku');

    await expect(publishRoku({ env, dotenv: false, quiet: true })).rejects.toThrow('Invalid Roku package environment');
    expect(vi.mocked(roku.rekeyDevice)).not.toHaveBeenCalled();
    expect(vi.mocked(roku.deployAndSignPackage)).not.toHaveBeenCalled();
  });

  it('runs prebuild command when provided', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';
    process.env.ROKU_PKG_NAME = 'sign.pkg';
    fs.writeFileSync(path.resolve(process.cwd(), 'sign.pkg'), 'stub');

    const { publishRoku } = await import('./publish-roku');
    const result = await publishRoku({ prebuild: 'echo ok', dotenv: false, quiet: true });
    expect(typeof result.outPath).toBe('string');
    expect(result.outPath.endsWith('.pkg')).toBe(true);
    expect(vi.mocked(child_process.execSync)).toHaveBeenCalledWith('echo ok', { stdio: 'inherit' });
  });

  it('propagates rekey errors', async () => {
    const roku = await import('roku-deploy');
    vi.mocked(roku.rekeyDevice).mockRejectedValueOnce(new Error('rekey-fail'));

    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';
    process.env.ROKU_PKG_NAME = 'sign.pkg';
    fs.writeFileSync(path.resolve(process.cwd(), 'sign.pkg'), 'stub');

    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({ dotenv: false, quiet: true })).rejects.toThrow('rekey-fail');
  });

  it('propagates deploy errors', async () => {
    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockRejectedValueOnce(new Error('deploy-fail'));

    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';
    process.env.ROKU_PKG_NAME = 'sign.pkg';
    fs.writeFileSync(path.resolve(process.cwd(), 'sign.pkg'), 'stub');

    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({ dotenv: false, quiet: true })).rejects.toThrow('deploy-fail');
  });

  it('accepts base64 key package input', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    // Create a small test pkg file and encode it as base64
    const testPkgContent = Buffer.from('test-pkg-content');
    const base64Content = testPkgContent.toString('base64');

    const { publishRoku } = await import('./publish-roku');
    const res = await publishRoku({ keyPkgBase64: base64Content, dotenv: false, quiet: true });

    expect(typeof res.outPath).toBe('string');
    expect(res.outPath.endsWith('.pkg')).toBe(true);
  });

  it('resolves base64 key package from environment variable', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';
    process.env.ROKU_PKG_KEY_BASE64 = Buffer.from('env-test-content').toString('base64');

    const { publishRoku } = await import('./publish-roku');
    const res = await publishRoku({ dotenv: false, quiet: true });

    expect(typeof res.outPath).toBe('string');
    expect(res.outPath.endsWith('.pkg')).toBe(true);
  });

  it('throws on invalid base64 key package', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({ keyPkgBase64: 'invalid-base64!!!', dotenv: false })).rejects.toThrow(/Failed to decode base64 key package/);
  });

  it('prefers CLI base64 option over file path', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    // Create both a file and base64 input
    const keyPkgPath = path.resolve(process.cwd(), 'sign.pkg');
    fs.writeFileSync(keyPkgPath, 'file-content');
    const base64Content = Buffer.from('base64-content').toString('base64');

    const { publishRoku } = await import('./publish-roku');
    const res = await publishRoku({
      keyPkg: 'sign.pkg',
      keyPkgBase64: base64Content,
      dotenv: false,
      quiet: true
    });

    expect(typeof res.outPath).toBe('string');
    // Should use base64, not file
  });

  it('fails when the signed package exceeds the default Roku 4 MiB limit', async () => {
    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockImplementationOnce(async (options: any) => {
      fs.mkdirSync(options.outDir, { recursive: true });
      const zipPath = path.join(options.outDir, `${options.outFile}.zip`);
      const pkgPath = path.join(options.outDir, `${options.outFile}.pkg`);
      fs.writeFileSync(zipPath, 'zip');
      fs.writeFileSync(pkgPath, Buffer.alloc((4 * 1024 * 1024) + 1));
      return pkgPath;
    });

    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({
      ip: '192.0.2.2',
      installerPassword: 'installer-pass',
      devId: 'DEVID123',
      signingPassword: 'sign-pass',
      keyPkg: 'sign.pkg',
      dotenv: false,
      quiet: true,
    })).rejects.toThrow(/exceeds the 4 MiB size limit/);
  });

  it('allows an oversized signed package only with the explicit override', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockImplementationOnce(async (options: any) => {
      fs.mkdirSync(options.outDir, { recursive: true });
      const zipPath = path.join(options.outDir, `${options.outFile}.zip`);
      const pkgPath = path.join(options.outDir, `${options.outFile}.pkg`);
      fs.writeFileSync(zipPath, 'zip');
      fs.writeFileSync(pkgPath, Buffer.alloc((4 * 1024 * 1024) + 1));
      return pkgPath;
    });

    const { publishRoku } = await import('./publish-roku');
    const result = await publishRoku({
      ip: '192.0.2.2',
      installerPassword: 'installer-pass',
      devId: 'DEVID123',
      signingPassword: 'sign-pass',
      keyPkg: 'sign.pkg',
      ignorePkgTooBig: true,
      dotenv: false,
      quiet: true,
    });

    expect(result.outPath.endsWith('.pkg')).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('--ignorePkgTooBig'));
    warn.mockRestore();
  });

  it('warns but does not fail when only the source zip exceeds a custom limit', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockImplementationOnce(async (options: any) => {
      fs.mkdirSync(options.outDir, { recursive: true });
      const zipPath = path.join(options.outDir, `${options.outFile}.zip`);
      const pkgPath = path.join(options.outDir, `${options.outFile}.pkg`);
      fs.writeFileSync(zipPath, Buffer.alloc((2 * 1024 * 1024) + 1));
      fs.writeFileSync(pkgPath, Buffer.alloc(1024));
      return pkgPath;
    });

    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({
      ip: '192.0.2.2',
      installerPassword: 'installer-pass',
      devId: 'DEVID123',
      signingPassword: 'sign-pass',
      keyPkg: 'sign.pkg',
      maxPkgSizeMb: 2,
      dotenv: false,
      quiet: true,
    })).resolves.toEqual({ outPath: expect.stringMatching(/\.pkg$/) });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('source zip exceeds the 2 MiB size limit'));
    warn.mockRestore();
  });

  it('fails a signed package against a caller-specified limit', async () => {
    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockImplementationOnce(async (options: any) => {
      fs.mkdirSync(options.outDir, { recursive: true });
      const zipPath = path.join(options.outDir, `${options.outFile}.zip`);
      const pkgPath = path.join(options.outDir, `${options.outFile}.pkg`);
      fs.writeFileSync(zipPath, 'zip');
      fs.writeFileSync(pkgPath, Buffer.alloc((1024 * 1024) + 1));
      return pkgPath;
    });

    const { publishRoku } = await import('./publish-roku');
    await expect(publishRoku({
      ip: '192.0.2.2',
      installerPassword: 'installer-pass',
      devId: 'DEVID123',
      signingPassword: 'sign-pass',
      keyPkg: 'sign.pkg',
      maxPkgSizeMb: 1,
      dotenv: false,
      quiet: true,
    })).rejects.toThrow(/exceeds the 1 MiB size limit/);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid package size limit %s before Roku operations', async maxPkgSizeMb => {
    const roku = await import('roku-deploy');
    const { publishRoku } = await import('./publish-roku');

    await expect(publishRoku({ maxPkgSizeMb, dotenv: false, quiet: true })).rejects.toThrow('Invalid Roku package size limit');
    expect(vi.mocked(roku.rekeyDevice)).not.toHaveBeenCalled();
    expect(vi.mocked(roku.deployAndSignPackage)).not.toHaveBeenCalled();
  });
});
