// Run after preparing rigs/ and packages/tools. Same muted, synthetic PCM
// signal through a local JS asset and through an unchanged channel ZIP.
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';

function signal() {
  const rate = 16000;
  const bytes = Buffer.alloc(44 + 2 * rate);
  bytes.write('RIFF');
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(bytes.length - 44, 40);
  let seed = 17770;
  for (let offset = 44; offset < bytes.length; offset += 2) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    bytes.writeInt16LE((seed >>> 28) - 8, offset);
  }
  return bytes;
}

const pcm = signal();
const channel = zipSync({
  manifest: strToU8('title=Offline audio\nui_resolutions=hd\n'),
  'signal.wav': pcm,
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Playback")
    screen.show()
    msg = wait(0, port)
    if msg.isScreenClosed() then print "RELEASED"
  end sub`),
  'components/Playback.xml': strToU8(`<component name="Playback" extends="Scene">
    <children><Audio id="track" mute="true" notificationInterval="1" /></children>
    <script type="text/brightscript"><![CDATA[
      sub init()
        m.top.setFocus(true)
        m.track = m.top.findNode("track")
        m.hit = CreateObject("roSGNode","SoundEffect")
        m.hit.id = "hit"
        m.hit.volume = 0
        if not m.track.mute or m.hit.volume <> 0 then throw "unmuted"
        if m.track.count() <> 27 or m.hit.count() <> 9 then throw "fields"
        if m.hit.focusable or m.track.focusable then throw "focus"
        if m.track.state <> "none" or m.hit.loadStatus <> "none" then throw "state"
        if m.track.getFieldTypes().duration <> "time" then throw "duration field"
        for each node in [m.track, m.hit]
          node.observeField("state","report")
          node.observeField("control","report")
        end for
        m.hit.observeField("loadStatus","report")
        m.track.observeField("errorCode","report")
        print "READY"
      end sub
      sub report(event)
        print "AUDIO|" + event.getNode() + "." + event.getField() + ":" + event.getData().toStr()
      end sub
      function onKeyEvent(key, press)
        if not press then return false
        if key = "OK" or key = "right"
          item = CreateObject("roSGNode","ContentNode")
          item.url = "pkg:/signal.wav"
          if key = "right" then item.url = "https://offline.invalid/absent.wav"
          m.track.content = item
          if not item.isSameNode(m.track.content) then throw "identity"
          m.hit.uri = item.url
          m.track.control = "play"
          m.hit.control = "play"
        else if key = "down"
          m.track.control = "pause"
          m.hit.control = "play"
          m.hit.control = "play"
        else if key = "up"
          m.track.control = "resume"
          m.hit.control = "stop"
        else if key = "left"
          m.track.control = "stop"
          m.hit.uri = ""
        else
          return false
        end if
        return true
      end function
    ]]></script>
  </component>`),
}, { mtime: new Date(2000, 0, 1) });

async function build() {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720 });
  const scene = CreateObject('roSGNode', 'Scene');
  GetGlobalAA().scene = scene;
  const track = CreateObject('roSGNode', 'Audio');
  const hit = CreateObject('roSGNode', 'SoundEffect');
  track.id = 'track';
  track.mute = true;
  track.notificationInterval = 1;
  hit.id = 'hit';
  hit.volume = 0;
  const report = event => console.log('AUDIO|' + event.getNode() + '.' + event.getField() + ':' + event.getData());
  for (const node of [track, hit]) {
    node.observeField('state', report);
    node.observeField('control', report);
  }
  hit.observeField('loadStatus', report);
  track.observeField('errorCode', report);
  addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      const item = CreateObject('roSGNode', 'ContentNode');
      item.url = 'pkg:/signal.wav';
      track.content = item;
      hit.uri = item.url;
      track.control = 'play';
      hit.control = 'play';
    } else if (event.key === 'ArrowDown') {
      track.control = 'pause';
      hit.control = 'play';
      hit.control = 'play';
    } else if (event.key === 'ArrowUp') {
      track.control = 'resume';
      hit.control = 'stop';
    } else if (event.key === 'ArrowLeft') {
      track.control = 'stop';
      hit.uri = '';
    } else if (event.key === 'Escape') {
      scene.unmount();
      console.log('RELEASED');
    }
  });
  console.log('READY');
}

async function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, { width: 1280, height: 720 }, async (page, origin, scripts) => {
    const events = [];
    page.on('console', message => {
      if (message.text().startsWith('AUDIO|')) events.push(message.text().slice(6));
    });
    await page.addInitScript(() => {
      const start = HTMLAudioElement.prototype.play;
      window.played = [];
      HTMLAudioElement.prototype.play = function () {
        if (!this.muted) throw new Error('Refused unmuted playback');
        window.played.push(this);
        return start.call(this);
      };
    });
    if (js) await page.route(origin + '/signal.wav', route => route.fulfill({ body: pcm, contentType: 'audio/wav' }));
    const until = text => page.waitForEvent('console', message => message.text() === text);
    const ready = until('READY');
    await page.goto(origin);
    if (js) await page.evaluate(build);
    await ready;
    async function press(key, text) {
      const done = until(text);
      await page.keyboard.press(key);
      await done;
    }
    await press('Enter', 'AUDIO|track.state:playing');
    await press('ArrowDown', 'AUDIO|track.state:paused');
    await press('ArrowUp', 'AUDIO|track.state:playing');
    await press('ArrowLeft', 'AUDIO|hit.state:none');
    await press('Enter', 'AUDIO|track.state:finished');
    const start = ['hit.loadStatus:ready', 'track.control:play', 'hit.state:playing', 'hit.control:play', 'track.state:buffering'];
    assert.deepEqual(events.splice(0), [
      ...start, 'track.state:playing',
      'track.control:pause', 'hit.state:playing', 'hit.control:play', 'hit.state:playing', 'hit.control:play', 'track.state:paused',
      'track.control:resume', 'hit.control:stop', 'track.state:playing',
      'track.state:stopped', 'track.control:stop', 'hit.loadStatus:none', 'hit.state:none',
      ...start, 'track.state:playing', 'track.state:finished',
    ]);
    if (!js) {
      await press('ArrowRight', 'AUDIO|track.state:finished');
      assert.deepEqual(events.splice(0), [
        'hit.loadStatus:failed', 'track.control:play', 'hit.state:notready', 'hit.control:play',
        'track.state:buffering', 'track.errorCode:-3', 'track.state:error', 'track.state:finished',
      ]);
    }
    await press('Enter', 'AUDIO|track.state:playing');
    assert.deepEqual(events.splice(0), js
      ? [...start.slice(1), 'track.state:playing']
      : [...start, 'track.errorCode:0', 'track.state:playing']);
    await press('Escape', 'RELEASED');
    const settled = await page.evaluate(() => window.played.every(item => item.paused && !item.hasAttribute('src')));
    assert.ok(settled, 'Closing left a media resource attached');
    assert.deepEqual(events, []);
    if (js) assert.ok(![...scripts].some(path => /\/web\/preview\/|brighterscript/i.test(path)));
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  await exercise(browser, jsServer, true);
  await exercise(browser, channelServer, false);
  console.log('Matched muted local playback, restart and release in both hosts in Edge', browser.version());
});
