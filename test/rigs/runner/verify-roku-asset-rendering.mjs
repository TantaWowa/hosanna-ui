#!/usr/bin/env node
import assert from 'node:assert/strict';
import sharp from 'sharp';

// Read an unscaled FHD capture of the "Roku Asset Rendering" springboard rig.
// Keep this device visual check separate from the semantic browser journeys.
const screenshot = process.argv[2];
assert.ok(screenshot, 'Usage: npm run test:assets:roku -- <screenshot.png>');
const { data, info } = await sharp(screenshot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
assert.equal(info.width, 1920, 'Capture must be native FHD width');
assert.equal(info.height, 1080, 'Capture must be native FHD height');
const pixel = (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
const distance = (a, b) => Math.max(...a.map((value, channel) => Math.abs(value - b[channel])));
const background = pixel(900, 1050);
// The Roku portal can return JPEG, even when the test client saves a PNG.
// Test region membership at the fixed geometric samples despite edge ringing.
const isRegion = (rgb, expected) => {
  const expectedDistance = distance(rgb, expected);
  return [background, [38, 23, 96], [255, 255, 255]]
    .filter(other => distance(other, expected) > 0)
    .every(other => expectedDistance < distance(rgb, other));
};
const failures = [];
const check = (name, run) => {
  try { run(); console.log(`PASS ${name}`); }
  catch (error) { failures.push(name); console.error(`FAIL ${name}: ${error.message}`); }
};

for (const [name, offset] of [['embedded', 0], ['bundled', 860]]) {
  check(`${name} border preserves the logo`, () => {
    const logo = [38, 23, 96];
    assert.ok(distance(logo, background) > 80, 'Logo fixture is missing');
    assert.ok(isRegion(pixel(128 + offset, 328), logo), 'Border filled its transparent centre');
    assert.ok(pixel(128 + offset, 301).every((channel) => channel > 235), 'White border is missing');
    for (const y of [4, 8, 12, 20]) {
      const edge = 24 - Math.sqrt(24 * 24 - (24 - y - 0.5) ** 2);
      const outside = Math.floor(edge) - 2;
      if (outside >= 0) assert.ok(isRegion(pixel(100 + offset + outside, 300 + y), background), 'Logo mask and border have different corner curves');
      assert.ok(isRegion(pixel(100 + offset + Math.ceil(edge) + 4, 300 + y), logo), 'Gap inside the rounded logo border');
    }
    for (const [x, y] of [[102, 302], [153, 302], [102, 353], [153, 353]]) {
      assert.ok(isRegion(pixel(x + offset, y), background), 'Logo background escaped the rounded mask');
    }
  });
  check(`${name} card mask follows its rounded border`, () => {
    const left = 500 + offset;
    const logo = [38, 23, 96];
    for (const y of [8, 16, 24, 40]) {
      const edge = 64 - Math.sqrt(64 * 64 - (64 - y - 0.5) ** 2);
      assert.ok(isRegion(pixel(left + Math.floor(edge) - 2, 300 + y), background), 'Mask escaped the card outline');
      const borderPixels = [Math.floor(edge), Math.ceil(edge), Math.ceil(edge) + 1];
      assert.ok(borderPixels.some(x => pixel(left + x, 300 + y).every(channel => channel > 230)), 'Card border does not follow the configured curve');
      assert.ok(isRegion(pixel(left + Math.ceil(edge) + 4, 300 + y), logo), 'Gap between the card image and border');
    }
  });
  check(`${name} arrow has a blurred shadow`, () => {
    const face = [];
    for (let x = 290; x < 370; x++) {
      if (pixel(x + offset, 328).every(channel => channel > 235)) face.push(x);
    }
    const width = face.length ? face.at(-1) - face[0] + 1 : 0;
    assert.ok(width >= 54 && width <= 58, `Data-bound arrow face must be 56px; got ${width}px`);
    assert.ok(Math.abs((face[0] + face.at(-1)) / 2 - 327.5) <= 1, 'Shadow offsets shifted the arrow face');
    const shadow = Array.from({ length: 18 }, (_, y) => pixel(328 + offset, 357 + y)[0]);
    assert.ok(new Set(shadow).size >= 6, 'Shadow must fade through multiple alpha levels');
    assert.ok(shadow[0] < shadow.at(-1) - 8, 'Shadow must fade towards the background');
    assert.ok(Math.abs(shadow.at(-1) - background[0]) < 8, 'Shadow did not fade out');
  });
}

for (const [name, x] of [['literal PNG', 100], ['@res PNG', 440], ['data-bound mask size', 780]]) {
  check(`${name} clips the tinted Poster`, () => {
    let backgroundPixels = 0;
    let purplePixels = 0;
    for (let y = 850; y < 946; y++) {
      for (let column = x; column < x + 96; column++) {
        const rgb = pixel(column, y);
        if (distance(rgb, background) < 12) backgroundPixels++;
        if (rgb[2] > rgb[0] + 30 && rgb[0] > rgb[1] + 35 && rgb[1] < 100) purplePixels++;
      }
    }
    assert.ok(backgroundPixels > 96 * 96 * 0.45, 'Opaque square covers the mask holes');
    assert.ok(purplePixels > 96 * 96 * 0.2, 'Tinted icon is missing');
    assert.ok(distance(pixel(x + 48, 856), background) < 12, 'Area above the eye must remain transparent');
  });
}

// The fourth Rectangle control is diagnostic only: future Roku firmware may fix it.
if (failures.length) throw new Error(`${failures.length} Roku rendering regression(s): ${failures.join(', ')}`);
