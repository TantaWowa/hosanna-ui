import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolveAppConfig, resolveAppConfigInput } from './app-config-resolver';

describe('app-config-resolver', () => {
  let tmpDir: string;
  let metaDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-app-config-'));
    metaDir = path.join(tmpDir, 'assets', 'meta');
    fs.mkdirSync(metaDir, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeConfig(fileName: string, config: unknown): string {
    const filePath = path.join(metaDir, fileName);
    fs.writeFileSync(filePath, JSON.stringify(config, null, 2), 'utf-8');
    return filePath;
  }

  it('resolves a short selector to assets/meta/app.config.<name>.json', () => {
    expect(resolveAppConfigInput(tmpDir, 'phone')).toBe(path.join(metaDir, 'app.config.phone.json'));
  });

  it('deep merges objects with child values winning', () => {
    writeConfig('app.config.json', {
      theme: { colors: { white: '#fff', black: '#000' }, fonts: { body: 'Medium,20' } },
      appSettings: { name: 'base' },
    });
    writeConfig('app.config.phone.json', {
      $extendFile: './app.config.json',
      theme: { colors: { white: '#eee' } },
      appSettings: { variant: 'phone' },
    });

    const result = resolveAppConfig({ cwd: tmpDir, input: 'phone' });

    expect(result.config).toEqual({
      theme: { colors: { white: '#eee', black: '#000' }, fonts: { body: 'Medium,20' } },
      appSettings: { name: 'base', variant: 'phone' },
    });
    expect(result.dependencyFiles).toEqual([
      path.join(metaDir, 'app.config.json'),
      path.join(metaDir, 'app.config.phone.json'),
    ]);
  });

  it('replaces arrays and scalars', () => {
    writeConfig('app.config.json', { list: [1, 2], flag: true, nested: { value: 'base' } });
    writeConfig('app.config.mobile.json', { $extendFile: './app.config.json', list: [3], flag: false, nested: 'child' });

    const result = resolveAppConfig({ cwd: tmpDir, input: 'mobile' });

    expect(result.config).toEqual({ list: [3], flag: false, nested: 'child' });
  });

  it('resolves relative parent paths from the declaring file', () => {
    const sharedDir = path.join(metaDir, 'shared');
    fs.mkdirSync(sharedDir, { recursive: true });
    fs.writeFileSync(path.join(sharedDir, 'base.json'), JSON.stringify({ rows: { base: true } }), 'utf-8');
    writeConfig('app.config.phone.json', { $extendFile: './shared/base.json', rows: { phone: true } });

    const result = resolveAppConfig({ cwd: tmpDir, input: 'phone' });

    expect(result.config).toEqual({ rows: { base: true, phone: true } });
  });

  it('uses expression then platform candidates when input is omitted', () => {
    writeConfig('app.config.json', { selected: 'base' });
    writeConfig('app.config.web.json', { selected: 'web' });

    const result = resolveAppConfig({ cwd: tmpDir, expression: 'phone', platform: 'web' });

    expect(result.selectedFile).toBe(path.join(metaDir, 'app.config.web.json'));
    expect(result.config).toEqual({ selected: 'web' });
  });

  it('throws for missing parent files', () => {
    writeConfig('app.config.phone.json', { $extendFile: './missing.json' });

    expect(() => resolveAppConfig({ cwd: tmpDir, input: 'phone' })).toThrow(/not found/);
  });

  it('throws for circular inheritance', () => {
    writeConfig('app.config.a.json', { $extendFile: './app.config.b.json' });
    writeConfig('app.config.b.json', { $extendFile: './app.config.a.json' });

    expect(() => resolveAppConfig({ cwd: tmpDir, input: 'a' })).toThrow(/Circular app config inheritance/);
  });

  it('throws when $extendFile is not root-only', () => {
    writeConfig('app.config.phone.json', { nested: { $extendFile: './app.config.json' } });

    expect(() => resolveAppConfig({ cwd: tmpDir, input: 'phone' })).toThrow(/\$extendFile is only allowed at the root/);
  });
});
