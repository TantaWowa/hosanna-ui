import { strict as assert } from 'node:assert';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { REVISION } from './catalog.mjs';
import { withRoku } from './device.mjs';
import { engineVersion, prepareProbe, readOverrides, sceneGraphVersion } from './probes.mjs';
import { refresh } from './refresh.mjs';
import { replay } from './replay.mjs';

const original = 'PROBE|A|ret=true hasFocus=true inChain=true chain=/sample';
const changed = 'PROBE|A|ret=true hasFocus=false inChain=true chain=/sample/child';
const device = { model: '1234X', os: '1.2.3', displayResolution: '1920x1080', lines: [original, 'PROBE|done'] };
const engine = { engineVersion, sceneGraphVersion, displayResolution: '1280x720', lines: [changed, 'PROBE|done'] };

function fixture(t) {
  const references = mkdtempSync(join(tmpdir(), 'sg-refresh-'));
  t.after(() => rmSync(references, { recursive: true, force: true }));
  const trace = { lines: [original, 'PROBE|done'] };
  const probe = {
    id: 'setfocus-return-probe',
    revision: REVISION,
    resolution: 'hd',
    keys: [],
    references: { device: { ...trace, model: 'Example', os: '1.2' }, engine: trace },
  };
  const options = { action: 'capture', source: 'device', probe, references };
  const file = name => join(references, probe.id, name);
  const decide = (action, confirm, source = 'device') => refresh({ ...options, action, source, confirm });
  return { options, probe, references, file, decide };
}

test('shows before and after, requires review, and accepts or rejects only the selected source', async t => {
  const { options, probe, references, file, decide } = fixture(t);
  const candidate = await refresh(options, () => device);
  assert.deepEqual(
    candidate.changes.find(c => c.field === 'os'),
    { field: 'os', before: '1.2', after: '1.2.3' }
  );
  assert.equal(candidate.records, 2);
  assert.equal(candidate.baseline, 'pinned');
  assert.deepEqual(readOverrides(probe, references), {});
  assert.deepEqual(await decide('review'), candidate);
  await assert.rejects(refresh(options, assert.fail), /pending/);
  await assert.rejects(decide('accept'), /Review/);
  await decide('accept', candidate.review);
  assert.equal(readOverrides(probe, references).device.os, device.os);
  const before = readFileSync(file('device.json'));
  const other = await refresh({ ...options, source: 'engine' }, () => engine);
  assert.deepEqual(other.firstDeviceDifference, { line: 1, expected: original, actual: changed });
  assert.deepEqual(other.changes.at(-1), { line: 1, before: original, after: changed });
  await assert.rejects(decide('accept', candidate.review, 'engine'), /Review/);
  await decide('reject', other.review, 'engine');
  assert.deepEqual(readdirSync(file('.')), ['device.json']);
  assert.deepEqual(readFileSync(file('device.json')), before);
  const updated = await refresh(options, () => ({ ...device, os: '2.0' }));
  assert.equal(updated.baseline, 'accepted');
  assert.deepEqual(updated.changes, [{ field: 'os', before: '1.2.3', after: '2.0' }]);
  await decide('reject', updated.review);
  assert.deepEqual(readFileSync(file('device.json')), before);
});

test('a changed candidate or baseline invalidates the previous review', async t => {
  const { options, file, decide } = fixture(t);
  const first = await refresh(options, () => device);
  await decide('accept', first.review);
  const second = await refresh(options, () => ({ ...device, os: '2.0' }));
  const change = (name, os) => {
    const data = JSON.parse(readFileSync(file(name)));
    writeFileSync(file(name), JSON.stringify({ ...data, os }));
  };
  change('device.pending.json', '3.0');
  await assert.rejects(decide('accept', second.review), /Review/);
  const fresh = await decide('review');
  change('device.json', '1.2.4');
  await assert.rejects(decide('accept', fresh.review), /Review/);
  const last = await decide('review');
  await decide('accept', last.review);
  assert.equal(JSON.parse(readFileSync(file('device.json'))).os, '3.0');
});

test('changing the compared Roku reference also invalidates an engine review', async t => {
  const { options, decide } = fixture(t);
  const pending = await refresh({ ...options, source: 'engine' }, () => engine);
  const roku = await refresh(options, () => ({ ...device, lines: engine.lines }));
  await decide('accept', roku.review);
  await assert.rejects(decide('accept', pending.review, 'engine'), /Review/);
  const revised = await decide('review', undefined, 'engine');
  assert.equal(revised.firstDeviceDifference, undefined);
  await decide('accept', revised.review, 'engine');
});

test('blocks incomplete traces, unsupported plans, bad provenance and concurrent writes', async t => {
  const { options, probe, references, file, decide } = fixture(t);
  for (const plan of [{ id: '../escape' }, { revision: 'unreviewed' }, { resolution: 'fhd' }, { keys: ['Play'] }]) {
    await assert.rejects(refresh({ ...options, probe: { ...probe, ...plan } }, assert.fail), /reviewed/);
  }
  await assert.rejects(refresh({ ...options, source: '../elsewhere' }, assert.fail), /source/);
  assert.deepEqual(readdirSync(references), []);
  await assert.rejects(
    refresh(options, () => ({ ...device, lines: ['PROBE|done'] })),
    /trace/
  );
  await assert.rejects(
    refresh(options, () => ({ ...device, extra: true })),
    /provenance/
  );
  await assert.rejects(
    refresh(options, () => {
      throw new Error('timeout');
    }),
    /timeout/
  );
  assert.deepEqual(readdirSync(file('.')), []);
  const current = await refresh(options, async () => {
    await assert.rejects(refresh(options, assert.fail), { code: 'EEXIST' });
    return device;
  });
  writeFileSync(file('device.pending.json'), '{}');
  await assert.rejects(decide('accept', current.review), /provenance/);
  assert.equal(existsSync(file('device.json')), false);
});

test('refuses a checkout, linked probe folder and linked result before capture', async t => {
  const { options, references, file } = fixture(t);
  await assert.rejects(refresh({ ...options, references: import.meta.dirname }, assert.fail), /outside Git/);
  const target = join(references, 'unrelated');
  mkdirSync(target);
  symlinkSync(target, file('.'), 'dir');
  await assert.rejects(refresh(options, assert.fail), /local reference/);
  assert.deepEqual(readdirSync(target), []);
  rmSync(file('.'));
  mkdirSync(file('.'));
  mkdirSync(file('.git'));
  await assert.rejects(refresh(options, assert.fail), /outside Git/);
  rmSync(file('.git'), { recursive: true });
  symlinkSync(join(target, 'other'), file('device.pending.json'));
  await assert.rejects(refresh(options, assert.fail), /linked/);
  assert.deepEqual(readdirSync(target), []);
});

function lab({ mismatch, homeError, releaseError } = {}) {
  const calls = [];
  const target = {
    id: 'test',
    platform: 'Roku',
    kind: 'physical',
    online: true,
    name: 'test',
    connection: { host: '127.0.0.1', serial: 'example' },
  };
  function command(action, ...args) {
    calls.push(action);
    if (action === 'devices') return [{ ...target, name: 'test ci', id: 'ci' }, target];
    if (action === 'reserve') {
      assert.equal(args[1], target.id);
      return { session: { id: 'lease', state: 'active', deviceId: target.id }, leaseToken: 'example' };
    }
    assert.equal(action, 'release');
    assert.deepEqual(args, ['--session', 'lease', '--lease', 'example']);
    return { id: 'lease', state: releaseError ? 'active' : 'closed' };
  }
  async function request(host, path) {
    calls.push(path);
    assert.equal(host, target.connection.host);
    if (path === 'query/device-info') {
      return (
        '<model-number>1234X</model-number><ui-resolution>1080p</ui-resolution>' +
        '<software-version>1.2.3</software-version><serial-number>' +
        (mismatch ? 'other' : 'example') +
        '</serial-number>'
      );
    }
    if (path === 'query/active-app') return '<app type="home">Home</app>';
    assert.equal(path, 'keypress/Home');
    if (homeError) throw new Error('Home failed');
  }
  return { calls, command, request };
}

test('verified lease is returned Home and released on success, failure and signal', async () => {
  const listeners = process.listenerCount('SIGTERM');
  for (const scenario of ['success', 'throw', 'signal']) {
    const driver = lab();
    const run = withRoku(async (host, signal) => {
      driver.calls.push('run');
      assert.equal(host, '127.0.0.1');
      if (scenario === 'throw') throw new Error('capture failed');
      if (scenario === 'signal') {
        process.emit('SIGTERM');
        assert.equal(signal.aborted, true);
      }
      return device.lines;
    }, driver);
    if (scenario === 'success') assert.deepEqual(await run, device);
    else await assert.rejects(run, scenario === 'throw' ? /capture failed/ : /interrupted/);
    assert.deepEqual(driver.calls, [
      'devices',
      'reserve',
      'devices',
      'query/device-info',
      'run',
      'keypress/Home',
      'query/active-app',
      'release',
    ]);
    assert.equal(process.listenerCount('SIGTERM'), listeners);
  }
});

test('unverified device is never used and cleanup failures do not become successful captures', async () => {
  const mismatch = lab({ mismatch: true });
  await assert.rejects(withRoku(assert.fail, mismatch), /identity mismatch/);
  assert.deepEqual(mismatch.calls, ['devices', 'reserve', 'devices', 'query/device-info', 'release']);
  const home = lab({ homeError: true });
  await assert.rejects(
    withRoku(() => [], home),
    /Home failed/
  );
  assert.equal(home.calls.at(-1), 'release');
  await assert.rejects(
    withRoku(() => [], lab({ releaseError: true })),
    /Unconfirmed/
  );
});

test('interrupt during Home still fails the capture and closes the lease', async () => {
  const driver = lab();
  const request = driver.request;
  driver.request = (host, path) => {
    if (path === 'keypress/Home') process.emit('SIGINT');
    return request(host, path);
  };
  await assert.rejects(
    withRoku(() => device.lines, driver),
    /interrupted/
  );
  assert.equal(driver.calls.at(-1), 'release');
});

test('retries a transient release failure on the same lease', async () => {
  const driver = lab();
  const command = driver.command;
  let attempts = 0;
  driver.command = (...args) => {
    if (args[0] === 'release' && attempts++ === 0) throw new Error('temporary failure');
    return command(...args);
  };
  await withRoku(() => device.lines, driver);
  assert.equal(attempts, 2);
  assert.equal(driver.calls.at(-1), 'release');
});

const checkout = process.env.BRS_ENGINE_CHECKOUT;
const modules = process.env.BRS_ENGINE_MODULES;
test(
  'a reviewed Edge capture replays independently of the pinned Roku trace',
  {
    skip: !checkout || !modules,
    timeout: 45_000,
  },
  async t => {
    const { references } = fixture(t);
    const probe = prepareProbe(checkout, 'setfocus-return-probe');
    const options = { probe, references, source: 'engine', modules };
    const pending = await refresh({ ...options, action: 'capture' });
    assert.equal(pending.records, 13);
    assert.equal(pending.firstDeviceDifference?.line, 6);
    assert.deepEqual(readOverrides(probe, references), {});
    await refresh({ ...options, action: 'accept', confirm: pending.review });
    const report = await replay({ checkout, modules, references, out: references }, [probe.id]);
    const { provenance, results } = report.cases[0];
    assert.equal(provenance.find(p => p.source === 'engine').accepted, true);
    assert.equal(provenance.find(p => p.source === 'device').accepted, false);
    const result = results.find(r => r.simulator === 'engine');
    assert.equal(result.baseline.status, 'pass');
    assert.equal(result.device.status, 'mismatch');
    assert.equal(result.device.first.line, 6);
  }
);
