import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import sharp from 'sharp';
import { debug } from './breakpoints.mjs';

const main = `sub RunUserInterface(args)
  print "entry-" + args.id
  screen = CreateObject("roSGScreen")
  scene = screen.CreateScene("Launch")
  screen.show()
  print "shown"
end sub`;
const xml = `<component name="Launch" extends="Scene"><script><![CDATA[
  sub init()
    print "init"
  end sub
]]></script></component>`;

function channel(fields, files = {}) {
  return zipSync({
    manifest: strToU8('title=Launch\r\nui_resolutions=hd\r\n' + fields),
    'source/main.brs': strToU8(main),
    'components/Launch.xml': strToU8(xml),
    ...files,
  });
}

export async function checkSplash(check) {
  const launch = (name, bytes, verify, inspect = false) =>
    check(name + '.zip', bytes, verify, true, undefined, inspect, 'native');
  const shown = ['entry-Edge', 'init', 'shown'];
  for (const minimum of [undefined, 0, 500, 1000, 2000]) {
    const fields = minimum === undefined ? '' : 'splash_min_time=' + minimum;
    await launch('launch-' + minimum, channel(fields), async (page, logs) => {
      await page.waitForLoadState('networkidle');
      if (minimum) {
        await page.clock.runFor(minimum - 1 - (await page.evaluate(() => performance.now())));
        assert.deepEqual(logs, []);
        await page.clock.runFor(1);
      }
      assert.deepEqual(logs, shown);
      if (minimum === 500) {
        // A slow asset fetch already exceeds the minimum on this reload.
        logs.length = 0;
        await page.route('**/assets.zip', async route => {
          await page.clock.runFor(750);
          await route.continue();
        });
        await page.reload({ waitUntil: 'networkidle' });
        assert.deepEqual(logs, shown);
      }
    });
  }

  const makeImage = (width, height, background) =>
    sharp({ create: { width, height, channels: 4, background } }).png().toBuffer();
  const hd = 'splash_min_time=2000\nsplash_color=#4B1034\nsplash_screen_hd=pkg:/images/logo.png';
  const both = hd + '\nsplash_screen_fhd=pkg:/images/large.png';
  const files = { 'images/Logo.png': await makeImage(640, 360, '#48e59c') };
  const pixels = page =>
    page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const context = canvas.getContext('2d');
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const pixel = (x, y) => {
        const offset = (y * canvas.width + x) * 4;
        return [...data.subarray(offset, offset + 4)];
      };
      return [canvas.width, canvas.height, pixel(319, 180), pixel(320, 180), pixel(960, 540)];
    });
  const background = [75, 16, 52, 255];
  const logo = [72, 229, 156, 255];
  // A missing FHD file falls back to the centered package HD image.
  await launch('missing-fhd', channel(both, files), async (page, logs) => {
    await page.waitForLoadState('networkidle');
    assert.deepEqual(await pixels(page), [1280, 720, background, logo, background]);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    await page.clock.runFor(2500);
    assert.deepEqual(logs, []);
    assert.deepEqual((await pixels(page))[3], [0, 0, 0, 0]);
  });

  const blue = await sharp(await makeImage(1920, 1080, '#00000000'))
    .composite([{ input: await makeImage(640, 360, '#2060ee') }])
    .png()
    .toBuffer();
  await launch(
    'fhd-art-hd-scene',
    channel(both, { ...files, 'images/large.png': blue }),
    async (page, logs) => {
      await debug(page, async (send, bind, paused) => {
        const source = 'pkg:/source/main.brs';
        const id = await bind(source, 2);
        assert.ok(id);
        const color = [32, 96, 238, 255];
        const black = [0, 0, 0, 255];
        assert.deepEqual(await pixels(page), [1920, 1080, black, black, color]);
        const hit = await paused(() => page.clock.runFor(2000), source, 2, 'RunUserInterface', 'args.id', 'Edge');
        assert.deepEqual(hit.hits, [id]);
        await send('resume');
        await hit.done;
      });
      assert.deepEqual(logs, shown);
      assert.equal(await page.locator('body > div').evaluate(el => el.offsetWidth), 1280);
    },
    true
  );

  // No waiting in development, even with an explicit package minimum.
  await check(
    'fast.zip',
    channel(hd, files),
    async (page, logs) => {
      await page.waitForLoadState('networkidle');
      assert.deepEqual(logs, shown);
    },
    true
  );
}
