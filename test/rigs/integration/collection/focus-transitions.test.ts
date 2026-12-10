import {
  RemoteDebugCommand,
  type HosannaTestClient,
} from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

const RIG = 'Focus Transition Types';
const COLLECTION_ID = 'focusTransitionsCollection';
const CONFIG_LABEL_ID = 'focusTransitionsConfigLabel';
const BLUR_TARGET_ID = 'focusTransitionsBlurTarget';
const SELECTION_STATUS_ID = 'focusTransitionsSelectionStatus';
const MUTATION_ROW_ID = 'focus-transition-runtime-mutation';
const TOTAL_ROW_COUNT = 31;
const LAST_ROW_INDEX = TOTAL_ROW_COUNT - 1;
const SUPPLEMENTARY_HEADER_ROW_INDEX = 12;
const PHYSICAL_PRESS_SETTLE_MS = 200;
const DEVICE_SERIALIZED_ROW_LIMIT = 20;

interface RowsSliceResult {
  totalRowCount: number;
  requestedIndices: number[];
  rows: Array<{
    index: number;
    dataSourceRowId?: string;
  }>;
}

async function waitForPosition(
  hs: HosannaTestClient,
  rowIndex: number,
  itemIndex?: number,
  stableMs = 100,
  timeoutMs = 10_000,
) {
  const collection = hs.collection.byId(COLLECTION_ID);
  return hs.wait.forData(
    () => collection.state(),
    state =>
      state.focusedRowIndex === rowIndex &&
      (itemIndex === undefined || state.focusedItemIndex === itemIndex),
    {
      timeoutMs,
      stableMs,
      description: `focus transition rig to reach row ${rowIndex}${itemIndex === undefined ? '' : ` item ${itemIndex}`}`,
    },
  );
}

async function moveHorizontally(
  hs: HosannaTestClient,
  rowIndex: number,
  toItem: number,
): Promise<void> {
  const initial = await waitForPosition(hs, rowIndex);
  if (initial.focusedItemIndex === toItem) {
    return;
  }
  const direction = toItem > initial.focusedItemIndex ? 1 : -1;
  const key = direction > 0 ? 'Right' : 'Left';
  for (
    let itemIndex = initial.focusedItemIndex + direction;
    itemIndex !== toItem + direction;
    itemIndex += direction
  ) {
    await hs.remote.press(key);
    await waitForPosition(hs, rowIndex, itemIndex);
  }
}

async function exerciseRapidHorizontalTraversal(
  hs: HosannaTestClient,
  rowIndex: number,
  toItem: number,
): Promise<void> {
  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'vertical row transition to settle before rapid horizontal input',
  });
  const initial = await waitForPosition(hs, rowIndex);
  if (initial.focusedItemIndex === toItem) {
    return;
  }
  const direction = toItem > initial.focusedItemIndex ? 1 : -1;
  const key = direction > 0 ? 'Right' : 'Left';
  const keys = Array.from(
    { length: Math.abs(toItem - initial.focusedItemIndex) },
    () => key,
  );
  await hs.remote.pressSequence(keys, PHYSICAL_PRESS_SETTLE_MS);
  await waitForPosition(hs, rowIndex, toItem);
}

async function moveVertically(
  hs: HosannaTestClient,
  fromRow: number,
  toRow: number,
): Promise<void> {
  const key = toRow > fromRow ? 'Down' : 'Up';
  const direction = toRow > fromRow ? 1 : -1;
  for (let rowIndex = fromRow + direction; rowIndex !== toRow + direction; rowIndex += direction) {
    const currentRowIndex = rowIndex - direction;
    if (currentRowIndex === SUPPLEMENTARY_HEADER_ROW_INDEX) {
      // Down exits the current header before moving to the next row. In the reverse direction,
      // Up first enters the current row's header before the next Up moves to the previous row.
      await hs.remote.press(key);
      await hs.wait.forIdle({
        timeoutMs: 10_000,
        stableMs: 100,
        description: `${key} supplementary focus stop in row ${currentRowIndex}`,
      });
    }
    await hs.remote.press(key);
    await waitForPosition(hs, rowIndex);
  }
}

async function expectCollectionFocus(hs: HosannaTestClient): Promise<void> {
  const collection = await hs.control.byId(COLLECTION_ID).state();
  const focus = await hs.wait.forData(
    () => hs.focus.current(),
    value => value?._hid === collection._hid,
    {
      timeoutMs: 10_000,
      stableMs: 100,
      description: 'focus transition rig to transfer focus to its CollectionView',
    },
  );
  expect(focus?._hid).toBe(collection._hid);
}

async function confirmSelection(
  hs: HosannaTestClient,
  sequence: number,
  kind: 'Header' | 'Cell',
  rowIndex: number,
): Promise<void> {
  await hs.remote.pressSequence(['Select'], PHYSICAL_PRESS_SETTLE_MS);
  await waitForText(
    hs,
    hs.control.byId(SELECTION_STATUS_ID),
    `Selection ${sequence} · ${kind} focus confirmed · row ${rowIndex + 1}`,
  );
}

async function holdToBoundary(
  hs: HosannaTestClient,
  key: 'Down' | 'Up',
  rowIndex: number,
): Promise<void> {
  await hs.remote.keyDown(key);
  try {
    // Physical key repeat can take over ten seconds to cross all
    // 31 rows in the reverse direction. Observe the held-key boundary itself,
    // without releasing early or confusing device speed with a focus failure.
    await waitForPosition(hs, rowIndex, undefined, 0, 20_000);
  } finally {
    await hs.remote.keyUp(key);
  }
  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: `${key} hold release to settle on focus-transition row ${rowIndex}`,
  });
  await waitForPosition(hs, rowIndex);
  await expectCollectionFocus(hs);
}

test('supports every CollectionView default plus appearance and reduced-motion launch modes', async ({ hs }) => {
  const defaults = [
    ['continuous', 'CONTINUOUS'],
    ['instant', 'INSTANT'],
    ['startEnd', 'START/END'],
  ] as const;

  for (const [launchValue, label] of defaults) {
    await openRig(hs, RIG, COLLECTION_ID, { focusTransitionDefault: launchValue });
    const state = await waitForPosition(hs, 0, 0);
    expect(state.totalRowCount).toBe(TOTAL_ROW_COUNT);
    expect(state.rows[0].dataSourceRowId).toBe('focus-transition-normal-default');
    expect(state.rows[0].rowLabel).toContain(`default ${label}`);
    expect(state.rows[5].dataSourceRowId).toBe('focus-transition-custom-default');
    expect(state.rows[5].rowLabel).toContain(`default ${label}`);
    await expectCollectionFocus(hs);
  }

  await openRig(hs, RIG, COLLECTION_ID, {
    focusTransitionDefault: 'startEnd',
    focusIndicatorAppearance: 'onTop',
    focusReducedMotion: 'true',
  });
  const reducedState = await waitForPosition(hs, 0, 0);
  await waitForText(hs, hs.control.byId(CONFIG_LABEL_ID), /Default: INSTANT · ON TOP · REDUCED MOTION/);
  expect(reducedState.rows[1].rowLabel).toContain('reduced→instant');
  expect(reducedState.rows[3].rowLabel).toContain('reduced→instant');

  await openRig(hs, RIG, COLLECTION_ID, { focusIndicatorAppearance: 'behind' });
  await waitForPosition(hs, 0, 0);
  await waitForText(hs, hs.control.byId(CONFIG_LABEL_ID), /Default: CONTINUOUS · BEHIND · NORMAL MOTION/);
});

test('settles start/end at the final item before a held key is released', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await waitForPosition(hs, 0, 0);
  await moveVertically(hs, 0, 3);

  await hs.remote.keyDown('Right');
  try {
    const heldAtBoundary = await waitForPosition(hs, 3, 7);
    expect(heldAtBoundary.rows[3].dataSourceRowId).toBe('focus-transition-normal-start-end');
    await expectCollectionFocus(hs);
    await hs.proof.capture('focus-transition-held-boundary', {
      description: 'Start/end focus is settled on the last tile while Right is still held',
      controls: { collection: hs.control.byId(COLLECTION_ID) },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Right');
  }

  await hs.wait.forIdle({ timeoutMs: 10_000, stableMs: 250, description: 'held boundary release to settle' });
  await hs.remote.press('Right');
  await waitForPosition(hs, 3, 7);
  await expectCollectionFocus(hs);
});

test('reanchors custom-row instant focus after held horizontal scrolling settles', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await waitForPosition(hs, 0, 0);
  await moveVertically(hs, 0, 6);

  await hs.remote.keyDown('Right');
  try {
    const heldAtBoundary = await waitForPosition(hs, 6, 7);
    expect(heldAtBoundary.rows[6].dataSourceRowId).toBe('focus-transition-custom-instant');
    await expectCollectionFocus(hs);
    await hs.proof.capture('focus-transition-custom-instant-held-boundary', {
      description: 'Custom-row Instant focus is reanchored on the final tile while Right remains held',
      controls: { collection: hs.control.byId(COLLECTION_ID) },
      includeHierarchy: true,
    });
  } finally {
    await hs.remote.keyUp('Right');
  }

  await hs.wait.forIdle({
    timeoutMs: 10_000,
    stableMs: 250,
    description: 'custom-row instant boundary release to settle',
  });
  await hs.remote.press('Left');
  await waitForPosition(hs, 6, 6);
  await hs.remote.press('Right');
  await waitForPosition(hs, 6, 7);
  await expectCollectionFocus(hs);
});

test('clears hidden and styled state, then exercises mixed per-item overrides', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await waitForPosition(hs, 0, 0);
  await moveVertically(hs, 0, 3);

  await exerciseRapidHorizontalTraversal(hs, 3, 7);
  await moveVertically(hs, 3, 5);
  const visibleAfterHidden = await waitForPosition(hs, 5);
  expect(visibleAfterHidden.rows[4].dataSourceRowId).toBe('focus-transition-hidden-start-end-cleanup');
  expect(visibleAfterHidden.rows[5].dataSourceRowId).toBe('focus-transition-custom-default');

  await moveVertically(hs, 5, 8);
  await hs.remote.press('Right');
  await waitForPosition(hs, 8, 1);
  await moveVertically(hs, 8, 9);
  expect((await waitForPosition(hs, 9)).rows[9].dataSourceRowId)
    .toBe('focus-transition-style-cleanup');

  await moveVertically(hs, 9, 10);
  await moveHorizontally(hs, 10, 3);
  const mixed = await waitForPosition(hs, 10, 3);
  expect(mixed.rows[10].dataSourceRowId).toBe('focus-transition-mixed-items');
  await hs.proof.capture('focus-transition-mixed-item-style', {
    description: 'One pooled indicator uses the fourth item transition and visual-style override',
    controls: { collection: hs.control.byId(COLLECTION_ID) },
    includeHierarchy: true,
  });
  await expectCollectionFocus(hs);
});

interface SurfaceFragment {
  styleKey?: string;
  viewStatus?: string;
  viewsById?: Array<{ key: string; view: { _hid: string } }>;
  children?: SurfaceFragment[];
}

function buttonFragments(node: SurfaceFragment): SurfaceFragment[] {
  if (node.styleKey?.startsWith('cells.focusTransitionButton')) return [node];
  return (node.children ?? []).flatMap(buttonFragments);
}

async function readButtonSurface(hs: HosannaTestClient, fragment: SurfaceFragment) {
  const hid = fragment.viewsById?.find(view => view.key === 'surface')?.view._hid;
  expect(hid).toBeTruthy();
  const result = await hs.debug.command<{ data: { width: number; height: number; uri?: string; color?: string | number; effect?: unknown; loadStatus?: string; loadSync?: boolean; translation: number[] } }>(
    RemoteDebugCommand.GetSGViewById, { id: hid!, path: '', isFullObject: true });
  const color = typeof result.data.color === 'number'
    ? `#${(result.data.color >>> 0).toString(16).padStart(8, '0').toUpperCase()}`
    : result.data.color?.toUpperCase();
  return { hid, ...result.data, color };
}

// Two complete launches include physical Roku debugger snapshots and installer captures.
test('exercises every per-item transition on the button-shaped row', { timeout: 600_000 }, async ({ hs }) => {
  for (const imagesOnly of [false, true]) {
    await openRig(hs, RIG, COLLECTION_ID, imagesOnly ? { focusSurfaceImages: 'true' } : {});
    await waitForPosition(hs, 0, 0);
    await moveVertically(hs, 0, 11);
    const buttonRow = await waitForPosition(hs, 11, 0);
    expect(buttonRow.rows[11].dataSourceRowId).toBe('focus-transition-button-items');
    const mode = await hs.control.byId('focusTransitionsSurfaceMode').state();
    const native = String(mode.state?.text).includes('Effect +');
    if (imagesOnly) expect(native).toBe(false);
    if (hs.config.platform !== 'roku' && !imagesOnly) expect(native).toBe(true);
    const style = native ? 'cells.focusTransitionButton' : 'cells.focusTransitionButtonImage';
    const fragments = async () => buttonFragments(await hs.control.byId(COLLECTION_ID).state() as SurfaceFragment);
    const initial = await fragments();
    expect(initial.length).toBeGreaterThan(2);
    expect(initial.every(fragment => fragment.styleKey === style)).toBe(true);
    const first = await readButtonSurface(hs, initial[0]);
    expect(first).toMatchObject(native
      ? { width: 260, height: 72, color: '#0866C9FF' }
      : { width: 296, height: 108, loadSync: true, loadStatus: 'ready', translation: [-18, -10] });
    if (native) expect(first.effect).toBeTruthy();
    else expect(first.uri).toMatch(/^pkg:\/assets\/generated\/shapes\/.+\.9\.png$/);
    for (let cycle = 0; cycle < 3; cycle++) {
      await moveHorizontally(hs, 11, 2);
      const moved = await fragments();
      expect(moved.filter(fragment => fragment.viewStatus === 'focused')).toHaveLength(1);
      const normal = await readButtonSurface(hs, moved[0]);
      expect(normal.hid).toBe(first.hid);
      expect(normal).toMatchObject(native
        ? { width: 260, height: 72, color: '#17304DFF' }
        : { width: 292, height: 104, loadSync: true, loadStatus: 'ready', translation: [-16, -8] });
      if (!native) expect(normal.uri).not.toBe(first.uri);
      if (cycle < 2) await moveHorizontally(hs, 11, 0);
    }
    await expectCollectionFocus(hs);
    await hs.remote.press('Select');
    await waitForText(hs, hs.control.byId(SELECTION_STATUS_ID), 'Selection 1 · Cell focus confirmed · row 12');
    await hs.proof.capture(imagesOnly ? 'focus-transition-button-images' : 'focus-transition-button-items', {
      description: 'Pooled button surfaces preserve focus, activation and renderer identity through repeated transitions',
      controls: { collection: hs.control.byId(COLLECTION_ID) },
      includeHierarchy: true,
    });
    // Leaving and re-entering the row must restore exactly one focused surface.
    await moveVertically(hs, 11, 10);
    await moveVertically(hs, 10, 11);
    expect((await fragments()).filter(fragment => fragment.viewStatus === 'focused')).toHaveLength(1);
  }
});

for (const transition of ['continuous', 'instant', 'startEnd'] as const) {
  test(`${transition} rows preserve supplementary focus rules through short and held presses`, async ({ hs }) => {
    await openRig(hs, RIG, COLLECTION_ID, { focusTransitionDefault: transition });
    await waitForPosition(hs, 0, 0);
    await moveVertically(hs, 0, SUPPLEMENTARY_HEADER_ROW_INDEX - 1);

    // A short Down into the row stops on its header; short Down/Up within the
    // row continues to alternate between the remembered cell and that header.
    await hs.wait.forIdle({
      timeoutMs: 10_000,
      stableMs: 250,
      description: `${transition} source row to settle before supplementary header entry`,
    });
    await hs.remote.pressSequence(['Down'], PHYSICAL_PRESS_SETTLE_MS);
    const entered = await waitForPosition(hs, SUPPLEMENTARY_HEADER_ROW_INDEX, 0);
    expect(entered.rows[SUPPLEMENTARY_HEADER_ROW_INDEX].dataSourceRowId)
      .toBe('focus-transition-supplementary-header');
    expect(entered.rows[SUPPLEMENTARY_HEADER_ROW_INDEX].rowLabel)
      .toContain('no focus-transition animation');
    await confirmSelection(hs, 1, 'Header', SUPPLEMENTARY_HEADER_ROW_INDEX);

    await hs.remote.pressSequence(['Down'], PHYSICAL_PRESS_SETTLE_MS);
    await waitForPosition(hs, SUPPLEMENTARY_HEADER_ROW_INDEX, 0);
    await confirmSelection(hs, 2, 'Cell', SUPPLEMENTARY_HEADER_ROW_INDEX);
    await hs.remote.pressSequence(['Up'], PHYSICAL_PRESS_SETTLE_MS);
    await waitForPosition(hs, SUPPLEMENTARY_HEADER_ROW_INDEX, 0);
    await confirmSelection(hs, 3, 'Header', SUPPLEMENTARY_HEADER_ROW_INDEX);

    // Held Down starts on the header and crosses every remaining transition
    // row. Held Up then skips that header on the reverse journey.
    await holdToBoundary(hs, 'Down', LAST_ROW_INDEX);
    await confirmSelection(hs, 4, 'Cell', LAST_ROW_INDEX);
    await holdToBoundary(hs, 'Up', 0);
    await confirmSelection(hs, 5, 'Cell', 0);

    // After both holds, ordinary navigation must still stop on the header.
    await moveVertically(hs, 0, SUPPLEMENTARY_HEADER_ROW_INDEX - 1);
    await hs.wait.forIdle({
      timeoutMs: 10_000,
      stableMs: 250,
      description: `${transition} source row to settle after held navigation`,
    });
    await hs.remote.pressSequence(['Down'], PHYSICAL_PRESS_SETTLE_MS);
    await waitForPosition(hs, SUPPLEMENTARY_HEADER_ROW_INDEX, 0);
    await confirmSelection(hs, 6, 'Header', SUPPLEMENTARY_HEADER_ROW_INDEX);

    // Confirm the remembered cell and header are both still reachable after
    // the two long traversals. These are distinct physical focus stops, so
    // observe each before sending the next key.
    await hs.remote.press('Down');
    await waitForPosition(hs, SUPPLEMENTARY_HEADER_ROW_INDEX, 0);
    await confirmSelection(hs, 7, 'Cell', SUPPLEMENTARY_HEADER_ROW_INDEX);
    await hs.remote.press('Up');
    await waitForPosition(hs, SUPPLEMENTARY_HEADER_ROW_INDEX, 0);
    await confirmSelection(hs, 8, 'Header', SUPPLEMENTARY_HEADER_ROW_INDEX);

    await hs.proof.capture(`focus-transition-${transition}-supplementary-lifecycle`, {
      description: `${transition} CollectionView focus transitions preserve README header behavior for short and held vertical input`,
      controls: {
        collection: hs.control.byId(COLLECTION_ID),
        selectionStatus: hs.control.byId(SELECTION_STATUS_ID),
      },
      includeHierarchy: true,
    });
  });
}

test('keeps fixed, hybrid, and sticky transition rows focused through both edges', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await waitForPosition(hs, 0, 0);

  await moveVertically(hs, 0, 15);
  expect((await waitForPosition(hs, 15)).rows[15].dataSourceRowId)
    .toBe('focus-transition-strategy-fixed-start-end');
  await hs.remote.press('Right');
  await waitForPosition(hs, 15, 1);

  await moveVertically(hs, 15, 18);
  expect((await waitForPosition(hs, 18)).rows[18].dataSourceRowId)
    .toBe('focus-transition-strategy-hybrid-start-end');
  await exerciseRapidHorizontalTraversal(hs, 18, 3);

  await moveVertically(hs, 18, LAST_ROW_INDEX);
  await hs.remote.press('Down');
  await waitForPosition(hs, LAST_ROW_INDEX);
  await expectCollectionFocus(hs);
  const bottom = await hs.collection.byId(COLLECTION_ID).state();
  const expectedStickyRowIds = [
    'focus-transition-sticky-continuous',
    'focus-transition-sticky-continuous-child',
    'focus-transition-sticky-continuous-content-portrait',
    'focus-transition-sticky-continuous-content-square',
    'focus-transition-sticky-instant',
    'focus-transition-sticky-instant-child',
    'focus-transition-sticky-instant-content-wide',
    'focus-transition-sticky-instant-content-square',
    'focus-transition-sticky-start-end',
    'focus-transition-sticky-start-end-child',
    'focus-transition-sticky-start-end-content-portrait',
    'focus-transition-sticky-start-end-content-wide',
  ];
  expect(bottom.totalRowCount).toBe(TOTAL_ROW_COUNT);
  if (hs.descriptor.target === 'web') {
    expect(bottom.rowsTruncatedInPayload).toBe(false);
    expect(bottom.serializedRowCount).toBe(TOTAL_ROW_COUNT);
    expect(bottom.rows.slice(19).map(row => row.dataSourceRowId)).toEqual(expectedStickyRowIds);
  } else {
    expect(bottom.rowsTruncatedInPayload).toBe(true);
    expect(bottom.serializedRowCount).toBe(DEVICE_SERIALIZED_ROW_LIMIT);
    expect(bottom.rows).toHaveLength(DEVICE_SERIALIZED_ROW_LIMIT + 1);
    expect(bottom.rows[DEVICE_SERIALIZED_ROW_LIMIT]).toMatchObject({
      index: DEVICE_SERIALIZED_ROW_LIMIT,
      id: '__truncated__',
      type: 'row',
      label: '[11 more rows — device limit]',
    });

    const stickyRowIndices = expectedStickyRowIds.map((_, index) => index + 19);
    const stickyRows = await hs.debug.command<RowsSliceResult>(
      RemoteDebugCommand.GetRowsSlice,
      {
        cv_hid: bottom._hid,
        row_indices: stickyRowIndices,
        include_cells: false,
      },
    );
    expect(stickyRows.totalRowCount).toBe(TOTAL_ROW_COUNT);
    expect(stickyRows.requestedIndices).toEqual(stickyRowIndices);
    expect(stickyRows.rows.map(row => row.index)).toEqual(stickyRowIndices);
    expect(stickyRows.rows.map(row => row.dataSourceRowId)).toEqual(expectedStickyRowIds);
  }

  await moveVertically(hs, LAST_ROW_INDEX, 0);
  await hs.remote.press('Up');
  await waitForPosition(hs, 0);
  await expectCollectionFocus(hs);
});

test('inserts and removes a row while a transition is active without losing focus', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await waitForPosition(hs, 0, 0);
  await moveVertically(hs, 0, 18);

  await hs.remote.press('Right');
  await waitForPosition(hs, 18, 1);
  await hs.remote.press('InstantReplay');
  const inserted = await hs.wait.forData(
    () => hs.collection.byId(COLLECTION_ID).state(),
    state => state.totalRowCount === TOTAL_ROW_COUNT + 1 &&
      state.rows[19]?.dataSourceRowId === MUTATION_ROW_ID,
    { timeoutMs: 10_000, stableMs: 100, description: 'runtime transition row insertion' },
  );
  expect(inserted.focusedRowIndex).toBe(18);
  expect(inserted.rows[18].dataSourceRowId).toBe('focus-transition-strategy-hybrid-start-end');
  await expectCollectionFocus(hs);

  await hs.remote.press('Right');
  await waitForPosition(hs, 18, 2);
  await hs.remote.press('InstantReplay');
  const removed = await hs.wait.forData(
    () => hs.collection.byId(COLLECTION_ID).state(),
    state => state.totalRowCount === TOTAL_ROW_COUNT &&
      !state.rows.some(row => row.dataSourceRowId === MUTATION_ROW_ID),
    { timeoutMs: 10_000, stableMs: 100, description: 'runtime transition row removal' },
  );
  expect(removed.focusedRowIndex).toBe(18);
  await expectCollectionFocus(hs);
});

test('clears a held start/end transition on blur and restores the same CollectionView position', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await waitForPosition(hs, 0, 0);
  await moveVertically(hs, 0, 3);

  await hs.remote.keyDown('Right');
  let itemAtBlur = 0;
  try {
    await hs.wait.forData(
      () => hs.collection.byId(COLLECTION_ID).state(),
      state => state.focusedRowIndex === 3 && state.focusedItemIndex > 0,
      { timeoutMs: 10_000, description: 'start/end movement before blur' },
    );
    await hs.remote.press('Play');
    await hs.wait.forFocus(hs.control.byId(BLUR_TARGET_ID), { timeoutMs: 10_000 });
    itemAtBlur = (await hs.collection.byId(COLLECTION_ID).state()).focusedItemIndex;
  } finally {
    await hs.remote.keyUp('Right');
  }

  await hs.remote.press('Play');
  await hs.wait.forFocus(hs.control.byId(COLLECTION_ID), { timeoutMs: 10_000 });
  const restored = await waitForPosition(hs, 3, itemAtBlur);
  expect(restored.rows[3].dataSourceRowId).toBe('focus-transition-normal-start-end');
  await expectCollectionFocus(hs);
  await hs.proof.capture('focus-transition-blur-reentry', {
    description: 'Play blurs during a held start/end transition and restores the same focused tile',
    controls: {
      collection: hs.control.byId(COLLECTION_ID),
      blurTarget: hs.control.byId(BLUR_TARGET_ID),
    },
    includeHierarchy: true,
  });
});
