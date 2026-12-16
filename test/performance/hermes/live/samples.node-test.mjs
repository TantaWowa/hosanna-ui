import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { channelPerf } from './channel-perf.mjs';

test('accept numeric process counters only for a live developer channel', () => {
  const values = {
    timestamp: 123456, utime: 123, stime: 0, starttime: 1, 'clk-tck': 100,
    used: 65536, anon: 32768, file: 24576, shared: 8192,
  };
  const fields = Object.entries(values).map(([k, v]) => `<${k}>${v}</${k}>`).join('');
  const xml = `<chanperf><id>dev</id><status>OK</status>${fields}</chanperf>`;
  assert.deepEqual(channelPerf(xml), values);
  assert.throws(() => channelPerf(xml.replace('dev', 'other')), /developer channel/);
  assert.throws(() => channelPerf(xml.replace('OK', 'ERROR')), /developer channel/);
  assert.throws(() => channelPerf(xml.replace('<utime>', '<unknown>')), /utime/);
  assert.throws(() => channelPerf(xml.replace('<clk-tck>100', '<clk-tck>0')), /clk-tck/);
});

test('select a screen and clock only in a new package, leaving source and Task intact', async t => {
  const root = await mkdtemp(path.join(tmpdir(), 'live-samples-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const stage = (mode, screen, output = mode) => {
    const args = [path.join(import.meta.dirname, 'stage-mode.mjs'), root, path.join(root, output), mode];
    if (screen) args.push(screen);
    execFileSync(process.execPath, args, {stdio: 'pipe'});
  };
  const get = (base, file) => readFile(path.join(root, base, file), 'utf8');
  const source = 'hsc/platforms/roku/src';
  for (const dir of [source, 'hermes/dist-build/pkg-dir']) {
    const pkg = path.join(root, dir);
    await mkdir(path.join(pkg, 'components'), {recursive: true});
    await writeFile(path.join(pkg, 'live-title.txt'), 'mixed');
    await writeFile(path.join(pkg, 'components/Task.brs'), 'untouched');
    await writeFile(path.join(pkg, 'components/Driver.brs'), dir === source ? 'standard' : 'anchor');
  }
  for (const mode of ['hsc', 'hsc-demand', 'hermes']) {
    stage(mode, 'sticky', mode + '-out');
    assert.equal(await get(mode + '-out', 'live-title.txt'), 'sticky');
    assert.equal(await get(mode + '-out', 'components/Task.brs'), 'untouched');
  }
  assert.equal(await get('hsc-out', 'components/Driver.brs'), 'standard');
  assert.equal(await get('hermes-out', 'components/Driver.brs'), 'anchor');
  assert.match(await get('hsc-demand-out', 'components/Driver.brs'), /m\.timer\.control = "stop"/);
  assert.equal(await get(source, 'live-title.txt'), 'mixed');
  assert.equal(await get(source, 'components/Driver.brs'), 'standard');
  assert.throws(() => stage('hsc', 'mixed', 'hsc-out'), /EEXIST/);
  assert.throws(() => stage('unsupported', 'mixed'), /Supply BUILD/);
  assert.throws(() => stage('hsc', 'unknown'), /Choose a named screen/);
  assert.throws(() => stage('hsc', undefined), /Choose a named screen/);
});
