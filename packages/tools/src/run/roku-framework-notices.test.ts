import AdmZip from 'adm-zip';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBuildPlan } from './planner';
import { executeRunPlan } from './executor';
import { packageComponentLibrary } from '../support-tools/complib';
import { publishRoku } from '../support-tools/publish-roku';
import { performDeploy } from '../device/drivers/roku-driver';
import { deploy, deployAndSignPackage, rekeyDevice } from 'roku-deploy';
import { RokuDeploy } from 'roku-deploy/dist/RokuDeploy';

vi.mock('roku-deploy', () => ({
  rekeyDevice: vi.fn(),
  deployAndSignPackage: vi.fn(),
  deploy: vi.fn(),
}));

describe('Hosanna UI notices in Roku packages', () => {
  const originalCwd = process.cwd();
  let cwd: string;
  const sdk = 'node_modules/@tantawowa/hosanna-ui';
  const licenses = 'assets/licenses/hosanna-ui';
  const sourceRoot = 'platforms/roku/src';
  const credentials = {
    ip: '192.0.2.1', installerPassword: 'test', devId: 'test', signingPassword: 'test',
    keyPkg: 'test.pkg', quiet: true,
  };

  function write(file: string, contents: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, contents);
  }

  function selectFramework(version: string): void {
    write('package.json', JSON.stringify({ devDependencies: { '@tantawowa/hosanna-ui': version } }));
    write(`${sdk}/package.json`, JSON.stringify({ name: '@tantawowa/hosanna-ui', version }));
  }

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-notices-'));
    process.chdir(cwd);
    vi.stubEnv('ROKU_PKG_KEY_BASE64', undefined);
    selectFramework('2.6.0');
    for (const name of ['hosanna-ui', 'hosanna-bridge-core']) {
      fs.mkdirSync(`${sdk}/src/${name}`, { recursive: true });
    }
    write(`${sdk}/LICENSE`, 'SDK license\n');
    write(`${sdk}/NOTICE`, 'SDK notice\n');
    write(`${sourceRoot}/manifest`, 'title=Client1\nmajor_version=1\nminor_version=0\nbuild_version=1\n');
    write(`${sourceRoot}/components/View.xml`, '<component/>');
    write(`${sourceRoot}/assets/licenses/client1/LICENSE.txt`, 'App license');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    process.chdir(originalCwd);
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  function build(outputRoot?: string) {
    const plan = createBuildPlan({
      cwd, argv: ['roku', 'dev', 'device'], flags: { outputRoot, nonInteractive: true },
      env: {}, loadConfig: () => ({ schemaVersion: 1 }),
    });
    return executeRunPlan(plan, {
      runCommand: vi.fn(), cleanHsconfigGeneratedOutputs: vi.fn(),
      writeBuildConfig: ({ out }) => write(out, '{}'),
    });
  }

  function checkZip(zip: AdmZip): void {
    expect(zip.readAsText(`${licenses}/LICENSE.txt`)).toBe('SDK license\n');
    expect(zip.readAsText(`${licenses}/NOTICE.txt`)).toBe('SDK notice\n');
  }

  it('refreshes framework notices without replacing application credits', async () => {
    await build();
    expect(fs.readFileSync(`${sourceRoot}/${licenses}/LICENSE.txt`, 'utf8')).toBe('SDK license\n');
    expect(fs.readFileSync(`${sourceRoot}/${licenses}/NOTICE.txt`, 'utf8')).toBe('SDK notice\n');
    write(`${sdk}/NOTICE`, 'New notice');
    await build();
    expect(fs.readFileSync(`${sourceRoot}/${licenses}/NOTICE.txt`, 'utf8')).toBe('New notice');
    expect(fs.readFileSync(`${sourceRoot}/assets/licenses/client1/LICENSE.txt`, 'utf8')).toBe('App license');
  });

  it('keeps isolated notices inside the selected output root', async () => {
    const result = await build('.hosanna-tools/build/isolated');
    expect(fs.readFileSync(`${result.artifactPath}/${licenses}/NOTICE.txt`, 'utf8')).toBe('SDK notice\n');
    expect(fs.existsSync(`${sourceRoot}/${licenses}`)).toBe(false);
  });

  it('leaves projects with no installed framework alone', async () => {
    fs.rmSync(sdk, { recursive: true });
    await build();
    expect(fs.existsSync(`${sourceRoot}/${licenses}`)).toBe(false);
  });

  it('copies the license for older SDKs that shipped without NOTICE', async () => {
    selectFramework('2.5.2');
    fs.unlinkSync(`${sdk}/NOTICE`);
    await build();
    expect(fs.readFileSync(`${sourceRoot}/${licenses}/LICENSE.txt`, 'utf8')).toBe('SDK license\n');
    expect(fs.existsSync(`${sourceRoot}/${licenses}/NOTICE.txt`)).toBe(false);
  });

  it('includes an existing NOTICE even in an older SDK checkout', async () => {
    selectFramework('2.0.0');
    checkZip(new AdmZip(packageComponentLibrary({ src: sourceRoot })));
  });

  it('requires LICENSE even in older SDKs without NOTICE', async () => {
    selectFramework('2.5.2');
    fs.unlinkSync(`${sdk}/NOTICE`);
    fs.unlinkSync(`${sdk}/LICENSE`);
    await expect(build()).rejects.toThrow(/LICENSE/);
  });

  it('rejects redirected notice writes', async () => {
    fs.symlinkSync(path.resolve(sdk), `${sourceRoot}/${licenses}`, 'dir');
    await expect(build()).rejects.toThrow(/symbolic link/);
    expect(fs.existsSync(`${sdk}/LICENSE.txt`)).toBe(false);
  });

  it('packages framework and starter notices in a standalone component library', () => {
    const zip = new AdmZip(packageComponentLibrary({ src: sourceRoot }));
    checkZip(zip);
    expect(zip.readAsText('assets/licenses/client1/LICENSE.txt')).toBe('App license');
  });

  it('includes both files even when a source deployment uses restricted globs', async () => {
    await performDeploy({ cwd, ...credentials, opts: { sourceRoot, files: ['manifest', 'components/**/*.xml'] } });
    const [options] = vi.mocked(deploy).mock.calls[0];
    await new RokuDeploy().createPackage({ rootDir: options.rootDir, files: options.files, outDir: 'out', outFile: 'client1' });
    checkZip(new AdmZip('out/client1.zip'));
  });

  it('adds both files when signing directly from a source folder', async () => {
    fs.renameSync(sdk, 'local checkout');
    fs.symlinkSync(path.resolve('local checkout'), sdk, 'dir');
    vi.mocked(deployAndSignPackage).mockImplementationOnce(async options => {
      await new RokuDeploy().createPackage(options);
      return path.join(options.outDir, `${options.outFile}.zip`);
    });
    const { outPath } = await publishRoku(credentials);
    checkZip(new AdmZip(outPath));
  });

  it('catches incomplete SDK notices before contacting a signing device', async () => {
    fs.unlinkSync(`${sdk}/NOTICE`);
    await expect(publishRoku(credentials)).rejects.toThrow(/NOTICE/);
    expect(rekeyDevice).not.toHaveBeenCalled();
  });
});
