import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import path from 'path';
import fs from 'fs';
import os from 'os';
import * as child_process from 'child_process';

vi.mock('roku-deploy', () => ({
  rekeyDevice: vi.fn(async () => { }),
  deployAndSignPackage: vi.fn(async (options: any) => {
    const pkgPath = options.outDir + '/' + options.outFile + '.pkg';
    // Create the mock pkg file
    require('fs').writeFileSync(pkgPath, 'mock-pkg-content');
    return pkgPath;
  }),
}));

vi.mock('adm-zip', () => ({
  default: vi.fn().mockImplementation(function MockAdmZip() {
    return {
      extractAllTo: vi.fn(),
    };
  }),
}));

vi.mock('child_process', async () => {
  const actual = await vi.importActual<typeof child_process>('child_process');
  return {
    ...actual,
    execSync: vi.fn(),
  };
});

// Use actual fs but isolate cwd paths

describe('create-ci-pkg', () => {
  const origEnv = { ...process.env };
  const CWD = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    vi.clearAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp-create-ci-pkg-'));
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
  });

  afterEach(() => {
    process.chdir(CWD);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('throws when required values are missing', async () => {
    const { createCiPkg } = await import('./create-ci-pkg');
    await expect(createCiPkg({ inputPkg: 'test.pkg', dotenv: false })).rejects.toThrow(/Missing required values/);
  });

  it('throws when input pkg file does not exist', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    const { createCiPkg } = await import('./create-ci-pkg');
    await expect(createCiPkg({ inputPkg: 'nonexistent.pkg', dotenv: false })).rejects.toThrow(/Input package file not found/);
  });

  it('resolves values from env when not provided via CLI options', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    // Create a mock input pkg file
    const inputPkgPath = path.resolve(process.cwd(), 'input.pkg');
    fs.writeFileSync(inputPkgPath, 'stub');

    // Mock the minimal app zip in dist
    const mockDistPath = path.resolve(process.cwd(), 'dist', 'support-tools', 'minimal-roku-app.zip');
    fs.mkdirSync(path.dirname(mockDistPath), { recursive: true });
    fs.writeFileSync(mockDistPath, 'mock-zip-content');

    const { createCiPkg } = await import('./create-ci-pkg');
    const res = await createCiPkg({ inputPkg: 'input.pkg', dotenv: false, quiet: true });

    expect(typeof res.pkgPath).toBe('string');
    expect(res.pkgPath!.includes('ci-pkg-')).toBe(true);
    expect(typeof res.base64).toBe('string');
    expect(res.base64.length).toBeGreaterThan(0);
  });

  it('uses CLI options over environment variables', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'env-pass';

    const inputPkgPath = path.resolve(process.cwd(), 'input.pkg');
    fs.writeFileSync(inputPkgPath, 'stub');

    const mockDistPath = path.resolve(process.cwd(), 'dist', 'support-tools', 'minimal-roku-app.zip');
    fs.mkdirSync(path.dirname(mockDistPath), { recursive: true });
    fs.writeFileSync(mockDistPath, 'mock-zip-content');

    const { createCiPkg } = await import('./create-ci-pkg');
    const res = await createCiPkg({
      inputPkg: 'input.pkg',
      ip: '192.0.2.100',
      installerPassword: 'cli-pass',
      devId: 'CLI123',
      signingPassword: 'cli-sign',
      dotenv: false,
      quiet: true
    });

    expect(typeof res.pkgPath).toBe('string');
    expect(res.pkgPath!.includes('ci-pkg-')).toBe(true);
    expect(typeof res.base64).toBe('string');
  });

  it('propagates rekey errors', async () => {
    const roku = await import('roku-deploy');
    vi.mocked(roku.rekeyDevice).mockRejectedValueOnce(new Error('rekey-fail'));

    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    const inputPkgPath = path.resolve(process.cwd(), 'input.pkg');
    fs.writeFileSync(inputPkgPath, 'stub');

    const mockDistPath = path.resolve(process.cwd(), 'dist', 'support-tools', 'minimal-roku-app.zip');
    fs.mkdirSync(path.dirname(mockDistPath), { recursive: true });
    fs.writeFileSync(mockDistPath, 'mock-zip-content');

    const { createCiPkg } = await import('./create-ci-pkg');
    await expect(createCiPkg({ inputPkg: 'input.pkg', dotenv: false, quiet: true })).rejects.toThrow('rekey-fail');
  });

  it('propagates deploy errors', async () => {
    const roku = await import('roku-deploy');
    vi.mocked(roku.deployAndSignPackage).mockRejectedValueOnce(new Error('deploy-fail'));

    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    const inputPkgPath = path.resolve(process.cwd(), 'input.pkg');
    fs.writeFileSync(inputPkgPath, 'stub');

    const mockDistPath = path.resolve(process.cwd(), 'dist', 'support-tools', 'minimal-roku-app.zip');
    fs.mkdirSync(path.dirname(mockDistPath), { recursive: true });
    fs.writeFileSync(mockDistPath, 'mock-zip-content');

    const { createCiPkg } = await import('./create-ci-pkg');
    await expect(createCiPkg({ inputPkg: 'input.pkg', dotenv: false, quiet: true })).rejects.toThrow('deploy-fail');
  });

  it('throws when minimal app zip is not found in dist', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    const inputPkgPath = path.resolve(process.cwd(), 'input.pkg');
    fs.writeFileSync(inputPkgPath, 'stub');

    // Spy on fs.existsSync and return false for minimal app path
    const existsSyncSpy = vi.spyOn(fs, 'existsSync');
    existsSyncSpy.mockImplementation((path: string) => {
      if (typeof path === 'string' && path.includes('minimal-roku-app.zip')) {
        return false;
      }
      return true; // Return true for other files that should exist
    });

    const { createCiPkg } = await import('./create-ci-pkg');
    await expect(createCiPkg({ inputPkg: 'input.pkg', dotenv: false })).rejects.toThrow(/Minimal Roku app not found/);

    // Restore the spy
    existsSyncSpy.mockRestore();
  });

  it('supports base64Only mode', async () => {
    process.env.ROKU_IP = '192.0.2.2';
    process.env.ROKU_DEVPASSWORD = 'installer-pass';
    process.env.ROKU_DEV_ID = 'DEVID123';
    process.env.ROKU_DEV_PASSWORD = 'sign-pass';

    const inputPkgPath = path.resolve(process.cwd(), 'input.pkg');
    fs.writeFileSync(inputPkgPath, 'stub');

    const mockDistPath = path.resolve(process.cwd(), 'dist', 'support-tools', 'minimal-roku-app.zip');
    fs.mkdirSync(path.dirname(mockDistPath), { recursive: true });
    fs.writeFileSync(mockDistPath, 'mock-zip-content');

    const { createCiPkg } = await import('./create-ci-pkg');
    const res = await createCiPkg({ inputPkg: 'input.pkg', dotenv: false, quiet: true, base64Only: true });

    expect(res.pkgPath).toBeUndefined();
    expect(typeof res.base64).toBe('string');
    expect(res.base64.length).toBeGreaterThan(0);
  });
});
