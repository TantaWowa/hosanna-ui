// Run after the bridge setup in ownership.md. FHD edges measured on a 4850X
// with 16.0.4 using this channel, including the inter-item gap in the last stack.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';

const stacks = [
  { x: 320, align: 'top', gap: 0, top: 540 },
  { x: 720, align: 'center', gap: 0, top: 450 },
  { x: 1120, align: 'bottom', gap: 0, top: 360 },
  { x: 1520, align: 'center', gap: 20, top: 440 },
];

const channel = zipSync({
  manifest: strToU8('title=HSC vertical-layout\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=fhd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = createObject("roSGScreen")
    port = createObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Stacks")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Stacks.xml': strToU8(`<component name="Stacks" extends="Scene">
    <script type="text/brightscript"><![CDATA[
      sub init()
        m.top.backgroundColor = "0x502A82FF"
      end sub
    ]]></script>
    <children>${stacks.map(({ x, align, gap }) => `
      <LayoutGroup translation="[${x},540]" layoutDirection="vert" vertAlignment="${align}" itemSpacings="[${gap}]">
        <Rectangle id="first${x}" width="80" height="100" color="0xFF0000FF" />
        <Rectangle id="second${x}" width="80" height="80" color="0x00FF00FF" />
      </LayoutGroup>`).join('')}
    </children>
  </component>`),
}, { mtime: new Date(2000, 0, 1) });

async function draw(stacks) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  const { setCurrentWebLaunchSearch } = await import('/src/hosanna-bridge-targets/web/lib/web-launch-state.ts');
  addWebGlobals();
  setCurrentWebLaunchSearch('devicePreview=off');
  SetGlobalAA({ __hs_design_width: 1920, __hs_design_height: 1080 });
  const scene = CreateObject('roSGNode', 'Scene');
  scene.mount();
  scene.backgroundColor = '#502A82FF';
  for (const { x, align, gap } of stacks) {
    const group = CreateObject('roSGNode', 'LayoutGroup');
    scene.appendChild(group);
    group.update({ translation: [x, 540], layoutDirection: 'vert', vertAlignment: align, itemSpacings: [gap] });
    for (const [id, height, color] of [['first', 100, '#FF0000FF'], ['second', 80, '#00FF00FF']]) {
      const child = CreateObject('roSGNode', 'Rectangle');
      child.update({ id: id + x, width: 80, height, color });
      group.appendChild(child);
    }
  }
}

function check(browser, server, js) {
  const view = { width: 1920, height: 1080 };
  return withBridgePage(browser, server, js, view, async (page, origin) => {
    await page.goto(origin);
    if (js) await page.evaluate(draw, stacks);
    await page.locator('#second1520').waitFor();
    const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
    for (const { x, gap, top } of stacks) {
      const bottom = top + 100 + gap;
      assert.deepEqual(await page.locator('#first' + x).boundingBox(), { x, y: top, width: 80, height: 100 });
      assert.deepEqual(await page.locator('#second' + x).boundingBox(), { x, y: bottom, width: 80, height: 80 });
      for (let y = 0; y < view.height; y++) {
        const offset = (y * view.width + x + 40) * 3;
        // This exact ZIP sets only the color. The Ultra still paints its
        // default Poster outside the stacks and in the 20 px gap.
        const expected = y >= top && y < top + 100 ? 0xff0000 :
          y >= bottom && y < bottom + 80 ? 0x00ff00 : 0x30303f;
        assert.equal(rgb.readUIntBE(offset, 3), expected, `(${x + 40},${y})`);
      }
    }
    return rgb;
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const js = await check(browser, jsServer, true);
  const brs = await check(browser, channelServer, false);
  assert.ok(js.equals(brs));
  console.log('Matched FHD vertical stack bounds and pixels in JS and BRS in Edge', browser.version());
});
