// Run after build:browser. Vite preview uses the app's actual minified build.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';

test('a dialog in the production preview has a visible title, message and action', async t => {
  const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const viewport = { width: 1920, height: 1080 };
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(8_000);
  const press = async key => {
    await page.keyboard.press(key, { delay: 70 });
    await wait(280);
  };
  const label = text => page.getByText(text, { exact: true }).first();

  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' });
  await label('Movies').waitFor();
  await press('ArrowUp');
  await press('ArrowRight');
  await press('ArrowRight');
  await press('Enter');
  await label('Focus Shelf 1 / Northern sky 1').waitFor();
  await press('Enter');
  await label('DETAILS').waitFor();
  await wait(440);
  await press('Enter');

  // Layout may also use an off-screen copy of the message for measurement.
  for (const text of ['Refreshing the catalog', 'You can return to details while the Task runs.', 'OK']) {
    const box = await label(text).boundingBox();
    assert.ok(box && box.width > 0 && box.height > 0 && box.x >= 0 && box.y >= 0 &&
      box.x + box.width <= viewport.width && box.y + box.height <= viewport.height, text + ' must be on screen');
  }
  await press('Backspace');
  await label('Back returned to details').waitFor();
});
