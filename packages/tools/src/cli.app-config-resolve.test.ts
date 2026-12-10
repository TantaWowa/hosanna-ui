import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { runAppConfigResolveCommand } from './lib/cli.app-config-resolve';

describe('cli app-config:resolve', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-cli-app-config-'));
    fs.mkdirSync(path.join(tmpDir, 'assets', 'meta'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, 'assets', 'meta', 'app.config.json'),
      JSON.stringify({ rows: { base: true }, theme: { colors: { white: '#fff' } } }),
      'utf-8'
    );
    fs.writeFileSync(
      path.join(tmpDir, 'assets', 'meta', 'app.config.phone.json'),
      JSON.stringify({ $extendFile: './app.config.json', rows: { phone: true } }),
      'utf-8'
    );
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('prints resolved config to stdout', () => {
    let stdout = '';
    runAppConfigResolveCommand({ cwd: tmpDir, input: 'phone' }, text => {
      stdout += text;
    });
    expect(JSON.parse(stdout)).toEqual({
      rows: { base: true, phone: true },
      theme: { colors: { white: '#fff' } },
    });
  });

  it('writes resolved config to --out', () => {
    const outPath = path.join(tmpDir, 'build', 'app.config.resolved.json');
    let stdout = '';
    runAppConfigResolveCommand({ cwd: tmpDir, input: 'phone', out: outPath }, text => {
      stdout += text;
    });
    expect(stdout).toBe('');
    expect(JSON.parse(fs.readFileSync(outPath, 'utf-8'))).toEqual({
      rows: { base: true, phone: true },
      theme: { colors: { white: '#fff' } },
    });
  });
});
