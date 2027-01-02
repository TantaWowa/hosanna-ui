// Compare the actual JS factory with XML and direct-compiled BrightScript.
// Run this beside ownership.mjs after preparing the rigs and tools.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePair, withBridgePage } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
const channel = zipSync({
  manifest: strToU8('title=Shared dynamic entry\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    port = CreateObject("roMessagePort")
    screen = CreateObject("roSGScreen")
    screen.setMessagePort(port)
    scene = screen.createScene("Keys")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Keys.xml': strToU8(`<component name="Keys" extends="Scene">
    <script type="text/brightscript"><![CDATA[
      sub init()
        m.top.backgroundURI = ""
        m.top.backgroundColor = "0x502a82ff"
        entry = m.top.findNode("input")
        entry.textEditBox.maxTextLength = 2
        entry.observeField("text","report")
        entry.keyGrid.observeField("keySelected","report")
        entry.setFocus(true)
      end sub
      sub report(event)
        print "EDIT|" + event.getField() + "|" + event.getData()
      end sub
    ]]></script>
    <children><DynamicKeyboard id="input" translation="[160,125]"/></children>
  </component>`),
});

async function buildKeyboard() {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720 });
  const entry = CreateObject('roSGNode', 'DynamicKeyboard');
  document.body.append(entry.div);
  entry.id = 'input';
  entry.translation = [160, 125];
  entry.textEditBox.maxTextLength = 2;
  const report = event => console.log('EDIT|' + event.getField() + '|' + event.getData());
  entry.observeField('text', report);
  entry.keyGrid.observeField('keySelected', report);
  entry.setFocus(true);
  const keys = { Enter: 'OK', ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down' };
  addEventListener('keydown', event => entry.handleKey(keys[event.key]));
}

function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin, scripts) => {
    const events = [];
    page.on('console', message => {
      if (message.text().startsWith('EDIT|')) events.push(message.text().slice(5));
    });
    await page.goto(origin);
    if (js) await page.evaluate(buildKeyboard);
    const grid = page.locator('.hs-dynamic-grid');
    const tiles = grid.locator('button');
    await grid.locator('[data-focused]').waitFor();
    const frames = [];
    const clip = { x: 155, y: 188, width: 922, height: 234 };
    for (const [expected, text, ...keys] of [
      ['shift', ''],
      ['h', 'hh', 'ArrowRight', 'ArrowDown', 'Enter', 'Enter', 'Enter'],
      ['backspace', 'h', 'ArrowLeft', 'ArrowDown', 'Enter'],
    ]) {
      for (const key of keys) await page.keyboard.press(key);
      assert.equal(await grid.locator('[data-focused]').getAttribute('aria-label'), expected);
      assert.equal(await page.locator('.hs-voice-buffer').textContent(), text);
      assert.equal(await tiles.count(), 49);
      // Compare all grid pixels, excluding the independently blinking caret.
      await grid.evaluate(async node => {
        await document.fonts.ready;
        // The focus attribute updates before the compositor starts moving the tile.
        await new Promise(resolve => requestAnimationFrame(resolve));
        await Promise.all(node.getAnimations({ subtree: true }).map(animation => animation.finished));
      });
      const frame = await decodeStill(await page.screenshot({ clip }), clip.width, clip.height);
      const focus = inkBounds(frame, clip.width, [0, 0, clip.width, clip.height], (r, g, b) => Math.min(r, g, b) > 200);
      assert.ok(focus.count > 3000, 'Missing keys or focus fill');
      frames.push(frame);
    }
    assert.deepEqual(events, [
      'text|h',
      'keySelected|h',
      'text|hh',
      'keySelected|h',
      'keySelected|h',
      'text|h',
      'keySelected|backspace',
    ]);
    if (js) assert.ok(![...scripts].some(path => /\/web\/preview\/|brighterscript/i.test(path)));
    return frames;
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const js = await exercise(browser, jsServer, true);
  const brs = await exercise(browser, channelServer, false);
  for (const [i, frame] of js.entries()) {
    assert.ok(frame.equals(brs[i]), 'Grid pixels differed at checkpoint ' + i);
    if (i) assert.ok(!frame.equals(js[i - 1]), 'Focus did not move');
  }
  console.log('Matched three dynamic keyboard grids and seven text/selection events in Edge', browser.version());
});
