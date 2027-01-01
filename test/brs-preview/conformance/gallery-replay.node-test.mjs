import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import sharp from 'sharp';
import { assertOriginalCapture } from './gallery.mjs';
import { classify, journey, recordLine } from './gallery-capture.mjs';
import { makeControl } from './gallery-controls.mjs';
import { capture, cases, readCapture, report } from './gallery-replay.mjs';

function folder(t) {
  const path = mkdtempSync(join(tmpdir(), 'sg-capture-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  return path;
}
const paths = {
  checkout: process.env.ROKU_SAMPLES_CHECKOUT,
  packages: process.env.ROKU_GALLERY_ZIPS,
  resources: process.env.ROKU_GALLERY_RESOURCES,
  launch: {},
  firstCheckpointMs: 4950,
  head: 'test',
};

test('keeps 64 gallery rows, both resolution cases and missing targets separate from controls', t => {
  assert.equal(cases().length, 65);
  assert.equal(cases([], true).length, 15);
  assert.throws(() => cases(['ButtonExample'], true));
  assert.throws(() => cases(['../elsewhere']));
  for (const item of cases()) assertOriginalCapture(item);
  for (const item of cases([], true)) assert.throws(() => assertOriginalCapture(item));
  const { rows } = report(folder(t));
  assert.equal(rows.length, 64);
  assert.equal(rows.find(r => r.id === 'RectangleExample').original.length, 2);
  assert.equal(rows.flatMap(r => r.controls).length, 15);
  assert.deepEqual(
    Object.values(rows[0].original[0].results).map(r => r.status),
    Array(3).fill('unmeasured')
  );
});

test('sends keys once at absolute times and never presses Wait or continues past app exit', async () => {
  for (const id of ['DialogExample', 'ProgressDialogExample', 'KeyboardExample']) {
    const [item] = cases([id]);
    const run = { ...item, frames: [], commands: [], gaps: [], events: [], firstCheckpointMs: 4950 };
    let current = 1700;
    const actual = [];
    await journey(run, {
      now: () => current,
      signal: new AbortController().signal,
      active: () => id !== 'KeyboardExample' || run.frames.length < 2,
      sleep: ms => {
        current += ms;
      },
      press: key => {
        actual.push([key, current]);
        current += 75;
      },
      screenshot: i => {
        current += 1060;
        return 'frame-' + i + '.png';
      },
    });
    const expected = id === 'KeyboardExample' ? item.checkpoints.slice(0, 2) : item.checkpoints;
    assert.deepEqual(
      actual,
      expected.filter(p => p.type === 'press').map(p => [p.key, 4950 + p.pressAtMs])
    );
    assert.deepEqual(
      run.frames.map(f => f.requested),
      expected.map(p => 4950 + p.atMs)
    );
    assert.equal(Boolean(run.gaps.length), id === 'KeyboardExample');
  }
});

test('classifies absent, blank, stale, unsupported and error observations without inventing a pass', async t => {
  const out = folder(t);
  const run = { resolution: 'hd', commands: [], checkpoints: [{}], frames: [], events: [], requests: {}, gaps: [] };
  assert.equal(await classify(run, out), 'unmeasured');
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#0f0f0f' } })
    .png()
    .toFile(join(out, 'frame.png'));
  run.frames.push({ file: 'frame.png', skewMs: 0 });
  assert.equal(await classify(run, out), 'blank');
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: 'black' } })
    .composite([{ input: { create: { width: 100, height: 100, channels: 3, background: 'red' } } }])
    .png()
    .toFile(join(out, 'frame.png'));
  assert.equal(await classify(run, out), 'captured');
  run.commands.push({ skewMs: -101 });
  assert.equal(await classify(run, out), 'partial');
  assert.match(run.gaps[0], /timing/);
  for (const failure of ['unsupported', 'error']) assert.equal(await classify({ ...run, failure }, out), failure);
});

test('records only reviewed application messages in order', () => {
  const run = { events: [] };
  recordLine(run, 'Inside Init', 1);
  recordLine(run, 'in pkg:/source/main.brs', 2);
  recordLine(run, 'item serial=private', 3);
  recordLine(run, 'itemFocused changed to: 1', 4);
  recordLine(run, 'itemFocused changed to: 1', 5);
  assert.deepEqual(
    run.events.map(e => e.ms),
    [1, 4, 5]
  );
});

test('control rewrites nested feeds and known resources only and preserves input bytes', () => {
  const url = 'http://192.168.1.1:55555/offline-00112233445566778899/';
  const bytes = text => Buffer.from(text);
  const zip = zipSync({ 'source/main.brs': bytes('url="http://fixture.example/feed.xml"') });
  const fixture = zipSync({
    'http/fixture.example/feed.xml': bytes('<img src="http://fixture.example/photo.png"/>'),
    'http/fixture.example/photo.png': bytes('pixel'),
  });
  const control = makeControl(zip, fixture, url);
  assert.deepEqual(control.edits, ['source/main.brs']);
  assert.ok(Buffer.from(unzipSync(control.zip)['source/main.brs']).toString().includes(url));
  assert.ok(Buffer.from(control.files['http/fixture.example/feed.xml']).toString().includes(url));
  assert.deepEqual(makeControl(zip, fixture, url).zip, control.zip);
  assert.notDeepEqual(zip, control.zip);
  assert.throws(() => makeControl(zip, fixture, 'http://public.example/'), /endpoint/);
  assert.throws(() => makeControl(zip, zipSync({ 'http/unknown.example/feed.xml': bytes('') }), url), /Unmapped/);
});

test(
  'interrupt and resume skip completed work, preserve staged ownership and detect evidence drift',
  { skip: !paths.packages || !paths.resources },
  async t => {
    const options = { ...paths, out: folder(t) };
    const item = { ...cases(['ExtendingCustomComponents'])[0], target: 'hosanna' };
    const take = driver => capture(options, item, driver);
    await assert.rejects(
      take(async () => {
        await assert.rejects(take(assert.fail), { code: 'EEXIST' });
        throw Error('interrupted');
      }),
      /interrupted/
    );
    assert.deepEqual(readdirSync(options.out), []);
    const saved = await take(async (_, path, run) => {
      await sharp({ create: { width: 1280, height: 720, channels: 3, background: 'white' } })
        .png()
        .toFile(join(path, 'frame.png'));
      run.frames.push({ file: 'frame.png', index: 0 });
    });
    assert.equal((await take(assert.fail)).capturedAt, saved.capturedAt);
    await assert.rejects(capture({ ...options, head: 'other' }, item, assert.fail), /new build/);
    writeFileSync(join(options.out, readdirSync(options.out)[0], 'frame.png'), 'changed');
    assert.throws(() => readCapture(options.out, item), /digest/);
  }
);

test(
  'every mapped original is withheld from hardware and every substituted control is reproducible',
  { skip: !paths.packages || !paths.resources },
  async t => {
    const out = folder(t);
    const fixture = readFileSync(paths.resources);
    for (const item of cases([], true)) {
      const original = await capture(
        { ...paths, out },
        { ...item, variant: 'original', target: 'device' },
        assert.fail
      );
      assert.equal(original.status, 'unmeasured');
      const zip = readFileSync(join(paths.packages, item.id + '.zip'));
      const control = makeControl(zip, fixture, 'http://192.168.1.1:55555/offline-00112233445566778899/');
      assert.ok(control.edits.length > 0);
    }
  }
);

test('declines a changed script before opening the hardware driver', async () => {
  const { captureDevice } = await import('./gallery-device.mjs');
  const [item] = cases(['PosterExample']);
  const input = { zip: Buffer.from('changed'), fixture: Buffer.from('changed') };
  await assert.rejects(captureDevice(input, '.', { ...item, variant: 'control' }), /input drift/);
});

test('treats a missing required video or unresolved fixture as incomplete evidence', async t => {
  const out = folder(t);
  const run = {
    resolution: 'hd',
    commands: [],
    checkpoints: [{}],
    frames: [{ file: 'sample.png' }],
    events: [],
    requests: { hits: [], missing: 0 },
    gaps: [],
    recordMotion: true,
    resourcesSha: 'fixture',
  };
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: 'black' } })
    .composite([{ input: { create: { width: 450, height: 180, channels: 3, background: 'red' } } }])
    .png()
    .toFile(join(out, 'sample.png'));
  assert.equal(await classify(run, out), 'partial');
  assert.deepEqual(run.gaps, ['No mapped resource observed', 'Missing recording']);
});

test('keeps an HD backing buffer unmeasured even inside an FHD viewport', async () => {
  const { engineDisplay } = await import('./gallery-edge.mjs');
  const read = (mode, sceneWidth, canvasWidth) =>
    engineDisplay(
      { mode, scene: [sceneWidth, (sceneWidth * 9) / 16], canvas: [canvasWidth, (canvasWidth * 9) / 16] },
      '1920x1080'
    );
  assert.deepEqual(read('1080p', 1920, 1920).gaps, []);
  assert.deepEqual(read('1080p', 1280, 1920).gaps, ['Scene resolution mismatch']);
  assert.deepEqual(read('1080p', 1920, 1280).gaps, ['Canvas resolution mismatch']);
  assert.deepEqual(read('720p', 1920, 1920).gaps, ['Display mode mismatch']);
});

test('retains the Ultra 1080p device profile for HD scene buffers', async () => {
  const { engineDisplay } = await import('./gallery-edge.mjs');
  const profile = { mode: '1080p', scene: [1280, 720], canvas: [1280, 720] };
  assert.deepEqual(engineDisplay(profile, '1280x720').gaps, []);
  assert.deepEqual(engineDisplay({ ...profile, mode: '720p' }, '1280x720').gaps, ['Display mode mismatch']);
});

test('transient Deck transfer retries the same completed video without a new lease', async t => {
  const { downloadVideo } = await import('./gallery-device.mjs');
  const destination = folder(t),
    attempts = [];
  const deliver = (_command, args) => {
    attempts.push(args);
    writeFileSync(args[3], 'incomplete');
    if (attempts.length === 1) throw Error('transient');
    writeFileSync(args[3], 'complete');
  };
  downloadVideo('video-id', destination, deliver);
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[1], attempts[0]);
  assert.equal(readFileSync(join(destination, 'hdmi.mp4'), 'utf8'), 'complete');
});
