import type { HosannaTestClient } from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { hideBrowserElementById } from '../support/browser';
import { openRig } from '../support/rig';

const RIG = 'CollectionViewRepeatFocusHandoverRig';
const COLLECTION_ID = 'repeatFocusHandoverCollection';
const TOP_FIRST_BUTTON_ID = 'repeatFocusHandoverTopButton1';
const BRIDGE_FIRST_BUTTON_ID = 'repeatFocusHandoverBridgeButton1';
const BRIDGE_LAST_BUTTON_ID = 'repeatFocusHandoverBridgeButton4';
const LAST_ROW_INDEX = 3;
const LAST_ITEM_INDEX = 7;

async function waitForCollectionPosition(
  hs: HosannaTestClient,
  rowIndex: number,
  itemIndex?: number,
) {
  return hs.wait.forData(
    () => hs.collection.byId(COLLECTION_ID).state(),
    state =>
      state.focusedRowIndex === rowIndex &&
      (itemIndex === undefined || state.focusedItemIndex === itemIndex),
    {
      timeoutMs: 10_000,
      stableMs: 100,
      description: `repeat handover collection to reach row ${rowIndex}${itemIndex === undefined ? '' : ` item ${itemIndex}`}`,
    },
  );
}

async function expectFocusedId(hs: HosannaTestClient, id: string): Promise<void> {
  const focus = await hs.focus.current();
  expect(focus?.id).toBe(id);
}

test('continues held directions across normal controls and collection boundaries on both axes', async ({ hs }) => {
  await openRig(hs, RIG, TOP_FIRST_BUTTON_ID);
  if (hs.descriptor.browserCdpEndpoint) {
    await hideBrowserElementById(hs, 'cors-warning');
  }
  await hs.wait.forFocus(hs.control.byId(TOP_FIRST_BUTTON_ID));

  await hs.remote.keyDown('Down');
  try {
    await hs.wait.forFocus(hs.control.byId(BRIDGE_FIRST_BUTTON_ID), { timeoutMs: 10_000 });
    const bottom = await waitForCollectionPosition(hs, LAST_ROW_INDEX, 0);
    expect(bottom.totalRowCount).toBe(LAST_ROW_INDEX + 1);
    expect(bottom.rows[LAST_ROW_INDEX].dataSourceRowId).toBe(`repeat-focus-handover-row-${LAST_ROW_INDEX}`);
    await expectFocusedId(hs, COLLECTION_ID);
    await hs.proof.capture('repeat-focus-handover-held-down', {
      description: 'One held Down gesture has crossed both ordinary control rows and reached the final CollectionView row',
      controls: {
        top: hs.control.byId(TOP_FIRST_BUTTON_ID),
        bridge: hs.control.byId(BRIDGE_FIRST_BUTTON_ID),
        collection: hs.control.byId(COLLECTION_ID),
      },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Down');
  }

  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'vertical Down hold release to settle',
  });

  await hs.remote.keyDown('Up');
  try {
    await hs.wait.forFocus(hs.control.byId(TOP_FIRST_BUTTON_ID), { timeoutMs: 10_000 });
    const returned = await waitForCollectionPosition(hs, 0, 0);
    expect(returned.rows[0].dataSourceRowId).toBe('repeat-focus-handover-row-0');
    await expectFocusedId(hs, TOP_FIRST_BUTTON_ID);
    await hs.proof.capture('repeat-focus-handover-held-up', {
      description: 'The held Up gesture has left CollectionView through its authored map and continued to the first normal control',
      controls: {
        top: hs.control.byId(TOP_FIRST_BUTTON_ID),
        bridge: hs.control.byId(BRIDGE_FIRST_BUTTON_ID),
        collection: hs.control.byId(COLLECTION_ID),
      },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Up');
  }

  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'vertical Up hold release to settle',
  });
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId(BRIDGE_FIRST_BUTTON_ID));

  await hs.remote.keyDown('Right');
  try {
    const rightEdge = await waitForCollectionPosition(hs, 0, LAST_ITEM_INDEX);
    expect(rightEdge.rows[0].dataSourceItemCount).toBe(LAST_ITEM_INDEX + 1);
    await expectFocusedId(hs, COLLECTION_ID);
    await hs.proof.capture('repeat-focus-handover-held-right', {
      description: 'One held Right gesture has crossed four normal buttons, entered CollectionView, and reached the row end',
      controls: {
        bridgeStart: hs.control.byId(BRIDGE_FIRST_BUTTON_ID),
        bridgeEnd: hs.control.byId(BRIDGE_LAST_BUTTON_ID),
        collection: hs.control.byId(COLLECTION_ID),
      },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Right');
  }

  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'horizontal Right hold release to settle',
  });

  await hs.remote.keyDown('Left');
  try {
    await hs.wait.forFocus(hs.control.byId(BRIDGE_FIRST_BUTTON_ID), { timeoutMs: 10_000 });
    const leftEdge = await waitForCollectionPosition(hs, 0, 0);
    expect(leftEdge.focusedItemIndex).toBe(0);
    await expectFocusedId(hs, BRIDGE_FIRST_BUTTON_ID);
    await hs.proof.capture('repeat-focus-handover-held-left', {
      description: 'The held Left gesture has left CollectionView through its authored map and continued to the first normal button',
      controls: {
        bridgeStart: hs.control.byId(BRIDGE_FIRST_BUTTON_ID),
        bridgeEnd: hs.control.byId(BRIDGE_LAST_BUTTON_ID),
        collection: hs.control.byId(COLLECTION_ID),
      },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Left');
  }

  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'horizontal Left hold release to settle',
  });

  await hs.remote.keyDown('Right');
  try {
    await waitForCollectionPosition(hs, 0, LAST_ITEM_INDEX);
    await expectFocusedId(hs, COLLECTION_ID);
    await hs.proof.capture('repeat-focus-handover-held-right-again', {
      description: 'A fresh held Right gesture traverses the normal group and CollectionView again after the reverse handover',
      controls: {
        bridgeStart: hs.control.byId(BRIDGE_FIRST_BUTTON_ID),
        collection: hs.control.byId(COLLECTION_ID),
      },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Right');
  }
});
