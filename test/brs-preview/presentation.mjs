import { strict as assert } from 'node:assert';
import { strToU8 } from 'fflate';
import sharp from 'sharp';
import { checkTypography } from './typography.mjs';

export async function checkPresentation(sceneCheck) {
  // Ultra 4850X, OS 16.0.4. The display stays at 1080p across both
  // projects. Only the scene and GetDisplayMode follow the manifest.
  for (const design of ['hd', 'fhd']) {
    const hd = design === 'hd';
    await sceneCheck(
      'device-profile-' + design,
      '<Label id="display" />',
      `sub init()
        device = CreateObject("roDeviceInfo")
        ui = device.GetUIResolution()
        if ui.name <> "FHD" or ui.width <> 1920 or ui.height <> 1080 then throw "display"
        if type(ui.width) <> "roInt" or type(ui.name) <> "roString" then throw "display types"
        if m.top.currentDesignResolution.resolution <> "${design.toUpperCase()}" then throw "scene"
        if device.GetDisplayMode() <> "${hd ? '720p' : '1080p'}" or device.GetVideoMode() <> "1080p" then throw "mode"
        if device.GetDisplayAspectRatio() <> "16x9" then throw "aspect"
        if device.GetModelType() <> "STB" then throw "model"
        list = device.GetSupportedGraphicsResolutions()
        if type(list) <> "roArray" or list.count() <> 3 then throw "graphics"
        expected = [["SD", 720, 480], ["HD", 1280, 720], ["FHD", 1920, 1080]]
        for i = 0 to 2
          item = list[i]
          if item.name <> expected[i][0] or item.width <> expected[i][1] or item.height <> expected[i][2] then throw "order"
          if item.ui <> (i = 2) or item.preferred <> (i = 2) then throw "current"
          if type(item.ui) <> "roBoolean" or type(item.width) <> "roInt" then throw "types"
        end for
        ui.name = "edited"
        list[0].height = 0
        if device.GetUIResolution().name <> "FHD" or device.GetSupportedGraphicsResolutions()[0].height <> 480 then throw "shared data"
        hdmi = CreateObject("roHdmiStatus")
        if type(hdmi) <> "roHdmiStatus" or type(hdmi.IsHdcpActive("2.2")) <> "Boolean" then throw "HDMI"
        if not hdmi.IsConnected() or hdmi.IsHdcpActive("2.2") then throw "HDCP"
        if type(FindMemberFunction(hdmi, "IsConnected")) <> "ifHdmiStatus" then throw "HDMI interface"
        if type(FindMemberFunction(device, "GetVideoMode")) <> "ifDeviceInfo" then throw "device interface"
        for each fmt in [{Codec:"hevc", Profile:"main", Level:"5.1"}, {Codec:"vp9", Profile:"profile 0"}]
          video = device.CanDecodeVideo(fmt)
          if type(video) <> "roAssociativeArray" or type(video.result) <> "roBoolean" or not video.result then throw "codec"
        end for
        if device.CanDecodeVideo({ Codec: "unknown" }).result then throw "unknown codec"
        flags = device.GetDrmInfoEx()
        if type(flags) <> "roAssociativeArray" or type(flags.playready) <> "Invalid" then throw "flags"
        if type(flags.widevine) <> "roAssociativeArray" then throw "descriptor"
        m.top.findNode("display").text = m.top.currentDesignResolution.resolution + " on " + device.GetUIResolution().name
      end sub`,
      async page => {
        assert.equal(await page.locator('#display').textContent(), design.toUpperCase() + ' on FHD');
        const size = await page.locator('body > div').first().evaluate(el => [el.offsetWidth, el.offsetHeight]);
        assert.deepEqual(size, hd ? [1280, 720] : [1920, 1080]);
      },
      { files: { manifest: strToU8('title=Display test\nui_resolutions=' + design + '\n') } }
    );
  }
  await checkTypography(sceneCheck);
  await sceneCheck(
    'fhd-stage',
    '<Label id="fhd" text="Full HD" translation="[300,150]" font="font:MediumSystemFont" />',
    `sub init()
      res = CreateObject("roDeviceInfo").GetUIResolution()
      if res.name <> "FHD" or res.width <> 1920 or res.height <> 1080 then throw "Expected FHD"
      if m.top.currentDesignResolution.resolution <> "FHD" then throw "Expected a Full HD scene"
      if m.top.width <> 1920 or m.top.height <> 1080 then throw "Inconsistent scene dimensions"
    end sub`,
    async page => {
      const label = page.locator('#fhd');
      await label.waitFor();
      const bounds = await label.boundingBox();
      assert.ok(Math.abs(bounds.x - 200) < 1 && Math.abs(bounds.y - 100) < 1);
      assert.equal(await label.evaluate(e => getComputedStyle(e).fontSize), '36px');
    },
    { files: { manifest: strToU8('title=Display test\nui_resolutions=hd, fhd\r\n') } }
  );
  await sceneCheck(
    'hd-manifest-key',
    '<Rectangle id="tile" translation="[384,216]" width="512" height="288" />',
    `sub init()
      if m.top.currentDesignResolution.resolution <> "HD" then throw "Expected HD"
    end sub`,
    async page => {
      const box = await page.locator('#tile').boundingBox();
      assert.deepEqual(box, { x: 384, y: 216, width: 512, height: 288 });
    },
    { files: { manifest: strToU8('title=Display test\r\nui_resolutions = hd, fhd\r\n') } }
  );
  await sceneCheck(
    'text-runs',
    `<MultiStyleLabel id="styled" width="900" wrap="true" />
    <MultiStyleLabel id="clipped" width="50" text="A long string of text" />
    <ScrollingLabel id="ticker" text="Scroll the long label past its clipped edge" maxWidth="130" scrollSpeed="100" />
    <ScrollingLabel id="fits" text="Hi" maxWidth="300" />
    <ScrollableText id="body" width="340" height="125" translation="[50,200]" font="font:SmallBoldSystemFont"
      text="A&amp;B&#xA;&#8195;Line 2&#xA;${Array.from({ length: 24 }, (_, i) => 'Line ' + (i + 3)).join('&#10;')}"/>`,
    `sub init()
      res = m.top.currentDesignResolution
      if res.resolution <> "HD" or res.width <> 1280 or res.height <> 720 then throw "Expected HD"
      if CreateObject("roDeviceInfo").GetUIResolution().name <> "FHD" then throw "Expected FHD display"
      if m.top.findNode("body").lineSpacing <> 8 then throw "Expected HD line spacing"
      label = m.top.findNode("styled")
      label.drawingStyles = {Large: {fontSize: 38, color: "#ff0000ff"}, default: {fontSize: 16, color: "#00ff00ff"}}
      label.text = "<Large>Big</Large> next " + chr(128250)
      if label.isTextEllipsized then throw "unconstrained text"
      if not m.top.findNode("clipped").isTextEllipsized then throw "expected truncation"
      m.top.findNode("body").setFocus(true)
    end sub
    function onKeyEvent(key, press)
      if press then print "edge " + key
      return false
    end function`,
    async (page, logs) => {
      await page.locator('#styled span').first().waitFor();
      const runs = await page.locator('#styled span').evaluateAll(elements =>
        elements.map(e => {
          const { fontSize, color } = getComputedStyle(e);
          return [e.textContent, fontSize, color];
        })
      );
      assert.deepEqual(runs, [
        ['Big', '38px', 'rgb(255, 0, 0)'],
        [' next 📺', '16px', 'rgb(0, 255, 0)'],
      ]);
      const line = page.locator('#ticker span');
      const motion = await line.evaluateHandle(e => e.getAnimations()[0]);
      const position = ms =>
        motion.evaluate((animation, time) => {
          animation.pause();
          animation.currentTime = time;
          return new DOMMatrix(getComputedStyle(animation.effect.target).transform).m41;
        }, ms);
      assert.equal(await position(1000), 0);
      assert.ok(Math.abs((await position(3100)) + 60) < 1);
      assert.equal(await page.locator('#ticker').evaluate(e => e.clientWidth), 130);
      assert.equal(await page.locator('#fits span').evaluate(e => e.getAnimations().length), 0);
      const body = page.locator('#body > div').first();
      const offset = () => body.evaluate(e => e.scrollTop);
      assert.ok((await body.textContent()).startsWith('A&B\n\u2003Line 2\n'));
      assert.equal(await offset(), 0);
      await page.keyboard.press('ArrowUp');
      assert.equal(await offset(), 0);
      assert.ok(logs.includes('edge up'));
      await page.keyboard.press('ArrowDown');
      const step = await offset();
      // 4850X, OS 16.0.4, HD. SmallBoldSystemFont is 24px high with an
      // 8px gap and the scrollbar occupies the rightmost 36px.
      assert.equal(step, 32);
      assert.equal(await body.evaluate(e => e.clientWidth), 304);
      await page.keyboard.press('PageDown');
      assert.ok((await offset()) > 2 * step);
      await page.keyboard.press('PageUp');
      assert.ok(Math.abs((await offset()) - step) <= 1);
      for (let i = 0; i < 15; i++) await page.keyboard.press('PageDown');
      assert.equal(await offset(), await body.evaluate(e => e.scrollHeight - e.clientHeight));
      await page.keyboard.press('ArrowDown');
      assert.ok(logs.includes('edge down'));
      await page.keyboard.press('Escape');
      assert.equal(await motion.evaluate(animation => animation.playState), 'idle');
      await motion.dispose();
    }
  );

  // A quarter-opaque mask over white exposes both visible edges. In an HD
  // channel on an FHD display the bitmap scales, but its offset does not.
  const white = () => sharp({ create: { width: 48, height: 33, channels: 4, background: '#fff' } });
  const corner = await white().extend({ right: 48, bottom: 33, background: '#00000000' }).png().toBuffer();
  for (const [resolution, extents] of [
    [
      'hd',
      [
        [78, 51],
        [50, 31],
        [50, 51],
      ],
    ],
    [
      'fhd',
      [
        [108, 72],
        [66, 42],
        [66, 72],
      ],
    ],
  ]) {
    await sceneCheck(
      'mask-size-' + resolution,
      ['180,126', '0,0', '0,126']
        .map(
          (size, index) =>
            `<MaskGroup id="corner${index}" translation="[${index * 210},0]" maskUri="pkg:/corner.png"
          maskOffset="[18,9]" maskSize="[${size}]">
          <Poster width="204" height="154" uri="pkg:/white.png"/>
        </MaskGroup>`
        )
        .join(''),
      `sub init()
        m.top.backgroundColor = "0x000000ff"
        mask = m.top.findNode("corner0")
        if mask.maskBitmapWidth <> 96 or mask.maskBitmapHeight <> 66 then throw "wrong bitmap dimensions"
      end sub`,
      async page => {
        if (resolution === 'fhd') await page.setViewportSize({ width: 1920, height: 1080 });
        await page.locator('#corner2').waitFor();
        const png = await page.screenshot({ clip: { x: 0, y: 0, width: 630, height: 160 } });
        const pixels = await sharp(png).greyscale().raw().toBuffer();
        for (const [index, [width, height]] of extents.entries()) {
          const visible = (x, y) => pixels[y * 630 + 210 * index + x] > 127;
          for (const x of [width - 2, width + 1])
            assert.equal(visible(x, 15), x < width, `${resolution} mask ${index} at x=${x}`);
          for (const y of [height - 2, height + 1])
            assert.equal(visible(25, y), y < height, `${resolution} mask ${index} at y=${y}`);
        }
      },
      {
        files: {
          manifest: strToU8('title=Mask test\nui_resolutions=' + resolution + '\n'),
          'white.png': await white().png().toBuffer(),
          'corner.png': corner,
        },
      }
    );
  }

  // The child sits outside the mask's size on both axes. A transparent right
  // edge and an opaque left edge must extend past the source image.
  await sceneCheck(
    'mask-edges',
    `<MaskGroup id="mask" maskSize="[32,32]" maskUri="pkg:/edge.png" maskOffset="[90,0]">
      <Rectangle translation="[160,96]" width="40" height="40" color="0xff0000ff"/>
    </MaskGroup>
    <Animation id="move" duration="0.4" repeat="true" easeFunction="linear">
      <Vector2DFieldInterpolator fieldToInterp="mask.maskOffset" key="[0,0.5,1]" keyValue="[[90,0],[240,0],[90,0]]"/>
    </Animation>`,
    `sub init()
      m.top.backgroundURI = ""
      m.top.backgroundColor = "0x0000ffff"
      mask = m.top.findNode("mask")
      if mask.maskBitmapWidth <> 2 or mask.maskBitmapHeight <> 1 then throw "invalid mask dimensions"
      m.top.findNode("move").control = "start"
    end sub`,
    async page => {
      const mask = page.locator('#mask');
      await mask.waitFor();
      const color = async () => {
        const pixels = await page.screenshot({ clip: { x: 180, y: 110, width: 1, height: 1 } });
        return page.evaluate(
          async source => {
            const bitmap = await createImageBitmap(new Blob([new Uint8Array(source)], { type: 'image/png' }));
            const ctx = document.createElement('canvas').getContext('2d');
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
            return Array.from(ctx.getImageData(0, 0, 1, 1).data);
          },
          [...pixels]
        );
      };
      assert.deepEqual(await color(), [0, 0, 255, 255]);
      await page.clock.runFor(200);
      assert.deepEqual(await color(), [255, 0, 0, 255]);
      await page.clock.runFor(200);
      assert.deepEqual(await color(), [0, 0, 255, 255]);
      const node = await mask.elementHandle();
      await page.keyboard.press('Escape');
      const last = await node.evaluate(e => e.style.maskPosition);
      await page.clock.runFor(200);
      assert.equal(await node.evaluate(e => e.style.maskPosition), last);
    },
    {
      controlClock: true,
      files: {
        'edge.png': new Uint8Array(
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAEElEQVR4nGP4////fwYgAAAZ7wP91Va7BgAAAABJRU5ErkJggg==',
            'base64'
          )
        ),
      },
    }
  );

  await sceneCheck(
    'exponential-mask',
    `<MaskGroup id="mask" maskOffset="[-300,0]"/>
    <Animation id="sweep" duration="3" repeat="true" easeFunction="inOutExpo">
      <Vector2DFieldInterpolator fieldToInterp="mask.maskOffset" key="[0,0.3,0.7,1]"
        keyValue="[[-300,0],[300,0],[300,0],[-300,0]]"/>
    </Animation>
    <Label id="offset"/>`,
    `sub init()
      m.sweep = m.top.findNode("sweep")
      m.sweep.observeField("state", "changed")
      m.top.findNode("mask").observeField("maskOffset", "moved")
      m.top.setFocus(true)
      m.sweep.control = "start"
    end sub
    sub changed(event)
      print "state-" + event.getData()
    end sub
    sub moved(event)
      m.top.findNode("offset").text = event.getData()[0].toStr()
    end sub
    function onKeyEvent(key, press)
      if not press then return false
      if key = "right" then m.sweep.control = "pause"
      if key = "left" then m.sweep.control = "resume"
      if key = "OK" then m.sweep.control = "stop"
      return false
    end function`,
    async (page, logs) => {
      const offset = page.locator('#offset');
      await offset.waitFor({ state: 'attached' });
      async function advance(ms, x) {
        await page.clock.fastForward(ms);
        assert.equal(Number(await offset.textContent()), x);
      }
      // At 40% elapsed, the eased fraction is 1/8 of the whole timeline.
      await advance(1200, -50);
      await page.keyboard.press('ArrowRight');
      await advance(1000, -50);
      await page.keyboard.press('ArrowLeft');
      await advance(150, 200);
      await advance(150, 300);
      await advance(150, 200);
      await advance(150, -50);
      await advance(1200, -300);
      await advance(1200, -50);
      await page.keyboard.press('Enter');
      await advance(300, -50);
      assert.deepEqual(
        logs.filter(line => line.startsWith('state-')),
        ['state-running', 'state-paused', 'state-running', 'state-stopped']
      );
    },
    { controlClock: true }
  );

  await sceneCheck(
    'panel-navigation',
    `<Overhang id="header" title="Library" clockText="5:30 pm" showOptions="true" optionsAvailable="true"/>
    <PanelSet id="panels" slideDuration="0">
      <ListPanel id="master" panelSize="narrow" hasNextPanel="true">
        <LabelList id="menu" itemSize="[350,52]" vertFocusAnimationStyle="floatingFocus"/>
      </ListPanel>
    </PanelSet>`,
    `sub init()
      m.master = m.top.findNode("master")
      m.menu = m.top.findNode("menu")
      m.master.list = m.menu
      if not m.master.list.isSameNode(m.menu) or m.master.isSameNode(m.menu) then throw "identity"
      m.master.observeField("createNextPanelIndex", "detail")
      model = createObject("roSGNode", "ContentNode")
      for each name in ["One", "Two"]
        child = model.createChild("ContentNode")
        child.title = name
      end for
      m.menu.content = model
      m.master.setFocus(true)
    end sub
    sub detail()
      if not m.master.isInFocusChain() or not m.master.focusedChild.hasFocus() then throw "invalid chain"
      nextView = createObject("roSGNode", "Detail")
      nextView.findNode("caption").text = "Panel " + m.master.createNextPanelIndex.toStr()
      m.master.nextPanel = nextView
    end sub`,
    async (page, logs) => {
      await page.getByText('Panel 0').waitFor();
      assert.match(await page.locator('#header').innerText(), /Library[\s\S]*Options[\s\S]*5:30 pm/);
      assert.equal((await page.locator('#caption').boundingBox()).x, 532);
      await page.keyboard.press('ArrowUp');
      await page.getByText('Panel 0').waitFor();
      await page.keyboard.press('ArrowDown');
      await page.getByText('Panel 1').waitFor();
      assert.equal(await page.locator('#caption').count(), 1);
      await page.keyboard.press('ArrowRight');
      assert.equal((await page.locator('#caption').boundingBox()).x, 130);
      assert.equal(await page.locator('[data-focused=true]').count(), 0);
      await page.keyboard.press('Escape');
      assert.equal((await page.locator('#caption').boundingBox()).x, 532);
      assert.equal(await page.locator('[data-focused=true]').innerText(), 'Two');
      assert.ok(logs.includes('detail focused'));
      await page.keyboard.press('ArrowUp');
      await page.getByText('Panel 0').waitFor();
    },
    {
      files: {
        'components/Detail.xml': strToU8(`<component name="Detail" extends="GridPanel">
          <script type="text/brightscript"><![CDATA[
            sub init()
              m.top.isFullScreen = true
              m.top.leftPosition = 130
              m.top.observeField("focusedChild","redirect")
            end sub
            sub redirect()
              if m.top.hasFocus()
                m.top.findNode("caption").setFocus(true)
                print "detail focused"
              end if
            end sub
          ]]></script><children><Label id="caption"/></children>
        </component>`),
      },
    }
  );
}
