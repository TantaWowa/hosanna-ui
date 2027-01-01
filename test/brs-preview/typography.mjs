import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { strToU8 } from 'fflate';
import sharp from 'sharp';

// Ultra 4850X, OS 16.0.4 with an FHD display. Measure in the package's
// design coordinates, then independently verify what actually drew.
export async function checkTypography(sceneCheck) {
  for (const hd of [true, false]) {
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
