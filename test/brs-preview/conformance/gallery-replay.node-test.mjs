import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import sharp from 'sharp';
import { assertOriginalCapture } from './gallery.mjs';
import { classify, digest, journey, recordLine } from './gallery-capture.mjs';
import { makeControl } from './gallery-controls.mjs';
import { encodeVideo, sampleSwaps } from './gallery-video.mjs';
import { capture, cases, directory, readCapture, replayEdge, report } from './gallery-replay.mjs';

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

test('sets the native Edge content size before taking the HD or FHD pre-roll', async () => {
  const { recordingPreRoll } = await import('./gallery-edge.mjs');
  for (const width of [1280, 1920]) {
    const viewport = { width, height: (width * 9) / 16 };
    const steps = [];
    const session = {
      async send(method, parameters) {
        steps.push([method, parameters]);
        return { windowId: 23 };
      },
      async detach() {
        steps.push('detach');
      },
    };
    const page = {
      context: () => ({
        async newCDPSession(target) {
          assert.equal(target, page);
          return session;
        },
      }),
      async goto(url) {
        assert.match(url, /^data:text\/html,/);
        steps.push('blank document');
      },
      async screenshot(options) {
        steps.push(options.type);
        return 'initial';
      },
    };
    assert.equal(await recordingPreRoll(page, viewport), 'initial');
    assert.deepEqual(steps, [
      ['Browser.getWindowForTarget', undefined],
      ['Browser.setContentsSize', { windowId: 23, ...viewport }],
      'detach',
      'blank document',
      'jpeg',
    ]);
    steps.length = 0;
    session.send = async () => {
      throw Error('No Edge window');
    };
    await assert.rejects(recordingPreRoll(page, viewport), /No Edge window/);
    assert.deepEqual(steps, ['detach']);
  }
});

test('records the most recent Edge swap at each 40 ms boundary, including idle and interrupted motion', () => {
  // The first four visible positions arrive in 50 ms. Keeping each for
  // a separate frame would stretch the opening part of the glide to 120 ms.
  const clock = sampleSwaps(1000, 'start');
  for (const [ms, x] of [
    [31, 190],
    [48, 260],
    [64, 322],
    [81, 378],
    [120, 470],
    [141, 300],
    [315, 123],
  ]) {
    clock.onFrame({ timestamp: 1000 + ms, data: x });
  }
  assert.deepEqual(clock.frames(360), ['start', 190, 322, 470, 300, 300, 300, 300, 123]);
  assert.deepEqual(clock.swapsMs, [31, 48, 64, 81, 120, 141, 315]);
});

test('keeps the raw stop tail without borrowing future swaps or extending the recording', () => {
  // Two swaps at or after stop still precede the nominal end of the
  // WebM. Neither belongs at the 80 ms sample.
  const clock = sampleSwaps(1000, 'initial');
  const swaps = [12, 40, 40.25, 79, 80.25, 93.5, 100.1328125];
  for (const ms of swaps) clock.onFrame({ timestamp: 1000 + ms, data: ms });
  assert.deepEqual(clock.frames(93.5), ['initial', 40, 79]);
  assert.deepEqual(clock.swapsMs, swaps);
  assert.deepEqual(clock.selectedSwapIndices, [-1, 1, 3]);
});

test('samples every boundary strictly before stop and holds the latest eligible image', () => {
  const clock = sampleSwaps(0, 'initial');
  for (const ms of [0, 15, 15.5, 120, 128]) clock.onFrame({ timestamp: ms, data: ms });
  assert.deepEqual(clock.frames(120), [0, 15.5, 15.5]);
  assert.deepEqual(clock.selectedSwapIndices, [0, 2, 2]);
  assert.deepEqual(clock.frames(120.01), [0, 15.5, 15.5, 120]);
  assert.deepEqual(clock.selectedSwapIndices, [0, 2, 2, 3]);
});

test('rejects a clock with no usable swap, a full period of skew, or a broken tail', () => {
  for (const times of [[100], [98, 102], [10, 140], [10, 106, 105], [-1, 10], [10, Infinity], [10, '12']]) {
    const clock = sampleSwaps(0, 'initial');
    for (const timestamp of times) clock.onFrame({ timestamp, data: 'frame' });
    assert.throws(() => clock.frames(100), /swap/, JSON.stringify(times));
  }
});

test('identifies the exact swap in a broken raw clock', () => {
  const clock = sampleSwaps(1000, 'initial');
  for (const timestamp of [1008, 1107, 1105]) clock.onFrame({ timestamp, data: 'frame' });
  assert.throws(() => clock.frames(100), /swap clock at index 2 .*105 ms.*previous 107 ms.*stop 100 ms/);
});

test('quarantines both observed Edge inversions without reordering or sampling across them', async t => {
  const jpeg = await sharp({ create: { width: 16, height: 9, channels: 3, background: 'blue' } })
    .jpeg()
    .toBuffer();
  // 6bc59f4: the original stayed within one 40 ms slot. The control crossed a boundary.
  for (const [index, previous, current, stop] of [
    [495, 9390.7880859375, 9374.121826171875, 11602.93825], // AnimationParallelExample original
    [362, 7206.52587890625, 7189.85888671875, 11611.323750000003], // AnimationFloatExample control
  ]) {
    const out = folder(t);
    const run = { viewport: '16x9' };
    const clock = sampleSwaps(0, jpeg);
    const timestamps = [...Array.from({ length: index - 1 }, (_, i) => i * 16), previous, current, stop + 1];
    for (const timestamp of timestamps) clock.onFrame({ timestamp, data: jpeg });
    assert.throws(() => clock.frames(stop), new RegExp('swap clock at index ' + index + ' '));
    await encodeVideo(clock, stop, out, run);
    assert.deepEqual(readdirSync(out), ['motion-clock.json']);
    const bytes = readFileSync(join(out, run.motionFailure.file));
    assert.equal(digest(bytes), run.motionFailure.sha);
    assert.equal(
      run.motionFailure.reason,
      `Invalid Edge swap clock at index ${index} (${current} ms, previous ${previous} ms, stop ${stop} ms)`
    );
    const trace = JSON.parse(bytes);
    assert.deepEqual(trace.swapsMs, timestamps);
    assert.equal(trace.durationMs, stop);
    assert.equal(trace.receivedMs.length, timestamps.length);
    assert.ok(trace.receivedMs.every((time, i, times) => time >= (times[i - 1] ?? 0)));
    assert.equal(run.video, undefined);
    assert.equal(run.frameClock, undefined);
    assert.deepEqual(clock.selectedSwapIndices, []);
  }
});

test('finishes independent Edge pairs before failing the batch, but stops at a fatal error or cancellation', async () => {
  const selected = cases(['AnimationColorExample', 'AnimationParallelExample']);
  const calls = [];
  const take = async (item, target) => {
    const run = { ...item, target };
    calls.push(directory(run));
    if (item === selected[0] && target === 'engine') run.motionFailure = { reason: 'Invalid Edge swap clock' };
    return run;
  };
  await assert.rejects(replayEdge(selected, take), /AnimationColorExample-hd-original-engine.*Invalid Edge swap clock/);
  assert.deepEqual(calls, [
    'AnimationColorExample-hd-original-hosanna',
    'AnimationColorExample-hd-original-engine',
    'AnimationParallelExample-hd-original-hosanna',
    'AnimationParallelExample-hd-original-engine',
  ]);
  for (const fatal of [new Error('Unexpected Edge frame'), new DOMException('Cancelled', 'AbortError')]) {
    const completed = [];
    await assert.rejects(
      replayEdge(selected, async (item, target) => {
        if (target === 'hosanna') throw fatal;
        await new Promise(resolve => setImmediate(resolve));
        completed.push(item.id);
        return take(item, target);
      }),
      error => error === fatal
    );
    assert.deepEqual(completed, ['AnimationColorExample']);
  }
});

test('retains valid stills and rejects invalid motion in the replay and score CLIs', async t => {
  const root = folder(t);
  const item = { ...cases(['AnimationParallelExample'])[0], target: 'hosanna' };
  const out = join(root, directory(item));
  mkdirSync(out);
  const run = {
    ...item,
    head: 'a'.repeat(40),
    firstCheckpointMs: 4950,
    launch: {},
    viewport: '1280x720',
    commands: [],
    frames: [{ file: 'frame-0.png', index: 0, skewMs: 0 }],
    requests: { hits: [], missing: 0 },
    events: [{ ms: 100, line: 'Inside Init' }],
    gaps: [],
    errors: [],
  };
  const still = sharp({ create: { width: 1280, height: 720, channels: 3, background: 'black' } }).composite([
    { input: { create: { width: 450, height: 180, channels: 3, background: 'red' } } },
  ]);
  await still.png().toFile(join(out, 'frame-0.png'));
  const jpeg = await still.jpeg().toBuffer();
  const clock = sampleSwaps(0, jpeg);
  for (const timestamp of [42, 39]) clock.onFrame({ timestamp, data: jpeg });
  await encodeVideo(clock, 100, out, run);
  run.status = await classify(run, out);
  assert.equal(run.status, 'partial');
  writeFileSync(join(out, 'run.json'), JSON.stringify(run));
  assert.deepEqual(readCapture(root, item).frames, run.frames);
  assert.equal(run.frames[0].blank, false);
  assert.deepEqual(readCapture(root, item).events, run.events);
  const cli = (script, ...args) => {
    const result = spawnSync(process.execPath, [join(import.meta.dirname, script), '--out', root, ...args], {
      encoding: 'utf8',
      maxBuffer: 4_000_000,
    });
    assert.equal(result.status, 1, result.stderr);
    return JSON.parse(result.stdout);
  };
  const index = cli('gallery-replay.mjs', '--source', 'report');
  const result = index.rows.find(r => r.id === item.id).original[0].results.hosanna;
  assert.equal(result.frames, 1);
  assert.equal(result.motionFailure.sha, run.motionFailure.sha);
  assert.deepEqual(index.rejected, [directory(item)]);
  const scores = cli('gallery-score.mjs', '--head', run.head);
  assert.deepEqual(scores.rejected, [directory(item)]);
  const score = scores.rows.find(r => r.id === item.id).cases[0].results.hosanna;
  assert.equal(score.checks.motion.status, 'unmeasured');
  assert.equal(score.checks.motion.detail, run.motionFailure.reason);
  assert.equal(score.checks.timing.detail, run.motionFailure.reason);
  assert.equal(score.combined, 'unmeasured');
  assert.equal(score.binding, undefined);
  writeFileSync(join(out, 'run.json'), JSON.stringify({ ...run, status: 'captured' }));
  assert.throws(() => readCapture(root, item), /Invalid motion/);
  writeFileSync(join(out, 'run.json'), JSON.stringify(run));
  writeFileSync(join(out, run.motionFailure.file), 'changed');
  assert.throws(() => readCapture(root, item), /digest/);
});

test('rejects missing frame data even when a newer swap occupies the same slot', () => {
  for (const data of [undefined, Buffer.alloc(0)]) {
    const clock = sampleSwaps(0, 'initial');
    clock.onFrame({ timestamp: 35, data });
    clock.onFrame({ timestamp: 38, data: 'frame' });
    assert.throws(() => clock.frames(100), /frame/i);
  }
});

test('validates the viewport even on a pending swap excluded at stop', () => {
  const clock = sampleSwaps(0, 'initial', { width: 1280, height: 720 });
  clock.onFrame({ timestamp: 32, data: 'good', viewportWidth: 1280, viewportHeight: 720 });
  clock.onFrame({ timestamp: 103, data: 'bad', viewportWidth: 1272, viewportHeight: 636 });
  assert.throws(() => clock.frames(100), /1272x636/);
});

test('rejects invalid swap clocks instead of manufacturing held frames', () => {
  assert.throws(() => sampleSwaps(0, 'first').frames(100), /swap/);
  for (const timestamp of [NaN, 119, 100000]) {
    const clock = sampleSwaps(100, 'first');
    clock.onFrame({ timestamp: 120, data: 'right' });
    clock.onFrame({ timestamp, data: 'left' });
    assert.throws(() => clock.frames(400), /swap/);
  }
});

test('rejects a cropped pre-roll or swap even if its reported viewport is HD and another swap replaces it', async t => {
  const jpeg = (width, height) =>
    sharp({ create: { width, height, channels: 3, background: '#888' } })
      .jpeg()
      .toBuffer();
  const full = await jpeg(1280, 720);
  const cropped = await jpeg(1272, 636);
  const short = await jpeg(1280, 640);
  const viewport = { width: 1280, height: 720 };
  const out = folder(t);
  const swap = (timestamp, data) => ({ timestamp, data, viewportWidth: 1280, viewportHeight: 720 });
  for (const [initial, swaps, expected] of [
    [full, [swap(35, cropped), swap(68, full)], /1272x636.*swap 0/],
    [short, [swap(0, full)], /1280x640.*pre-roll/],
    [full, [swap(1, cropped), swap(20, full)], /1272x636.*swap 0/],
    [full, [swap(1, full), swap(121, short)], /1280x640.*swap 1/],
    [full, [swap(1, Buffer.from('broken')), swap(20, full)], /unreadable.*swap 0/],
    [full, [swap(42, full), swap(39, cropped)], /1272x636.*swap 1/],
  ]) {
    const clock = sampleSwaps(0, initial, viewport);
    swaps.forEach(clock.onFrame);
    await assert.rejects(encodeVideo(clock, 120, out, { viewport: '1280x720' }), expected);
    assert.deepEqual(readdirSync(out), []);
  }
});

test('preserves a dark flat field through the Edge JPEG to WebM round trip', async t => {
  for (const tool of ['ffmpeg', 'ffprobe']) {
    if (spawnSync(tool, ['-version'], { stdio: 'ignore' }).error?.code === 'ENOENT') return t.skip(tool + ' missing');
  }
  const out = folder(t);
  const run = { viewport: '128x72' };
  const jpeg = await sharp({ create: { width: 128, height: 72, channels: 3, background: '#153242' } })
    .jpeg({ quality: 90 })
    .toBuffer();
  const clock = sampleSwaps(0, jpeg);
  clock.onFrame({ timestamp: 16, data: jpeg });
  clock.onFrame({ timestamp: 122.5, data: jpeg });
  await encodeVideo(clock, 119.25, out, run);
  const decoded = execFileSync('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-i',
    join(out, run.video.file),
    '-frames:v',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  ]);
  const expected = await sharp(jpeg).raw().toBuffer();
  assert.equal(decoded.length, expected.length);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(decoded[i] - expected[i]) <= 4, 'RGB ' + [...decoded.subarray(0, 3)]);
  clock.frames(130); // Resampling cannot change the saved recording trace.
  assert.equal(run.frameClock.colorRange, 'tv');
  assert.equal(run.frameClock.durationMs, 119.25);
  assert.equal(run.frameClock.receivedMs.length, 2);
  assert.ok(run.frameClock.receivedMs[1] >= run.frameClock.receivedMs[0]);
  assert.deepEqual(run.frameClock.swapsMs, [16, 122.5]);
  assert.deepEqual(run.frameClock.selectedSwapIndices, [-1, 0, 0]);
  assert.equal(run.frameClock.excludedAtOrAfterStop, 1);
  assert.equal(run.video.frames, 3);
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
  recordLine(run, 'x: -0.5', 6);
  recordLine(run, 'y: 12', 7);
  recordLine(run, 'x: unrelated', 8);
  assert.deepEqual(
    run.events.map(e => e.ms),
    [1, 4, 5, 6, 7]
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

test('rejects stale profile and timing records and mixed device and Edge control inputs', t => {
  const root = folder(t);
  const [item] = cases(['PosterExample'], true);
  const control = {
    ...item,
    firstCheckpointMs: paths.firstCheckpointMs,
    launch: paths.launch,
    frames: [],
    events: [],
    originalSha: item.sha,
    originalResourcesSha: item.resourcesSha,
    sha: 'a'.repeat(64),
    resourcesSha: 'b'.repeat(64),
    status: 'unmeasured',
  };
  function save(target, values = {}) {
    const dir = join(root, 'PosterExample-hd-control-' + target);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ ...control, target, ...values }));
  }
  save('device');
  save('hosanna');
  assert.doesNotThrow(() => report(root));
  for (const field of ['sha', 'resourcesSha']) {
    save('hosanna', { [field]: 'c'.repeat(64) });
    assert.throws(() => report(root), /Control input drift/);
  }
  save('hosanna', { firstCheckpointMs: 100 });
  assert.throws(() => report(root), /checkpoint time/);
  save('hosanna', { launch: { altered: 'yes' } });
  assert.throws(() => report(root), /launch arguments/);
  save('hosanna', { status: 'captured', displayResolution: '1280x720', sceneResolution: '1280x720' });
  assert.throws(() => report(root), /display profile/);
});

test('a playable but truncated device recording cannot cover the last checkpoint', async t => {
  const out = folder(t);
  const run = {
    target: 'device',
    resolution: 'hd',
    commands: [],
    checkpoints: [{}],
    frames: [{ file: 'sample.png', requested: 9350 }],
    requests: {},
    gaps: [],
    recordMotion: true,
    recordReadyMs: 2653,
    video: { fps: 15, durationMs: 3067 },
  };
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: 'black' } })
    .composite([{ input: { create: { width: 450, height: 180, channels: 3, background: 'red' } } }])
    .png()
    .toFile(join(out, 'sample.png'));
  assert.equal(await classify(run, out), 'partial');
  assert.deepEqual(run.gaps, ['Recording ends before last checkpoint']);
  run.gaps = [];
  run.video.durationMs = 7400;
  assert.equal(await classify(run, out), 'captured');
});

test(
  'the original roScreen sprite presents a native canvas and receives all four keys in Edge',
  { skip: !paths.packages || !process.env.BRS_ENGINE_MODULES, timeout: 40000 },
  async t => {
    const { withEdge } = await import('./gallery-edge.mjs');
    const out = folder(t);
    const [item] = cases(['SimpleAnimatedSprite']);
    const run = await withEdge(process.env.BRS_ENGINE_MODULES, driver =>
      capture({ ...paths, out }, { ...item, target: 'hosanna' }, driver)
    );
    assert.equal(run.canvasResolution, '1280x720');
    assert.equal(run.frameClock.source, 'edge-frame-swap');
    assert.ok(run.frameClock.swapsMs.length > 1);
    assert.equal(run.video.durationMs, run.frameClock.periodMs * run.video.frames);
    assert.equal(run.video.fps, 25);
    assert.equal(run.frames.length, 5);
    assert.ok(run.frames.every(frame => !frame.blank));
    assert.deepEqual(
      run.commands.map(c => c.key),
      ['Right', 'Right', 'Left', 'Left']
    );
    assert.deepEqual(run.errors, []);
  }
);

test('retry transient identity and Home requests only, never a launch or journey key', async t => {
  const { ecp } = await import('./device.mjs');
  let attempts;
  t.mock.method(globalThis, 'fetch', async () => {
    if (++attempts === 1) return new Response('', { status: 503 });
    return new Response('ready');
  });
  for (const path of ['query/device-info', 'keypress/Home']) {
    attempts = 0;
    assert.equal(await ecp('127.0.0.1', path), 'ready');
    assert.equal(attempts, 2);
  }
  for (const path of ['launch/dev', 'keypress/Right', 'query/active-app']) {
    attempts = 0;
    await assert.rejects(ecp('127.0.0.1', path), { status: 503 });
    assert.equal(attempts, 1);
  }
});

test(
  'observes mapped poster requests inside the Hosanna asset bundle',
  { skip: !paths.packages || !paths.resources || !process.env.BRS_ENGINE_MODULES, timeout: 25000 },
  async t => {
    const { withEdge } = await import('./gallery-edge.mjs');
    const out = folder(t);
    const [item] = cases(['PosterExample']);
    const run = await withEdge(process.env.BRS_ENGINE_MODULES, driver =>
      capture({ ...paths, out }, { ...item, target: 'hosanna' }, driver)
    );
    assert.deepEqual(run.gaps, []);
    assert.deepEqual(run.requests, { hits: ['http/sdktestinglab.com/Tutorial/images/videopg.jpg'], missing: 0 });
    assert.equal(run.status, 'captured');
  }
);
