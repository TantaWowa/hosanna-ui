import type { HosannaCollectionState, HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { openRig } from '../support/rig';

const COLLECTION_ID = 'leadingEdgeRailCollection';

async function waitForFocus(hs: HosannaTestClient, row: number, item: number) {
  const collection = hs.collection.byId(COLLECTION_ID);
  return hs.wait.forData(
    () => collection.state(),
    state => state.focusedRowIndex === row && state.focusedItemIndex === item,
    { timeoutMs: 10_000, stableMs: 150, description: `rail ${row} card ${item} to have focus` },
  );
}

function cardX(state: HosannaCollectionState, row: number, item: number): number {
  const itemId = `${state.rows[row]?.dataSourceRowId}${item}`;
  const card = state.rows[row]?.cells.find(cell => cell.item?.id === itemId);
  const translation = card?.translation as number[] | undefined;
  expect(translation, `rail ${row} card ${item} position`).toBeDefined();
  return translation![0];
}

function expectAligned(state: HosannaCollectionState, row: number, item: number) {
  const indicator = state.focusIndicator as { translation: number[]; visible: boolean };
  expect(indicator.visible).toBe(true);
  expect(indicator.translation[0]).toBeCloseTo(cardX(state, row, item), 1);
}

for (const mode of ['fixed', 'floating', 'hybrid']) {
  test(`retains horizontal geometry on vertical rail entry with ${mode} animation`, async ({ hs }) => {
    await openRig(hs, 'Leading Edge Rail Focus', COLLECTION_ID, { railVerticalAnimation: mode });
    await waitForFocus(hs, 0, 0);
    await hs.remote.press('Right');
    await waitForFocus(hs, 0, 1);
    await hs.remote.press('Down');
    await waitForFocus(hs, 1, 0);
    await hs.remote.press('Up');
    await waitForFocus(hs, 0, 1);
    await hs.remote.press('Down');
    await waitForFocus(hs, 1, 0);

    for (const row of [1, 2]) {
      for (let item = 1; item < 8; item++) {
        await hs.remote.press('Right');
        await waitForFocus(hs, row, item);
      }
      const trailingLimit = await waitForFocus(hs, row, 7);
      const firstFullCardX = cardX(trailingLimit, row, 5);
      expect(cardX(trailingLimit, row, 4)).toBeLessThan(100);
      expect(firstFullCardX).toBeGreaterThan(100);

      await hs.remote.press('Down');
      await waitForFocus(hs, row + 1, 0);
      await hs.remote.press('Up');
      let entry = await waitForFocus(hs, row, 5);
      expect(cardX(entry, row, 5)).toBe(firstFullCardX);
      expectAligned(entry, row, 5);

      await hs.remote.press('Up');
      await waitForFocus(hs, row - 1, row === 1 ? 1 : 5);
      await hs.remote.press('Down');
      entry = await waitForFocus(hs, row, 5);
      expect(cardX(entry, row, 5)).toBe(firstFullCardX);
      expectAligned(entry, row, 5);

      await hs.remote.press('Right');
      expectAligned(await waitForFocus(hs, row, 6), row, 6);
      await hs.remote.press('Left');
      expectAligned(await waitForFocus(hs, row, 5), row, 5);
      await hs.remote.press('Down');
      await waitForFocus(hs, row + 1, 0);
    }

    await hs.remote.press('Right');
    await waitForFocus(hs, 3, 1);
    await hs.remote.press('Down');
    await waitForFocus(hs, 4, 0);
    await hs.remote.press('Up');
    const shortRail = await waitForFocus(hs, 3, 0);
    expect(cardX(shortRail, 3, 0)).toBe(100);
    expectAligned(shortRail, 3, 0);
  });
}
