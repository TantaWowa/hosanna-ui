import sharp from 'sharp';
import { expect, test } from '../fixture';
import { openRig } from '../support/rig';
import { withBrowserPage } from '../support/browser';

async function expectFirstCardHighlight(screenshot: string) {
  // The first column starts at x=120. Sample the middle of its eight-pixel mint border.
  const pixel = await sharp(screenshot).resize(1920, 1080)
    .extract({ left: 116, top: 380, width: 1, height: 1 }).removeAlpha().raw().toBuffer();
  for (const [channel, value] of [0x83, 0xf2, 0xc9].entries()) {
    expect(Math.abs(pixel[channel] - value), 'visible card highlight').toBeLessThan(32);
  }
}

test('FlexGrid hands keys to CollectionView, updates rows and returns focus at the edge', async ({ hs }) => {
  const control = await openRig(hs, 'Solid FlexGrid', 'tripGrid');
  await hs.wait.forFocus(control);
  const grid = hs.collection.byId('tripGrid');
  const initial = await grid.state();
  expect(initial.focusedRowIndex).toBe(0);
  expect(initial.focusedItemIndex).toBe(0);
  expect(initial.rows[0].cells[0].cellSize).toEqual([396, 268]);
  if (hs.descriptor.browserCdpEndpoint) {
    await withBrowserPage(hs, page => page.getByText('Loading', { exact: true }).first().waitFor({ state: 'visible' }));
  }
  await expectFirstCardHighlight(await hs.screenshot.capture('floating-loading'));
  const since = Date.now();
  await hs.remote.press('Right');
  await hs.wait.forData(() => grid.state(), state => state.focusedItemIndex === 1);
  await hs.wait.forIdle({ stableMs: 250 });
  const focused = await hs.wait.forLog({ since, message: /SolidFlexGrid.*focus 0\/1/ });
  expect(focused).toHaveLength(1);
  await hs.remote.keyDown('Right');
  try {
    await hs.wait.forData(() => grid.state(), state => state.focusedItemIndex >= 6,
      { timeoutMs: 15000, description: 'hold to scroll beyond the first viewport' });
  } finally {
    await hs.remote.keyUp('Right');
  }
  await hs.wait.forIdle({ stableMs: 400 });
  const stopped = await grid.state();
  await hs.wait.forData(() => grid.state(), state => state.focusedItemIndex === stopped.focusedItemIndex,
    { stableMs: 500, timeoutMs: 2000, description: 'release to settle at the same column' });
  await hs.screenshot.capture('floating-scrolled');
  await hs.remote.press('Play');
  await hs.wait.forData(() => grid.state(), state => state.focusedRowIndex === 3 && state.focusedItemIndex === 2);
  await hs.wait.forIdle({ stableMs: 300 });
  await hs.remote.press('Select');
  const selected = await hs.wait.forLog({ since, message: /SolidFlexGrid.*Selected\s+London\s+3\s+\/\s+2/ });
  expect(selected).toHaveLength(1);
  expect(await hs.wait.forLog({ since, message: /SolidFlexGrid.*focus 3\/2/ })).toHaveLength(1);
  await hs.screenshot.capture('floating-jump');
  const occupant = (await grid.state()).rows[3].cells.find(cell => cell.item?.id === '3-2');
  expect(occupant?.id).toBeTruthy();
  await hs.remote.press('Right');
  await hs.wait.forData(() => grid.state(), state => state.focusedItemIndex === 3);
  await hs.wait.forIdle({ stableMs: 300 });
  await hs.remote.press('Play');
  const repeated = await hs.wait.forData(() => grid.state(), state => state.focusedRowIndex === 3 && state.focusedItemIndex === 2,
    { stableMs: 300, description: 'two-argument jump settles back on London' });
  expect(repeated.rows[3].cells.find(cell => cell.item?.id === '3-2')?.id).toBe(occupant?.id);
  await hs.remote.press('Up');
  await hs.wait.forData(() => grid.state(), state => state.focusedRowIndex === 2);
  await hs.remote.press('Up');
  const loaded = await hs.wait.forData(() => grid.state(), state => state.focusedRowIndex === 1);
  expect(loaded.rows[1].cells.length).toBeGreaterThan(0);
  await hs.remote.press('Up');
  await hs.wait.forData(() => grid.state(), state => state.focusedRowIndex === 0);
  await hs.wait.forIdle({ stableMs: 300 });
  await hs.remote.press('Up');
  await hs.wait.forLog({ since, message: /SolidFlexGrid.*edge top/ });
  await hs.wait.forFocus(hs.control.byId('shelves'));
  await hs.screenshot.capture('shelf-handoff');
  await hs.remote.press('Select');
  await hs.wait.forFocus(hs.control.byId('fixedTrips'));
  const fixed = hs.collection.byId('fixedTrips');
  await hs.wait.forData(() => fixed.state(), state => state.focusedItemIndex === 1,
    { description: 'initial focus applied after the imperative grid receives its first rows' });
  await hs.remote.press('Right');
  await hs.wait.forData(() => fixed.state(), state => state.focusedItemIndex === 2);
  await hs.wait.forIdle({ stableMs: 300 });
  await expectFirstCardHighlight(await hs.screenshot.capture('fixed-after-right'));
});
