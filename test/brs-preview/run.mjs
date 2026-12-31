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
async function check(file, contents, verify) {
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
    await page.goto('http://127.0.0.1:' + server.address().port + '/?id=Edge');
    await verify(page, logs);
    assert.deepEqual(errors, []);
    await page.close();
  } finally {
    server.closeAllConnections();
    server.close();
  }
}
try {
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
