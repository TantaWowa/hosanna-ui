// Install as test/ui/movies.test.ts in the unmodified app starter's test harness.
import { chromium, type Page } from 'playwright';
import { test, expect } from './fixture';

// Solid labels are SceneGraph children outside the Hosanna control hierarchy.
// Measure a rendered caption rather than reconstructing the scroll from its index.
async function caption(page: Page, title: string) {
  const label = page.getByText(title, { exact: true });
  const box = await label.boundingBox();
  if (!box) throw new Error('No visible caption for ' + title);
  const artwork = label.locator('..').locator('[style*="background-image"]');
  await artwork.waitFor({ state: 'visible' });
  const decoded = await artwork.evaluate(async node => {
    const image = new Image();
    image.src = getComputedStyle(node).backgroundImage.split('"')[1];
    await image.decode();
    return image.naturalWidth > 0 && image.naturalHeight > 0;
  });
  expect(decoded).toBe(true);
  return box;
}

test('keeps a movie across a Task refresh, tab switch and paired Back, then releases its owner', async ({ hs }) => {
  const endpoint = hs.descriptor.browserCdpEndpoint;
  if (!endpoint) throw new Error('Run this journey with the starter browser emulator.');
  const browser = await chromium.connectOverCDP(endpoint);
  try {
    const page = browser.contexts()[0].pages()[0];
    const shows = (value: string | RegExp) => page.getByText(value, { exact: true }).first().waitFor({ state: 'visible', timeout: 10_000 });
    const collection = hs.collection.byId('films');
    const key = hs.remote.press;
    const menu = hs.control.byId('menuMovies');
    // A cold generator watch can reload command modules shortly after launch.
    await hs.wait.forFocus(hs.control.byId('homeCollection'), { stableMs: 4_000, timeoutMs: 20_000 });
    await key('Up');
    await hs.wait.forFocus(hs.control.byId('menuHome'));
    await key('Right');
    await hs.wait.forFocus(hs.control.byId('menuBrowse'));
    await key('Right');
    await hs.wait.forFocus(menu);
    await key('Select');
    await shows('Coast / cinema-0');
    await shows('Focus Shelf 1 / Northern sky 1');
    await shows('Selected None');

    await hs.remote.pressSequence(Array(7).fill('Right'), 240);
    await shows('Focus Shelf 8 / Night train 8');
    const focusLastRow = async () => {
      await key('Down');
      await shows('Focus Grid 1 / Northern sky 1');
      await hs.remote.keyDown('Down');
      try {
        await shows('Focus Grid 45 / Northern sky 45');
      } finally {
        await hs.remote.keyUp('Down');
      }
      await hs.wait.forData(() => collection.state(), state => state.focusedItemIndex === 44, { stableMs: 350 });
      await key('Right');
      await shows('Focus Grid 46 / Redwoods 46');
      await key('Right');
      await shows('Focus Grid 47 / Low tide 47');
    };
    await focusLastRow();
    await shows(/Cells released\s+[1-9]\d*\s+Visits closed\s+0/);
    const before = await caption(page, 'Low tide 47');
    const focusedId = async () => (await collection.state()).rows[1].cells.find(cell => cell.viewStatus === 'focused')?.item?.id;
    expect(await focusedId()).toBe('film-47');
    await hs.screenshot.capture('scrolled');

    await key('Select');
    await shows('DETAILS');
    await key('Select');
    await shows('Refreshing the catalog');
    await hs.wait.forLog({ message: /CATALOG_START cinema-0 .* Revised/ });
    await hs.remote.keyDown('Back');
    await hs.remote.keyUp('Back');
    await shows('Back returned to details');
    expect(await hs.logs.find({ message: /CATALOG_FINISH cinema-0 .* Revised/ })).toHaveLength(0);
    await shows('Low tide 47');
    await shows('High tide 47');
    await key('Play');
    await shows('Remote presses 0');
    await hs.remote.pressSequence(['Select', 'Select']);
    await shows('Remote presses 2');
    await shows(/Screen time\s+[1-9]\d* s/);
    await key('Play');
    await shows('Back returned to details');
    await key('Back');
    await shows('Selected Grid 48 / High tide 47');
    await shows('Focus Grid 48 / High tide 47');
    await hs.wait.forIdle({ stableMs: 500 });
    expect(await focusedId()).toBe('film-47');
    const after = await caption(page, 'High tide 47');
    expect(after.y).toBeCloseTo(before.y, 1);
    expect(after.x).toBeGreaterThan(before.x);
    await hs.screenshot.capture('restored');

    await key('Select');
    await shows('Moving High tide 47');
    await shows('Shelf only / cinema-0');
    await shows('Moving High tide 47');
    await key('Back');
    await shows('Focus Grid 47 / Night train 48');
    await shows('Selected None');
    const { rows } = await collection.state();
    expect(rows.map(row => row.dataSourceItemCount)).toEqual([48, 47]);
    expect(await focusedId()).toBe('film-48');

    const storm = /CATALOG_FINISH cinema-0 .* Storm/;
    await key('Play');
    await shows('Loading Storm / Showing Shelf only');
    await hs.wait.forLog({ message: /CATALOG_START cinema-0 .* Storm/ });
    await key('Play');
    await shows('Premieres unavailable / PLAY Retry');
    await hs.wait.forLog({ message: /CATALOG_CANCEL cinema-0 .* Storm/ });
    await key('Play');
    await shows('Premieres / cinema-0');
    await hs.wait.forLog({ message: storm });
    await hs.wait.forIdle({ stableMs: 350 });
    await shows('Premieres / cinema-0');
    await key('Play');
    await shows('Archive empty');
    await shows('Focus None');
    await key('Play');
    await shows('Coast / cinema-0');
    await shows('Focus Shelf 1 / Northern sky 1');

    const since = Date.now();
    await key('Play');
    await hs.wait.forLog({ since, message: /CATALOG_START cinema-0 .* Storm/ });
    await key('Back');
    await hs.wait.forFocus(menu);
    await hs.wait.forLog({ since, message: /CATALOG_CANCEL cinema-0 .* Storm/ });
    await key('Select');
    await shows('Coast / cinema-0');
    await shows(/Visits closed\s+1/);
    await hs.wait.forLog({ since, message: storm });
    await hs.wait.forIdle({ stableMs: 350 });
    await shows('Focus Shelf 1 / Northern sky 1');
    await shows('Selected None');
    await shows('Coast / cinema-0');
    await focusLastRow();
    await key('Select');
    await shows('DETAILS');
    await key('Select');
    await shows('Refreshing the catalog');
    await hs.wait.forLog({ since, message: /CATALOG_FINISH cinema-0 .* Revised/ });
    await shows('Refreshing the catalog');
    await key('Back');
    await shows('Back returned to details');
    await key('Play');
    await shows('Remote presses 0');
    await key('Play');
    await shows('DETAILS');
    await key('Back');
    await shows('Focus Grid 48 / High tide 47');
    await key('Back');
    await hs.wait.forFocus(menu);
  } finally {
    await browser.close();
  }
});
