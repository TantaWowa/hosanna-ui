// Run after the bridge setup in ownership.md. A paused clock exercises the
// same-tick restart observed on the Ultra without depending on machine load.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';

const channel = zipSync({
  manifest: strToU8('title=Deferred timer\nmajor_version=1\nminor_version=0\nbuild_version=1\nui_resolutions=hd\n'),
  'source/main.brs': strToU8(`sub Main()
    screen = createObject("roSGScreen")
    port = createObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Deferred")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Deferred.xml': strToU8(`<component name="Deferred" extends="Scene">
    <script type="text/brightscript"><![CDATA[
      sub init()
        t = m.top.findNode("timer")
        if t.control <> "none" or t.duration <> 0 or t.repeat then throw "timer fields"
        t.observeField("control", "changed")
        t.observeField("fire", "tick")
        t.control = "start"
        t.control = "stop"
        t.control = "start"
        t.control = "START"
        m.count = 0
        m.top.findNode("status").text = "ready"
      end sub
      sub changed(event)
        print "timer:" + event.getData()
      end sub
      sub tick(event)
        t = event.getRoSGNode()
        if event.getData() <> invalid or t.fire <> invalid then throw "fire payload"
        print "timer:fire/" + t.control
        m.count++
        m.top.findNode("status").text = "fired " + m.count.toStr()
        if m.count = 1
          t.control = "stop"
          t.control = "start"
          print "timer:return"
        end if
      end sub
      function onKeyEvent(key, press)
        if key <> "play" or not press then return false
        t = m.top.findNode("timer")
        t.repeat = true
        t.control = "start"
        return true
      end function
    ]]></script>
    <children><Timer id="timer" duration="0"/><Label id="status" width="300" height="54"/></children>
  </component>`),
});

async function build() {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  const scene = CreateObject('roSGNode', 'Scene');
  SetGlobalAA({ scene, __hs_design_width: 1280, __hs_design_height: 720 });
  const status = CreateObject('roSGNode', 'Label');
  document.body.append(status.div);
  status.id = 'status';
  const timer = CreateObject('roSGNode', 'Timer');
  timer.duration = 0;
  let count = 0;
  timer.observeField('control', event => console.log('timer:' + event.getData()));
  timer.observeField('fire', () => {
    console.log('timer:fire/' + timer.control);
    status.text = 'fired ' + ++count;
    if (count === 1) {
      timer.control = 'stop';
      timer.control = 'start';
      console.log('timer:return');
    }
  });
  for (const command of ['start', 'stop', 'start', 'START']) timer.control = command;
  status.text = 'ready';
  addEventListener('keydown', event => {
    if (event.key === ' ') {
      timer.repeat = true;
      timer.control = 'start';
    }
    if (event.key === 'Escape') scene.unmount();
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  for (const js of [true, false]) {
    await withBridgePage(browser, js ? jsServer : channelServer, js, { width: 1280, height: 720 }, async (page, url) => {
      const events = [];
      page.on('console', message => {
        if (message.text().startsWith('timer:')) events.push(message.text().slice(6));
      });
      await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
      await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
      await page.goto(url);
      if (js) await page.evaluate(build);
      const label = page.locator('#status');
      await label.waitFor();
      assert.equal(await label.innerText(), 'ready');
      const initial = ['start', 'stop', 'start', 'start'];
      assert.deepEqual(events, initial);
      await page.clock.runFor(64);
      assert.equal(await label.innerText(), 'fired 1');
      assert.deepEqual(events, [...initial, 'fire/start', 'stop', 'start', 'return', 'stop']);
      await page.keyboard.press('Space');
      await page.clock.runFor(32);
      assert.equal(await label.innerText(), 'fired 3');
      assert.deepEqual(events.slice(-3), ['start', 'fire/start', 'fire/start']);
      await page.keyboard.press('Escape');
      const count = events.length;
      await page.clock.runFor(100);
      assert.equal(events.length, count, 'No timer notification after close');
    });
  }
  console.log('JS and BRS deferred fire, callback restart, repeat and close in Edge', browser.version());
});
