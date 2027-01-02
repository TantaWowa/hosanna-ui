import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { strToU8 } from 'fflate';
import sharp from 'sharp';

// Ultra 4850X, OS 16.0.4 with an FHD display. Measure in the package's
// design coordinates, then independently verify what actually drew.
export async function checkTypography(sceneCheck) {
  for (const hd of [true, false]) {
    await sceneCheck(
      hd ? 'list-type-hd' : 'list-type-fhd',
      `<LabelList id="menu" translation="[72,74]" vertFocusAnimationStyle="floatingFocus"
          drawFocusFeedback="false" textHorizAlign="right" color="0xAAAA10FF" focusedColor="0xEBEB10FF">
         <ContentNode role="content">
           <ContentNode title="Morning headlines"/>
           <ContentNode title="Markets and Weather"/>
           <ContentNode title="This afternoon"/>
           <ContentNode title="A longer title that extends past the end of the row"/>
         </ContentNode>
       </LabelList>
       <LabelList id="plain" translation="[740,74]">
         <ContentNode role="content"><ContentNode title="AVATAR 17:45"/></ContentNode>
       </LabelList>
       <Label id="ruler" translation="[72,380]" text="Morning headlines" />`,
      `sub init()
        m.top.backgroundURI = ""
        m.top.backgroundColor = "0x502A82FF"
        menu = m.top.findNode("menu")
        menu.font = "font:MediumSystemFont"
        menu.focusedFont = "font:MediumSystemFont"
        menu.focusedFont.size = menu.font.size + 5
        ruler = m.top.findNode("ruler")
        ruler.font = menu.focusedFont
        rulerRect = ruler.boundingRect()
        if rulerRect.width <> ${hd ? 241 : 346} or rulerRect.height <> ${hd ? 31 : 43} then throw "focused font metrics " + formatJson(rulerRect) + " at " + menu.focusedFont.size.toStr()
        for each field in ["itemFocused", "itemUnfocused", "itemSelected"]
          menu.observeField(field, "report")
        end for
        menu.setFocus(true)
      end sub
      function onKeyEvent(key, press)
        if key <> "right" or not press then return false
        m.top.findNode("plain").setFocus(true)
        return true
      end function
      sub report(event)
        print "title " + event.getField() + "=" + event.getData().toStr()
      end sub`,
      async (page, logs) => {
        if (!hd) await page.setViewportSize({ width: 1920, height: 1080 });
        const focused = page.locator('#menu > [data-focused=true]');
        await focused.waitFor();
        assert.equal(await focused.innerText(), 'Morning headlines');
        assert.equal(await focused.evaluate(el => getComputedStyle(el).fontSize), hd ? '29px' : '41px');
        const rows = page.locator('#menu > [data-focused]');
        assert.equal(await rows.nth(1).evaluate(el => getComputedStyle(el).fontSize), hd ? '24px' : '36px');
        assert.equal(await rows.last().innerText(), 'A longer title that extends pa...');
        // Compare visible ink independently of the script-reported ruler.
        const scale = hd ? 1 : 1.5;
        const before = await page.screenshot();
        const { data, info } = await sharp(before).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        const green = (x, y) => data[3 * (y * info.width + x) + 1];
        const columns = [];
        for (let x = 72; x < 72 + 340 * scale; x++) {
          for (let y = 74; y < 74 + 48 * scale; y++) {
            if (green(x, y) > 150) {
              columns.push(x);
              break;
            }
          }
        }
        assert.ok(Math.abs(columns.at(-1) - columns[0] + 1 - (hd ? 241 : 346)) < 10);
        // Measured by subtracting each remaining suffix width from the
        // complete FHD title. Preserve the fractional origins at HD.
        const title = page.locator('#plain > [data-focused]');
        const origins = () =>
          title.evaluate((row, scale) => {
            const text = row.querySelector('text');
            return Array.from({ length: text.getNumberOfChars() }, (_, i) =>
              Math.round(text.getStartPositionOfChar(i).x * scale)
            );
          }, hd ? 1.5 : 1);
        assert.equal(await title.innerText(), 'AVATAR 17:45');
        assert.deepEqual(await origins(), [0, 20, 39, 59, 77, 100, 122, 131, 148, 167, 175, 195]);
        const indicator = page.locator('#plain > .hs-list-indicator');
        const sampleX = 740 + 320 * scale;
        const sampleY = 74 + 40 * scale;
        assert.ok(green(sampleX, sampleY) > 55 && green(sampleX, sampleY) < 85, 'unfocused footprint');
        assert.equal(await page.locator('#menu > .hs-list-indicator').isVisible(), false);
        for (const key of ['ArrowDown', 'ArrowDown', 'Enter', 'ArrowUp']) {
          await page.keyboard.press(key);
          await page.clock.runFor(300);
        }
        assert.equal(await focused.innerText(), 'Markets and Weather');
        assert.deepEqual(
          logs.filter(line => line.startsWith('title ')),
          [
            'title itemFocused=0',
            'title itemFocused=0',
            'title itemUnfocused=0',
            'title itemFocused=1',
            'title itemUnfocused=1',
            'title itemFocused=2',
            'title itemSelected=2',
            'title itemUnfocused=2',
            'title itemFocused=1',
          ]
        );
        await page.keyboard.press('ArrowRight');
        await page.clock.runFor(300);
        assert.equal(await page.locator('#menu > .hs-list-indicator').isVisible(), false);
        assert.equal(await indicator.getAttribute('data-footprint'), null);
        assert.deepEqual(await origins(), [0, 21, 41, 62, 81, 105, 128, 137, 155, 175, 183, 204]);
        const active = await sharp(await page.screenshot())
          .extract({ left: sampleX, top: sampleY, width: 1, height: 1 })
          .raw()
          .toBuffer();
        assert.ok(active[1] > 180, 'active highlight');
      },
      {
        controlClock: true,
        files: { manifest: strToU8('title=List typography\nui_resolutions=' + (hd ? 'hd' : 'fhd') + '\n') },
      }
    );

    await sceneCheck(
      hd ? 'type-hd' : 'type-fhd',
      `<Label id="plain" text="Light and shade" translation="[40,40]" />
       <Label id="dim" text="Light and shade" translation="[40,120]" opacity="0.5" />
       <Label id="local" text="Packaged font 456" translation="[40,200]">
         <Font role="font" uri="pkg:/fonts/body.ttf" size="34" />
       </Label>
       <Label id="missing" text="Missing font" translation="[40,280]">
         <Font role="font" uri="pkg:/fonts/unavailable.ttf" size="34" />
       </Label>
       <SimpleLabel id="anchor" translation="[200,400]" text="Middle line"
          fontUri="font:SystemFontFile" fontSize="34" horizOrigin="center" vertOrigin="center" />
       <InfoPane id="detail" translation="[500,100]" />`,
      `sub init()
        m.top.backgroundURI = ""
        m.top.backgroundColor = "0x101010ff"
        plain = m.top.findNode("plain")
        r = plain.boundingRect()
        if r.width <> ${hd ? 158 : 246} or r.height <> ${hd ? 24 : 36} then throw "default bounds"
        if plain.font.size <> ${hd ? 22 : 34} or plain.font.uri <> "" then throw "default font"
        anchor = m.top.findNode("anchor")
        rect = anchor.localBoundingRect()
        if abs(rect.x + ${hd ? 83.6667 : 83.5}) > 0.01 or abs(rect.y + ${hd ? 17.6667 : 18}) > 0.01 then throw "origin"
        if anchor.width <> invalid or anchor.height <> invalid then throw "SimpleLabel has no explicit size"
        panel = m.top.findNode("detail")
        if panel.subType() <> "InfoLabel" or panel.isSubtype("InfoPane") then throw "InfoPane identity"
        if panel.width <> ${hd ? 520 : 780} or panel.height <> ${hd ? 200 : 300} then throw "panel default"
        panel.infoText = "One"
        panel.bulletText = ["Two", "Three"]
        panel.infoText2 = "Four"
        panel.infoText2BottomAlign = true
        label = m.top.findNode("local")
        if label.font.uri <> "pkg:/fonts/body.ttf" then throw "lost font URI"
        b = label.localBoundingRect()
        if abs(b.width - ${hd ? 278 : 279}) > 1 or abs(b.height - 42) > 1 then throw "package metrics"
        missing = m.top.findNode("missing")
        if missing.localBoundingRect().height <> 0 then throw "missing font"
        missing.font.uri = label.font.uri
        if missing.localBoundingRect().width <= 0 then throw "font recovery"
        missing.font.uri = "pkg:/fonts/unavailable.ttf"
        if missing.localBoundingRect().width <> 0 then throw "stale glyphs"
        detached = CreateObject("roSGNode", "Label")
        detached.text = "A"
        detached.font = "font:largeboldsystemfont"
        if detached.setField("font", 5) then throw "invalid font type"
        if detached.font.size <> ${hd ? 30 : 45} then throw "rejected assignment"
        detached.font = "font:DoesNotExist"
        if detached.font <> invalid or detached.boundingRect().width <> 0 then throw "unknown font"
        detached.font = label.font
        if detached.boundingRect().width <= 0 then throw "shared font"
      end sub`,
      async page => {
        await page.locator('#detail span').first().waitFor();
        assert.deepEqual(await page.locator('#detail span').allTextContents(), ['One', '•  Two', '•  Three', 'Four']);
        assert.match(await page.locator('#local').evaluate(node => getComputedStyle(node).fontFamily), /^pkgFont/);
        assert.equal(await page.locator('#missing').textContent(), '');
        const scale = hd ? 1 : 2 / 3;
        const screen = await page.screenshot();
        const ink = async y => {
          const region = {
            left: Math.floor(34 * scale),
            top: Math.floor(y * scale),
            width: 290,
            height: Math.floor(53 * scale),
          };
          const pixels = await sharp(screen).extract(region).greyscale().raw().toBuffer();
          return pixels.reduce((sum, pixel) => sum + Math.max(0, pixel - 16), 0);
        };
        const white = await ink(36);
        const ratio = (await ink(116)) / white;
        assert.ok(white > 10000 && ratio > 0.43 && ratio < 0.57);
        assert.ok((await ink(196)) > 10000);
        assert.equal(await ink(276), 0);
      },
      {
        files: {
          manifest: strToU8('title=Typography\nui_resolutions=' + (hd ? 'hd' : 'fhd') + '\n'),
          'fonts/body.ttf': readFileSync(new URL('../../raw-assets/fonts/Roboto-Regular.ttf', import.meta.url)),
        },
      }
    );
  }

  await sceneCheck(
    'fit-labels',
    `<Label id="cut" width="123" font="font:LargeSystemFont" />
     <Label id="wide" width="124" font="font:LargeSystemFont" />
     <ScrollingLabel id="static" maxWidth="124" repeatCount="0" font="font:LargeSystemFont" />
     <Label id="wrapped" width="130" numLines="2" wrap="true" font="font:LargeSystemFont" />
     <MonospaceLabel id="mono" characterWidth="40" width="280" />
     <Label id="ordinary" text="One&#10;Two" font="font:SmallSystemFont" />
     <Label id="kern" width="42" text="AAA" wrap="true" font="font:SmallSystemFont" lineSpacing="-10" />
     <MultiStyleLabel id="tight" width="64" height="90" wrap="true" text="One &#10;Two" vertAlign="bottom" />
     <MultiStyleLabel id="styled" text="One&#10;&lt;big&gt;Two&lt;/big&gt;" />`,
    `sub init()
      t = "Cafe" + chr(769) + " longer"
      m.top.findNode("cut").text = t
      m.top.findNode("wide").text = t
      m.top.findNode("static").text = t
      m.top.findNode("wrapped").text = string(24, "e" + chr(769))
      mono = m.top.findNode("mono")
      mono.text = "A" + chr(233) + "BCDEF"
      if mono.isTextEllipsized then throw "too early"
      if mono.ellipsisText <> invalid then throw "mono uses fixed dots"
      ordinary = m.top.findNode("ordinary")
      if ordinary.localBoundingRect().width <> 123 then throw "newline kerning"
      styled = m.top.findNode("styled")
      styled.drawingStyles = { default: {fontUri:"font:SmallSystemFont"}, big:{fontUri:"font:LargeSystemFont"} }
      if styled.localBoundingRect().height <> 93 then throw "styled line heights"
    end sub`,
    async page => {
      await page.locator('#cut span').waitFor();
      const normalized = async id => (await page.locator('#' + id).textContent()).normalize('NFC');
      assert.equal(await normalized('cut'), 'Caf...');
      assert.equal(await normalized('wide'), 'Café...');
      assert.equal(await normalized('static'), 'Café...');
      assert.deepEqual(
        (await page.locator('#wrapped span').allTextContents()).map(t => t.normalize('NFC')),
        ['ééééé', 'éééé...']
      );
      assert.equal(await normalized('mono'), 'A  B...');
      assert.equal(await normalized('ordinary'), 'One');
      assert.deepEqual(await page.locator('#kern span').allTextContents(), ['A', 'A', 'A']);
      const pitch = await page.locator('#kern span').evaluateAll(rows => rows[1].offsetTop - rows[0].offsetTop);
      assert.equal(pitch, 25);
      assert.deepEqual(await page.locator('#tight span').allTextContents(), ['On', 'e', 'Two']);
      assert.deepEqual(await page.locator('#styled span').allTextContents(), ['One', 'Two']);
    },
    { files: { manifest: strToU8('title=Fitting\nui_resolutions=fhd\n') } }
  );
}
