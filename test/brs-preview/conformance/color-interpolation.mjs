// Run with the paired bridge setup in ownership.md. This is a deterministic
// fraction check. The gallery times the unmodified AnimationColorExample.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
// Three declared keys, then the packed midpoint of each interval on a
// 4850X, OS 16.0.4. The transparent entries retain invisible RGB bytes.
const tracks = [
  [0xee004400, 0xfa310fab, 0x00cc79ff, 0x07f4e355, 0x91e306d5],
  [0x646464e3, 0xff00ff36, 0x2b2b2bcb, 0x58b1858c, 0x4a956f80],
  [0xd1bc30bb, 0x2e43cfff, 0xd1bc30bb, 0x2ed06add, 0x2ed06add],
  [0x2d41cfff, 0xd2be30ff, 0x2d41cfff, 0x2ed06bff, 0x2ed06bff],
  [0x000000ff, 0xff0000ff, 0x00ff00ff, 0x000000ff, 0xffff00ff],
  [0x131313ff, 0xb6b6b6ff, 0x030303ff, 0x646464ff, 0x5c5c5cff],
  [0x876045ff, 0x00101100, 0xf916fe77, 0x224c137f, 0x0805873b],
  [0x1010ebff, 0x10101fff, 0x1010ebff, 0x262685ff, 0x262685ff],
  [0xff0000ff, 0x00ffffff, 0xff0000ff, 0x7fff00ff, 0x7fff00ff],
  [0xff00ff21, 0xffff00fd, 0xff00ff21, 0x00ffff8f, 0x00ffff8f],
  [0xab205000, 0x379ab600, 0x547730ff, 0x652bb000, 0x3596577f],
  [0xea101022, 0xea1010ef, 0xea101022, 0xea101088, 0xea101088],
];
// Interior RGB from three separate device screenshots. Only JPEGs get
// the existing three-level allowance used by the opacity check.
const patches = [
  [
    0x116162, 0x3b6a56, 0x2bb760, 0x2dcf6c, 0x000000, 0x636363, 0x1b311a, 0x252683, 0x7ffe01, 0x0a999d, 0x181822,
    0x891216,
  ],
  [
    0xaf2616, 0x4a124f, 0x2e41ce, 0xd2bb2f, 0xfe0000, 0xb5b5b5, 0x181822, 0x100f1d, 0x00fefe, 0xfbfc00, 0x181822,
    0xdc1011,
  ],
  [
    0x7cc20a, 0x315547, 0x2bb760, 0x2dcf6c, 0xfefe00, 0x5b5b5b, 0x141438, 0x252683, 0x7ffe01, 0x0a999d, 0x26563e,
    0x891216,
  ],
];
const steps = [0.125, 0.25, 0.625];
const tiles = tracks.map((track, i) => ({
  id: 'tile' + i,
  translation: [94 + (i % 4) * 284, 80 + Math.floor(i / 4) * 190],
  keyValue: track.slice(0, 3),
}));
const hex = color => '0x' + color.toString(16).padStart(8, '0');
export const channel = zipSync({
  manifest: strToU8('title=Color fields\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("ColorScene")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/ColorScene.xml': strToU8(`<component name="ColorScene" extends="Scene">
    <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x191922ff"
      m.top.setFocus(true)
      m.phases = ${JSON.stringify(steps)}
      m.index = 0
    end sub
    function onKeyEvent(key, press)
      if not press or key <> "right" or m.index >= m.phases.count() then return false
      line = "RGBA"
      for i = 0 to ${tiles.length - 1}
        m.top.findNode("track" + i.toStr()).fraction = m.phases[m.index]
        line = line + " " + m.top.findNode("tile" + i.toStr()).color.toStr()
      end for
      print line
      m.index++
      return true
    end function
    ]]></script>
    <children>
      ${tiles
        .map(
          ({ id, translation, keyValue }, i) => `
      <Rectangle id="${id}" translation="[${translation}]" width="240" height="150"/>
      <ColorFieldInterpolator id="track${i}" fieldToInterp="${id}.color" key="[0,0.25,1]" keyValue="[${keyValue.map(hex)}]"/>`
        )
        .join('')}
    </children>
  </component>`),
});

async function draw({ tiles, view, steps }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  document.body.style.background = '#191922';
  const group = CreateObject('roSGNode', 'Group');
  document.body.append(group.div);
  const items = tiles.map(({ id, translation, keyValue }) => {
    const tile = group.createChild('Rectangle');
    tile.update({ id, translation, width: 240, height: 150 });
    const track = group.createChild('ColorFieldInterpolator');
    track.update({ fieldToInterp: id + '.color', key: [0, 0.25, 1], keyValue });
    return { tile, track };
  });
  let index = 0;
  addEventListener('keydown', event => {
    if (event.key !== 'ArrowRight') return;
    const phase = steps[index++];
    const colors = items.map(({ track, tile }) => {
      track.fraction = phase;
      return parseInt(tile.color.slice(1), 16) | 0;
    });
    console.log('RGBA ' + colors.join(' '));
  });
}

function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin) => {
    await page.goto(origin);
    if (js) await page.evaluate(draw, { tiles, view, steps });
    await page.locator('#tile0').waitFor();
    const frames = [];
    for (const [index, column] of [3, 1, 4].entries()) {
      const result = page.waitForEvent('console', message => message.text().startsWith('RGBA '));
      await page.keyboard.press('ArrowRight');
      const colors = (await result).text().split(' ').slice(1).map(Number);
      assert.deepEqual(
        colors,
        tracks.map(row => row[column] | 0)
      );
      const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
      for (const [i, tile] of tiles.entries()) {
        const [x, y] = tile.translation;
        const start = 3 * ((y + 75) * view.width + x + 120);
        for (let c = 0; c < 3; c++) {
          const expected = (patches[index][i] >>> (16 - 8 * c)) & 255;
          assert.ok(Math.abs(rgb[start + c] - expected) <= 3, 'Paint changed at ' + [index, i, c]);
        }
      }
      frames.push(rgb);
    }
    return frames;
  });
}

if (import.meta.main) {
  await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
    const js = await exercise(browser, jsServer, true);
    const brs = await exercise(browser, channelServer, false);
    for (const [i, frame] of js.entries()) assert.ok(frame.equals(brs[i]), 'JS/BRS paint drift at ' + steps[i]);
    console.log('36 color fields, 36 Ultra fill samples and three paired frames checked in Edge', browser.version());
  });
}
