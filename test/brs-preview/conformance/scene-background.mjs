import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';

// Interior RGB samples from an Ultra 4850X running Roku OS 16.0.4.
// The Rectangle stays above the entire bitmap at both resolutions.
const blue = [14, 35, 56];
const gray = [48, 47, 63];
const orange = [199, 63, 15];
const black = [0, 0, 0];
const a = 'pkg:/a.png';
const b = 'pkg:/b.png';
const missing = 'pkg:/absent.png';
const image = left => [left, [119, 101, 35], [40, 196, 113]];
const solid = fill => [fill, fill, fill];
const states = [
  [[], 'ready', solid(gray)],
  [['#102438ff'], 'ready', solid(gray)],
  [[''], undefined, solid(blue)],
  [['#c8401080'], undefined, solid(orange)],
  [[a], 'ready', image([202, 48, 82])],
  [[b], 'ready', image([43, 58, 203])],
  [[b], 'ready', image([43, 58, 203])],
  [[missing], 'failed', solid(orange)],
  [[''], undefined, solid(orange)],
  [[a, b], 'ready', image([43, 58, 203])],
  [['', '#102438ff'], undefined, solid(blue)],
  [['#c8401000'], undefined, solid(black)],
  [['#c8401001'], undefined, solid(orange)],
];

function panel(color) {
  return sharp(
    Buffer.from(`<svg width="160" height="60">
    <rect width="80" height="60" fill="${color}"/>
    <rect x="80" width="80" height="30" fill="#f0ce49" fill-opacity=".5"/>
    <rect x="80" y="30" width="80" height="30" fill="#29c572"/></svg>`)
  )
    .png()
    .toBuffer();
}
const assets = { 'a.png': await panel('#ca3152'), 'b.png': await panel('#2c3bcc') };
const field = value => (value.startsWith('#') ? 'backgroundColor' : 'backgroundURI');

function channel(resolution, size, offset) {
  const writes = states
    .slice(1)
    .map(([values], i) =>
      values.map(value => `if m.i = ${i + 1} then m.top.${field(value)} = "${value.replace('#', '0x')}"`).join('\n')
    )
    .join('\n');
  return zipSync({
    ...assets,
    manifest: strToU8(
      `title=Scene backgrounds\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=${resolution}\n`
    ),
    'source/main.brs': strToU8(`sub Main()
      s = CreateObject("roSGScreen")
      p = CreateObject("roMessagePort")
      s.setMessagePort(p)
      scene = s.createScene("Layers")
      s.show()
      msg = wait(0,p)
    end sub`),
    'components/Layers.xml': strToU8(`<component name="Layers" extends="Scene">
      <children><Rectangle translation="[${offset},${offset}]" width="${size}" height="${size}" color="0x102438ff"/></children>
      <script type="text/brightscript"><![CDATA[
      sub init()
        m.top.setFocus(true)
        m.i = 0
        m.top.observeField("backgroundURI", "changed")
        m.top.observeField("backgroundColor", "changed")
        report()
      end sub
      sub changed(event)
        print "CHANGED|";type(event.getData());"|";m.top.getChildCount()
      end sub
      sub report()
        p = m.top.getChild(0)
        details = p.subType()
        if details = "Poster" then details += "|" + p.loadStatus + "|" + p.uri + "|" + p.loadDisplayMode
        print "STATE|";m.i;"|";type(m.top.backgroundColor);"|";m.top.backgroundColor;"|";type(m.top.backgroundURI);"|";m.top.backgroundURI;"|";details
      end sub
      function onKeyEvent(key as string, press as boolean) as boolean
        if not press then return false
        m.i++
        ${writes}
        report()
        return true
      end function
      ]]></script></component>`),
  });
}

async function install({ view, size, offset }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  const { setCurrentWebLaunchSearch } = await import('/src/hosanna-bridge-targets/web/lib/web-launch-state.ts');
  addWebGlobals();
  setCurrentWebLaunchSearch('devicePreview=off');
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  const scene = (window.scene = CreateObject('roSGNode', 'Scene'));
  scene.mount();
  const control = CreateObject('roSGNode', 'Rectangle');
  scene.appendChild(control);
  control.update({ width: size, height: size, translation: [offset, offset], color: '#102438ff' });
  for (const name of ['backgroundColor', 'backgroundURI']) {
    scene.observeField(name, event => console.log('CHANGED|' + typeof event.getData() + '|' + scene.getChildCount()));
  }
}

function readJS(i) {
  const scene = window.scene;
  const p = scene.getChild(0);
  const color = Number.parseInt(scene.backgroundColor.slice(1), 16) | 0;
  const fields = [i, typeof scene.backgroundColor, color, typeof scene.backgroundURI, scene.backgroundURI, p.subtype()];
  if (p.subtype() === 'Poster') fields.push(p.loadStatus, p.uri, p.loadDisplayMode);
  console.log('STATE|' + fields.join('|'));
}

for (const [resolution, scale] of [
  ['hd', 1],
  ['fhd', 1.5],
]) {
  const view = { width: 1280 * scale, height: 720 * scale };
  const size = 96 * scale,
    offset = 44 * scale;
  await withBridgePair(channel(resolution, size, offset), async ({ browser, jsServer, channelServer }) => {
    for (const [js, server] of [
      [true, jsServer],
      [false, channelServer],
    ]) {
      await withBridgePage(browser, server, js, view, async (page, local) => {
        const events = [];
        const trace = m => m.text().replace(/\s+/g, '');
        page.on('console', m => {
          if (trace(m).startsWith('CHANGED|')) events.push(trace(m));
        });
        if (js) {
          await page.route(local + '/*.png', route =>
            route.fulfill({
              contentType: 'image/png',
              body: assets[route.request().url().split('/').pop()] ?? Buffer.alloc(0),
            })
          );
          await page.goto(local);
          await page.evaluate(install, { view, size, offset });
        }
        const colorType = js ? 'string' : 'roInt';
        const uriType = js ? 'string' : 'roString';
        let color = 0x0b001bff,
          uri = '';
        for (const [i, [writes, status, patches]] of states.entries()) {
          const label = (js ? 'JS' : 'BRS') + ' ' + resolution + ' step ' + i;
          const expected = [];
          for (const value of writes) {
            if (field(value) === 'backgroundColor') color = Number.parseInt(value.slice(1), 16) | 0;
            else uri = value;
            expected.push(
              'CHANGED|' + (field(value) === 'backgroundColor' ? colorType : uriType) + '|' + (status ? 2 : 1)
            );
          }
          const state = page.waitForEvent('console', m => trace(m).startsWith('STATE|'));
          if (js) {
            await page.evaluate(
              entries => {
                for (const [key, value] of entries) window.scene[key] = value;
              },
              writes.map(value => [field(value), value])
            );
            if (status)
              await page.waitForFunction(expected => window.scene.getChild(0).loadStatus === expected, status);
            await page.evaluate(readJS, i);
          } else if (!i) await page.goto(local);
          else await page.keyboard.press('ArrowRight');
          const first = status ? 'Poster|' + status + '||noscale' : 'Rectangle';
          assert.equal(trace(await state), `STATE|${i}|${colorType}|${color}|${uriType}|${uri}|${first}`, label);
          assert.deepEqual(events.splice(0), expected, label);
          const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
          for (const [j, [x, y]] of [
            [84, 84],
            [205, 180],
            [1180, 140],
            [952, 530],
          ].entries()) {
            const start = 3 * (y * scale * view.width + Math.floor(x * scale));
            const actual = rgb.subarray(start, start + 3);
            const target = [blue, ...patches][j];
            assert.ok(
              actual.every((v, c) => Math.abs(v - target[c]) <= 3),
              label + ' patch ' + j + ' ' + [...actual] + ' vs ' + target
            );
          }
        }
        if (js) await page.evaluate(() => window.scene.unmount());
      });
    }
    console.log('Matched JS and BRS Scene backgrounds at', resolution, 'in Edge', browser.version());
  });
}
