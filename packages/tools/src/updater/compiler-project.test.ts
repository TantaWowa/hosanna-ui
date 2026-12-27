import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveCompilerProject, resolveCompilerCommand } from './compiler-project';

const compiler = '@tantawowa/hsc';
let root: string;
const write = (file: string, value: unknown): void => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
};
const manifest = (cwd: string, version = '^1.54.0'): void => write(path.join(cwd, 'package.json'), { devDependencies: { [compiler]: version } });
const installed = (cwd: string, version: string): void => write(path.join(cwd, 'node_modules', compiler, 'package.json'), { name: compiler, version, bin: { hsc: 'bin/hsc.cjs' } });
const lock = (cwd: string, version: string): void => write(path.join(cwd, 'package-lock.json'), { lockfileVersion: 3, packages: { [`node_modules/${compiler}`]: { version } } });
beforeEach(() => { root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'compiler-project-')); });
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

describe('project compiler resolution', () => {
  it('selects the exact lock version and npm launcher despite a stale legacy pin and binary', () => {
    manifest(root); installed(root, '1.54.2'); lock(root, '1.54.1');
    write(path.join(root, 'hosanna.json'), { 'transpiler-version': '1.20.0' });
    write(path.join(root, 'bin/hsc'), 'old binary');
    expect(resolveCompilerProject(root)).toMatchObject({ source: 'npm', declaredVersion: '^1.54.0', requiredVersion: '1.54.1', packageVersion: '1.54.2', developerOverride: false });
    expect(resolveCompilerCommand(root)).toBe('node_modules/@tantawowa/hsc/bin/hsc.cjs');
  });

  it('does not use a lockfile belonging to an unrelated ancestor project', () => {
    manifest(root); lock(root, '1.54.1');
    const nested = path.join(root, 'standalone');
    manifest(nested); installed(nested, '1.54.2');
    expect(resolveCompilerProject(nested).requiredVersion).toBe('1.54.2');
  });

  it('resolves workspace hoisting using the owning workspace lock', () => {
    write(path.join(root, 'package.json'), { private: true, workspaces: ['apps/*'] });
    installed(root, '1.54.2'); lock(root, '1.54.1');
    const app = path.join(root, 'apps/example'); manifest(app);
    expect(resolveCompilerProject(app)).toMatchObject({ requiredVersion: '1.54.1', packageVersion: '1.54.2' });
    expect(resolveCompilerCommand(app)).toBe('../../node_modules/@tantawowa/hsc/bin/hsc.cjs');
  });

  it('reports incompatible lockfiles and never falls back to the old binary', () => {
    manifest(root, '1.54.1'); lock(root, '1.53.0');
    const result = resolveCompilerProject(root);
    expect(result.error).toContain('does not satisfy');
    expect(result.executablePath).toContain('node_modules/@tantawowa/hsc/');
  });

  it('keeps an explicitly marked developer wrapper ahead of npm', () => {
    manifest(root, '1.54.1');
    fs.mkdirSync(path.join(root, 'bin'));
    fs.writeFileSync(path.join(root, 'bin/hsc'), '#!/bin/sh\n# install-local-hsc: local wrapper\n');
    expect(resolveCompilerProject(root)).toMatchObject({ source: 'npm', developerOverride: true });
    expect(resolveCompilerCommand(root)).toBe('bin/hsc');
  });

  it('rejects a package executable pointing outside its package', () => {
    manifest(root, '1.54.1');
    write(path.join(root, 'node_modules', compiler, 'package.json'), { name: compiler, version: '1.54.1', bin: { hsc: '..' } });
    expect(resolveCompilerProject(root).error).toContain('Invalid @tantawowa/hsc executable path');
  });
});
