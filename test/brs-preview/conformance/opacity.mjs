// Run after the JS/BRS ownership check. See ownership.md for the optional
// replay against the two original gallery packages and a leased Ultra.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';
import { diagnose } from './gallery-rectangles.mjs';

const view = { width: 1280, height: 720 };
const origin = i => [64 + 304 * (i % 4), 120 + 280 * Math.floor(i / 4)];
const group = (opacity, ...children) => ({ type: 'Group', fields: { opacity }, children });
const rect = (translation, color, opacity, children = []) => ({
  type: 'Rectangle',
  fields: { translation, color, opacity, width: 160, height: 144 },
  children,
});
const green = (opacity, child, alpha = 'FF') => rect([16, 16], '#10EB10' + alpha, opacity, child ? [child] : []);
const blue = (opacity, nested = false, alpha = 'FF') => rect(nested ? [64, 48] : [80, 64], '#1010EB' + alpha, opacity);

// 32 × 32 interior means from the Ultra 4850X on 16.0.4. In each row
// the last patch is the overlap. No codec correction or edge pixels.
const half = [
  [73, 142, 98],
  [112, 47, 189],
  [64, 127, 116],
];
const cases = [
  ['nested', [green(0.5, blue(0.25, true))], half],
  ['siblings', [green(0.5), blue(0.125)], half],
  ['group', [group(0.5, green(1), blue(0.25))], half],
  [
    'fill alpha',
    [green(1, blue(0.25, true), '80')],
    [
      [73, 142, 98],
      [99, 42, 197],
      [56, 111, 132],
    ],
  ],
  [
    'sibling alpha',
    [green(1, undefined, '80'), blue(1, false, '20')],
    [
      [73, 142, 98],
      [114, 45, 188],
      [64, 127, 116],
    ],
  ],
  [
    'two ancestors',
    [group(0.5, green(0.5, blue(0.5, true)))],
    [
      [99, 96, 143],
      [112, 47, 189],
      [88, 86, 151],
    ],
  ],
  [
    'reversed',
    [group(0.5, blue(0.25), green(1))],
    [
      [73, 142, 98],
      [112, 47, 189],
      [64, 140, 102],
    ],
  ],
  [
    'opaque',
    [green(1, blue(1, true))],
    [
      [15, 235, 15],
      [15, 15, 233],
      [15, 15, 233],
    ],
  ],
];
const tiles = cases.map(([, layers], i) => ({
  type: 'Group',
  fields: { translation: origin(i) },
  children: [{ type: 'Rectangle', fields: { color: '#8034B8FF', width: 256, height: 224 }, children: [] }, ...layers],
}));

function xml({ type, fields, children }) {
  const attrs = Object.entries(fields).map(
    ([k, v]) => k + '="' + (Array.isArray(v) ? JSON.stringify(v) : String(v).replace('#', '0x')) + '"'
  );
  return '<' + type + ' ' + attrs.join(' ') + '>' + children.map(xml).join('') + '</' + type + '>';
}

const channel = zipSync({
  manifest: strToU8('title=SceneGraph opacity\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("OpacityScene")
    screen.show()
    print "OPACITY|shown"
    msg = wait(0,port)
  end sub`),
  'components/OpacityScene.xml': strToU8(
    '<component name="OpacityScene" extends="Scene"><children>' + tiles.map(xml).join('') + '</children></component>'
  ),
});

async function draw({ tiles, view }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  function append({ type, fields, children }, parent) {
    const node = CreateObject('roSGNode', type);
    if (parent) parent.appendChild(node);
    else document.body.append(node.div);
    node.update(fields);
    for (const child of children) append(child, node);
  }
  for (const tile of tiles) append(tile);
}

async function capture(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, local) => {
    if (js) {
      await page.goto(local);
      await page.evaluate(draw, { tiles, view });
    } else await Promise.all([page.waitForEvent('console', m => m.text().includes('OPACITY|shown')), page.goto(local)]);
    const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
    return cases.map(([name, , expected], i) => {
      const [left, top] = origin(i);
      return [
        [32, 32],
        [192, 144],
        [112, 96],
      ].map(([x, y], j) => {
        const sum = [0, 0, 0];
        for (let row = 0; row < 32; row++)
          for (let col = 0; col < 32; col++) {
            const start = 3 * ((top + y + row) * view.width + left + x + col);
            for (let c = 0; c < 3; c++) sum[c] += rgb[start + c];
          }
        const actual = sum.map(v => v / 1024);
        compare(actual, expected[j], (js ? 'JS' : 'BRS') + ' ' + name + ' patch ' + j);
        return actual;
      });
    });
  });
}

function compare(actual, expected, label) {
  assert.ok(
    actual.every((n, i) => Math.abs(n - expected[i]) <= 3),
    label + ': ' + actual + ' vs ' + expected
  );
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const js = await capture(browser, jsServer, true);
  const brs = await capture(browser, channelServer, false);
  assert.deepEqual(js, brs);
  console.log('Matched 24 JS and BRS patches in Edge', browser.version());
});

const { ROKU_RECTANGLE_REPLAY: out, ROKU_RECTANGLE_HEAD: head, ROKU_GALLERY_ZIPS: packages } = process.env;
if (out) {
  const report = await diagnose({ out, head, packages });
  assert.equal(report.samples.length, 2);
  for (const { id, checkpoints } of report.samples) {
    assert.deepEqual(
      checkpoints.map(c => c.atMs),
      [0, 2200]
    );
    for (const { index, device, hosanna } of checkpoints) {
      for (const [key, ref] of Object.entries(device.patches)) {
        compare(hosanna.scene.patches[key].meanRgb, ref.meanRgb, id + ' ' + index + ' ' + key);
      }
    }
    console.log('Matched all five interior patches at both checkpoints for', id);
  }
}
