import { strict as assert } from 'node:assert';
import { strToU8, zipSync } from 'fflate';

export async function checkSprites(check) {
  // A red pixel followed by a green pixel, both on one packaged sheet.
  const sheet = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAADklEQVR4nGP4z8DwHwQBEPgD/U6VwW8AAAAASUVORK5CYII=',
    'base64'
  );
  const xml = `<BitmapSet>
    <Bitmap name="Strip" filespec="pkg:/sheet.png">
      <Region name="a" x="0" y="0" w="1" h="1"/>
      <Region name="b" x="1" y="0" w="1" h="1"/>
    </Bitmap>
    <Animation name="Cycle"><Frame use="strip.a"/><frame use="Strip.b"/></Animation>
  </BitmapSet>`;
  const source = `Library "v30/bslDefender.brs"
sub Main()
  sheet = dfNewBitmapSet(ReadAsciiFile("pkg:/sheet.xml"))
  if sheet.regions["strip.a"].getTime() <> 0 then throw "default hold"
  if sheet.regions.strip.getWidth() <> 2 then throw "bitmap width"
  if dfNewBitmapSet(ReadAsciiFile("pkg:/missing.xml")) <> invalid then throw "missing region"
  codes = bslUniversalControlEventCodes()
  screen = CreateObject("roScreen", true, 16, 16)
  port = CreateObject("roMessagePort")
  screen.SetMessagePort(port)
  compositor = CreateObject("roCompositor")
  compositor.SetDrawTo(screen, &h000000ff)
  sprite = compositor.NewAnimatedSprite(3, 5, sheet.animations.cycle)
  for frame = 1 to 24
    if port.GetMessage() <> invalid then throw "unexpected input"
    compositor.DrawAll()
    screen.SwapBuffers()
  end for
  print "ready for input"
  for count = 1 to 512
    msg = port.GetMessage()
    if type(msg) = "roUniversalControlEvent"
      if msg.GetInt() = codes.BUTTON_RIGHT_PRESSED
        compositor.AnimationTick(1000)
        compositor.DrawAll()
        screen.SwapBuffers()
      else if msg.GetInt() = codes.BUTTON_RIGHT_RELEASED
        print "released"
      else if msg.GetInt() = codes.BUTTON_LEFT_PRESSED
        compositor.AnimationTick(0)
        compositor.DrawAll()
        screen.SwapBuffers()
        return
      end if
    end if
  end for
  throw "empty polls blocked the remote"
end sub`;
  await check(
    'sprites.zip',
    zipSync({
      'source/main.brs': strToU8(source),
      'sheet.png': sheet,
      'sheet.xml': strToU8(xml),
      'missing.xml': strToU8(xml.replace('strip.a', 'missing')),
    }),
    async (page, logs) => {
      const pixel = () =>
        page.locator('canvas').evaluate(c => Array.from(c.getContext('2d').getImageData(3, 5, 1, 1).data));
      await page.waitForLoadState('networkidle');
      // One empty poll per swap must not consume another animation frame.
      await page.clock.runFor(24 * 16);
      assert.ok(logs.includes('ready for input'));
      assert.deepEqual(await pixel(), [255, 0, 0, 255]);
      await page.keyboard.press('ArrowRight');
      await page.clock.runFor(64);
      assert.deepEqual(await pixel(), [0, 255, 0, 255]);
      assert.ok(logs.includes('released'));
      await page.keyboard.press('ArrowLeft');
      await page.clock.runFor(64);
      assert.deepEqual(await pixel(), [255, 0, 0, 255]);
    },
    true
  );
}
