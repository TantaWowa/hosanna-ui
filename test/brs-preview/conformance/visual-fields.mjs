// See ownership.md. Reuse the rig's three 140 ms WebP frames in both hosts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
const asset = '/assets/images/animated-image/player-loop.webp';
const image = readFileSync(new URL('../../../rigs' + asset, import.meta.url));
const keys = [[90, 0, 50, 0], [0, 80, 0, 100], [90, 0, 50, 0]];
const fractions = [0.25, 0.375, 0.5, 0.75, 1, 0];
// Measured with direct fraction writes on a 4850X running OS 16.0.4.
const expected = [[45, 40, 25, 50], [22.5, 60, 12.5, 75], keys[1], [45, 40, 25, 50], keys[2], keys[0]];

const channel = zipSync({
  manifest: strToU8('title=Visual fields\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Fields")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'images/movie.webp': image,
  'components/Fields.xml': strToU8(`<component name="Fields" extends="Scene">
    <children>
      <Rectangle id="box" translation="[100,160]" width="460" height="340" color="0xEF8B32FF">
        <Effect role="effect" id="shape" borderWidth="12" borderPadding="10" borderColor="0xF7E5CAFF"/>
      </Rectangle>
      <FloatArrayFieldInterpolator id="track" key="[0,0.5,1]" keyValue="${JSON.stringify(keys)}"
        fieldToInterp="shape.borderRadius"/>
      <AnimatedImage id="movie" uri="pkg:/images/movie.webp" translation="[750,160]" opacity="0.5"/>
      <Timer id="timer" duration="0.5"/>
    </children>
    <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundUri = ""
      m.top.backgroundColor = "0x142435FF"
      m.movie = m.top.findNode("movie")
      if m.movie.loadDisplayMode <> "noscale" then throw "initial mode"
      m.movie.loadDisplayMode = " Scale To Fit"
      if m.movie.loadDisplayMode <> "scaletofit" then throw "normalized mode"
      m.movie.loadDisplayMode = "bogus"
      if m.movie.loadDisplayMode <> "" then throw "invalid mode"
      m.movie.loadDisplayMode = "noScale"
      m.movie.observeField("state", "report")
      m.track = m.top.findNode("track")
      m.box = m.top.findNode("box")
      m.shape = m.top.findNode("shape")
      if not m.box.effect.isSameNode(m.shape) or m.track.keyValue <> invalid then throw "bad XML binding"
      m.fractions = ${JSON.stringify(fractions)}
      m.index = 0
      m.top.setFocus(true)
    end sub
    sub report(e)
      print "state-" + e.getData()
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "right"
        m.track.fraction = m.fractions[m.index]
        m.index++
        print "corners-" + formatJson(m.shape.borderRadius)
      else if key = "OK"
        m.movie.control = "loop"
      else if key = "down"
        m.movie.control = "pause"
      else if key = "up"
        m.movie.control = "play"
      else if key = "left"
        sceneColors = CreateObject("roSGNode", "RSGPalette")
        sceneColors.colors = { DialogBackgroundColor: "0x004040FF" }
        m.top.palette = sceneColors
        localColors = CreateObject("roSGNode", "RSGPalette")
        localColors.colors = { DialogBackgroundColor: "0x400000FF" }
        m.dialog = CreateObject("roSGNode", "StandardMessageDialog")
        m.dialog.palette = localColors
        m.dialog.title = "Color settings"
        m.dialog.buttons = ["Continue"]
        m.top.dialog = m.dialog
        timer = m.top.findNode("timer")
        timer.observeField("fire", "clearPalette")
        timer.control = "start"
      end if
      return true
    end function
    sub clearPalette()
      m.dialog.palette = invalid
    end sub
    ]]></script>
  </component>`),
}, { mtime: new Date(2000, 0, 1) });

async function draw({ view, asset, keys, fractions }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  document.body.style.background = '#142435';
  const group = CreateObject('roSGNode', 'Group');
  document.body.append(group.div);
  const box = group.createChild('Rectangle');
  box.update({ id: 'box', translation: [100, 160], width: 460, height: 340, color: '#EF8B32FF' });
  const shape = box.createChild('Effect');
  shape.update({ id: 'shape', borderWidth: 12, borderPadding: 10, borderColor: '#F7E5CAFF' });
  box.effect = shape;
  const track = group.createChild('FloatArrayFieldInterpolator');
  track.update({ key: [0, 0.5, 1], keyValue: keys, fieldToInterp: 'shape.borderRadius' });
  const movie = group.createChild('AnimatedImage');
  movie.observeField('playbackState', event => console.log('state-' + event.getData()));
  movie.update({ id: 'movie', uri: asset, translation: [750, 160], opacity: 0.5 });
  let index = 0;
  addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') {
      track.fraction = fractions[index++];
      console.log('corners-' + JSON.stringify(shape.borderRadius));
    } else if (event.key === 'Enter') movie.control = 'loop';
    else if (event.key === 'ArrowDown') movie.control = 'pause';
    else if (event.key === 'ArrowUp') movie.control = 'play';
    else if (event.key === 'ArrowLeft') {
      const scene = CreateObject('roSGNode', 'Scene');
      GetGlobalAA().scene = scene;
      scene.palette = CreateObject('roSGNode', 'RSGPalette');
      scene.palette.colors = { DialogBackgroundColor: '0x004040FF' };
      const local = CreateObject('roSGNode', 'RSGPalette');
      local.colors = { DialogBackgroundColor: '0x400000FF' };
      const dialog = CreateObject('roSGNode', 'StandardMessageDialog');
      dialog.update({ palette: local, title: 'Color settings', buttons: ['Continue'] });
      scene.mount();
      scene.dialog = dialog;
      setTimeout(() => { dialog.palette = undefined; }, 500);
    }
  });
}

// Edge's mask antialiasing may round an edge channel one step differently
// on repaint. Compare decoded pixels, including the whole outline.
function samePixels(a, b) {
  return a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) <= 1);
}

function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin) => {
    const states = [];
    page.on('console', line => {
      if (line.text().startsWith('state-')) states.push(line.text().slice(6));
    });
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    await page.goto(origin);
    if (js) await page.evaluate(draw, { keys, fractions, asset, view });
    const canvas = page.locator('#movie canvas');
    await canvas.waitFor({ state: 'attached' });
    assert.deepEqual(states.slice(-2), ['init', 'first']);
    assert.deepEqual(await canvas.boundingBox(), { x: 750, y: 160, width: 64, height: 80 });
    const frames = [];
    for (const values of expected) {
      const log = page.waitForEvent('console', line => line.text().startsWith('corners-'));
      await page.keyboard.press('ArrowRight');
      assert.deepEqual(JSON.parse((await log).text().slice(8)), values);
      const clip = { x: 60, y: 120, width: 540, height: 420 };
      frames.push(await decodeStill(await page.screenshot({ clip }), clip.width, clip.height));
    }
    assert.ok(!samePixels(frames[0], frames[2]) && samePixels(frames[0], frames[3]));
    const media = async () => decodeStill(await page.screenshot({ clip: { x: 750, y: 160, width: 64, height: 80 } }), 64, 80);
    const first = await media();
    await page.keyboard.press('Enter');
    await page.clock.fastForward(20);
    await page.clock.fastForward(150);
    const second = await media();
    assert.ok(!second.equals(first));
    await page.keyboard.press('ArrowDown');
    await page.clock.fastForward(1000);
    assert.ok((await media()).equals(second));
    await page.keyboard.press('ArrowUp');
    await page.clock.fastForward(20);
    await page.clock.fastForward(340);
    const last = await media();
    assert.ok(!last.equals(first) && !last.equals(second));
    assert.deepEqual(states.slice(-6), ['init', 'first', 'decode', 'stop', 'decode', 'stop']);
    await page.keyboard.press('ArrowLeft');
    for (const rgb of [[64, 0, 0], [0, 64, 64]]) {
      const pixels = await decodeStill(await page.screenshot(), view.width, view.height);
      let count = 0;
      for (let i = 0; i < pixels.length; i += 3)
        if (pixels[i] === rgb[0] && pixels[i + 1] === rgb[1] && pixels[i + 2] === rgb[2]) count++;
      assert.ok(count > 1000, 'Missing dialog fill ' + rgb);
      await page.clock.fastForward(550);
    }
    return [...frames, first, second, last];
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const js = await exercise(browser, jsServer, true);
  const brs = await exercise(browser, channelServer, false);
  for (const [i, frame] of js.entries()) assert.ok(samePixels(frame, brs[i]), 'JS/BRS paint drift at ' + i);
  console.log('Six corner writes, three WebP frames at half opacity, pause and dialog palette restoration in Edge', browser.version());
});
