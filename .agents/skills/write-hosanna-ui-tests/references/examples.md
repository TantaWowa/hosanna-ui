# Examples

## Fuzzy real home-feed integration

Keep repeated semantic discovery in application-owned support helpers:

```ts
import { test, expect } from '../fixture';
import {
  focusHomeRow,
  isContentRow,
  renderedContentIds,
  waitForRealHomeCollection,
  waitForRenderedRowImages,
} from '../support/home';

test('loads and scrolls through a genuine home feed', async ({ hs }) => {
  const initial = await waitForRealHomeCollection(hs);

  expect(initial.totalRowCount).toBeGreaterThanOrEqual(5);
  expect(initial.rows.some(row => row.dataSourceRowType === 'hero')).toBe(true);
  expect(initial.rows.some(row => row.dataSourceRowType === 'continue-watching')).toBe(true);
  expect(initial.rows.filter(isContentRow).length).toBeGreaterThanOrEqual(3);

  const visitedRows = new Set<number>();
  const contentIds = new Set<string>();
  let loadedImages = 0;

  for (const semanticRow of initial.rows) {
    const row = await focusHomeRow(
      hs,
      candidate => candidate.dataSourceRowId === semanticRow.dataSourceRowId,
      `home row ${semanticRow.dataSourceRowId ?? semanticRow.index}`,
    );
    visitedRows.add(row.index);
    renderedContentIds(row).forEach(id => contentIds.add(id));
    if (isContentRow(row)) {
      loadedImages += (await waitForRenderedRowImages(hs, row, {
        minimum: 1,
        maximum: 4,
      })).length;
    }
    if (visitedRows.size >= 5 && loadedImages >= 6) break;
  }

  expect(visitedRows.size).toBeGreaterThanOrEqual(5);
  expect(contentIds.size).toBeGreaterThanOrEqual(6);
  expect(loadedImages).toBeGreaterThanOrEqual(6);

  await hs.proof.capture('real-home-scrolled', {
    description: 'Live home feed after remote navigation through populated rows',
    controls: { homeCollection: hs.control.byId('collectionView') },
  });
});
```

Do not assert the current row order or programme titles.

## Dynamic real programme deep link

```ts
test('opens a programme discovered from the real feed', async ({ hs }) => {
  const programme = await discoverRealProgramme(hs);
  await hs.app.deepLink(programme);

  const play = hs.control.byId('playButton');
  await play.waitFor({
    visible: true,
    enabled: true,
    timeoutMs: 30_000,
    stableMs: 250,
  });
  await expect(play).toHaveState({ canReceiveFocus: true });
  await expect(hs.control.byId('programSummary')).toBeVisible();
});
```

The discovery helper should find a rendered programme content ID at runtime and
throw a diagnostic error if the live feed supplies none.

## Focus style with loaded real artwork

```ts
test('shows distinct focused and unfocused cell styles', async ({ hs }) => {
  const collection = await waitForRealHomeCollection(hs);
  const semanticRow = collection.rows.find(isContentRow);
  expect(semanticRow).toBeDefined();

  let row = await focusHomeRow(
    hs,
    candidate => candidate.dataSourceRowId === semanticRow!.dataSourceRowId,
    'real content style row',
  );
  const images = await waitForRenderedRowImages(hs, row, {
    minimum: 2,
    maximum: 2,
  });
  expect(row.cells[0].viewStatus).not.toEqual(row.cells[1].viewStatus);

  await hs.proof.capture('first-cell-focused', {
    controls: { homeCollection: hs.control.byId('collectionView') },
    images: {
      firstPoster: images[0].locator,
      secondPoster: images[1].locator,
    },
  });

  await hs.remote.press('Right');
  const updatedCollection = await hs.wait.forData(
    () => hs.collection.byId('collectionView').state(),
    value => value.focusedRowIndex === row.index && value.focusedItemIndex === 1,
    { stableMs: 200, description: 'second real content cell focus' },
  );
  const updatedRow = updatedCollection.rows.find(
    candidate => candidate.index === row.index,
  );
  expect(updatedRow).toBeDefined();

  expect(updatedRow!.cells[0].viewStatus).not.toEqual(
    updatedRow!.cells[1].viewStatus,
  );
});
```

## Boot-blocking modal proof

```ts
test('requires an app update', async ({ hs }) => {
  await hs.state.apply('incompatibleVersion');

  const dialog = hs.control.byId('outOfDateDialog');
  const closeButton = hs.control.byId('okButton');
  await dialog.waitFor({ visible: true, timeoutMs: 30_000 });
  await closeButton.waitFor({ visible: true, focused: true });
  await expect(hs.control.byId('dialogMessage')).toBeVisible();

  await hs.proof.capture('incompatible-version', {
    controls: { dialog, closeButton },
    includeLogs: true,
  });
});
```

The application may intentionally remain `booting` or `root-mounted`. The
stable visible modal is the acceptance state.

## Platform-specific purchase coverage

```ts
test.runIf(target.matches({ target: 'web' }))(
  'handles a cancelled purchase',
  async ({ hs }) => {
    await hs.mocks.channelStore.setPurchaseOutcome('cancelled');
    await openPurchaseFlow(hs);
    await hs.wait.forControl({ id: 'purchaseCancelled', visible: true });
  },
);

test.runIf(target.matches({ platform: 'roku', target: 'device' }))(
  'grants entitlement through Roku Pay billing testing',
  async ({ hs }) => {
    await hs.state.apply('rokuBillingTestUser');
    await openPurchaseFlow(hs);
    await hs.remote.press('Select');
    await hs.wait.forControl({
      id: 'subscribedAccount',
      visible: true,
      timeoutMs: 60_000,
    });
  },
);
```

The Roku precondition leases and resets the real test user and backend state.
Never call the browser Channel Store mock helper on a physical Roku.
