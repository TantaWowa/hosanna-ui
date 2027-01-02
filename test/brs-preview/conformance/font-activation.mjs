// Run with the bridge setup in ownership.md. Ultra 4850X, OS 16.0.4,
// 1920 × 1080, font size 27, 620 × 104 box. Use SDK font bytes in both hosts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { withBridgePair, withBridgePage } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const view = { width: 1920, height: 1080 };
const text =
  'Follow the northern light across a quiet coastline. A collection of places that invite you to slow down and look a little closer.';
const regular = readFileSync(
  new URL('../../../src/hosanna-bridge-targets/web/assets/fonts/NotoSans_Condensed-Regular.ttf', import.meta.url)
);
const channel = zipSync({
  manifest: strToU8('title=Wrapped labels\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=fhd\n'),
  'fonts/body.ttf': regular,
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Labels")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Labels.xml': strToU8(`<component name="Labels" extends="Scene">
    <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x000000FF"
      title = m.top.findNode("title")
      title.font = "font:MediumSystemFont"
      title.font.size = 27
      m.body = m.top.findNode("body")
      m.face = CreateObject("roSGNode", "Font")
      m.face.uri = "pkg:/fonts/missing.ttf"
      m.face.size = 27
      m.body.font = m.face
      m.top.setFocus(true)
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "right"
        m.face.uri = "pkg:/fonts/body.ttf"
      else if key = "left"
        m.face.uri = "pkg:/fonts/missing.ttf"
      else
        return false
      end if
      return true
    end function
    ]]></script>
    <children>
      <Label id="title" translation="[144,190]" width="620" height="104" wrap="true" maxLines="3" text="${text}" />
      <Label id="body" translation="[144,390]" width="620" height="104" wrap="true" maxLines="3" text="${text}" />
    </children>
  </component>`),
});

async function build(text) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: 1920, __hs_design_height: 1080 });
  document.body.style.background = 'black';
  function label(id, y, font) {
    const node = CreateObject('roSGNode', 'Label');
    document.body.append(node.div);
    node.update({
      id,
      text,
      font,
      color: '#fefefeff',
      translation: [144, y],
      width: 620,
      height: 104,
      wrap: true,
      maxLines: 3,
      ellipsisText: '',
    });
    return node;
  }
  const title = label('title', 190, 'font:MediumSystemFont');
  title.font.size = 27;
  const face = CreateObject('roSGNode', 'Font');
  face.uri = 'pkg:/fonts/body.ttf';
  face.size = 27;
  const body = label('body', 390, face);
  return () => {
    body.unmount();
    title.unmount();
  };
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const frames = [];
  for (const js of [false, true]) {
    await withBridgePage(browser, js ? jsServer : channelServer, js, view, async (page, origin, scripts) => {
      // Hold the real network response until after the first layout. No sleep
      // or document.fonts.ready race with a FontFace not yet registered.
      let release;
      const gate = new Promise(resolve => (release = resolve));
      if (js) {
        await page.route('**/fonts/body.ttf', async route => {
          await gate;
          await route.fulfill({ body: regular, contentType: 'font/ttf' });
        });
      }
      await page.goto(origin);
      const dispose = js && (await page.evaluateHandle(build, text));
      const rows = page.locator('#body > span');
      try {
        await page.locator('#title > span').first().waitFor();
        assert.deepEqual(await page.locator('#title > span').allTextContents(), [
          'Follow the northern light across a quiet coastline. A',
          'collection of places that invite you to slow down a...',
        ]);
        assert.equal(await rows.count(), 0);
        if (!js) await page.keyboard.press('ArrowRight');
        release();
        await rows.first().waitFor();
        assert.deepEqual(await rows.allTextContents(), [
          'Follow the northern light across a quiet coastline. A collection',
          'of places that invite you to slow down and look a little closer.',
        ]);
        const frame = await decodeStill(await page.screenshot(), view.width, view.height);
        const ink = (y, height) =>
          inkBounds(frame, view.width, [144, y, 620, height], (r, g, b) => Math.min(r, g, b) > 90);
        assert.ok(ink(190, 30).count > 400);
        assert.ok(ink(231, 30).count > 400);
        assert.equal(ink(266, 32).count, 0);
        assert.ok(ink(390, 104).count > 800);
        frames.push(frame);
        if (js) {
          assert.ok(![...scripts].some(p => p.includes('/preview/compiler')));
        } else {
          await page.keyboard.press('ArrowLeft');
          await rows.first().waitFor({ state: 'detached' });
        }
      } finally {
        release();
        if (dispose) await dispose.evaluate(fn => fn());
      }
    });
  }
  assert.ok(frames[0].equals(frames[1]), 'The JS and BrightScript frames should match');
  console.log('Matched wrapped system and packaged rows in both hosts, Edge', browser.version());
});
