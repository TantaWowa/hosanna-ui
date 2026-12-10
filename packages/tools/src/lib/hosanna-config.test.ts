import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_HOSANNA_CONFIG_CATALOG, formatHosannaConfig, loadHosannaConfigCatalog, runHosannaConfig } from './hosanna-config';

let root: string;
const write = (value: unknown): void => fs.writeFileSync(path.join(root, 'hosanna.json'), JSON.stringify(value));
const read = (): unknown => JSON.parse(fs.readFileSync(path.join(root, 'hosanna.json'), 'utf8'));
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'compiler-config-')); });
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

describe('compiler configuration', () => {
  it('retains the compiler release catalog without framework version sources', () => {
    expect(DEFAULT_HOSANNA_CONFIG_CATALOG.transpilerVersions).toEqual([]);
    expect(DEFAULT_HOSANNA_CONFIG_CATALOG).not.toHaveProperty('sdkVersions');
    expect(DEFAULT_HOSANNA_CONFIG_CATALOG).not.toHaveProperty('gitUrls');
  });

  it('changes the compiler setting while preserving app settings', async () => {
    write({ 'transpiler-version': '1.30.1', 'symlink-extra-folders': ['hosanna-game'], custom: true });
    await runHosannaConfig({ cwd: root, action: 'set', updates: { 'transpiler-version': '1.50.0' }, writeStdout: () => undefined });
    expect(read()).toEqual({ 'transpiler-version': '1.50.0', 'symlink-extra-folders': ['hosanna-game'], custom: true });
  });

  it('creates only compiler configuration from the wizard', async () => {
    const answers = ['custom', '1.50.0', 'n'];
    const result = await runHosannaConfig({ cwd: root, action: 'wizard', fetchCompilerReleases: async () => new Response(JSON.stringify({ versions: { '1.54.1': {} } })), prompt: async () => answers.shift() ?? '', writeStdout: () => undefined });
    expect(read()).toEqual({ 'transpiler-version': '1.50.0' });
    expect(result.runFix).toBe(false);
  });

  it('shows npm framework ownership and the compiler setting', () => {
    const result = formatHosannaConfig({ 'transpiler-version': '1.50.0' });
    expect(result).toContain('framework: npm package.json and package-lock.json');
    expect(result).toContain('transpiler-version: 1.50.0');
    expect(result).not.toContain('git-url');
  });

  it('preserves invalid config and refuses symlink writes', async () => {
    const file = path.join(root, 'hosanna.json');
    fs.writeFileSync(file, '{ invalid');
    await expect(runHosannaConfig({ cwd: root, action: 'set', updates: { 'transpiler-version': '1.50.0' } })).rejects.toThrow('Failed to read');
    expect(fs.readFileSync(file, 'utf8')).toBe('{ invalid');
    fs.rmSync(file);
    const external = path.join(root, 'external.json');
    fs.writeFileSync(external, '{}');
    fs.symlinkSync(external, file);
    await expect(runHosannaConfig({ cwd: root, action: 'set', updates: { 'transpiler-version': '1.50.0' } })).rejects.toThrow('symlinked');
    expect(fs.readFileSync(external, 'utf8')).toBe('{}');
  });

  it('shows npm compiler ownership and refuses ignored legacy version writes', async () => {
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ devDependencies: { '@tantawowa/hsc': '1.54.1' } }));
    const result = await runHosannaConfig({ cwd: root, action: 'show', writeStdout: () => undefined });
    expect(result.message).toContain('@tantawowa/hsc: 1.54.1');
    await expect(runHosannaConfig({ cwd: root, action: 'set', updates: { 'transpiler-version': '1.50.0' } })).rejects.toThrow('hst compiler:install <version>');
    expect(fs.existsSync(path.join(root, 'hosanna.json'))).toBe(false);
  });

  it('keeps compiler release lookup available with remote configuration catalogs', async () => {
    const result = await loadHosannaConfigCatalog({ cwd: root, catalogUrl: 'https://example.invalid/compiler.json', fetchCompilerReleases: async () => new Response(JSON.stringify({ versions: { '1.54.1': {} } })), fetchText: async () => JSON.stringify({ schemaVersion: 1, transpilerVersions: [] }) });
    expect(result.source).toBe('remote');
    expect(result.catalog.transpilerVersions.length).toBeGreaterThan(0);
  });
});
