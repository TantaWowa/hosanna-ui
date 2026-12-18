import type { HosannaCollectionState, HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { expect, test } from '../fixture';
import { waitForText } from '../support/assertions';
import { withBrowserPage } from '../support/browser';
import { openRig } from '../support/rig';

const id = 'solidPlaces';

async function hold(hs: HosannaTestClient, direction: 'Left' | 'Right', reached: (col: number) => boolean) {
  const collection = hs.collection.byId(id);
  await hs.remote.keyDown(direction);
  try {
    await hs.wait.forData(() => collection.state(), state => reached(state.focusedItemIndex),
      { timeoutMs: 20_000, description: direction + ' hold to move past the visible cards' });
  } finally {
    await hs.remote.keyUp(direction);
  }
  await hs.wait.forIdle({ stableMs: 300 });
  const stopped = await collection.state();
  await hs.wait.forData(() => collection.state(), state => state.focusedItemIndex === stopped.focusedItemIndex,
    { stableMs: 450, timeoutMs: 2000, description: 'release to stop the hold' });
  return stopped;
}

// JSX descendants are native SceneGraph nodes outside the Hosanna control tree.
async function checkCard(hs: HosannaTestClient, state: HosannaCollectionState) {
  const row = state.focusedRowIndex;
  const col = state.focusedItemIndex;
  const cell = state.rows[row].cells.find(entry => entry.viewStatus === 'focused');
  const city = col % 2 === 0 ? 'Paris' : 'London';
  const itemId = (row === 0 ? 'A' : 'B') + col;
  expect(state.rows.flatMap(entry => entry.cells).filter(entry => entry.viewStatus === 'focused')).toHaveLength(1);
  expect(cell?.item?.id).toBe(itemId);
  expect(cell?.cellSize).toEqual([320, row === 0 ? 260 : 180]);
  if (hs.descriptor.browserCdpEndpoint) {
    await withBrowserPage(hs, async page => {
      const caption = page.getByText((row === 0 ? 'TRIP ' : '') + row + ' / ' + col, { exact: true });
      await caption.waitFor({ state: 'visible' });
      const card = caption.locator('..');
      await card.getByText(city, { exact: true }).waitFor({ state: 'visible' });
      await card.getByText('TRIP', { exact: row === 1 }).waitFor({ state: 'visible' });
      const image = card.locator('[style*="background-image"]');
      await image.waitFor({ state: 'visible' });
      const artwork = await image.evaluate(async node => {
        const uri = getComputedStyle(node).backgroundImage.split('"')[1];
        const image = new Image();
        image.src = uri;
        await image.decode();
        return { uri, ready: image.naturalWidth > 0 && image.naturalHeight > 0 };
      });
      expect(artwork.ready).toBe(true);
      expect(artwork.uri).toContain('/rigs/' + city.toLowerCase() + '.jpg');
      expect(await page.getByText('Stale A0 result').count()).toBe(0);
    });
  }
  return itemId;
}

test('Solid templates follow the CollectionView occupant, input and subscription lifetime', async ({ hs }) => {
  const control = await openRig(hs, 'Solid Cells', id, { contentId: 'TRIP' });
  await hs.wait.forFocus(control);
  const collection = hs.collection.byId(id);
  const initial = await collection.state();
  await checkCard(hs, initial);
  const start = Date.now();
  await hs.remote.press('Play');
  const before = await hs.wait.forLog({ since: start, message: /SolidCells.*before/ });
  const after = await hs.wait.forLog({ since: start, message: /SolidCells.*revised/ });
  const mounts = /mounts\s+(\d+)/;
  expect(after[0].message.match(mounts)?.[1]).toBeTruthy();
  expect(after[0].message.match(mounts)?.[1]).toBe(before[0].message.match(mounts)?.[1]);
  const revised = await hs.wait.forData(() => collection.state(), state => state.rows[0]?.cells[0]?.item?.title === 'Paris II');
  expect(revised.rows[0].cells[0].id).toBe(initial.rows[0].cells[0].id);
  if (hs.descriptor.browserCdpEndpoint) {
    await withBrowserPage(hs, page => page.getByText('Paris II', { exact: true }).waitFor({ state: 'visible' }));
  }
  await hs.screenshot.capture('solid-cells-revised');
  for (let pass = 0; pass < 4; pass++) {
    const row = pass % 2;
    if (pass > 0) {
      await hs.remote.press(row ? 'Down' : 'Up');
      await hs.wait.forData(() => collection.state(), state => state.focusedRowIndex === row);
    }
    const forward = await hold(hs, 'Right', col => col >= 18);
    const reversed = await hold(hs, 'Left', col => col <= forward.focusedItemIndex - 5);
    expect(reversed.focusedRowIndex).toBe(row);
    expect(reversed.focusedItemIndex).toBeGreaterThan(6);
    expect(reversed.focusedItemIndex).toBeLessThan(forward.focusedItemIndex);
    expect(reversed.rows[0].cells.some(cell => cell.item?.id === 'A0')).toBe(false);
    expect(reversed.rows[row].cells.some(cell => initial.rows[row].cells.some(old => old.id === cell.id && old.item?.id !== cell.item?.id))).toBe(true);
    const selected = await checkCard(hs, reversed);
    const since = Date.now();
    await hs.remote.press('Select');
    if (!pass) await hs.wait.forLog({ since, message: /SolidCells.*settled/ });
    const entries = await hs.wait.forLog({ since, message: new RegExp('SolidCells.*selected ' + selected) });
    console.info(entries[0].message);
    const counts = entries[0].message.match(/Mounted (\d+)\s+Subscriptions (\d+)\s+Stale 0.*mounts\s+(\d+).*pool\s+(\d+).*idle\s+(\d+)/);
    expect(counts, entries[0].message).toBeTruthy();
    const [mounted, subscriptions, created, pool, idle] = counts!.slice(1).map(Number);
    expect(mounted).toBe(reversed.rows.reduce((sum, value) => sum + value.cells.length, 0));
    expect(subscriptions).toBe(mounted);
    expect(pool - idle).toBe(mounted);
    expect(created).toBeGreaterThan(pool);
    expect(pool).toBeLessThan(24);
    await checkCard(hs, await collection.state());
    if (hs.descriptor.browserCdpEndpoint) {
      await withBrowserPage(hs, page => page.getByText('Selected ' + selected, { exact: true }).waitFor({ state: 'visible' }));
    }
    if (pass < 2) await hs.screenshot.capture('solid-cells-selected-' + row);
  }
  await hs.remote.press('Back');
  await hs.wait.forFocus(hs.control.byId('openAlbum'));
  await waitForText(hs, hs.control.byId('albumSummary'), /Mounted 0\s+Subscriptions 0\s+Stale 0/);
  await hs.screenshot.capture('solid-cells-released');
});
