// See ownership.md. Exercise shared virtual Posters using ordinary JS and a
// direct-compiled BrightScript channel with the same fields and PNG bytes.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const view = { width: 1920, height: 1080 };
const center = [80, 48];
const quarter = Math.PI / 2;
const tiles = [
  { id: 'center', scaleRotateCenter: center },
  { id: 'zero', scaleRotateCenter: [0, 0], loadDisplayMode: 'scaleToZoom' },
  { id: 'offset', scaleRotateCenter: [24, 64], loadDisplayMode: 'scaleToFit' },
  { id: 'implicit' },
  { id: 'turned', scaleRotateCenter: [24, 64], rotation: quarter },
  { id: 'nested', scaleRotateCenter: center, rotation: quarter },
  { id: 'patch', scaleRotateCenter: center, rotation: quarter, uri: 'pkg:/panel.9.png' },
  { id: 'masked', scaleRotateCenter: center },
].map((fields, index) => ({
  parent: {
    translation: [40 + (index % 4) * 460, 70 + Math.floor(index / 4) * 490],
    ...(fields.id === 'nested' && { rotation: -quarter, scale: [0.75, 1.25], scaleRotateCenter: [200, 216] }),
    ...(fields.id === 'masked' && { maskSize: [400, 400], maskUri: 'pkg:/mask.png' }),
  },
  poster: { translation: [120, 168], scale: [1.5, 1.25], width: 160, height: 96, uri: 'pkg:/panel.png', ...fields },
}));
const marker = { translation: [20, 20], width: 32, height: 24, color: '#FFFF00FF' };

function image(width, height, pixel) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.writeUInt32BE(pixel(x, y), (width * y + x) * 4);
  }
  return sharp(data, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}
const green = 0x10de54ff;
const files = {
  'panel.png': await image(160, 96, () => green),
  'mask.png': await image(400, 400, x => (x < 208 ? 0xffffffff : 0)),
  'panel.9.png': await image(162, 98, (x, y) => {
    if (x === 0 || x === 161) return y > 12 && y < 85 ? 255 : 0;
    if (y === 0 || y === 97) return x > 12 && x < 149 ? 255 : 0;
    return green;
  }),
};
const attrs = fields =>
  Object.entries(fields)
    .map(
      ([key, value]) =>
        key + '="' + (Array.isArray(value) ? JSON.stringify(value) : String(value).replace('#', '0x')) + '"'
    )
    .join(' ');
const xml = tiles.map(({ parent, poster }) => {
  const tag = parent.maskUri ? 'MaskGroup' : 'Group';
  return `<${tag} ${attrs(parent)}><Poster ${attrs(poster)}><Rectangle ${attrs(marker)}/></Poster></${tag}>`;
});
export const channel = zipSync(
  {
    ...files,
    manifest: strToU8('title=Poster pivots\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=fhd\n'),
    'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Pivots")
    screen.show()
    msg = wait(0, port)
  end sub`),
    'components/Pivots.xml': strToU8(`<component name="Pivots" extends="Scene">
    <script type="text/brightscript"><![CDATA[
      sub init()
        m.top.backgroundURI = ""
        m.top.backgroundColor = "0x502A82FF"
        m.top.setFocus(true)
        m.grow = m.top.findNode("grow")
        m.tile = m.top.findNode("center")
      end sub
      function onKeyEvent(key, press)
        if not press then return false
        if key = "play"
          for each id in ${JSON.stringify(tiles.map(t => t.poster.id))}
            item = m.top.findNode(id)
            print "PIVOT|" + id + "|" + FormatJson([item.translation, item.scale, item.localBoundingRect(), item.boundingRect(), item.sceneBoundingRect()])
          end for
        else if key = "right"
          m.grow.control = "start"
        else if key = "left"
          m.grow.control = "stop"
          m.tile.scale = [1.25, 1.5]
        else
          return false
        end if
        return true
      end function
    ]]></script>
    <children>
      ${xml.join('\n')}
      <Animation id="grow" duration="2" easeFunction="linear">
        <Vector2DFieldInterpolator fieldToInterp="center.scale" key="[0,1]" keyValue="[[1.5,1.25],[2,2]]"/>
      </Animation>
    </children>
  </component>`),
  },
  { mtime: new Date(2000, 0, 1) }
);

async function draw({ tiles, view, marker }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  const posters = tiles.map(({ parent, poster }) => {
    const holder = CreateObject('roSGNode', parent.maskUri ? 'MaskGroup' : 'Group');
    document.body.append(holder.div);
    holder.update(parent);
    const tile = holder.createChild('Poster');
    tile.update(poster);
    tile.createChild('Rectangle').update(marker);
    return tile;
  });
  let animation;
  addEventListener('keydown', event => {
    if (event.key === ' ') {
      for (const item of posters) {
        const fields = [
          item.translation,
          item.scale,
          item.localBoundingRect(),
          item.boundingRect(),
          item.sceneBoundingRect(),
        ];
        console.log('PIVOT|' + item.id + '|' + JSON.stringify(fields));
      }
    } else if (event.key === 'ArrowRight') {
      const start = performance.now();
      function animate(now) {
        const progress = Math.min(1, (now - start) / 2000);
        posters[0].scale = [1.5 + 0.5 * progress, 1.25 + 0.75 * progress];
        if (progress < 1) animation = requestAnimationFrame(animate);
      }
      animation = requestAnimationFrame(animate);
    } else if (event.key === 'ArrowLeft') {
      cancelAnimationFrame(animation);
      posters[0].scale = [1.25, 1.5];
    }
  });
}

export async function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin) => {
    const reports = new Map();
    page.on('console', message => {
      const [kind, id, data] = message.text().split('|');
      if (kind === 'PIVOT') reports.set(id, JSON.parse(data));
    });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    if (js) {
      for (const [name, body] of Object.entries(files))
        await page.route(origin + '/' + name, route => route.fulfill({ body, contentType: 'image/png' }));
    }
    await page.goto(origin);
    if (js) await page.evaluate(draw, { tiles, view, marker });
    await page.locator('#center[style*="background-image"]').waitFor();
    await page.locator('#patch[style*="border-image-source"]').waitFor();
    const frames = [];
    for (const [key, elapsed] of [
      [undefined, 100],
      ['ArrowRight', 640],
      ['ArrowLeft', 100],
      [undefined, 2100],
    ]) {
      if (key) await page.keyboard.press(key);
      await page.clock.runFor(elapsed);
      reports.clear();
      await Promise.all([
        page.waitForEvent('console', message => message.text().startsWith('PIVOT|masked|')),
        page.keyboard.press('Space'),
      ]);
      assert.equal(reports.size, tiles.length);
      const png = await page.screenshot();
      frames.push({ png, reports: Object.fromEntries(reports) });
    }
    return frames;
  });
}

// Ultra 4850X, OS 16.0.4. Parent origin, scene box, and the marker's
// painted extent. The alpha mask clips paint without reducing SG bounds.
// prettier-ignore
const reference = [
  [[80, 156], [120, 226, 240, 120], [150, 251, 198, 281]],
  [[120, 168], [620, 238, 240, 120], [650, 263, 698, 293]],
  [[108, 152], [1068, 222, 240, 120], [1098, 247, 1146, 277]],
  [[120, 168], [1540, 238, 240, 120], [1570, 263, 1618, 293]],
  [[64, 28], [104, 588, 120, 240], [129, 750, 159, 798]],
  [[140, 96], [550, 731, 300, 90], [587, 750, 647, 772]],
  [[140, 96], [1100, 656, 120, 240], [1125, 818, 1155, 866]],
  [[80, 156], [1500, 716, 240, 120], [1530, 741, 1578, 771]],
];
function near(actual, expected, tolerance, name) {
  assert.ok(
    actual?.length === expected.length && actual.every((v, i) => Math.abs(v - expected[i]) <= tolerance),
    name + ': ' + actual + ' vs ' + expected
  );
}
const box = ({ x, y, width, height }) => [x, y, width, height];
const panel = (r, g, b) => g > 154 && r < 126 && b < 124;
const yellow = (r, g, b) => r > 154 && g > 154 && b < 86;

async function verify(frames) {
  const first = await decodeStill(frames[0].png, view.width, view.height);
  for (const [i, { poster, parent }] of tiles.entries()) {
    const [translation, scale, local, relative, scene] = frames[0].reports[poster.id];
    const [origin, rect, child] = reference[i];
    assert.deepEqual(translation, poster.translation);
    assert.deepEqual(scale, poster.scale);
    assert.deepEqual(box(local), [0, 0, 160, 96]);
    const size = poster.rotation ? [120, 240] : [240, 120];
    near(box(relative), [...origin, ...size], 0.001, poster.id + ' parent');
    near(box(scene), rect, 0.001, poster.id + ' scene');
    const area = [...parent.translation, 460, 490];
    const [x, y, w, h] = rect;
    near(inkBounds(first, view.width, area, panel).bounds, [x, y, parent.maskUri ? 1628 : x + w, y + h], 1, poster.id);
    near(inkBounds(first, view.width, area, yellow).bounds, child, 1, poster.id + ' child');
  }
  const [translation, scale, , , moving] = frames[1].reports.center;
  assert.deepEqual(translation, [120, 168]);
  assert.ok(scale[0] > 1.5 && scale[0] < 2 && scale[1] > 1.25 && scale[1] < 2);
  const [x, y, width, height] = box(moving);
  near([x + width / 2, y + height / 2], [240, 286], 0.001, 'moving center');
  for (const [index, edges] of [
    [1, [x, y, x + width, y + height]],
    [2, [140, 214, 340, 358]],
  ]) {
    const rgb = await decodeStill(frames[index].png, view.width, view.height);
    near(inkBounds(rgb, view.width, [40, 70, 460, 490], panel).bounds, edges, 1, 'animated panel');
  }
  assert.deepEqual(frames[2].reports.center.slice(0, 2), [
    [120, 168],
    [1.25, 1.5],
  ]);
  assert.deepEqual(box(frames[2].reports.center[4]), [140, 214, 200, 144]);
  assert.deepEqual(frames[3].reports, frames[2].reports);
  assert.ok(frames[3].png.equals(frames[2].png), 'Stopped animation kept moving');
}
if (import.meta.main) {
  await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
    await verify(await exercise(browser, jsServer, true));
    await verify(await exercise(browser, channelServer, false));
    console.log('Passed JS and BRS Poster pivots and interruption in Edge', browser.version());
  });
}
