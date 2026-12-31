// Run after building packages/tools. The stock app and all test output stay outside the SDK.
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { zipSync, strToU8 } from 'fflate';
import { chromium } from 'playwright';
import { servePreview } from '../../packages/tools/dist/preview/server.js';

const source = `sub Main()
  m.privateValue = 99
  port = CreateObject("roMessagePort")
  screen = CreateObject("roSGScreen")
  screen.setMessagePort(port)
  screen.getGlobalNode().addFields({total: 0})
  scene = screen.createScene("ScopeScene")
  screen.show()
  msg = wait(0,port)
  if msg.isScreenClosed() then print "closed"
end sub`;
const app = {
  'source/main.brs': source,
  'components/ScopeScene.xml': `<component name="ScopeScene" extends="Scene">
 <script type="text/brightscript" uri="pkg:/components/shared.brs" />
 <script type="text/brightscript"><![CDATA[
 sub init()
   m.top.backgroundColor = "0x14263BFF"
   m.top.setFocus(true)
   update()
 end sub
 sub update()
   m.top.findNode("status").text = caption("Shared",m.global.total)
 end sub
 function onKeyEvent(key,press)
   if not press or key <> "OK" then return false
   m.top.findNode("left").callFunc("increment")
   update()
   return true
 end function
 ]]></script>
 <children>
   <Label text="Hello World" font="font:LargeBoldSystemFont" translation="[100,100]" />
   <Counter id="left" translation="[100,220]" name="First" />
   <Counter id="right" translation="[450,220]" name="Second" />
   <Label id="status" translation="[800,220]" />
 </children></component>`,
  'components/shared.brs': `function caption(name,value)
  return name + " " + value.toStr()
 end function`,
  'components/Counter.xml': `<component name="Counter" extends="Group">
 <interface><field id="name" type="string" onChange="update"/><function name="increment"/></interface>
 <script type="text/brightscript" uri="shared.brs" />
 <script type="text/brightscript" uri="Counter.brs" />
 <children><Label id="value" /></children></component>`,
  'components/Counter.brs': `sub init()
   if m.privateValue <> invalid then throw "main leaked"
   m.privateValue = 0
 end sub
 sub increment()
   m.privateValue++
   m.global.total++
   update()
 end sub
 sub update()
   state = GetGlobalAA()
   m.top.findNode("value").text = caption(m.top.name,state.privateValue)
 end sub`,
};

const dir = mkdtempSync(join(tmpdir(), 'hosanna-brs-'));
const secure = () =>
  process.platform === 'darwin' &&
  execFileSync('ioreg', ['-n', 'Root', '-d', '1'], { encoding: 'utf8' }).includes(
    'kCGSSessionSecureInputPID'
  );
const before = secure();
const browser = await chromium.launch({
  channel: 'msedge',
  env: { ...process.env, HOME: userInfo().homedir },
});
async function check(file, contents, verify, controlClock = false) {
  const path = join(dir, file);
  writeFileSync(path, contents);
  const server = await servePreview(path, 0);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.setDefaultTimeout(5000);
    const errors = [],
      logs = [];
    page.on('console', m => (m.type() === 'error' ? errors : logs).push(m.text()));
    page.on('pageerror', e => errors.push(e.message));
    page.on('worker', () => errors.push('Unexpected worker'));
    if (controlClock) {
      await page.clock.install({ time: new Date(2026, 0, 1) });
      await page.clock.pauseAt(new Date(2026, 0, 1, 0, 0, 10));
    }
    await page.goto('http://127.0.0.1:' + server.address().port + '/?id=Edge');
    await verify(page, logs);
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
function sceneCheck(name, children, script, verify, { initialFocus = '', controlClock = false } = {}) {
  return check(
    name + '.zip',
    zipSync({
      'source/main.brs': strToU8(source),
      'components/ScopeScene.xml':
        strToU8(`<component name="ScopeScene" extends="Scene" initialFocus="${initialFocus}">
      <script type="text/brightscript"><![CDATA[${script}]]></script>
      <children>${children}</children>
    </component>`),
    }),
    verify,
    controlClock
  );
}

try {
  for (const kind of ['Keyboard', 'MiniKeyboard', 'PinPad']) {
    const pin = kind === 'PinPad';
    await sceneCheck(
      kind,
      `<${kind} id="entry" ${pin ? 'pinLength="2"' : ''} />`,
      `sub init()
         entry = m.top.findNode("entry")
         entry.observeField("${pin ? 'pin' : 'text'}","changed")
         m.top.setFocus(true)
       end sub
       sub changed(e)
         print "value-" + e.getData()
       end sub`,
      async (page, logs) => {
        const focused = page.locator('.hsk-focused');
        await focused.waitFor();
        assert.equal(await focused.evaluate(el => getComputedStyle(el).display), 'flex');
        const height = await page.getByRole('textbox').evaluate(el => el.clientHeight);
        for (const key of ['Enter', 'ArrowRight', 'Enter', '*', 'Enter']) await page.keyboard.press(key);
        const text = await page.getByRole('textbox').textContent();
        assert.equal(text, pin ? '••' : 'abB');
        assert.equal(await page.getByRole('textbox').evaluate(el => el.clientHeight), height);
        assert.deepEqual(logs.filter(v => v.startsWith('value-')),
          pin ? ['value-1', 'value-12'] : ['value-a', 'value-ab', 'value-abB']);
      },
      { initialFocus: 'entry' }
    );
  }
  await sceneCheck(
    'Dialog',
    '<Keyboard id="keys" />',
    `sub init()
       m.top.setFocus(true)
     end sub
     function onKeyEvent(key, press)
       if press and key = "play"
         m.dialog = CreateObject("roSGNode", "KeyboardDialog")
         m.dialog.title = "Name"
         m.dialog.observeField("text", "edited")
         m.dialog.observeField("wasClosed", "closed")
         m.top.dialog = m.dialog
         return true
       end if
       return false
     end function
     sub edited(e)
       print "dialog-" + e.getData()
     end sub
     sub closed()
       if m.top.findNode("keys").hasFocus() then print "returned"
     end sub`,
    async (page, logs) => {
      await page.locator('.hsk-focused').waitFor();
      const dialog = page.getByRole('dialog');
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press('Space');
        await dialog.waitFor();
        await page.keyboard.press('Enter');
        assert.equal(await dialog.getByRole('textbox').textContent(), 'a');
        await page.keyboard.press('Escape');
        assert.equal(await dialog.count(), 0);
      }
      await page.keyboard.press('Enter');
      assert.equal(await page.getByRole('textbox').textContent(), 'a');
      assert.deepEqual(logs.filter(s => s === 'returned' || s.startsWith('dialog-')),
        ['dialog-a', 'returned', 'dialog-a', 'returned']);
    },
    { initialFocus: 'keys' }
  );
  await sceneCheck(
    'Options',
    '',
    `sub init()
       m.top.setFocus(true)
     end sub
     function onKeyEvent(key, press)
       if not press then return false
       if key <> "OK" then return false
       popup = CreateObject("roSGNode", "Dialog")
       popup.title = "Notice"
       popup.optionsDialog = true
       popup.message = "Dismiss me"
       popup.observeField("wasClosed", "dismissed")
       m.top.dialog = popup
       return true
     end function
     sub dismissed()
       print "dismissed"
     end sub`,
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      for (const dismissal of ['*', 'Escape']) {
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: 'Notice' });
        assert.equal(await dialog.count(), 1);
        await page.keyboard.press('Enter');
        assert.equal(await dialog.count(), 1);
        await page.keyboard.press(dismissal);
        assert.equal(await dialog.count(), 0);
      }
      assert.deepEqual(logs.filter(s => s === 'dismissed'), ['dismissed', 'dismissed']);
    }
  );
  await sceneCheck(
    'Progress',
    '<TextEditBox width="420" hintText="Find a show" />',
    `sub init()
       m.top.dialog = CreateObject("roSGNode", "ProgressDialog")
       m.timer = CreateObject("roSGNode", "Timer")
       m.timer.duration = 3
       m.timer.observeField("fire", "dismiss")
       m.timer.control = "start"
     end sub
     sub dismiss()
       m.top.dialog.close = true
     end sub`,
    async page => {
      const progress = page.getByRole('dialog');
      await progress.waitFor();
      await page.clock.runFor(2900);
      assert.equal(await progress.count(), 1);
      await page.clock.runFor(150);
      assert.equal(await progress.count(), 0);
      assert.ok(await page.getByPlaceholder('Find a show').isVisible());
    },
    { controlClock: true }
  );
  for (const type of ['Button', 'ButtonGroup', 'LabelList', 'CheckList', 'RadioButtonList']) {
    const button = type === 'Button';
    const group = type === 'ButtonGroup';
    const selection = button ? 'selected' : group ? 'buttonSelected' : 'itemSelected';
    const content =
      button || group
        ? ''
        : '<ContentNode role="content"><ContentNode title="One"/><ContentNode title="Two"/></ContentNode>';
    await sceneCheck(
      type,
      `
      <${type} id="choices" ${button ? 'text="One"' : ''}>${content}</${type}>`,
      `
      sub init()
        options = m.top.findNode("choices")
        ${group ? 'options.buttons = ["One","Two"]' : ''}
        options.observeField("${selection}","selectedItem")
        m.top.setFocus(true)
      end sub
      sub selectedItem(event)
        if event.getNode() <> "choices" then throw "bad sender"
        if event.getData() <> ${button ? 'true' : '1'} then throw "bad selection"
        print "selected item"
      end sub`,
      async (page, logs) => {
        const current = page.locator('[data-focused=true]');
        await current.waitFor();
        await page.keyboard.press('ArrowUp');
        assert.match(await current.innerText(), /One/);
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        assert.match(await current.innerText(), button ? /One/ : /Two/);
        for (const checked of [true, false]) {
          await page.keyboard.press('Enter');
          if (type === 'CheckList' || type === 'RadioButtonList') {
            assert.equal(
              await current.getAttribute('aria-checked'),
              String(type === 'RadioButtonList' || checked)
            );
          }
        }
        assert.equal(logs.filter(s => s === 'selected item').length, 2);
      },
      { initialFocus: 'choices' }
    );
  }
  await sceneCheck(
    'events',
    `
    <Label id="counter"/>
    <Timer id="timer" duration="0.1" repeat="true"/>
    <Rectangle id="shape" width="40" height="40"/>
    <ParallelAnimation id="motion">
      <Animation duration="0.2">
        <Vector2DFieldInterpolator key="[0,1]" keyValue="[[0,0],[60,30]]" fieldToInterp="shape.translation"/>
      </Animation>
      <SequentialAnimation>
        <Animation duration="0.1">
          <ColorFieldInterpolator key="[0,1]" keyValue="[0x000000ff,0xff0000ff]" fieldToInterp="shape.color"/>
        </Animation>
        <Animation duration="0.1">
          <ColorFieldInterpolator key="[0,1]" keyValue="[0xff0000ff,0x00ff00ff]" fieldToInterp="shape.color"/>
        </Animation>
      </SequentialAnimation>
    </ParallelAnimation>`,
    `
    sub init()
      m.count = 0
      timer = m.top.findNode("timer")
      timer.observeField("fire", "tick")
      timer.control = "start"
      m.top.findNode("motion").control = "start"
    end sub
    sub tick(event)
      if event.getField() <> "fire" then throw "wrong field"
      m.count++
      m.top.findNode("counter").text = m.count.toStr()
      print "tick"
    end sub`,
    async (page, logs) => {
      await page.locator('#shape').waitFor();
      const color = () => page.locator('#shape').evaluate(el => getComputedStyle(el).backgroundColor);
      await page.clock.runFor(96);
      // Translation runs alongside both color tracks.
      assert.match(await color(), /^rgb\(2\d\d, 0, 0\)$/);
      const midway = await page.locator('#shape').boundingBox();
      assert.ok(midway.x > 24 && midway.x < 32);
      await page.clock.runFor(64);
      assert.match(await color(), /^rgb\(1\d\d, 1\d\d, 0\)$/);
      await page.clock.runFor(176);
      assert.equal(await page.locator('#counter').innerText(), '3');
      assert.deepEqual(await page.locator('#shape').boundingBox(), { x: 60, y: 30, width: 40, height: 40 });
      assert.equal(await color(), 'rgb(0, 255, 0)');
      await page.keyboard.press('Escape');
      await page.locator('#counter').waitFor({ state: 'detached' });
      const ticks = () => logs.filter(s => s === 'tick').length;
      const last = ticks();
      await page.clock.runFor(250);
      assert.ok(last >= 3);
      assert.equal(ticks(), last);
    },
    { controlClock: true }
  );
  await sceneCheck(
    'layout',
    `
  <LayoutGroup id="flow" layoutDirection="horiz" itemSpacings="[12]" vertAlignment="center">
    <Group><Rectangle width="100" height="60"><Rectangle translation="[80,20]" width="50" height="20"/></Rectangle></Group>
    <Rectangle id="square" width="20" height="20" />
  </LayoutGroup>
  <Rectangle id="turned" width="100" height="60" translation="[100,100]" scaleRotateCenter="[50,30]" rotation="1.5707963268"/>
  <ContentNode id="items"><ContentNode title="one"/><ContentNode title="two"/></ContentNode>
  <Label id="value"/>`,
    `
  sub init()
    flow = m.top.findNode("flow")
    items = m.top.findNode("items")
    if flow.boundingRect().width <> 162 then throw "missing nested overflow"
    if m.top.findNode("turned").localBoundingRect().width <> 100 then throw "wrong local width"
    m.top.findNode("value").text = items.getChild(items.getChildCount()-1).title
  end sub`,
    async page => {
      await page.getByText('two', { exact: true }).waitFor();
      assert.deepEqual(await page.locator('#turned').boundingBox(), {
        x: 120,
        y: 80,
        width: 60,
        height: 100,
      });
      assert.deepEqual(await page.locator('#square').boundingBox(), { x: 142, y: 20, width: 20, height: 20 });
    }
  );
  await check(
    'app.zip',
    zipSync(Object.fromEntries(Object.entries(app).map(([key, value]) => [key, strToU8(value)]))),
    async (page, logs) => {
      const state = async n => {
        for (const label of ['Hello World', 'First ' + n, 'Second 0', 'Shared ' + n])
          await page.getByText(label, { exact: true }).waitFor();
      };
      await state(0);
      await page.keyboard.press('Enter');
      await state(1);
      await page.reload();
      await state(0);
      await page.keyboard.press('Escape');
      await page.getByText('Hello World').waitFor({ state: 'hidden' });
      await page.waitForTimeout(100);
      assert.ok(logs.includes('closed'));
    }
  );
  await check(
    'array.brs',
    `sub Main()
  original = [{ value: 1 }, { value: 2 }]
  duplicate = original.slice()
  duplicate.pop()
  duplicate[0].value = 9
  if original.count() = 2 and duplicate.count() = 1 and original[0].value = 9
    print "shallow copy"
  end if
end sub`,
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.ok(logs.includes('shallow copy'), await page.locator('output').textContent());
    }
  );
  await check('module.js', 'export function main(args,canvas){canvas.title=args.id}', async page => {
    assert.equal(await page.locator('canvas').getAttribute('title'), 'Edge');
  });
  await check(
    'bytes.brs',
    `sub Main()
  bytes = CreateObject("roByteArray")
  bytes[0] = 33
  bytes[6] = 68
  bytes[8] = 257
  bytes[9] = -1
  ordinary = []
  ordinary[6] = 68
  if bytes[2] = 0 and bytes[10] = invalid and ordinary[2] = invalid
    print UCase(bytes.toHexString())
  end if
end sub`,
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.ok(logs.includes('210000000000440001FF'), JSON.stringify(logs));
    }
  );
  await check(
    'points.brs',
    `sub Main()
  screen = CreateObject("roScreen", true, 1280, 720)
  screen.Clear(&h000000ff)
  bitmap = CreateObject("roBitmap", {width: 32, height: 32})
  bitmap.Clear(&h000000ff)
  bitmap.DrawPoint(5, 5, 4, &hff0000ff)
  region = CreateObject("roRegion", bitmap, 10, 10, 4, 4)
  region.DrawPoint(0, 0, 3, &h00ff00ff)
  screen.DrawObject(0, 0, bitmap)
  screen.DrawPoint(20, 20, 1, &h0000ffff)
  screen.DrawPoint(24, 24, 2.5, &hff0000ff)
  screen.SwapBuffers()
end sub`,
    async page => {
      await page.waitForLoadState('networkidle');
      const pixels = await page.evaluate(() => {
        const ctx = document.querySelector('canvas').getContext('2d');
        const at = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data);
        return [
          at(2, 5), at(3, 3), at(6, 6), at(7, 5),
          at(9, 10), at(11, 11), at(20, 20), at(20, 21),
          at(23, 23), at(24, 25), at(25, 24),
        ];
      });
      const black = [0, 0, 0, 255];
      const red = [255, 0, 0, 255];
      assert.deepEqual(pixels, [
        black, red, red, black,
        black, [0, 255, 0, 255], [0, 0, 255, 255], black,
        red, red, black,
      ]);
    }
  );
  await check(
    'drawing.brs',
    `sub Main(args)
  screen = CreateObject("roScreen",true,1280,720)
  port = CreateObject("roMessagePort")
  screen.setMessagePort(port)
  screen.clear(&h000000ff)
  screen.drawRect(0,0,20,20,&hff0000ff)
  screen.swapBuffers()
  screen.clear(&h0000ffff)
  event = wait(0,port)
  if event.getInt() = 6 then screen.clear(&h00ff00ff)
  screen.swapBuffers()
 end sub`,
    async page => {
      const pixel = channel =>
        page.waitForFunction(
          c => document.querySelector('canvas').getContext('2d').getImageData(5, 5, 1, 1).data[c] === 255,
          channel
        );
      await pixel(0);
      await page.waitForTimeout(120);
      assert.equal(
        await page.evaluate(
          () => document.querySelector('canvas').getContext('2d').getImageData(5, 5, 1, 1).data[0]
        ),
        255
      );
      await page.keyboard.press('Enter');
      await pixel(1);
    }
  );
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
  if (!before) assert.equal(secure(), false);
}
