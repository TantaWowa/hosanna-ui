// Run after the rigs setup in ownership.md. Only local, generated images.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
const fields = {
  itemSize: [760, 226],
  rowItemSize: [
    [180, 180],
    [224, 144],
  ],
  rowItemSpacing: [
    [28, 0],
    [24, 0],
  ],
  numRows: 2,
  vertFocusAnimationStyle: 'floatingFocus',
};
const files = {};
for (const [i, [w, h]] of [
  [120, 180],
  [180, 180],
  [240, 120],
].entries()) {
  const svg = `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="${['#2160bc', '#764090', '#196c65'][i]}"/>
    <rect width="100%" height="12.5%" fill="#e44240"/>
    <rect y="87.5%" width="100%" height="12.5%" fill="#1ea7e8"/>
    <rect width="12.5%" height="100%" fill="#f5c236"/>
    <rect x="87.5%" width="12.5%" height="100%" fill="#52cd72"/>
    <circle cx="50%" cy="50%" r="25" stroke="white" stroke-width="5" fill="none"/>
  </svg>`;
  files['mark' + i + '.png'] = await sharp(Buffer.from(svg)).png().toBuffer();
}

const channel = zipSync(
  {
    ...files,
    manifest: strToU8('title=Row posters\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
    'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Marks")
    screen.show()
    msg = wait(0,port)
  end sub`),
    'components/Marks.xml': strToU8(`<component name="Marks" extends="Scene">
  <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundUri = ""
      m.top.backgroundColor = "0x502A82ff"
      m.tiles = m.top.findNode("tiles")
      m.tiles.setFields(${JSON.stringify(fields)})
      m.tiles.observeField("rowItemFocused", "report")
      m.tiles.observeField("rowItemSelected", "report")
      fill(0)
      m.tiles.setFocus(true)
    end sub
    sub fill(offset)
      data = CreateObject("roSGNode", "ContentNode")
      for r = 0 to 1
        row = data.createChild("ContentNode")
        for c = 0 to 7
          i = (r + c + offset) mod 3
          row.createChild("ContentNode").hdPosterUrl = "pkg:/mark" + i.toStr() + ".png"
        end for
      end for
      m.tiles.content = data
    end sub
    sub report(event)
      print "ROW|" + event.getField() + "|" + formatJson(event.getData())
      if event.getField() = "rowItemSelected" then fill(2)
    end sub
  ]]></script>
  <children><RowList id="tiles" translation="[88,148]"/></children></component>`),
  },
  { mtime: new Date(2000, 0, 1) }
);

async function draw({ fields, view }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  const tiles = CreateObject('roSGNode', 'RowList');
  document.body.append(tiles.div);
  tiles.update({ id: 'tiles', translation: [88, 148], ...fields });
  function fill(offset) {
    const data = CreateObject('roSGNode', 'ContentNode');
    for (let r = 0; r < 2; r++) {
      const row = data.createChild('ContentNode');
      for (let c = 0; c < 8; c++)
        row.createChild('ContentNode').hdPosterUrl = 'pkg:/mark' + ((r + c + offset) % 3) + '.png';
    }
    tiles.content = data;
  }
  for (const field of ['rowItemFocused', 'rowItemSelected']) {
    tiles.observeField(field, event => {
      console.log('ROW|' + field + '|' + JSON.stringify(event.getData()));
      if (field === 'rowItemSelected') fill(2);
    });
  }
  fill(0);
  tiles.setFocus(true);
  const keys = { ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left', Enter: 'OK' };
  addEventListener('keydown', e => tiles.handleKey(keys[e.key], true));
  addEventListener('keyup', e => tiles.releaseKey(keys[e.key]));
}

// Ultra 4850X, OS 16.0.4. Four distinct stripes touch the cell boundaries.
// Sample inside each stripe and outside the list, including after a scroll.
function checkEdges(rgb, step) {
  function color(x, y, expected) {
    const i = 3 * (view.width * y + x);
    assert.equal(rgb.readUIntBE(i, 3), expected, 'checkpoint ' + step + ' at ' + [x, y]);
  }
  for (const [r, [w, h]] of fields.rowItemSize.entries()) {
    const y = 148 + 226 * r;
    for (let c = 0; c < 3; c++) {
      const x = 88 + c * (w + fields.rowItemSpacing[r][0]);
      color(x + 5, y + h / 2, 0xf5c236);
      color(x + w - 5, y + h / 2, 0x52cd72);
      color(x + w / 2, y + 5, 0xe44240);
      color(x + w / 2, y + h - 5, 0x1ea7e8);
    }
    color(847, y + 5, r ? 0xf5c236 : 0xe44240);
    color(848, y + 5, 0x502a82);
  }
  // The first tile of the second row changes from square to portrait on OK.
  color(200, 446, step === 6 ? 0x2160bc : 0x764090);
}

async function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin) => {
    const events = [];
    page.on('console', message => {
      if (message.text().startsWith('ROW|')) events.push(message.text().slice(4));
    });
    if (js)
      for (const [name, body] of Object.entries(files))
        await page.route(origin + '/' + name, route => route.fulfill({ body, contentType: 'image/png' }));
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    await page.goto(origin);
    if (js) await page.evaluate(draw, { fields, view });
    const frames = [];
    for (const [step, key] of [
      undefined,
      'ArrowRight',
      'ArrowRight',
      'ArrowRight',
      'ArrowDown',
      'ArrowLeft',
      'Enter',
    ].entries()) {
      if (key) await page.keyboard.press(key);
      if (step === 1) {
        await page.clock.runFor(96);
        const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
        const ring = inkBounds(rgb, view.width, [60, 130, 480, 10], (r, g, b) => Math.min(r, g, b) > 180);
        assert.ok(ring.bounds[0] > 73 && ring.bounds[0] < 281, 'outline should be in motion');
      }
      await page.clock.runFor(500);
      await page.waitForFunction(() => document.querySelectorAll('#tiles [style*="background-image"]').length >= 8);
      const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
      checkEdges(rgb, step);
      frames.push(rgb);
    }
    // Limit the observer contract to the input sequence. Initial notifications
    // and the focus reset after replacement still differ on the Ultra.
    const start = events.indexOf('rowItemFocused|[0,1]');
    assert.deepEqual(events.slice(start, start + 6), [
      'rowItemFocused|[0,1]',
      'rowItemFocused|[0,2]',
      'rowItemFocused|[0,3]',
      'rowItemFocused|[1,2]',
      'rowItemFocused|[1,1]',
      'rowItemSelected|[1,1]',
    ]);
    return frames;
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const js = await exercise(browser, jsServer, true);
  const brs = await exercise(browser, channelServer, false);
  for (const [i, frame] of js.entries()) assert.ok(frame.equals(brs[i]), 'JS and BRS differ at checkpoint ' + i);
  console.log('Passed JS and BRS default RowList posters at seven checkpoints in Edge', browser.version());
});
