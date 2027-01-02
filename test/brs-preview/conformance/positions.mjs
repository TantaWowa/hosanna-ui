// Run with the bridge setup in ownership.md. Compare actual layout and ink
// within each host, since system fonts can differ between preview modes.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
const points = [
  [48, 168],
  [38.5, 106.25],
  [38.5, 106.25],
  [38.5, 126.25],
  [47.99998, 167.99998],
  [48, 168],
];
const titles = ['Birch', 'Elm', 'Pine', 'Oak'];
const channel = zipSync({
  manifest: strToU8('title=Node positions\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Positions")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Positions.xml': strToU8(`<component name="Positions" extends="Scene">
    <script type="text/brightscript"><![CDATA[
    sub init()
      m.points = ${JSON.stringify(points)}
      m.index = 0
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x502A82FF"
      m.top.findNode("menu").setFocus(true)
    end sub
    function onKeyEvent(key, press)
      if key <> "play" or not press then return false
      point = m.points[m.index]
      for each id in ["holder", "caption"]
        node = m.top.findNode(id)
        node.translation = point
        if node.translation[0] <> point[0] or node.translation[1] <> point[1] then throw "translation changed"
      end for
      m.index++
      return true
    end function
    ]]></script>
    <children>
      <Group id="holder"><Label id="caption" text="Landing" width="240" height="49" vertAlign="center"/></Group>
      <LabelList id="menu" translation="[610,246]">
        <ContentNode role="content">${titles.map(title => `<ContentNode title="${title}"/>`).join('')}</ContentNode>
      </LabelList>
    </children>
  </component>`),
});

async function build({ view, titles, points }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height });
  const holder = CreateObject('roSGNode', 'Group');
  const caption = CreateObject('roSGNode', 'Label');
  const menu = CreateObject('roSGNode', 'LabelList');
  document.body.append(holder.div, menu.div);
  holder.id = 'holder';
  holder.appendChild(caption);
  caption.update({ id: 'caption', text: 'Landing', width: 240, height: 49, vertAlign: 'center' });
  menu.id = 'menu';
  menu.translation = [610, 246];
  const data = CreateObject('roSGNode', 'ContentNode');
  for (const title of titles) data.createChild('ContentNode').title = title;
  menu.content = data;
  menu.setFocus(true);
  const keys = { ArrowDown: 'down', ArrowUp: 'up' };
  addEventListener('keydown', event => {
    if (keys[event.key]) menu.handleKey(keys[event.key], true);
    if (event.key !== ' ') return;
    const point = points.shift();
    for (const node of [holder, caption]) {
      node.translation = point;
      if (node.translation.some((value, axis) => value !== point[axis])) throw Error('translation changed');
    }
  });
  addEventListener('keyup', event => {
    if (keys[event.key]) menu.releaseKey(keys[event.key]);
  });
}

async function check(browser, server, js) {
  await withBridgePage(browser, server, js, view, async (page, local) => {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    await page.goto(local);
    if (js) await page.evaluate(build, { view, titles, points });
    const row = title => page.locator('#menu > [data-focused]').filter({ hasText: title });
    const selected = page.locator('#menu > [data-focused=true]');
    await selected.waitFor();
    const line = await page.locator('#caption').evaluateHandle(el => el.firstChild);
    const mutations = await page.evaluateHandle(() => {
      let count = 0;
      const observer = new MutationObserver(records => (count += records.length));
      for (const node of document.querySelectorAll('#holder, #caption')) {
        observer.observe(node, { attributeFilter: ['style'] });
      }
      return () => count;
    });
    const shot = async () => decodeStill(await page.screenshot(), view.width, view.height);
    let initial;
    for (const [index, [x, y]] of points.entries()) {
      await page.keyboard.press('Space');
      // Near the endpoint, Edge reports rounded CSS while the layout is
      // still fractional. Only the final update should land on the pixel.
      const actual = await page.locator('#holder, #caption').evaluateAll(nodes =>
        nodes.map(node => {
          const { x, y } = node.getBoundingClientRect();
          return [x, y];
        })
      );
      if (index === points.length - 2) {
        for (const [level, [left, top]] of actual.entries()) {
          const scale = level + 1;
          assert.ok(left > 47.9 * scale && left < 48 * scale);
          assert.ok(top > 167.9 * scale && top < 168 * scale);
        }
      } else {
        assert.deepEqual(actual, [
          [x, y],
          [2 * x, 2 * y],
        ]);
      }
      if (!index) {
        initial = await shot();
        const ink = inkBounds(initial, view.width, [96, 336, 240, 49], (r, g, b) => Math.min(r, g, b) > 180);
        assert.ok(ink.count > 100, 'Missing label text');
      }
    }
    // Both nodes change two axes four times and one axis once. Repeating
    // the same fractional point must leave the style untouched.
    assert.equal(await mutations.evaluate(total => total()), 18, 'One style mutation per changed axis');
    assert.ok(await line.evaluate(node => node === document.querySelector('#caption').firstChild));
    assert.ok(initial.equals(await shot()), 'Paint changed after the return');
    await page.keyboard.down('ArrowDown');
    await page.clock.runFor(488);
    const moving = await row('Pine').boundingBox();
    assert.ok(moving.y > 246 && moving.y < 294 && !Number.isInteger(moving.y));
    await page.keyboard.up('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.clock.runFor(600);
    assert.equal(await selected.innerText(), 'Elm');
    assert.equal((await selected.boundingBox()).y, 246);
    assert.equal((await row('Birch').boundingBox()).y, 414);
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  await check(browser, jsServer, true);
  await check(browser, channelServer, false);
  console.log('JS and BRS motion, exact endpoints and label ink matched in Edge', browser.version());
});
