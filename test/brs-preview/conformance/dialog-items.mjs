// Reproduce the HD art and card measurements from an Ultra 4850X, OS 16.0.4.
// Use a generated solid swatch to check pixels independently of reported bounds.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const view = { width: 1280, height: 720 };
const image = await sharp({ create: { width: 216, height: 74, channels: 3, background: '#13b4c4' } })
  .png()
  .toBuffer();
const labels = ['Paper', 'Audio', 'Cloud'];
const dialog = `<component name="Formats" extends="StandardDialog" initialFocus="actions"><children>
  <StdDlgTitleArea primaryTitle="Book format"/>
  <StdDlgContentArea>
    <StdDlgGraphicItem id="art" graphicUri="pkg:/swatch.png" graphicWidth="216" graphicHeight="74" graphicAlign="center"/>
    <StdDlgItemGroup id="formats">
      ${labels
        .map(
          label => `<StdDlgActionCardItem id="${label}" iconType="radiobutton">
        <SimpleLabel text="${label}"/>
      </StdDlgActionCardItem>`
        )
        .join('')}
    </StdDlgItemGroup>
  </StdDlgContentArea>
  <StdDlgButtonArea id="actions"><StdDlgButton text="Done"/><StdDlgButton text="Cancel"/></StdDlgButtonArea>
</children></component>`;

const scene = `<component name="Library" extends="Scene"><script type="text/brightscript"><![CDATA[
sub init()
  if CreateObject("roSGNode","DialogBase") <> invalid then throw "constructed abstract base"
  if CreateObject("roSGNode","Shelf") <> invalid then throw "constructed XML extension of abstract base"
  g = CreateObject("roSGNode","StdDlgGraphicItem")
  if g.graphicAlign <> "left" or g.graphicWidth <> 0 or g.graphicHeight <> 0 then throw "graphic defaults"
  if not g.isSubtype("StdDlgItemBase") or g.getChild(0).subtype() <> "Poster" then throw "graphic child"
  if g.clone(true).getChildCount() <> 1 then throw "duplicated poster"
  group = CreateObject("roSGNode","StdDlgItemGroup")
  if group.selectedIndex <> 0 or group.hasField("itemSelected") or group.getChildCount() <> 0 then throw "group defaults"
  if not group.isSubtype("StdDlgItemBase") then throw "group ancestry"
  m.top.backgroundUri = ""
  m.top.setFocus(true)
  m.index = 0
end sub
function onKeyEvent(key, press)
  if not press or key <> "OK" then return false
  d = CreateObject("roSGNode","Formats")
  if not d.isSubtype("DialogBase") or d.getChild(0).subtype() <> "StdDlgBackground" then throw "ancestry"
  if d.getChild(0).getChild(0).subtype() <> "Poster" then throw "background"
  if d.clone(true).getChildCount() <> d.getChildCount() then throw "duplicated background"
  art = d.findNode("art")
  if art.getChildCount() <> 1 or art.getChild(0).uri <> "pkg:/swatch.png" then throw "poster binding"
  choices = d.findNode("formats")
  if m.index = 1
    art.graphicAlign = "left"
    art.graphicWidth = 162
    art.graphicHeight = 55
    choices.selectedIndex = 1
  else if m.index = 2
    art.graphicAlign = "right"
  end if
  m.index++
  choices.observeField("focusedChild","changed")
  choices.observeField("selectedIndex","changed")
  for i = 0 to choices.getChildCount()-1
    choices.getChild(i).observeField("selected","changed")
    choices.getChild(i).observeField("iconStatus","changed")
  end for
  m.top.dialog = d
  return true
end function
sub changed(e)
  value = e.getData()
  if e.getField() = "focusedChild" then value = value.id
  print "ITEM|";e.getNode();" ";e.getField();" ";value
end sub
]]></script></component>`;

function channel(xml) {
  return zipSync(
    {
      manifest: strToU8('title=Grouped items\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
      'source/main.brs': strToU8(`sub Main()
      screen = CreateObject("roSGScreen")
      port = CreateObject("roMessagePort")
      screen.setMessagePort(port)
      root = screen.createScene("Library")
      screen.show()
      msg = wait(0, port)
    end sub`),
      'components/Library.xml': strToU8(xml),
      'components/Formats.xml': strToU8(dialog),
      'components/Shelf.xml': strToU8('<component name="Shelf" extends="DialogBase"/>'),
      'swatch.png': image,
    },
    { mtime: new Date(2000, 0, 1) }
  );
}

async function install({ view, labels, uri }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  const { setCurrentWebLaunchSearch } = await import('/src/hosanna-bridge-targets/web/lib/web-launch-state.ts');
  addWebGlobals();
  setCurrentWebLaunchSearch('devicePreview=off');
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height, __hs_expression: 'tv' });
  const make = name => CreateObject('roSGNode', name);
  const scene = make('Scene');
  scene.backgroundURI = '';
  scene.mount();
  scene.setFocus(true);
  if (make('DialogBase') !== undefined) throw Error('abstract base');
  const changed = e => {
    const data = e.getData();
    console.log('ITEM|' + e.getNode() + ' ' + e.getField() + ' ' + (data?.id ?? data));
  };
  let index = 0;
  addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const d = make('StandardDialog');
    if (!d.isSubtype('DialogBase') || d.getChild(0).subtype() !== 'StdDlgBackground') throw Error('ancestry');
    if (d.getChild(0).getChild(0).subtype() !== 'Poster') throw Error('background');
    d.initialFocus = 'actions';
    d.createChild('StdDlgTitleArea').primaryTitle = 'Book format';
    const body = d.createChild('StdDlgContentArea');
    const art = body.createChild('StdDlgGraphicItem');
    if (art.graphicAlign !== 'left' || art.graphicWidth || art.graphicHeight) throw Error('graphic defaults');
    if (!art.isSubtype('StdDlgItemBase') || art.getChild(0).subtype() !== 'Poster') throw Error('graphic child');
    art.graphicUri = uri;
    art.graphicWidth = index === 1 ? 162 : 216;
    art.graphicHeight = index === 1 ? 55 : 74;
    art.graphicAlign = ['center', 'left', 'right'][index];
    const group = body.createChild('StdDlgItemGroup');
    if (!group.isSubtype('StdDlgItemBase') || group.selectedIndex !== 0 || group.hasField('itemSelected'))
      throw Error('group defaults');
    group.id = 'formats';
    for (const id of labels) {
      const card = make('StdDlgActionCardItem');
      card.id = id;
      card.iconType = 'radiobutton';
      card.createChild('SimpleLabel').text = id;
      group.appendChild(card);
    }
    if (index++ === 1) group.selectedIndex = 1;
    group.observeField('focusedChild', changed);
    group.observeField('selectedIndex', changed);
    for (const card of group.children) {
      card.observeField('selected', changed);
      card.observeField('iconStatus', changed);
    }
    const actions = d.createChild('StdDlgButtonArea');
    actions.id = 'actions';
    for (const text of ['Done', 'Cancel']) actions.createChild('StdDlgButton').text = text;
    scene.dialog = d;
  });
}

async function exercise(browser, server, js) {
  await withBridgePage(browser, server, js, view, async (page, origin, scripts) => {
    const events = [];
    page.on('console', entry => {
      if (entry.text().startsWith('ITEM|')) events.push(entry.text().slice(5).trim().replace(/\s+/g, ' '));
    });
    await page.goto(origin);
    if (js) await page.evaluate(install, { view, labels, uri: 'data:image/png;base64,' + image.toString('base64') });
    else await page.waitForLoadState('networkidle');
    const press = key => page.keyboard.press(key);
    const group = page.getByRole('radiogroup');
    const checked = group.locator('[aria-checked=true]');
    const active = group.locator('[data-active]');
    for (const [index, [x, y, w, h]] of [
      [532, 176, 216, 74],
      [353, 186, 162, 55],
      [710, 176, 216, 74],
    ].entries()) {
      await press('Enter');
      await group.waitFor();
      assert.equal(await page.locator('[data-active]').textContent(), 'Done');
      assert.equal(await checked.textContent(), labels[index === 1 ? 1 : 0]);
      assert.deepEqual(await group.getByRole('radio').allTextContents(), labels);
      const box = await group.boundingBox();
      assert.ok(
        [box.x, box.y, box.width, box.height].every((v, i) => Math.abs(v - [353, y + h + 20, 573, 218][i]) < 2)
      );
      await page.waitForFunction(() => document.querySelector('[data-part=graphicitem] > div')?.style.backgroundImage);
      const pixels = await decodeStill(await page.screenshot(), view.width, view.height);
      const ink = inkBounds(pixels, view.width, [290, 160, 700, 105], (r, g, b) => r < 30 && g > 165 && b > 177);
      assert.ok(
        ink.bounds?.every((v, i) => Math.abs(v - [x, y, x + w, y + h][i]) < 2),
        'visible graphic ' + ink.bounds
      );
      await press('ArrowUp');
      assert.equal(await active.textContent(), labels[0]);
      if (index === 0) {
        const poster = await page.locator('[data-part=graphicitem] > div').elementHandle();
        for (const key of ['Enter', 'ArrowUp', 'Enter', 'ArrowDown', 'ArrowDown']) await press(key);
        assert.equal(await active.textContent(), labels[2]);
        assert.equal(await checked.textContent(), labels[0]);
        await press('Enter');
        assert.equal(await checked.textContent(), labels[2]);
        assert.ok(await poster.evaluate(el => el.isConnected));
      }
      await press('Escape');
      await group.waitFor({ state: 'hidden' });
    }
    const enter = ['formats focusedChild formats', 'formats focusedChild Paper'];
    const repeat = ['Paper selected true', 'formats selectedIndex 0'];
    assert.deepEqual(events, [
      ...enter,
      ...repeat,
      ...repeat,
      'formats focusedChild Audio',
      'formats focusedChild Cloud',
      'Cloud selected true',
      'Paper iconStatus false',
      'Cloud iconStatus true',
      'formats selectedIndex 2',
      ...enter,
      ...enter,
    ]);
    if (js) assert.ok(![...scripts].some(path => path.includes('/web/preview/')));
  });
}

await withBridgePair(channel(scene), async ({ browser, jsServer, channelServer }) => {
  await exercise(browser, jsServer, true);
  await exercise(browser, channelServer, false);
});

const literal = `<component name="Library" extends="Scene">
  <children><Label text="Before"/><Group><DialogBase/></Group></children>
  <script type="text/brightscript"><![CDATA[sub init()
    print "entered invalid scene"
  end sub]]></script></component>`;
await withBridgePair(channel(literal), async ({ browser, channelServer }) => {
  await withBridgePage(browser, channelServer, false, view, async (page, origin) => {
    const output = [];
    page.on('console', e => output.push(e.text()));
    await page.goto(origin);
    await page.getByText('Before', { exact: true }).first().waitFor();
    assert.ok(output.some(line => line.includes('Could not create node of unknown type "DialogBase"')));
    assert.ok(!output.includes('entered invalid scene'));
  });
});
console.log(
  'Matched JavaScript and BrightScript dialog items, focus, artwork, selection order and abstract base behavior'
);
