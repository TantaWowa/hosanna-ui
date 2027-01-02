// Optional live check after replacing public attachments. Standard docs validation stays offline.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { chromium } from 'playwright';
import { firstDifference, formatReading } from '../src/components/SampleScorecard/outcomes.mjs';

const base = new URL(process.argv[2]);
assert.equal(base.hostname, '127.0.0.1', 'Serve the website build on loopback');
const gallery = JSON.parse(readFileSync(new URL('../src/components/SampleExplorer/gallery.json', import.meta.url)));
const snapshot = JSON.parse(
  readFileSync(new URL('../src/components/SampleScorecard/measurements.json', import.meta.url))
);
const previous = JSON.parse(readFileSync(new URL('../src/components/SampleScorecard/baseline.json', import.meta.url)));
const secureInput = () =>
  process.platform === 'darwin' &&
  execFileSync('ioreg', ['-n', 'Root', '-d', '1'], { encoding: 'utf8' }).includes('kCGSSessionSecureInputPID');
const before = secureInput();
const browser = await chromium.launch({ channel: 'msedge', env: { ...process.env, HOME: userInfo().homedir } });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  const button = name => page.getByRole('button', { name, exact: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const url = new URL('roku-comparisons', base);
  await page.goto(url + '?sample=GridPanelExample');
  const samples = page.getByLabel(/^Sample \(/);
  await samples.waitFor();
  assert.equal(await samples.locator('option:enabled').count(), 64);
  const find = page.getByRole('searchbox', { name: 'Search samples' });
  await find.fill('gridpanel');
  assert.equal(await samples.locator('option:enabled').count(), 1);
  await find.press('ArrowRight');
  assert.equal(await button('Start').getAttribute('aria-current'), 'step');
  await find.fill('');
  await button('Start').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('button[aria-current=step]').filter({ hasText: 'Right' }).waitFor();
  await button('Wipe').click();
  await page.getByRole('slider').press('ArrowLeft');
  await page.getByLabel('Right target').selectOption('2');
  // Docusaurus updates the share link after applying the new query string.
  await page.locator('a[href*="pair=02"][href*="amount=49"]').waitFor();
  const link = await page.getByRole('link', { name: 'Link to this view' }).getAttribute('href');
  await page.goto(new URL(link, base).href);
  assert.equal(await page.getByRole('slider').inputValue(), '49');
  assert.equal(await page.getByLabel('Right target').inputValue(), '2');
  await button('Difference').click();
  await page.locator('[data-mode=difference]').waitFor();
  await page.getByRole('link', { name: 'Sample scorecard' }).click();
  await page.locator('details#GridPanelExample[open]').getByText('Compare checkpoints').click();
  await page.getByRole('heading', { name: 'GridPanelExample', exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await button('Opacity').click();
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 940 });

  // Follow an original, measured region from the scorecard. Derive the
  // verdicts from this revision so a genuine rerun can change the outcome.
  const card = new URL('docs/platforms/platforms-roku-sample-scorecard', base);
  await page.goto(card.href);
  const totals = page.locator('[data-sample-scorecard]');
  const builds = totals.getByRole('group', { name: 'Benchmark date' });
  const currentDate = builds.getByRole('button', { name: new RegExp(snapshot.head.slice(0, 7)) });
  const baselineDate = builds.getByRole('button', { name: new RegExp(previous.head.slice(0, 7)) });
  await currentDate.waitFor();
  assert.equal(await currentDate.getAttribute('aria-pressed'), 'true');
  await totals.locator('summary').first().click();
  await totals.getByRole('table', { name: 'Hosanna changes in samples' }).waitFor();
  await baselineDate.click();
  await page.waitForURL(url => url.searchParams.get('head') === previous.head);
  assert.equal(await baselineDate.getAttribute('aria-pressed'), 'true');
  await currentDate.click();
  await page.waitForURL(url => url.searchParams.get('head') === snapshot.head);
  const method = button('Perceptual');
  await method.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('combobox', { name: 'Check', exact: true }).selectOption('pixels');
  const verdict = page.getByRole('combobox', { name: 'Result in either preview' });
  await verdict.selectOption('engine');
  const passes = snapshot.rows.filter(
    ({ perceptual: { hosanna, engine } }) =>
      engine.pixels === 'pass' && ['mismatch', 'unsupported'].includes(hosanna.pixels)
  );
  await page.getByText(passes.length + ' of 64 samples', { exact: true }).waitFor();
  const gains = snapshot.rows.filter((row, index) =>
    ['hosanna', 'engine'].some(
      target =>
        previous.rows[index].perceptual[target].pixels === 'mismatch' && row.perceptual[target].pixels === 'pass'
    )
  );
  await verdict.selectOption('gain');
  await page.getByText(gains.length + ' of 64 samples', { exact: true }).waitFor();
  // An active pass filter can hide the destination row on the other date.
  const gained = gains.find(row => {
    const before = previous.rows.find(r => r.id === row.id);
    return ['hosanna', 'engine'].every(target => before.perceptual[target].pixels !== 'pass');
  });
  if (gained) {
    await verdict.selectOption('pass');
    const detail = page.locator('details#' + gained.id);
    await detail.locator('summary').click();
    for (const build of [previous, snapshot]) {
      await detail.getByRole('link', { name: /^Inspect / }).click();
      await page.waitForURL(
        url =>
          url.searchParams.get('head') === build.head &&
          url.searchParams.get('metric') === 'perceptual' &&
          url.hash === '#' + gained.id
      );
      await page.locator('details#' + gained.id + '[open]').getByRole('link', { name: 'Compare checkpoints' }).waitFor();
      const sampleLink = await detail.getByRole('link', { name: 'Link to sample' }).getAttribute('href');
      assert.equal(new URL(sampleLink, card).searchParams.get('head'), build.head);
    }
  }
  await verdict.selectOption('external');
  await page.getByText('15 of 64 samples', { exact: true }).waitFor();
  await verdict.selectOption('');
  const row = snapshot.rows.find(r => r.id === 'PCRectanglesInheritExample');
  const details = page.locator('details#' + row.id);
  await details.locator('summary').focus();
  await page.keyboard.press('Enter');
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Scorecard overflow at ' + width);
  }
  await details.getByRole('link', { name: '0 Start' }).click();
  const region = page.getByRole('combobox', { name: 'Region' });
  await region.waitFor();
  assert.equal(await method.getAttribute('aria-pressed'), 'true');
  const images = row.cases[0].images;
  const readings = page.getByRole('region', { name: 'Roku measurements' });
  const first = firstDifference(images.hosanna.frames, 'perceptual', snapshot);
  if (first) {
    const jump = readings.getByRole('button', { name: /First miss/ }).first();
    await jump.focus();
    await page.keyboard.press('Enter');
    await page.waitForURL(
      url =>
        url.searchParams.get('region') === String(first.region) && url.searchParams.get('step') === String(first.step)
    );
    await readings
      .getByText('Region ' + first.region + ' · Mismatch')
      .first()
      .waitFor();
  }
  await region.selectOption('1');
  await button('Start').click();
  await page.locator('a[href*="region=2"][href*="metric=perceptual"]').waitFor();
  const shared = await page.getByRole('link', { name: 'Link to this view' }).getAttribute('href');
  await page.goto(new URL(shared, base).href);
  assert.equal(await region.inputValue(), '1');
  assert.equal(await button('Outline').getAttribute('aria-pressed'), 'true');
  await button('Outline').click();
  assert.equal(await region.inputValue(), '1');
  for (const target of ['hosanna', 'engine']) {
    const { mean } = images[target].frames[0][1].perceptual;
    await readings
      .getByText(formatReading(mean, snapshot.perceptual.minMean, 4) + ' mean')
      .first()
      .waitFor();
  }
  const build = page.getByRole('combobox', { name: 'Hosanna build' });
  assert.equal(await build.inputValue(), snapshot.head);
  await build.selectOption(previous.head);
  const historical = previous.rows.find(sample => sample.id === row.id);
  const oldMean = historical.cases[0].images.hosanna.frames[0][1].perceptual.mean;
  await readings
    .getByText(formatReading(oldMean, previous.perceptual.minMean, 4) + ' mean')
    .first()
    .waitFor();
  assert.equal(await region.inputValue(), '1');
  const back = new URL(await page.getByRole('link', { name: 'Sample scorecard' }).getAttribute('href'), base);
  assert.equal(back.searchParams.get('head'), previous.head);
  await build.selectOption(snapshot.head);
  await page.waitForURL(url => url.searchParams.get('head') === snapshot.head);
  await button('Strict').click();
  for (const target of ['hosanna', 'engine']) {
    const { changed, rect } = images[target].frames[0][1];
    const label = formatReading((100 * changed) / (rect[2] * rect[3]), 2, 2) + '% changed';
    await readings.getByText(label, { exact: true }).first().waitFor();
  }
  await button('Calibrated').click();
  await readings.getByText(/HD calibration failed validation/).waitFor();
  await page.setViewportSize({ width: 320, height: 760 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'Explorer overflow at 320');
  await page.setViewportSize({ width: 1440, height: 940 });
  console.log('Verified keyboard filters, HD calibration gap, region selection, first miss and share link');

  for (const entry of gallery) {
    const { id, resolution, head, keys, stills, video, at } = entry;
    await page.goto(url + '?' + new URLSearchParams({ sample: id, resolution, head }));
    await page.locator('main figure img').first().waitFor();
    const image = page.locator('main figure img');
    assert.equal(await image.count(), 3, id);
    await image.evaluateAll(images => Promise.all(images.map(img => img.decode())));
    const [src, width, height] = await image.first().evaluate(img => [img.src, img.naturalWidth, img.naturalHeight]);
    assert.equal(src, stills, id);
    assert.equal(width * 9 * (keys.length + 1), height * 3 * 16, id);
    assert.equal(await page.locator('video').count(), 0, id);
    const label = entry.variant === 'control' ? 'Offline control · excluded from totals' : 'Original ZIP';
    const selected = [snapshot, previous].find(build => build.head === head);
    const scored = selected ?? snapshot;
    await readings.getByRole('heading', { name: label + ' · ' + scored.head.slice(0, 10), exact: true }).waitFor();
    if (selected) {
      assert.equal(await readings.getByText(/apply only to the scorecard build/).count(), 0, id);
      const rows = entry.variant === 'control' ? selected.controls : selected.rows;
      assert.equal(rows.find(row => row.id === id).sha, entry.sha, id);
    } else {
      await readings.getByText(/apply only to the scorecard build/).waitFor();
      assert.equal(await button('Outline').count(), 0);
    }
    if (!video) continue;
    await button('Video').click();
    const timing = entry.frameClock
      ? /Edge uses compositor timestamps/
      : /cannot establish precise duration or latency/;
    await page.getByText(timing).waitFor();
    const player = page.locator('video');
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 1);
    assert.equal(await player.getAttribute('src'), video, id);
    assert.ok(await player.evaluate(v => v.paused), id);
    await page.getByLabel('Playback speed').selectOption('0.5');
    await button('Play').click();
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.06);
    await button('Pause').click();
    assert.equal(await player.evaluate(v => v.playbackRate), 0.5, id);
    if (at) {
      await button('Next checkpoint').click();
      await page.waitForFunction(t => Math.abs(document.querySelector('video').currentTime - t) < 0.001, at[1]);
      assert.ok((await player.evaluate(v => v.duration)) > at.at(-1), id);
    } else assert.ok(await button('Next checkpoint').isDisabled(), id);
    const previousTime = await player.evaluate(v => v.currentTime);
    await button('Next frame').click();
    await page.waitForFunction(t => {
      const video = document.querySelector('video');
      return !video.seeking && video.currentTime > t;
    }, previousTime);
    const after = await player.evaluate(v => v.currentTime);
    assert.ok(Math.abs(after - (Math.floor(previousTime * 30 + 0.001) + 1) / 30) < 0.001, id);
    await button('Previous frame').click();
    await page.waitForFunction(t => Math.abs(document.querySelector('video').currentTime + 1 / 30 - t) < 0.001, after);
    console.log('Verified paused load, playback and stepping', id);
  }

  await samples.selectOption('RectangleRotatedExample');
  await page.getByText(/No verified recording/).waitFor();
  await samples.selectOption('RectangleExample');
  await page.getByLabel('Resolution', { exact: true }).selectOption('fhd');
  await page.getByText(/No verified recording/).waitFor();
  const pending = Promise.withResolvers();
  const assets = 'https://github.com/user-attachments/**';
  await page.route(assets, async route => {
    if (route.request().resourceType() === 'media') await pending.promise;
    await route.abort();
  });
  await page.goto(url + '?sample=GridPanelExample');
  await page.getByRole('alert').filter({ hasText: 'stills could not load' }).waitFor();
  await button('Video').click();
  await button('Play').click();
  pending.resolve();
  await page.getByRole('alert').filter({ hasText: 'video could not load' }).waitFor();
  assert.ok(await button('Next checkpoint').isDisabled());
  await page.unroute(assets);
  await button('Retry').click();
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 1);
  assert.deepEqual(errors, []);
  console.log('Verified', gallery.length, 'still sets and', gallery.filter(c => c.video).length, 'videos');
} finally {
  await browser.close();
  assert.ok(!secureInput() || before, 'Edge changed Secure Input');
}
