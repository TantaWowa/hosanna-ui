// Run after the bridge setup in ownership.md. These are raw Ultra edge
// readings. No screenshot codec model or gallery thresholds are involved.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
const targets = [
  // Two Groups, leaf translation, width and height, optional parent and leaf fields.
  [[19, 19], [-1, 3], [0, 1], 101, 78],
  [[339, 19], [-1, 3], [2, 1], 1, 76],
  [[659, 19], [-1, 3], [4, 0], 99, 1],
  [[179, 139], [0, 0.5], [1, 0], 102, 77, {}, { id: 'target' }],
  [[339, 139], [0, 0.5], [2, 1], 1, 76],
  [[-2, 404], [0, 0], [1, 1], 20, 40],
  [[404, -2], [0, 0], [1, 1], 40, 20],
  [[-1, 625], [0, 0], [0, 0], 113, 66],
  [[181, 625], [0, 0], [1, 1], 101, 63, { clippingRect: [8, 7, 79, 45] }],
  [[341, 625], [0, 0], [3, 3], 79, 49, { scale: [1.25, 1.25] }],
  [[661, 625], [0, 0], [0, 0], 49, 63],
  [[661, 625], [0, 0], [49, 0], 49, 63],
  [[981, 625], [0, 0], [0, 0], 101, 63, {}, { clippingRect: [4, 4, 94, 54] }],
];
const group = (fields, children) => ({ type: 'Group', fields, children });
const board = group(
  { id: 'board' },
  targets.map(([a, b, translation, width, height, parent, leaf]) =>
    group({ translation: a, ...parent }, [
      group({ translation: b }, [
        { type: 'Rectangle', fields: { translation, width, height, color: '#E0E0E0FF', ...leaf } },
      ]),
    ])
  )
);

// Four origin/extent parity combinations for each axis and contrast.
// The same one-unit move that changes the exposed edges switches which
// pair has a real one-display-pixel gap.
const joins = [];
for (let row = 0; row < 4; row++) {
  for (let col = 0; col < 4; col++) {
    const vertical = row % 2 === 1;
    const x = 818 + col * 116 + (col >= 2 && !vertical ? 1 : 0);
    const y = 44 + row * 126 + (col >= 2 && vertical ? 1 : 0);
    const first = 56 + col % 2;
    const ink = row < 2 ? '#EBEBEBFF' : '#141414FF';
    const base = row < 2 ? '#141414FF' : '#EBEBEBFF';
    const fill = (start, length) => ({
      type: 'Rectangle',
      fields: {
        translation: vertical ? [0, start] : [start, 0],
        width: vertical ? 104 : length, height: vertical ? length : 104, color: ink,
      },
    });
    board.children.push(group({ translation: [x, y] }, [
      { type: 'Rectangle', fields: { width: 108, height: 108, color: base } },
      fill(0, first), fill(first, 48),
    ]));
    joins.push({ x, y, first, vertical, sign: row < 2 ? 1 : -1 });
  }
}

function xml({ type, fields, children = [] }) {
  const attrs = Object.entries(fields).map(
    ([k, v]) => k + '="' + (Array.isArray(v) ? JSON.stringify(v) : String(v).replace('#', '0x')) + '"'
  );
  return '<' + type + ' ' + attrs.join(' ') + '>' + children.map(xml).join('') + '</' + type + '>';
}

const channel = zipSync({
  manifest: strToU8('title=Rectangle edges\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Edges")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Edges.xml': strToU8(`<component name="Edges" extends="Scene">
    <script type="text/brightscript"><![CDATA[
    sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x202020FF"
      m.top.setFocus(true)
      m.board = m.top.findNode("board")
      report()
    end sub
    sub report()
      r = m.top.findNode("target").sceneBoundingRect()
      if not m.top.hasFocus() then throw "lost focus"
      print "EDGE " + r.x.toStr() + " " + r.y.toStr() + " " + r.width.toStr() + " " + r.height.toStr()
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "right" then m.board.translation = [1,1]
      if key = "up" then m.board.visible = false
      if key = "down" then m.board.visible = true
      if key = "left" then m.board.translation = [0,0]
      report()
      return true
    end function
    ]]></script>
    <children>${xml(board)}</children>
  </component>`),
}, { mtime: new Date(2000, 0, 1) });

async function draw(board) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720 });
  document.body.style.background = '#202020';
  const background = CreateObject('roSGNode', 'Rectangle');
  document.body.append(background.div);
  background.update({ width: 1280, height: 720, color: '#202020FF' });
  let target;
  function add({ type, fields, children = [] }, parent) {
    const node = CreateObject('roSGNode', type);
    if (parent) parent.appendChild(node);
    else document.body.append(node.div);
    node.update(fields);
    if (fields.id === 'target') target = node;
    for (const child of children) add(child, node);
    return node;
  }
  const root = add(board);
  function report() {
    const { x, y, width, height } = target.sceneBoundingRect();
    console.log('EDGE ' + [x, y, width, height].join(' '));
  }
  report();
  addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowRight') root.translation = [1, 1];
    if (key === 'ArrowLeft') root.translation = [0, 0];
    if (key === 'ArrowUp') root.visible = false;
    if (key === 'ArrowDown') root.visible = true;
    report();
  });
}

// x, y, measured red at rest and after a one-unit parent move.
// White on gray on an Ultra 4850X, Roku OS 16.0.4, 1080p display.
const edges = [
  [18, 50, 224, 91], [118, 50, 160, 224], [119, 50, 30, 94], [80, 22, 95, 31],
  [340, 50, 163, 93], [341, 50, 29, 97], [710, 22, 161, 95], [710, 23, 30, 95],
  [180, 175, 220, 97], [276, 139, 159, 29], [340, 172, 93, 28], [342, 172, 27, 157],
  [112, 648, 31, 160], [188, 655, 97, 30], [267, 655, 97, 226], [268, 655, 28, 157],
  [344, 655, 94, 30], [345, 655, 224, 160], [443, 655, 97, 220], [444, 655, 28, 34],
  [709, 655, 96, 223],
  [984, 655, 94, 31], [985, 655, 224, 29], [1078, 655, 160, 223], [1079, 655, 30, 223],
];

// Ultra 4850X, OS 16.0.4. Signed red difference from an interior
// stripe to the last column or row of the first draw, averaged over 92 px.
const restJoins = [0, 0, 0, 143, 0, 0, 0, 147, 0, 0, 0, 143, 0, 0, 0, 144];
const movedJoins = [0, 143, 0, 0, 0, 147.16, 0, 0, 0, 143.03, 0, 0, 0, 144.2, 0, 0];

function contrast(rgb, { x, y, first, vertical, sign }, shift) {
  const red = (across, along) => {
    const u = x + shift + (vertical ? along : across);
    const v = y + shift + (vertical ? across : along);
    return rgb[(v * view.width + u) * 3];
  };
  let delta = 0;
  for (let i = 6; i < 98; i++) delta += red(first - 7, i) - red(first - 1, i);
  return sign * delta / 92;
}

// A child with an Effect must not paint the parent's solid fill. Switch
// owners in a real browser so the pseudo-element and cascade are exercised.
function effectFills() {
  const parent = CreateObject('roSGNode', 'Rectangle');
  const child = CreateObject('roSGNode', 'Rectangle');
  document.body.append(parent.div);
  parent.appendChild(child);
  parent.update({ color: '#FF0000FF', width: 80, height: 80 });
  child.update({ color: '#00FF00FF', width: 30, height: 30 });
  const effect = CreateObject('roSGNode', 'Effect');
  effect.borderRadius = [10];
  const colors = () => [parent, child].map(node => {
    const before = getComputedStyle(node.div, '::before');
    const content = node.div.querySelector(':scope > [data-rectangle-effect="content"]');
    if (before.content === 'none') return 'effect ' + getComputedStyle(content).backgroundColor;
    return 'solid ' + before.backgroundColor;
  });
  child.effect = effect;
  child.color = '#0000FFFF';
  const first = colors();
  child.effect = undefined;
  parent.effect = effect;
  parent.color = '#FFFF00FF';
  const second = colors();
  parent.effect = undefined;
  return [first, second, colors()];
}

async function check(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin) => {
    const images = [];
    for (const key of ['', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft']) {
      const moved = key !== '' && key !== 'ArrowLeft';
      const event = page.waitForEvent('console', m => m.text().includes('EDGE '));
      if (key) await page.keyboard.press(key);
      else {
        await page.goto(origin);
        if (js) {
          await page.evaluate(draw, board);
          assert.deepEqual(await page.evaluate(() => [
            document.documentElement.scrollWidth, document.documentElement.scrollHeight,
          ]), [view.width, view.height]);
        }
      }
      const bounds = (await event).text().split('EDGE ').at(-1).trim();
      assert.equal(bounds, moved ? '181 140.5 102 77' : '180 139.5 102 77');
      const rgb = await decodeStill(await page.screenshot(), view.width, view.height);
      for (const [x, y, rest, shift] of edges) {
        const red = rgb[(y * view.width + x) * 3];
        const expected = key === 'ArrowUp' ? 32 : moved ? shift : rest;
        assert.ok(Math.abs(red - expected) <= 6, `${key} at ${x},${y}: ${red} vs ${expected}`);
      }
      for (const [index, join] of joins.entries()) {
        const actual = contrast(rgb, join, moved ? 1 : 0);
        const expected = key === 'ArrowUp' ? 0 : (moved ? movedJoins : restJoins)[index];
        assert.ok(Math.abs(actual - expected) <= 10, `${key} join ${index}: ${actual} vs ${expected}`);
      }
      // An origin of -1 and an even size leave a third of the final
      // design pixel covered. Check both axes against a separate Ultra strip.
      if (!moved) {
        assert.ok(Math.abs(rgb[(424 * view.width + 19) * 3] - 97) <= 6, 'negative X trailing edge');
        assert.ok(Math.abs(rgb[(19 * view.width + 424) * 3] - 95) <= 6, 'negative Y trailing edge');
      }
      images.push(rgb);
    }
    assert.ok(images[0].equals(images[4]) && images[1].equals(images[3]));
    if (js) assert.deepEqual(await page.evaluate(effectFills), [
      ['solid rgb(255, 0, 0)', 'effect rgb(0, 0, 255)'],
      ['effect rgb(255, 255, 0)', 'solid rgb(0, 0, 255)'],
      ['solid rgb(255, 255, 0)', 'solid rgb(0, 0, 255)'],
    ]);
    return images;
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  const js = await check(browser, jsServer, true);
  const brs = await check(browser, channelServer, false);
  assert.ok(js.every((image, index) => image.equals(brs[index])));
  console.log('Matched 25 edge samples, 16 joins and logical bounds in JS and BRS at five checkpoints in Edge', browser.version());
});
