// Independent HD controls. The matching Roku runs use the same dialog XML,
// text, progress update and remote sequence. Original ZIPs stay external.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePair, withBridgePage } from './bridge.mjs';
import { decodeStill, inkBounds } from './gallery-pixels.mjs';

const names = [
  'Standard',
  'Choices',
  'StandardMessageDialog',
  'StandardKeyboardDialog',
  'StandardPinPadDialog',
  'StandardProgressDialog',
  'Keys',
  'ExtendedButtons',
  'Options',
  'Scrolling',
];
const view = { width: 1280, height: 720 };
const components = {
  Keys: `<component name="Keys" extends="StandardDialog" initialFocus="area">
    <children>
      <StdDlgTitleArea primaryTitle="Browse by letter" />
      <StdDlgContentArea><StdDlgKeyboardItem keyLayoutType="keyboard" id="entry" /></StdDlgContentArea>
      <StdDlgButtonArea id="area"><StdDlgButton text="Done" /><StdDlgButton text="Cancel" /></StdDlgButtonArea>
    </children>
  </component>`,
  Scrolling: `<component name="Scrolling" extends="StandardDialog" initialFocus="area">
    <children>
      <StdDlgTitleArea primaryTitle="Scrollable terms" />
      <StdDlgContentArea><StdDlgTextItem text="${'Text must scroll. '.repeat(100)}" scrollable="true" /></StdDlgContentArea>
      <StdDlgButtonArea id="area"><StdDlgButton text="Close" /></StdDlgButtonArea>
    </children>
  </component>`,
  Standard: `<component name="Standard" extends="StandardDialog" initialFocus="area">
    <children>
      <StdDlgTitleArea primaryTitle="Offline library" id="header"/>
      <StdDlgContentArea id="body">
        <StdDlgTextItem text="These episodes will stay on this device until you remove them. You can change your selection later." id="intro" />
        <StdDlgBulletTextItem id="list" bulletText='["Travel journals","Field recordings"]' bulletType="numbered"/>
        <StdDlgDeterminateProgressItem text="Copying episodes" id="progress" percent="35"/>
      </StdDlgContentArea>
      <StdDlgSideCardArea id="side" width="155" showDivider="true" extendToDialogEdge="false" horizAlign="right">
        <Rectangle width="155" height="96" color="0x4FC3DCFF"/>
        <Label width="155" height="42" text="3 GB free" translation="[0,112]" />
      </StdDlgSideCardArea>
      <StdDlgButtonArea id="area">
        <StdDlgButton id="first" text="Continue"/>
        <StdDlgButton id="blocked" text="Unavailable" disabled="true" />
        <StdDlgButton id="last" text="Cancel"/>
      </StdDlgButtonArea>
    </children>
  </component>`,
  Choices: `<component name="Choices" extends="StandardDialog" initialFocus="area">
    <children>
      <StdDlgTitleArea primaryTitle="Display settings" id="header"/>
      <StdDlgContentArea id="body">
        <StdDlgMultiStyleTextItem id="styles" />
        <StdDlgCustomItem id="custom">
          <Rectangle width="160" height="18" color="0x2794DFFF"/>
        </StdDlgCustomItem>
        <StdDlgActionCardItem id="card" iconType="checkbox">
          <SimpleLabel text="Use high contrast" />
        </StdDlgActionCardItem>
      </StdDlgContentArea>
      <StdDlgButtonArea id="area"><StdDlgButton text="Done"/></StdDlgButtonArea>
    </children>
  </component>`,
};

function channel() {
  const main = `sub Main()
    screen=CreateObject("roSGScreen")
    port=CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene=screen.CreateScene("Desk")
    screen.show()
    msg=wait(0,port)
  end sub`;
  const xml = `<component name="Desk" extends="Scene">
  <script type="text/brightscript"><![CDATA[
sub init()
 marker=tr("Copy %1 of %2")
 if marker <> "Copy %1 of %2" or marker.Replace("%1","2").Replace("%2","5") <> "Copy 2 of 5" then throw "tr placeholder"
 if len(tr("")) <> 0 then throw "tr empty"
 m.top.backgroundURI=""
 m.top.backgroundColor="0x425884ff"
 m.top.setFocus(true)
 m.i=0
 m.names=${JSON.stringify(names)}
end sub
function onKeyEvent(key as string,press as boolean) as boolean
 if not press then return false
 if key<>"OK" then return false
 n=m.names[m.i]
 m.i=(m.i+1) mod m.names.count()
 kind=n
 if n="Options" or n="ExtendedButtons" then kind="StandardMessageDialog"
 d=CreateObject("roSGNode",kind)
 m.d=d
 m.count=0
 d.id=n
 if n="Standard"
   d.width=842
 else if n="Choices"
   txt=d.findNode("styles")
   txt.drawingStyles={default:{color:"#EFEFEFFF",fontSize:22,fontUri:"font:SystemFontFile"},accent:{color:"#24EAB9FF",fontSize:22,fontUri:"font:BoldSystemFontFile"}}
   txt.text="Choose the <accent>preferred</accent> view."
   d.findNode("custom").observeField("width","observe")
   d.findNode("card").observeField("selected","toggled")
 else if n="StandardMessageDialog"
   d.title=Tr("Resume listening")
   d.message=["Pick up where you left off.","Two episodes are still available."]
   d.bulletText=["Episode 6","Episode 7"]
   d.bulletType="numbered"
   d.bottomMessage=["More to come."]
   d.buttons=["Continue","Later"]
 else if n="StandardProgressDialog"
   d.title="Refreshing"
   d.message="Loading episodes"
 else if n="StandardKeyboardDialog"
   d.title="Search episodes"
   d.textEditBox.hintText="Search here"
   d.message=["Find a topic"]
   d.buttons=["Done"]
   d.observeField("text","observe")
 else if n="Keys"
   d.findNode("entry").observeField("text","observe")
 else if n="ExtendedButtons"
   d.title="Confirm renewal"
   d.message=["Please continue or cancel"]
   d.buttonsEx=[{text:"Accept",disabled:true},{text:"Wait"},{text:"Back"}]
 else if n="Options"
   d.title="No choices"
   d.message=["Unselected"]
   d.optionsDialog=true
 else if n="StandardPinPadDialog"
   d.title="Offline test"
   d.buttons=["Cancel"]
 end if
 for each f in ["buttonFocused","buttonSelected","wasClosed","close"]
   d.observeField(f,"observe")
 end for
 m.top.dialog=d

 if n="StandardProgressDialog"
   m.timer=createObject("roSGNode","Timer")
   m.timer.duration=2
   m.timer.observeField("fire","finish")
   m.timer.control="start"
 end if
 return true
end function
sub finish()
 m.d.close=true
end sub
sub toggled(event)
 card=m.d.findNode("card")
 print "EVENT|toggle|";event.getData();"|";card.iconStatus
 card.iconStatus=not card.iconStatus
end sub
sub observe(event)
 f=lcase(event.getField())
 if f="width"
   print "EVENT|custom|width|";int(event.getData())
   return
 end if
 print "EVENT|";event.getNode();"|";f;"|";event.getData()
 if f="buttonselected"
   m.count=m.count+1
   if m.d.id="Standard" and m.count=1
      m.d.findNode("progress").percent=73
   else if m.d.id<>"StandardMessageDialog" and m.d.id<>"ExtendedButtons"
      m.d.close=true
   end if
 end if
 if f="wasclosed"
   print "EVENT|restored|";m.top.hasFocus();"|";m.d.isInFocusChain()
 end if
end sub
  ]]></script></component>`;
  return zipSync(
    {
      manifest: strToU8(
        'title=Standard dialogs\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'
      ),
      'source/main.brs': strToU8(main),
      'components/Desk.xml': strToU8(xml),
      ...Object.fromEntries(
        Object.entries(components).map(([name, component]) => ['components/' + name + '.xml', strToU8(component)])
      ),
    },
    { mtime: new Date(2000, 0, 1) }
  );
}

async function install({ view, names, components }) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  const { setCurrentWebLaunchSearch } = await import('/src/hosanna-bridge-targets/web/lib/web-launch-state.ts');
  addWebGlobals();
  setCurrentWebLaunchSearch('devicePreview=off');
  SetGlobalAA({ __hs_design_width: view.width, __hs_design_height: view.height, __hs_expression: 'tv' });
  const create = kind => CreateObject('roSGNode', kind);
  const scene = create('Scene');
  scene.backgroundURI = '';
  scene.backgroundColor = '#425884';
  scene.mount();
  scene.setFocus(true);
  // Reuse the two fixtures as data for ordinary JS CreateObject calls.
  function attach(node, xml) {
    for (const child of xml.children) {
      const item = create(child.tagName);
      for (const { name, value } of child.attributes) {
        item[name] = value.startsWith('0x')
          ? '#' + value.slice(2)
          : /^(\[|\d+$|true$|false$)/.test(value)
            ? JSON.parse(value)
            : value;
      }
      node.appendChild(item);
      attach(item, child);
    }
  }
  let i = 0;
  addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const name = names[i++ % names.length];
    const variant = ['ExtendedButtons', 'Options'].includes(name) ? 'StandardMessageDialog' : name;
    const d = create(components[name] ? 'StandardDialog' : variant);
    d.id = name;
    if (components[name]) {
      const xml = new DOMParser().parseFromString(components[name], 'application/xml');
      d.initialFocus = xml.documentElement.getAttribute('initialFocus');
      attach(d, xml.querySelector('children'));
    }
    if (name === 'Standard') d.width = 842;
    if (name === 'Choices') {
      const txt = d.findNode('styles');
      txt.drawingStyles = {
        default: { color: '#EFEFEFFF', fontSize: 22, fontUri: 'font:SystemFontFile' },
        accent: { color: '#24EAB9FF', fontSize: 22, fontUri: 'font:BoldSystemFontFile' },
      };
      txt.text = 'Choose the <accent>preferred</accent> view.';
      d.findNode('custom').observeField('width', event =>
        console.log('EVENT|custom|width|' + Math.trunc(event.getData()))
      );
      const card = d.findNode('card');
      card.observeField('selected', event => {
        console.log('EVENT|toggle|' + event.getData() + '|' + card.iconStatus);
        card.iconStatus = !card.iconStatus;
      });
    }
    if (name === 'StandardMessageDialog')
      Object.assign(d, {
        title: 'Resume listening',
        message: ['Pick up where you left off.', 'Two episodes are still available.'],
        bulletText: ['Episode 6', 'Episode 7'],
        bulletType: 'numbered',
        bottomMessage: ['More to come.'],
        buttons: ['Continue', 'Later'],
      });
    if (name === 'StandardKeyboardDialog') {
      Object.assign(d, { title: 'Search episodes', message: ['Find a topic'], buttons: ['Done'] });
      d.textEditBox.hintText = 'Search here';
    }
    if (name === 'Keys')
      d.findNode('entry').observeField('text', event => console.log('EVENT|entry|text|' + event.getData()));
    if (name === 'ExtendedButtons')
      Object.assign(d, {
        title: 'Confirm renewal',
        message: ['Please continue or cancel'],
        buttonsEx: [{ text: 'Accept', disabled: true }, { text: 'Wait' }, { text: 'Back' }],
      });
    if (name === 'Options') Object.assign(d, { title: 'No choices', message: ['Unselected'], optionsDialog: true });
    if (name === 'StandardPinPadDialog') Object.assign(d, { title: 'Offline test', buttons: ['Cancel'] });
    if (name === 'StandardProgressDialog') Object.assign(d, { title: 'Refreshing', message: 'Loading episodes' });
    let count = 0;
    for (const field of [
      'buttonFocused',
      'buttonSelected',
      'close',
      'wasClosed',
      ...(name === 'StandardKeyboardDialog' ? ['text'] : []),
    ]) {
      d.observeField(field, event => {
        console.log('EVENT|' + event.getNode() + '|' + field.toLowerCase() + '|' + (event.getData() ?? 'invalid'));
        if (field === 'buttonSelected') {
          if (name === 'Standard' && ++count === 1) d.findNode('progress').percent = 73;
          else if (!['StandardMessageDialog', 'ExtendedButtons'].includes(name)) d.close = true;
        }
        if (field === 'wasClosed') console.log('EVENT|restored|' + scene.hasFocus() + '|' + d.isInFocusChain());
      });
    }
    scene.dialog = d;
    if (name === 'StandardProgressDialog')
      setTimeout(() => {
        d.close = true;
      }, 2000);
  });
}

async function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin, scripts) => {
    const events = [];
    page.on('console', e => {
      if (e.text().startsWith('EVENT|')) events.push(e.text().slice(6).replaceAll(' ', ''));
    });
    await page.goto(origin);
    if (js) await page.evaluate(install, { view, names, components });
    else await page.waitForLoadState('networkidle');
    const dialog = page.getByRole('dialog');
    const press = key => page.keyboard.press(key);
    const frames = [];
    async function open(name, box) {
      await press('Enter');
      await page.getByRole('dialog', { name }).waitFor();
      const { x, y, width, height } = await dialog.boundingBox();
      assert.ok(
        [x, y, width, height].every((v, i) => Math.abs(v - box[i]) < 2),
        name + ' ' + [x, y, width, height]
      );
    }
    async function capture() {
      // Read settled focus, after the keypad's highlight transition.
      await page.waitForTimeout(180);
      const pixels = await decodeStill(await page.screenshot(), view.width, view.height);
      frames.push(pixels);
      return pixels;
    }
    const button = dialog.locator('[role=button][data-active]');
    await open('Offline library', [219, 72, 842, 574]);
    assert.equal(await dialog.getByRole('button', { disabled: true }).count(), 1);
    assert.equal(await dialog.getByRole('progressbar').getAttribute('aria-valuenow'), '35');
    assert.equal(await dialog.locator('[data-part=textitem] .hs-std-ink > span').count(), 3);
    const bulletRows = await dialog.locator('[data-part=bullettextitem]').textContent();
    assert.equal(bulletRows, '1.Travel journals2.Field recordings');
    const ring = dialog.getByRole('progressbar');
    const rect = await ring.boundingBox();
    const region = [rect.x, rect.y, rect.width, rect.height].map(Math.round);
    assert.deepEqual(region.slice(2), [80, 80]);
    const ringInk = pixels => inkBounds(pixels, view.width, region, (r, g, b) => Math.min(r, g, b) > 185).count;
    const intro = await capture();
    const swatch = inkBounds(intro, view.width, [600, 72, 460, 200], (r, g, b) => r < 90 && g > 180 && b > 195);
    assert.ok(
      swatch.bounds?.every((v, i) => Math.abs(v - [846, 112, 1000, 207][i]) < 2),
      'side card ' + swatch.bounds
    );
    for (const [key, label] of [
      ['ArrowDown', 'Cancel'],
      ['ArrowDown', 'Cancel'],
      ['ArrowUp', 'Continue'],
      ['ArrowDown', 'Cancel'],
    ]) {
      await press(key);
      assert.equal(await button.textContent(), label);
    }
    await press('Enter');
    assert.equal(await ring.getAttribute('aria-valuenow'), '73');
    assert.ok(ringInk(await capture()) > ringInk(intro) + 100, 'Progress arc did not grow');
    await press('Enter');
    await open('Display settings', [294, 180, 692, 360]);
    await press('ArrowUp');
    await press('Enter');
    assert.equal(await dialog.getByRole('checkbox').getAttribute('aria-checked'), 'true');
    const accent = dialog.locator('[data-part=multistyletextitem] span').getByText('preferred', { exact: true });
    assert.equal(await accent.evaluate(el => getComputedStyle(el).color), 'rgb(36, 234, 185)');
    const choices = await capture();
    const custom = inkBounds(choices, view.width, [330, 314, 255, 40], (r, g, b) => r < 60 && g > 132 && b > 203);
    assert.ok(custom.count > 2700);
    await press('ArrowDown');
    await press('Enter');
    await open('Resume listening', [294, 135, 692, 449]);
    await press('ArrowDown');
    await press('Enter');
    await press('Enter');
    await capture();
    await press('Escape');
    await open('Search episodes', [124, 88, 1030, 542]);
    const buffer = dialog.getByRole('textbox');
    assert.equal(await buffer.getAttribute('aria-placeholder'), 'Search here');
    assert.equal(await buffer.evaluate(el => getComputedStyle(el, '::after').color), 'rgb(255, 255, 255)');
    await press('ArrowRight');
    await press('ArrowDown');
    await press('Enter');
    await capture();
    await press('Escape');
    await open('Offline test', [388, 100, 504, 518]);
    await press('ArrowRight');
    await press('ArrowDown');
    await capture();
    assert.equal(await page.locator('input[type=password]').count(), 0);
    await press('Escape');
    await open('Refreshing', [294, 248, 692, 222]);
    await press('Escape');
    assert.equal(await ring.count(), 1);
    const busy = () => ring.screenshot({ animations: 'allow' });
    const first = await busy();
    await page.waitForTimeout(300);
    const next = await busy();
    assert.ok(!first.equals(next), 'The busy ring did not move');
    await dialog.waitFor({ state: 'hidden' });
    await open('Browse by letter', [124, 73, 1030, 573]);
    assert.equal(await button.textContent(), 'Done');
    await press('ArrowUp');
    await press('ArrowRight');
    await press('ArrowDown');
    await press('Enter');
    await capture();
    await press('Escape');
    await open('Confirm renewal', [294, 182, 692, 354]);
    assert.equal(await button.textContent(), 'Accept');
    await press('ArrowDown');
    assert.equal(await button.textContent(), 'Wait');
    await press('Enter');
    await press('Escape');
    await open('No choices', [294, 256, 692, 206]);
    await press('*');
    await open('Scrollable terms', [294, 36, 692, 648]);
    await press('ArrowUp');
    const offset = () =>
      dialog
        .locator('[data-part=textitem]')
        .evaluate(el => Math.max(...[...el.querySelectorAll('div')].map(child => child.scrollTop)));
    assert.equal(await offset(), 0);
    await press('ArrowDown');
    assert.ok((await offset()) > 0);
    await press('ArrowUp');
    assert.equal(await offset(), 0);
    await press('Escape');
    if (js) assert.ok(![...scripts].some(path => path.includes('/web/preview/')));
    const focus = ['buttonfocused|0', 'buttonfocused|0'];
    const finish = ['close|true', 'wasclosed|invalid'];
    const check = (name, ...fields) => [...fields.map(value => name + '|' + value), 'restored|true|true'];
    assert.deepEqual(events, [
      ...check(
        'Standard',
        ...focus,
        'buttonfocused|2',
        'buttonfocused|0',
        'buttonfocused|2',
        'buttonselected|2',
        'buttonselected|2',
        ...finish
      ),
      'custom|width|573',
      ...focus.map(value => 'Choices|' + value),
      'toggle|true|false',
      ...check('Choices', 'buttonfocused|0', 'buttonselected|0', ...finish),
      ...check(
        'StandardMessageDialog',
        ...focus,
        'buttonfocused|1',
        'buttonselected|1',
        'buttonselected|1',
        'wasclosed|invalid'
      ),
      ...check('StandardKeyboardDialog', 'text|h', 'wasclosed|invalid'),
      ...check('StandardPinPadDialog', 'wasclosed|invalid'),
      ...check('StandardProgressDialog', ...finish),
      ...focus.map(value => 'Keys|' + value),
      'entry|text|h',
      ...check('Keys', 'wasclosed|invalid'),
      ...check('ExtendedButtons', ...focus, 'buttonfocused|1', 'buttonselected|1', 'wasclosed|invalid'),
      ...check('Options', 'wasclosed|invalid'),
      ...check('Scrolling', ...focus, 'wasclosed|invalid'),
    ]);
    return frames;
  });
}

await withBridgePair(channel(), async ({ browser, jsServer, channelServer }) => {
  const js = await exercise(browser, jsServer, true);
  const brs = await exercise(browser, channelServer, false);
  // JS Label and SimpleLabel have different default typefaces in HD.
  // Assert every dialog-owned pixel independently of the child glyphs.
  const childLabels = [
    [846, 223, 155, 42],
    [846, 223, 155, 42],
    [420, 384, 320, 50],
  ];
  for (const [index, frame] of js.entries()) {
    if (index >= childLabels.length) {
      assert.ok(frame.equals(brs[index]), 'JS/BRS frame ' + index);
      continue;
    }
    const [left, top, width, height] = childLabels[index];
    for (let y = 0; y < view.height; y++) {
      const start = y * view.width;
      const skip = y >= top && y < top + height;
      const end = start + (skip ? left : view.width);
      const row = (pixels, a, b) => pixels.subarray(3 * a, 3 * b);
      assert.ok(row(frame, start, end).equals(row(brs[index], start, end)), 'Dialog row ' + y);
      if (skip) {
        const right = end + width;
        const last = start + view.width;
        assert.ok(row(frame, right, last).equals(row(brs[index], right, last)), 'Card row ' + y);
      }
    }
    for (const pixels of [frame, brs[index]]) {
      const text = inkBounds(pixels, view.width, [left, top, width, height], (r, g, b) => Math.min(r, g, b) > 190);
      assert.ok(text.count > 120, 'Custom label must draw visible text');
    }
  }
  console.log('HD standard dialogs, disabled actions, progress, selection, synthetic input and focus return');
});
