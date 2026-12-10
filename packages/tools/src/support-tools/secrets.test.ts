import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import path from 'path';
import fs from 'fs';
import os from 'os';
describe('secrets', () => {
  const CWD = process.cwd();
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hst-secrets-'));
  });

  afterEach(() => {
    process.chdir(CWD);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  });

  it('parseSecretsFile skips blanks, comments, trims key and value leading space, first = only', async () => {
    const { parseSecretsFile } = await import('./secrets.js');
    const p = path.join(tmpDir, '.secrets');
    fs.writeFileSync(
      p,
      [
        '',
        '  # comment',
        '  KEY1  =  v1',
        'KEY2=a=b',
        'KEY3=  leading value',
        'KEY4=value with # hash',
      ].join('\n'),
      'utf-8'
    );
    const m = parseSecretsFile(p);
    expect(m.get('KEY1')).toBe('v1');
    expect(m.get('KEY2')).toBe('a=b');
    expect(m.get('KEY3')).toBe('leading value');
    expect(m.get('KEY4')).toBe('value with # hash');
  });

  it('parseSecretsFile throws when file missing', async () => {
    const { parseSecretsFile } = await import('./secrets.js');
    expect(() => parseSecretsFile(path.join(tmpDir, 'nope'))).toThrow();
  });

  it('argvIncludesSecretsTemplateFlag detects real CLI usage only', async () => {
    const { argvIncludesSecretsTemplateFlag } = await import('./secrets.js');
    expect(argvIncludesSecretsTemplateFlag(['node', 'hst', 'secrets:list'])).toBe(false);
    expect(argvIncludesSecretsTemplateFlag(['node', 'hst', 'secrets:list', '--format', 'json'])).toBe(
      false
    );
    expect(argvIncludesSecretsTemplateFlag(['node', 'hst', 'secrets:list', '--template'])).toBe(true);
    expect(
      argvIncludesSecretsTemplateFlag(['node', 'hst', 'secrets:list', '--template=./t.example'])
    ).toBe(true);
  });

  it('findSecretsFile prefers cwd then git root', async () => {
    const { findSecretsFile } = await import('./secrets.js');
    fs.mkdirSync(path.join(tmpDir, '.git'));
    fs.writeFileSync(path.join(tmpDir, '.secrets'), 'A=1\n', 'utf-8');
    process.chdir(tmpDir);
    expect(findSecretsFile(tmpDir)).toBe(path.join(tmpDir, '.secrets'));
  });

  it('secretsList json and template mode', async () => {
    const { secretsList } = await import('./secrets.js');
    fs.writeFileSync(path.join(tmpDir, '.secrets'), 'Z=1\nA=2\n', 'utf-8');
    fs.writeFileSync(path.join(tmpDir, '.secrets.example'), 'A=\nB=\n', 'utf-8');
    fs.mkdirSync(path.join(tmpDir, '.git'));

    let out = '';
    const log = console.log;
    console.log = (s: string) => {
      out += s + '\n';
    };
    try {
      const keys = secretsList({ cwd: tmpDir, format: 'json' });
      expect(keys).toEqual(['A', 'Z']);
      expect(JSON.parse(out.trim())).toEqual(['A', 'Z']);

      out = '';
      secretsList({ cwd: tmpDir, template: '', format: 'json' });
      expect(JSON.parse(out.trim())).toEqual(['A', 'B']);
    } finally {
      console.log = log;
    }
  });

  it('secretsCheck missing, empty, extra, ok, strict, json', async () => {
    const { secretsCheck } = await import('./secrets.js');
    fs.mkdirSync(path.join(tmpDir, '.git'));
    fs.writeFileSync(path.join(tmpDir, '.secrets.example'), 'A=\nB=\nC=\n', 'utf-8');
    fs.writeFileSync(path.join(tmpDir, '.secrets'), 'A=1\nB=\nX=9\n', 'utf-8');

    let out = '';
    const log = console.log;
    console.log = (s: string) => {
      out += s + '\n';
    };
    try {
      const r1 = secretsCheck({ cwd: tmpDir, format: 'text' });
      expect(r1.missing).toEqual(['C']);
      expect(r1.empty).toEqual(['B']);
      expect(r1.extra).toEqual(['X']);
      expect(r1.ok).toBe(false);

      out = '';
      const r2 = secretsCheck({ cwd: tmpDir, format: 'json', strict: true });
      const j = JSON.parse(out.trim());
      expect(j.ok).toBe(false);
      expect(r2.ok).toBe(false);

      fs.writeFileSync(path.join(tmpDir, '.secrets'), 'A=1\nB=2\nC=3\n', 'utf-8');
      out = '';
      const r3 = secretsCheck({ cwd: tmpDir, format: 'json' });
      expect(JSON.parse(out.trim()).ok).toBe(true);
      expect(r3.ok).toBe(true);

      fs.writeFileSync(path.join(tmpDir, '.secrets'), 'A=1\nB=2\nC=3\nX=1\n', 'utf-8');
      const r4 = secretsCheck({ cwd: tmpDir, strict: false });
      expect(r4.ok).toBe(true);
      const r5 = secretsCheck({ cwd: tmpDir, strict: true });
      expect(r5.ok).toBe(false);
    } finally {
      console.log = log;
    }
  });

  it('secretsExec passes env to child and exit code', async () => {
    const { secretsExec } = await import('./secrets.js');
    fs.mkdirSync(path.join(tmpDir, '.git'));
    fs.writeFileSync(path.join(tmpDir, '.secrets'), 'MY_SECRET=hello\n', 'utf-8');
    const code = secretsExec({
      cwd: tmpDir,
      argv: ['node', '-e', 'if (process.env.MY_SECRET !== "hello") process.exit(2); process.exit(0);'],
    });
    expect(code).toBe(0);
  });

  it('secretsExec throws on missing .secrets', async () => {
    const { secretsExec } = await import('./secrets.js');
    fs.mkdirSync(path.join(tmpDir, '.git'));
    expect(() =>
      secretsExec({
        cwd: tmpDir,
        argv: ['node', '-e', 'process.exit(0)'],
      })
    ).toThrow();
  });

  it('secretsInit creates file and refuses overwrite', async () => {
    const { secretsInit } = await import('./secrets.js');
    fs.mkdirSync(path.join(tmpDir, '.git'));
    fs.writeFileSync(path.join(tmpDir, '.secrets.example'), 'K1=\nK2=\n', 'utf-8');
    const keys = secretsInit({ cwd: tmpDir });
    expect(keys).toEqual(['K1', 'K2']);
    expect(fs.readFileSync(path.join(tmpDir, '.secrets'), 'utf-8')).toContain('K1=');
    expect(() => secretsInit({ cwd: tmpDir })).toThrow(/already exists/);
  });

});
