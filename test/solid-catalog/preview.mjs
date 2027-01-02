// Opt-in replay of the unmodified v2.20.0 examples built by build.mjs.
// Run with SOLID_OUTPUT set to the same fresh catalog directory.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright';
import { SourceMapConsumer } from 'source-map';
import { listenPreview, previewFiles } from '../../packages/tools/dist/preview/server.js';
import { debug } from '../brs-preview/breakpoints.mjs';
import { withBridgePage } from '../brs-preview/conformance/bridge.mjs';
import { secureInput } from '../brs-preview/conformance/simulators.mjs';

const [sdk] = process.argv.slice(2);
if (!sdk || !process.env.SOLID_OUTPUT) throw Error('Pass the rsg-sdk checkout and set SOLID_OUTPUT as for build.mjs');
const output = resolve(process.env.SOLID_OUTPUT);
const view = { width: 1920, height: 1080 };
const original = 'pkg:/src/dynamic-node.tsx';
const generated = 'pkg:/src/solid/app/dynamic-node.ts';
const text = file => readFileSync(file, 'utf8');
const caption = async (page, id, value) => {
  const label = page.locator('#' + id).filter({ hasText: value });
  await label.waitFor();
  assert.equal(await label.count(), 1);
};

async function baseline(page) {
  for (const [id, title, y, height] of [['titleLabel', 'Baseline App', 450, 100], ['subtitleLabel', 'Roku RSG', 550, 80]]) {
    await caption(page, id, title);
    assert.deepEqual(await page.locator('#' + id).boundingBox(), { x: 0, y, width: 1920, height });
  }
}

async function keyHandlers(page) {
  const fresh = async () => {
    await page.getByText('Press any key to see events...').waitFor();
    assert.doesNotMatch(await page.locator('body').innerText(), /Handled by:/);
  };
  await fresh();
  // The Ultra bubbles Right to Outer while Play has reduced the modifier
  // set to Left only, then bubbles both keys in the empty set.
  const both = 'left · right';
  for (const [key, target, mode] of [
    ['ArrowRight', 'Modifier', both], ['ArrowDown', 'Inner', both], ['Enter', 'Inner', both],
    ['Space', 'Outer', 'left'], ['ArrowRight', 'Outer', 'left'], ['ArrowLeft', 'Modifier', 'left'],
    ['Space', 'Outer', 'none'], ['ArrowLeft', 'Outer', 'none'], ['Space', 'Outer', both], ['ArrowRight', 'Modifier', both],
  ]) {
    await page.keyboard.press(key, { delay: 100 });
    const expected = ({ Space: 'play', Enter: 'OK' })[key] ?? key.slice(5).toLowerCase();
    await page.getByText(new RegExp('Key:\\s+' + expected + '$')).waitFor();
    await page.getByText(/Event:\s+release/).waitFor();
    const lines = (await page.locator('body').innerText()).split('\n');
    assert.deepEqual(lines.filter(line => line.startsWith('Handled by:')).map(line => line.split(/\s+/)[2]), [target]);
    assert.equal(lines.find(line => line.startsWith('Active modifier keys:')).split('  (')[0], 'Active modifier keys: ' + mode);
  }
  await page.reload();
  await fresh();
}

async function dynamic(page) {
  const target = page.locator('#dynamic-intrinsic-target');
  const focus = section => caption(page, 'dynamic-example-nav', 'Focus: ' + section);
  async function state(type, variant) {
    await caption(page, 'dynamic-node-status', type);
    await caption(page, 'dynamic-node-props-status', 'props variant: ' + variant);
    assert.equal(await target.count(), 1);
    if (type === 'label') await caption(page, 'dynamic-intrinsic-target', 'Intrinsic Label via Dynamic (' + variant + ')');
    else assert.equal((await target.boundingBox()).width, variant === 'B' ? 520 : 420);
  }
  await focus('Router');
  await state('rectangle', 'A');
  await page.keyboard.press('ArrowDown', { delay: 100 });
  await focus('Intrinsic');
  for (const [key, type, variant] of [
    ['ArrowRight', 'rectangle', 'B'], ['Enter', 'label', 'B'], ['Enter', 'rectangle', 'B'],
    ['ArrowLeft', 'rectangle', 'A'], ['Enter', 'label', 'A'],
  ]) {
    const previous = await target.elementHandle();
    await page.keyboard.press(key, { delay: 100 });
    await state(type, variant);
    assert.equal(await previous.evaluate(el => el.isConnected), key !== 'Enter');
    await previous.dispose();
  }
  await page.keyboard.press('ArrowUp', { delay: 100 });
  await focus('Router');
  for (const route of ['settings', 'about', 'home']) {
    await page.keyboard.press('Enter', { delay: 100 });
    await caption(page, 'dynamic-router-page-name', route);
    await page.locator('#dynamic-page-' + route + '-title').waitFor();
    assert.equal(await page.locator('#dynamic-router [id^=dynamic-page-]:not([id$=-title])').count(), 1);
  }
  await page.reload();
  await focus('Router');
  await state('rectangle', 'A');
}

// Exercise the same anchor twice in one VM. Retain a handle through CDP,
// without inserting test code into the original TSX, XML or BrightScript.
async function breakpoint(page) {
  await page.keyboard.press('ArrowDown', { delay: 100 });
  await caption(page, 'dynamic-example-nav', 'Focus: Intrinsic');
  await debug(page, async (send, bind, paused) => {
    const id = await bind(original, 33);
    assert.ok(id);
    const press = await paused(() => page.keyboard.down('ArrowRight'), original, 33, '<anonymous>',
      `[normalizedKey, $arguments[0].press, (window.anchor = m.top.getscene().findnode(m.top.id)).id,
        m.top.isinfocuschain(), m.top.findnode('dynamic-node-props-status').text]`,
      ['right', true, 'dynamicComponentApp', true, 'props variant: A'], 13);
    assert.deepEqual(press.hits, [id]);
    await send('removeBreakpoint', { breakpointId: id });
    await send('resume');
    await press.done;
    await page.keyboard.up('ArrowRight');
    await caption(page, 'dynamic-node-props-status', 'props variant: B');
    assert.deepEqual(await page.evaluate(() => {
      const old = window.anchor;
      const scene = old.getscene();
      // The native background Poster survives disposal of the app anchor.
      const poster = scene.getchild(0);
      const anchored = scene.getchild(1).issamenode(old);
      window.scene = scene;
      window.oldHandler = old.findnode('dynamic-node').getparent();
      window.oldLabel = old.findnode('dynamic-node-props-status');
      old.callfunc('hsDisposeAnchor');
      old.callfunc('hsDisposeAnchor');
      const removed = scene.removechild(old);
      const fresh = scene.createchild('DynamicComponentApp');
      fresh.id = old.id;
      fresh.setfocus(true);
      return {
        removed, oldChildren: old.getchildcount(), oldFocus: window.oldHandler.hasfocus(),
        freshChildren: fresh.getchildcount(), sceneChildren: scene.getchildcount(),
        background: poster.subtype(), retained: scene.getchild(0).issamenode(poster),
        anchored, replaced: scene.getchild(1).issamenode(fresh),
      };
    }), {
      removed: true, oldChildren: 0, oldFocus: false, freshChildren: 1, sceneChildren: 2,
      background: 'Poster', retained: true, anchored: true, replaced: true,
    });
    await caption(page, 'dynamic-node-props-status', 'props variant: A');
    await page.waitForFunction(() => window.scene.findnode('dynamic-router').getparent().hasfocus());
    await page.keyboard.press('ArrowDown', { delay: 100 });
    await caption(page, 'dynamic-example-nav', 'Focus: Intrinsic');
    // A leaked observer on the old handler would pause first, with key 'left'.
    const observer = await bind(original, 24);
    assert.ok(observer);
    const fresh = await paused(async () => {
      assert.ok(await page.evaluate(() => window.oldHandler.setfield('keyEvent', { key: 'left', press: true })));
      await page.keyboard.down('ArrowRight');
    }, original, 24, '<anonymous>', '[$arguments[0].key, m.top.isinfocuschain()]', ['right', true]);
    assert.deepEqual(fresh.hits, [observer]);
    await send('removeBreakpoint', { breakpointId: observer });
    await send('resume');
    await fresh.done;
    await page.keyboard.up('ArrowRight');
    await caption(page, 'dynamic-node-props-status', 'props variant: B');
    assert.equal(await page.evaluate(() => window.oldLabel.text), 'props variant: B');
  });
}

async function run(browser, build, exercise) {
  const server = await listenPreview(build, 0);
  try {
    await withBridgePage(browser, server, false, view, async (page, origin) => {
      const launch = page.waitForEvent('console', message => message.text().includes('[solid] mounted'));
      await page.goto(origin);
      await launch;
      await page.waitForLoadState('networkidle');
      await exercise(page);
      assert.equal(await page.locator('output').textContent(), '');
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

async function checkMaps(browser, channel, zip) {
  const build = await previewFiles(channel, undefined, true);
  assert.deepEqual(unzipSync(build.channel.zip()), unzipSync(zip));
  const map = JSON.parse(build.channel.sourceMap);
  const authored = text(join(sdk, 'examples/dynamic-component/src/dynamic-node.tsx'));
  assert.equal(map.sourcesContent[map.sources.indexOf(original)], authored);
  await run(browser, build, breakpoint);
  const folder = mkdtempSync(join(tmpdir(), 'solid-fallback-'));
  try {
    cpSync(channel, folder, { recursive: true, filter: file => !file.endsWith('.ts.map') });
    const fallback = await previewFiles(folder, undefined, true);
    await SourceMapConsumer.with(fallback.channel.sourceMap, undefined, consumer => {
      assert.ok(!consumer.sources.includes(original));
      const ts = consumer.sourceContentFor(generated);
      const line = ts.split('\n').findIndex(line => line.includes('(setPropsVariant,')) + 1;
      assert.ok(line > 0);
      const pos = consumer.allGeneratedPositionsFor({ source: generated, line })[0];
      assert.equal(consumer.originalPositionFor(pos).line, line);
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const before = secureInput();
let browser;
try {
  browser = await chromium.launch({
    channel: 'msedge', env: { ...process.env, HOME: userInfo().homedir },
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  for (const [name, exercise] of [['baseline-app', baseline], ['key-handler', keyHandlers], ['dynamic-component', dynamic]]) {
    const file = join(output, name + '.zip');
    const build = await previewFiles(file);
    assert.equal(build.channel.containsDebugFiles, false);
    assert.ok(!JSON.parse(build.channel.sourceMap).sources.some(source => /\.tsx?$/.test(source)));
    await run(browser, build, exercise);
    console.log(name, build.channel.sha256, 'passed in Edge', browser.version());
    if (name === 'dynamic-component') {
      const metadata = JSON.parse(text(join(output, name + '.json')));
      await checkMaps(browser, join(metadata.build, 'channel'), readFileSync(file));
      console.log('Paused at dynamic-node.tsx 33:13, checked anchor disposal, observer isolation and generated fallback');
    }
  }
} finally {
  await browser?.close();
  assert.ok(before || !secureInput(), 'Secure Input changed during browser check');
}
