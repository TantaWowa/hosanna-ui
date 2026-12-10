import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { LogLevel } from 'roku-deploy/dist/Logger';

vi.mock('roku-deploy', () => ({
  deploy: vi.fn(async () => {}),
  publish: vi.fn(async () => {}),
  deleteInstalledChannel: vi.fn(async () => {}),
}));

vi.mock('../discovery/roku-ssdp', () => ({
  discoverRokus: vi.fn(),
  fetchRokuDeviceInfo: vi.fn(),
}));

describe('RokuDriver', () => {
  const originalCwd = process.cwd();
  const originalEnv = { ...process.env };
  let cwd: string;

  beforeEach(() => {
    vi.clearAllMocks();
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'roku-driver-'));
    process.chdir(cwd);
    for (const key of Object.keys(process.env)) {
      delete (process.env as Record<string, string | undefined>)[key];
    }
    Object.assign(process.env, originalEnv);
    delete process.env.ROKU_DEVPASSWORD;
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  it('discovers SSDP Rokus and merges preferred file entries first', async () => {
    fs.writeFileSync(path.join(cwd, '.hs-devices.json'), JSON.stringify({
      devices: [
        { type: 'roku', name: 'Living Room', ip: '192.0.2.50', password: 'file-pass', default: true },
        { type: 'roku', name: 'Bedroom', ip: '192.0.2.51' },
      ],
    }), 'utf8');

    const ssdp = await import('../discovery/roku-ssdp');
    vi.mocked(ssdp.discoverRokus).mockResolvedValue([
      { ip: '192.0.2.50', location: 'http://192.0.2.50:8060/', usn: 'uuid:roku:ecp:ABC' },
      { ip: '192.0.2.60', location: 'http://192.0.2.60:8060/', usn: 'uuid:roku:ecp:DEF' },
    ]);
    vi.mocked(ssdp.fetchRokuDeviceInfo).mockImplementation(async (ip: string) => ({
      name: ip === '192.0.2.50' ? 'Roku Ultra' : 'Office Roku',
      modelName: 'Roku Ultra',
      serialNumber: ip,
    }));

    const { RokuDriver } = await import('./roku-driver');
    const driver = new RokuDriver();
    const devices = await driver.discover({ cwd });

    expect(devices.map(device => ({
      id: device.id,
      name: device.name,
      online: device.online,
      preferred: device.isPreferred,
      default: device.isDefault,
      password: device.password,
    }))).toEqual([
      { id: '192.0.2.50', name: 'Living Room', online: true, preferred: true, default: true, password: 'file-pass' },
      { id: '192.0.2.51', name: 'Bedroom', online: false, preferred: true, default: false, password: undefined },
      { id: '192.0.2.60', name: 'Office Roku', online: true, preferred: false, default: undefined, password: undefined },
    ]);
  });

  it('deploys with ROKU_DEVPASSWORD before the device file password', async () => {
    const { deploy } = await import('roku-deploy');
    vi.mocked(deploy).mockResolvedValueOnce(undefined);
    process.env.ROKU_DEVPASSWORD = 'env-pass';
    fs.mkdirSync(path.join(cwd, 'platforms/roku/src'), { recursive: true });

    const { RokuDriver } = await import('./roku-driver');
    const driver = new RokuDriver();

    await driver.deploy(
      { type: 'roku', id: '192.0.2.50', ip: '192.0.2.50', name: 'Living Room', source: 'devices-file', password: 'file-pass' },
      { cwd, type: 'roku', sourceRoot: 'platforms/roku/src' },
    );

    expect(deploy).toHaveBeenCalledWith(expect.objectContaining({
      host: '192.0.2.50',
      password: 'env-pass',
      rootDir: path.join(cwd, 'platforms/roku/src'),
    }));
  });

  it.each(['consumer.zip', 'release channel.ZIP'])('uploads the existing %s without packaging a source tree', async (filename) => {
    const { deploy, publish, deleteInstalledChannel } = await import('roku-deploy');
    const packageDir = path.join(cwd, 'dist');
    const packagePath = path.join(packageDir, filename);
    fs.mkdirSync(packageDir);
    const zip = new AdmZip();
    zip.addFile('manifest', Buffer.from('title=Consumer\nmajor_version=1\nminor_version=0\nbuild_version=0\n'));
    zip.writeZip(packagePath);
    const originalArchive = fs.readFileSync(packagePath);
    const { RokuDriver } = await import('./roku-driver');

    await new RokuDriver().deploy(
      { type: 'roku', id: '192.0.2.50', name: 'Test Roku', source: 'explicit' },
      {
        cwd, type: 'roku', appPackage: path.join('dist', filename),
        installerPassword: 'test-password', deployTimeoutMs: 12000, logs: true,
      },
    );

    expect(publish).toHaveBeenCalledOnce();
    expect(publish).toHaveBeenCalledWith({
      host: '192.0.2.50', password: 'test-password',
      outDir: packageDir, outFile: filename, retainDeploymentArchive: true,
      timeout: 12000, deleteInstalledChannel: false, logLevel: LogLevel.debug,
    });
    expect(deploy).not.toHaveBeenCalled();
    expect(deleteInstalledChannel).not.toHaveBeenCalled();
    expect(fs.readFileSync(packagePath)).toEqual(originalArchive);
    expect(fs.existsSync(path.join(cwd, 'out'))).toBe(false);
  });

  it('honors best-effort deletion before publishing an existing archive', async () => {
    const { deploy, publish, deleteInstalledChannel } = await import('roku-deploy');
    const packagePath = path.join(cwd, 'consumer.zip');
    fs.writeFileSync(packagePath, 'archive read by roku-deploy');
    vi.mocked(deleteInstalledChannel).mockRejectedValueOnce(new Error('No installed channel'));
    const { performDeploy } = await import('./roku-driver');

    await performDeploy({
      cwd, ip: '192.0.2.50', installerPassword: 'test-password',
      opts: { appPackage: 'consumer.zip', deleteInstalledChannel: true },
    });

    expect(deleteInstalledChannel).toHaveBeenCalledWith(expect.objectContaining({ host: '192.0.2.50' }));
    expect(publish).toHaveBeenCalledOnce();
    expect(deleteInstalledChannel.mock.invocationCallOrder[0]).toBeLessThan(publish.mock.invocationCallOrder[0]);
    expect(deploy).not.toHaveBeenCalled();
  });
});
