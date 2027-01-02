// Run beside ownership.mjs. The preview never needs a stream, an account
// or a sample archive. Generate a silent, two-color H.264 control in temp.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { withBridgePage, withBridgePair } from './bridge.mjs';
import { decodeStill } from './gallery-pixels.mjs';

function clip() {
  const folder = mkdtempSync(join(tmpdir(), 'video-transport-'));
  try {
    const file = join(folder, 'clock.mp4');
    execFileSync('ffmpeg', [
      '-loglevel', 'error', '-nostdin', '-f', 'lavfi', '-i', 'color=c=red:s=160x90:r=24:d=8',
      '-vf', "drawbox=w=iw:h=ih:color=blue:t=fill:enable='gte(t,4)'",
      '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '24', '-movflags', '+faststart', file,
    ]);
    return readFileSync(file);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const view = { width: 1280, height: 720 };
const movie = clip();
const channel = zipSync({
  manifest: strToU8('title=Offline Video\nui_resolutions=hd\n'),
  'videos/clock.mp4': movie,
  'source/main.brs': strToU8(`sub Main()
    screen = CreateObject("roSGScreen")
    port = CreateObject("roMessagePort")
    screen.setMessagePort(port)
    scene = screen.createScene("Playback")
    screen.show()
    msg = wait(0, port)
  end sub`),
  'components/Playback.xml': strToU8(`<component name="Playback" extends="Scene">
    <children>
      <Video id="video" width="1280" height="720" mute="true"/>
      <ProgressBar id="bar" translation="[100,100]" width="360" height="12" percentage="25"/>
    </children>
    <script type="text/brightscript"><![CDATA[
      sub init()
        m.v = m.top.findNode("video")
        m.bar = m.top.findNode("bar")
        m.v.setFocus(true)
        m.v.observeField("state", "report")
        m.v.observeField("errorCode", "report")
        m.v.trickPlayBar.observeField("visible", "report")
        m.step = 0
        playFile("clock")
      end sub
      sub playFile(name)
        content = CreateObject("roSGNode", "ContentNode")
        content.url = "pkg:/videos/" + name + ".mp4"
        content.streamFormat = "mp4"
        m.v.content = content
        m.v.control = "play"
      end sub
      sub report(event)
        print "EVENT|" + lcase(event.getField()) + "|" + event.getData().toStr()
      end sub
      function onKeyEvent(key, press)
        if key <> "up" or not press then return false
        m.step++
        if m.step = 1
          m.bar.percentage = 75
          m.v.seek = 6
        else if m.step = 2
          playFile("missing")
        else if m.step = 3
          playFile("clock")
        else
          m.v.control = "stop"
        end if
        return true
      end function
    ]]></script>
  </component>`),
});

async function buildVideo(media) {
  const { addWebGlobals } = await import('/src/hosanna-bridge-targets/web/sg/sg-global-functions-web.ts');
  addWebGlobals();
  SetGlobalAA({ __hs_design_width: 1280, __hs_design_height: 720 });
  const file = URL.createObjectURL(new Blob([Uint8Array.from(media)], { type: 'video/mp4' }));
  window.__hosannaResolveWebFileSystemUri = path => path === 'pkg:/videos/clock.mp4' ? file : '';
  const video = CreateObject('roSGNode', 'Video');
  const bar = CreateObject('roSGNode', 'ProgressBar');
  document.body.append(video.div, bar.div);
  video.width = 1280;
  video.height = 720;
  video.mute = video.enableTrickPlay = video.enableUI = true;
  video.notificationInterval = 0.5;
  video.setFocus(true);
  bar.translation = [100, 100];
  bar.width = 360;
  bar.height = 12;
  bar.percentage = 25;
  const report = event => console.log('EVENT|' + event.getField().toLowerCase() + '|' + event.getData());
  video.observeField('state', report);
  video.observeField('errorCode', report);
  video.trickPlayBar.observeField('visible', report);
  function playFile(name) {
    const content = CreateObject('roSGNode', 'ContentNode');
    content.url = 'pkg:/videos/' + name + '.mp4';
    content.streamFormat = 'mp4';
    video.content = content;
    video.control = 'play';
  }
  const keys = { Enter: 'OK', ArrowRight: 'right', ' ': 'play' };
  let step = 0;
  addEventListener('keydown', event => {
    if (event.key !== 'ArrowUp') return video.handleKey(keys[event.key]);
    if (++step === 1) {
      bar.percentage = 75;
      video.seek = 6;
    } else if (step === 2) playFile('missing');
    else if (step === 3) playFile('clock');
    else {
      video.control = 'stop';
      URL.revokeObjectURL(file);
    }
  });
  playFile('clock');
}

function exercise(browser, server, js) {
  return withBridgePage(browser, server, js, view, async (page, origin, scripts) => {
    const events = [];
    page.on('console', message => {
      if (message.text().startsWith('EVENT|')) events.push(message.text().slice(6));
    });
    const waitFor = async (field, action) => {
      const next = page.waitForEvent('console', message => message.text() === 'EVENT|' + field);
      await action();
      await next;
    };
    const key = (field, name = 'ArrowUp') => waitFor(field, () => page.keyboard.press(name));
    const player = page.locator('.hs-video-plane');
    const pixel = async (x, y) => {
      const image = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
      return [...await decodeStill(image, 1, 1)];
    };
    await waitFor('state|playing', async () => {
      await page.goto(origin);
      if (js) await page.evaluate(buildVideo, [...movie]);
    });
    await player.waitFor();
    assert.equal(await player.evaluate(v => v.duration), 8);
    assert.ok((await pixel(540, 320))[0] > 220, 'Missing red video frame');
    assert.ok(Math.min(...await pixel(150, 105)) > 220, 'Missing quarter fill');
    assert.ok(Math.min(...await pixel(240, 105)) < 180, 'Quarter fill too wide');

    await key('state|paused', 'Space');
    const paused = await player.evaluate(v => v.currentTime);
    await page.keyboard.press('ArrowRight');
    assert.equal(await player.evaluate(v => v.currentTime), paused);
    await key('state|playing', 'Enter');
    assert.ok(await player.evaluate(v => v.currentTime) > paused + 0.4, 'Select did not advance playback');
    await page.locator('.hs-video-paused').waitFor({ state: 'hidden' });

    await key('state|playing');
    assert.ok((await pixel(540, 320))[2] > 220, 'Missing blue video frame after seek');
    assert.ok(Math.min(...await pixel(240, 105)) > 220, 'Missing three-quarter fill');
    await page.waitForEvent('console', message => message.text() === 'EVENT|state|finished');
    await key('state|finished');
    assert.equal(await player.count(), 0);
    await key('state|playing');
    assert.ok((await pixel(540, 320))[0] > 220, 'Retry did not repaint');
    await key('state|stopped');
    assert.equal(await player.count(), 0);
    assert.deepEqual(events, [
      'state|buffering', 'state|playing', 'visible|true', 'state|paused', 'state|buffering', 'state|playing',
      'visible|false', 'state|buffering', 'state|playing', 'state|finished', 'state|buffering',
      'errorcode|-3', 'state|error', 'state|finished', 'state|buffering', 'errorcode|0', 'state|playing', 'state|stopped',
    ]);
    if (js) assert.ok(![...scripts].some(path => /\/web\/preview\/|brighterscript/i.test(path)));
  });
}

await withBridgePair(channel, async ({ browser, jsServer, channelServer }) => {
  await exercise(browser, jsServer, true);
  await exercise(browser, channelServer, false);
  console.log('Matched local frames, focus, progress and 18 transport notifications in both hosts on Edge', browser.version());
});
