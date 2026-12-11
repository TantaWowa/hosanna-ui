import {
  RemoteDebugCommand,
  type HosannaCollectionCell,
  type HosannaCollectionState,
  type HosannaTestClient,
} from '@tantawowa/hosanna-tools/testing';
import { test, expect } from '../fixture';
import { waitForText } from '../support/assertions';
import { openRig } from '../support/rig';

const RIG = 'Focus Percentages';
const COLLECTION_ID = 'focusPercentCollection';
const BLUR_TARGET_ID = 'focusPercentBlurTarget';
const CELL_TRACK_WIDTH = 240;
const HEADER_TRACK_WIDTH = 520;
const MID_TRANSITION_LAUNCH_ARGS = { focusPercentSlowTransition: 'true' };

interface FragmentNode {
  id?: string;
  _hid?: string;
  type?: string;
  view?: { scale?: number[] };
  children?: FragmentNode[];
}

function findChild(root: FragmentNode, id: string): FragmentNode | undefined {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const found = findChild(child, id);
    if (found) return found;
  }
  return undefined;
}

function cellFor(state: HosannaCollectionState, row: number, item: number): HosannaCollectionCell {
  const cell = state.rows.find(candidate => candidate.index === row)?.cells.find(
    candidate => candidate.item?.id === `focus-percent-${row}-${item}`,
  );
  if (!cell) throw new Error(`Expected rendered focus-percent cell ${row}/${item}.`);
  return cell;
}

function cellFragment(state: HosannaCollectionState, row: number, item: number): FragmentNode {
  const children = cellFor(state, row, item).children as FragmentNode[] | undefined;
  const fragment = children?.find(child => child.type === 'fragment');
  if (!fragment) throw new Error(`Expected fragment for focus-percent cell ${row}/${item}.`);
  return fragment;
}

function cellFill(state: HosannaCollectionState, row: number, item: number, id: string): FragmentNode {
  const fill = findChild(cellFragment(state, row, item), id);
  if (!fill?._hid) throw new Error(`Expected ${id} in focus-percent cell ${row}/${item}.`);
  return fill;
}

function headerFill(state: HosannaCollectionState, row: number): FragmentNode {
  const header = state.rows.find(candidate => candidate.index === row)?.header as FragmentNode | undefined;
  const fill = header && findChild(header, 'rowFocusFill');
  if (!fill?._hid) throw new Error(`Expected custom rowFocusFill header for row ${row}.`);
  return fill;
}

// Runtime node identities come from semantic row/item discovery. The current test client
// exposes fragment structure but no first-class Rectangle scalar-field inspection helper.
async function width(hs: HosannaTestClient, node: FragmentNode): Promise<number> {
  const fields = await hs.debug.command<{ data: { width: number } }>(RemoteDebugCommand.GetSGViewById, {
    id: node._hid!,
    path: '',
    isFullObject: true,
  });
  return fields.data.width;
}

async function expectWidth(hs: HosannaTestClient, node: FragmentNode, expected: number): Promise<void> {
  const value = await hs.wait.forData(
    () => width(hs, node),
    actual => Math.abs(actual - expected) < 0.01,
    { timeoutMs: 10_000, stableMs: 100, description: `${node.id} width to settle at ${expected}` },
  );
  expect(value).toBeCloseTo(expected, 2);
}

async function text(hs: HosannaTestClient, node: FragmentNode): Promise<string> {
  const fields = await hs.debug.command<{ data: { text: string } }>(RemoteDebugCommand.GetSGViewById, {
    id: node._hid!, path: '', isFullObject: true,
  });
  return fields.data.text;
}

async function expectColor(hs: HosannaTestClient, target: FragmentNode | (() => Promise<FragmentNode>), expected: string): Promise<void> {
  const expectedRgba = expected.length === 7 ? `${expected}FF` : expected;
  const color = await hs.wait.forData(
    async () => {
      const node = typeof target === 'function' ? await target() : target;
      const fields = await hs.debug.command<{ data: { color: string | number } }>(RemoteDebugCommand.GetSGViewById, {
        id: node._hid!,
        path: '',
        isFullObject: true,
      });
      const value = fields.data.color;
      if (typeof value === 'number') {
        return `#${(value >>> 0).toString(16).padStart(8, '0').toUpperCase()}`;
      }
      return (value.length === 7 ? `${value}FF` : value).toUpperCase();
    },
    actual => actual === expectedRgba.toUpperCase(),
    { timeoutMs: 10_000, stableMs: 100, description: `fragment color to settle at ${expected}` },
  );
  expect(color).toBe(expectedRgba.toUpperCase());
}

async function position(hs: HosannaTestClient, row: number, item?: number): Promise<HosannaCollectionState> {
  // Poll only focus indices so native snapshot serialization does not consume the wait budget.
  await hs.wait.forData(
    () => hs.debug.command<{ cv_id: string; focusedRowIndex: number; focusedItemIndex: number }>(
      RemoteDebugCommand.GetRowsSlice,
      { row_indices: [], include_cells: false },
    ),
    state => state.cv_id === COLLECTION_ID && state.focusedRowIndex === row
      && (item === undefined || state.focusedItemIndex === item),
    { timeoutMs: 10_000, stableMs: 150, description: `focus-percent row ${row}, item ${item ?? 'remembered'}` },
  );
  const state = await hs.collection.byId(COLLECTION_ID).state();
  expect(state.focusedRowIndex).toBe(row);
  if (item !== undefined) expect(state.focusedItemIndex).toBe(item);
  return state;
}

async function moveDown(hs: HosannaTestClient, count: number): Promise<void> {
  for (let row = 1; row <= count; row++) {
    await hs.remote.press('Down');
    await position(hs, row);
  }
}

async function focusConfiguredTab(hs: HosannaTestClient): Promise<void> {
  await hs.wait.forFocus(hs.control.byId(COLLECTION_ID));
  const initial = await position(hs, 0, 0);
  await expectWidth(hs, cellFill(initial, 0, 0, 'itemFocusFill'), CELL_TRACK_WIDTH);
  await hs.remote.press('Up');
  await hs.wait.forFocus(hs.control.byId('fragmentConfigured'));
}

for (const mode of ['Configured', 'Callbacks']) {
  test(`interpolates matching cell styles with ${mode}`, async ({ hs }) => {
    await openRig(hs, 'Fragment Animation', COLLECTION_ID, MID_TRANSITION_LAUNCH_ARGS);
    if (mode === 'Callbacks') {
      await focusConfiguredTab(hs);
      await hs.remote.press('Right');
      await hs.wait.forFocus(hs.control.byId('fragmentCallbacks'));
      await hs.remote.press('Select');
      await waitForText(hs, hs.control.byId('fragmentAnimationMode'), 'Fragment animation · Callbacks');
      await hs.wait.forFocus(hs.control.byId('fragmentCallbacks'));
      await hs.remote.press('Down');
    }
    const initial = await position(hs, 0, 0);
    const collection = hs.collection.byId(COLLECTION_ID);
    // Selection can replace the rendered node while retaining the same semantic item.
    const previous = async () => cellFill(await collection.state(), 0, 0, 'surface');
    const next = async () => cellFill(await collection.state(), 0, 1, 'surface');
    const opacity = async (node: FragmentNode): Promise<number> => {
      const fields = await hs.debug.command<{ data: { opacity: number } }>(RemoteDebugCommand.GetSGViewById, {
        id: node._hid!, path: '', isFullObject: true,
      });
      return fields.data.opacity;
    };
    await expectWidth(hs, cellFill(initial, 0, 0, 'itemFocusFill'), CELL_TRACK_WIDTH);
    await expectWidth(hs, cellFill(initial, 0, 1, 'itemFocusFill'), 0);
    await expectWidth(hs, cellFill(initial, 0, 1, 'rowFocusFill'), CELL_TRACK_WIDTH);
    await expectColor(hs, previous, '#12758C');
    await expectColor(hs, next, '#1A2B3E');
    await hs.remote.press('Right');
    const transitioning = cellFill(initial, 0, 1, 'surface');
    await hs.wait.forData(() => opacity(transitioning), value => value > 0.45 && value < 1,
      { timeoutMs: 3000, intervalMs: 20, stableMs: 0, description: 'configured surface opacity to interpolate' });
    const moved = await position(hs, 0, 1);
    await expectWidth(hs, cellFill(moved, 0, 0, 'itemFocusFill'), 0);
    await expectWidth(hs, cellFill(moved, 0, 1, 'itemFocusFill'), CELL_TRACK_WIDTH);
    await expectColor(hs, next, '#12758C');
    await expectColor(hs, previous, '#1A2B3E');
    await hs.remote.press('Select');
    await expectColor(hs, next, '#BD641E');
    await hs.remote.press('Left');
    await position(hs, 0, 0);
    await expectColor(hs, next, '#704D2A');
    await hs.remote.press('Down');
    await position(hs, 1);
    await expectColor(hs, previous, '#423B63');
    await hs.remote.press('Up');
    await position(hs, 0, 0);
    await expectColor(hs, previous, '#12758C');
  });
}

test('shows measured status, rebind, pool and shape results in Review checks', async ({ hs }) => {
  await openRig(hs, 'Fragment Animation', COLLECTION_ID);
  await focusConfiguredTab(hs);
  for (const tab of ['fragmentCallbacks', 'fragmentDataDriven', 'fragmentReview']) {
    await hs.remote.press('Right');
    await hs.wait.forFocus(hs.control.byId(tab));
  }
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('fragmentAnimationMode'), 'Fragment animation · Review checks');
  await hs.wait.forFocus(hs.control.byId('fragmentReview'));
  await waitForText(hs, hs.control.byId('reviewResult'), 'Press OK on Review checks to begin');
  const checks = [
    'Focus footprint', 'Interacted', 'Disabled rebind', 'Error rebind',
    'Selected item data', 'Focused selected item data', 'Pool release', 'Style update', 'Normal shape', 'Focused shape',
  ];
  for (const [index, name] of checks.entries()) {
    await hs.remote.press('Select');
    await waitForText(hs, hs.control.byId('reviewResult'), `PASS  ${index + 1}/10  ${name}`);
  }
  await hs.proof.capture('fragment-animation-review-checks', {
    description: 'Measured shape geometry after all ten lifecycle and status checks',
    controls: { result: hs.control.byId('reviewResult'), actual: hs.control.byId('reviewActual') },
  });
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId(COLLECTION_ID));
  const review = await position(hs, 0, 0);
  const card = review.rows[0].cells.find(cell => cell.item?.id === 'reviewCard');
  if (!card) throw new Error('Expected a visible review card after moving focus into the collection.');
  expect(card).toMatchObject({ translation: [0, 0], cellSize: [400, 144] });
  expect(review.focusIndicator).toMatchObject({ visible: true, translation: card.translation, size: card.cellSize });
  await hs.proof.capture('fragment-animation-review-card-focus', {
    description: 'The focus indicator encloses the review card after replacing rows with a different scroll origin',
    controls: { collection: hs.control.byId(COLLECTION_ID) },
  });
});

test('fills each focused bar to the width bound from its item data', async ({ hs }) => {
  await openRig(hs, 'Fragment Animation', COLLECTION_ID);
  await focusConfiguredTab(hs);
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('fragmentCallbacks'));
  await hs.remote.press('Right');
  await hs.wait.forFocus(hs.control.byId('fragmentDataDriven'));
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('fragmentAnimationMode'), 'Fragment animation · Data-driven callback');
  await hs.wait.forFocus(hs.control.byId('fragmentDataDriven'));
  await hs.remote.press('Down');
  await hs.wait.forFocus(hs.control.byId(COLLECTION_ID));
  const state = await position(hs, 0, 0);
  const bars = ['ocean-1', 'ocean-2', 'ocean-3', 'ember-1', 'orchid-1'].map(itemId => {
    const cell = state.rows.flatMap(row => row.cells).find(candidate => candidate.item?.id === itemId);
    const fragment = (cell?.children as FragmentNode[] | undefined)?.find(child => child.type === 'fragment');
    const fill = fragment && findChild(fragment, 'focusFill');
    if (!fill?._hid) throw new Error(`Expected focusFill for ${itemId}.`);
    return fill;
  });

  await expectWidth(hs, bars[0], 80);
  await expectWidth(hs, bars[1], 0);
  await hs.remote.press('Right');
  await expectWidth(hs, bars[0], 0);
  await expectWidth(hs, bars[1], 160);
  await hs.remote.press('Right');
  await expectWidth(hs, bars[1], 0);
  await expectWidth(hs, bars[2], 240);
  await hs.remote.press('Left');
  await expectWidth(hs, bars[1], 160);
  await hs.remote.press('Left');
  await expectWidth(hs, bars[0], 80);
  await hs.remote.press('Down');
  await expectWidth(hs, bars[0], 0);
  await expectWidth(hs, bars[3], 200);
  await expectColor(hs, bars[3], '#FFAB70');
  await hs.remote.press('Down');
  await expectWidth(hs, bars[3], 0);
  await expectWidth(hs, bars[4], 112);
  await expectColor(hs, bars[4], '#D6A5FF');
});

test('animates only changing item effects while sharing row progress with custom headers', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID, MID_TRANSITION_LAUNCH_ARGS);
  const initial = await position(hs, 0, 0);
  const previous = cellFill(initial, 0, 0, 'itemFocusFill');
  const next = cellFill(initial, 0, 1, 'itemFocusFill');
  const untouched = cellFill(initial, 0, 2, 'itemFocusFill');
  await expectWidth(hs, previous, CELL_TRACK_WIDTH);
  await expectWidth(hs, next, 0);
  await expectWidth(hs, cellFill(initial, 0, 1, 'rowFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, headerFill(initial, 0), HEADER_TRACK_WIDTH);

  await hs.remote.press('Right');
  const fractional = await hs.wait.forData(
    async () => {
      const [previousWidth, nextWidth] = await Promise.all([width(hs, previous), width(hs, next)]);
      return { previous: previousWidth, next: nextWidth };
    },
    sample => sample.previous > 0 && sample.previous < CELL_TRACK_WIDTH &&
      sample.next > 0 && sample.next < CELL_TRACK_WIDTH,
    { timeoutMs: 3_000, intervalMs: 20, stableMs: 0, description: 'both item percentage effects to interpolate' },
  );
  expect(fractional.previous).toBeGreaterThan(0);
  expect(fractional.next).toBeLessThan(CELL_TRACK_WIDTH);
  await expectWidth(hs, previous, 0);
  await expectWidth(hs, next, CELL_TRACK_WIDTH);
  await expectWidth(hs, untouched, 0);
  await expectWidth(hs, headerFill(initial, 0), HEADER_TRACK_WIDTH);

  await hs.remote.press('Down');
  const secondRow = await position(hs, 1);
  await expectWidth(hs, headerFill(secondRow, 0), 0);
  await expectWidth(hs, headerFill(secondRow, 1), HEADER_TRACK_WIDTH);
  await expectWidth(hs, cellFill(secondRow, 0, 1, 'itemFocusFill'), 0);
  await expectWidth(hs, cellFill(secondRow, 1, secondRow.focusedItemIndex, 'itemFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, cellFill(secondRow, 1, 1, 'rowFocusFill'), CELL_TRACK_WIDTH);
  await hs.proof.capture('focus-percent-row-transfer', {
    description: 'Cell and custom-header progress agree after a vertical focus transfer',
    controls: { collection: hs.control.byId(COLLECTION_ID) },
    includeHierarchy: hs.descriptor.target === 'web',
  });
});

test('preserves plain headers, unsupported cells, selection styles, root scaling, and blur restoration', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID);
  await position(hs, 0, 0);
  await moveDown(hs, 2);
  const plain = await position(hs, 2);
  expect(plain.rows.find(row => row.index === 2)?.header).toMatchObject({ type: 'label' });

  await hs.remote.press('Down');
  await position(hs, 3, 0);
  await hs.remote.press('Select');
  await waitForText(hs, hs.control.byId('focusPercentStatus'), /^Selected row 4, cell 1\./);
  const selected = await position(hs, 3, 0);
  await expectColor(hs, cellFill(selected, 3, 0, 'surface'), '#916835');
  await hs.remote.press('Right');
  await position(hs, 3, 1);
  await hs.remote.press('Right');
  const unsupported = await position(hs, 3, 2);
  await expectWidth(hs, cellFill(unsupported, 3, 2, 'itemFocusFill'), 0);
  await expectWidth(hs, cellFill(unsupported, 3, 2, 'rowFocusFill'), 0);
  expect(cellFor(unsupported, 3, 2).viewStatus).toBe('focused');
  expect(cellFor(unsupported, 3, 0).viewStatus).toBe('selected');
  await expectColor(hs, cellFill(unsupported, 3, 2, 'surface'), '#285274');
  await expectColor(hs, cellFill(unsupported, 3, 0, 'surface'), '#704D2A');
  expect(cellFragment(unsupported, 3, 2).view?.scale).toEqual([1.04, 1.04]);

  await hs.remote.press('Right');
  const supported = await position(hs, 3, 3);
  const item = cellFill(supported, 3, 3, 'itemFocusFill');
  const row = cellFill(supported, 3, 3, 'rowFocusFill');
  const header = headerFill(supported, 3);
  await expectWidth(hs, item, CELL_TRACK_WIDTH);
  await hs.remote.press('Play');
  await hs.wait.forFocus(hs.control.byId(BLUR_TARGET_ID));
  await expectWidth(hs, item, 0);
  await expectWidth(hs, row, 0);
  await expectWidth(hs, header, 0);
  const blurred = await hs.collection.byId(COLLECTION_ID).state();
  expect(cellFor(blurred, 3, 3).viewStatus).toBe('focusFootprint');
  expect(cellFor(blurred, 3, 0).viewStatus).toBe('selected');
  await expectColor(hs, cellFill(blurred, 3, 3, 'surface'), '#423B63');
  await expectColor(hs, cellFill(blurred, 3, 0, 'surface'), '#704D2A');

  await hs.remote.press('Play');
  await hs.wait.forFocus(hs.control.byId(COLLECTION_ID));
  const restored = await position(hs, 3, 3);
  await expectWidth(hs, item, CELL_TRACK_WIDTH);
  await expectWidth(hs, row, CELL_TRACK_WIDTH);
  await expectWidth(hs, header, HEADER_TRACK_WIDTH);
  await expectColor(hs, cellFill(restored, 3, 3, 'surface'), '#285274');
  await expectColor(hs, cellFill(restored, 3, 0, 'surface'), '#704D2A');
  await hs.proof.capture('focus-percent-restored-mixed-row', {
    description: 'Supported and unsupported effects coexist with retained selection and framework focus scaling',
    controls: { collection: hs.control.byId(COLLECTION_ID) },
    includeHierarchy: hs.descriptor.target === 'web',
  });
});

test('resets pooled effects after held navigation and works with every indicator transition', async ({ hs }) => {
  for (const transition of ['continuous', 'instant', 'startEnd']) {
    await openRig(hs, RIG, COLLECTION_ID, { focusPercentTransition: transition });
    await position(hs, 0, 0);
    await hs.remote.keyDown('Right');
    try {
      await position(hs, 0, 13);
    } finally {
      await hs.remote.keyUp('Right');
    }
    const horizontal = await position(hs, 0, 13);
    await expectWidth(hs, cellFill(horizontal, 0, 13, 'itemFocusFill'), CELL_TRACK_WIDTH);

    await hs.remote.keyDown('Down');
    try {
      await position(hs, 15);
    } finally {
      await hs.remote.keyUp('Down');
    }
    const last = await position(hs, 15);
    expect(last.totalRowCount).toBe(16);
    await expectWidth(hs, headerFill(last, 15), HEADER_TRACK_WIDTH);
    await expectWidth(hs, cellFill(last, 15, last.focusedItemIndex, 'itemFocusFill'), CELL_TRACK_WIDTH);

    await hs.remote.keyDown('Up');
    try {
      await position(hs, 0);
    } finally {
      await hs.remote.keyUp('Up');
    }
    const restored = await position(hs, 0);
    const focused = restored.focusedItemIndex;
    await expectWidth(hs, cellFill(restored, 0, focused, 'itemFocusFill'), CELL_TRACK_WIDTH);
    await expectWidth(hs, headerFill(restored, 0), HEADER_TRACK_WIDTH);
    const other = restored.rows.find(row => row.index === 0)?.cells.find(cell =>
      cell.item?.id !== `focus-percent-0-${focused}`,
    );
    if (!other) throw new Error('Expected another visible recycled cell in the first row.');
    const fragment = (other.children as FragmentNode[]).find(child => child.type === 'fragment');
    const fill = fragment && findChild(fragment, 'itemFocusFill');
    if (!fill) throw new Error('Expected another recycled item percentage fill.');
    await expectWidth(hs, fill, 0);
  }
}, 180_000);

test('keeps the same focused presentation with percentage delivery disabled for performance comparison', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID, { focusPercentCallbacks: 'off' });
  await position(hs, 0, 0);
  await hs.remote.press('Right');
  const disabled = await position(hs, 0, 1);
  await expectWidth(hs, cellFill(disabled, 0, 1, 'itemFocusFill'), 0);
  await expectWidth(hs, cellFill(disabled, 0, 1, 'rowFocusFill'), 0);
  await expectWidth(hs, headerFill(disabled, 0), 0);
  expect(cellFor(disabled, 0, 1).viewStatus).toBe('focused');
  expect(cellFragment(disabled, 0, 1).view?.scale).toEqual([1.04, 1.04]);
  expect(disabled.totalRowCount).toBe(16);
});

test('resolves exported module callback pointers for cells and custom headers', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID, { focusPercentCallbacks: 'module' });
  const initial = await position(hs, 0, 0);
  await expectWidth(hs, cellFill(initial, 0, 0, 'itemFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, cellFill(initial, 0, 0, 'rowFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, headerFill(initial, 0), HEADER_TRACK_WIDTH);

  await hs.remote.press('Right');
  const moved = await position(hs, 0, 1);
  await expectWidth(hs, cellFill(moved, 0, 0, 'itemFocusFill'), 0);
  await expectWidth(hs, cellFill(moved, 0, 1, 'itemFocusFill'), CELL_TRACK_WIDTH);
  await hs.remote.press('Down');
  const nextRow = await position(hs, 1);
  await expectWidth(hs, cellFill(nextRow, 1, nextRow.focusedItemIndex, 'rowFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, headerFill(nextRow, 1), HEADER_TRACK_WIDTH);
  await expectWidth(hs, headerFill(nextRow, 0), 0);
  await hs.proof.capture('focus-percent-module-pointers', {
    description: 'Exported module callbacks update item, row, and header progress through the public pointer API',
    controls: { collection: hs.control.byId(COLLECTION_ID) },
    includeHierarchy: hs.descriptor.target === 'web',
  });
});

test('supports custom BaseCell consumers and omitted flags through hide and re-entry', async ({ hs }) => {
  await openRig(hs, RIG, COLLECTION_ID, { focusPercentFixture: 'customCells' });
  const initial = await position(hs, 0, 0);
  expect(initial.totalRowCount).toBe(6);
  await expectWidth(hs, cellFill(initial, 0, 0, 'itemFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, cellFill(initial, 0, 0, 'rowFocusFill'), CELL_TRACK_WIDTH);
  await hs.remote.press('Right');
  const moved = await position(hs, 0, 1);
  await expectWidth(hs, cellFill(moved, 0, 0, 'itemFocusFill'), 0);
  await expectWidth(hs, cellFill(moved, 0, 1, 'itemFocusFill'), CELL_TRACK_WIDTH);
  const deliveryLabel = cellFill(moved, 0, 1, 'progressDeliveryCount');
  expect(await text(hs, deliveryLabel)).toMatch(/^Progress deliveries: [1-9]\d*$/);

  await hs.remote.press('Down');
  const omitted = await position(hs, 1);
  const omittedItem = omitted.focusedItemIndex;
  expect(await text(hs, cellFill(omitted, 1, omittedItem, 'supportLabel'))).toBe('BaseCell flags omitted');
  expect(cellFor(omitted, 1, omittedItem).viewStatus).toBe('focused');
  await expectWidth(hs, cellFill(omitted, 1, omittedItem, 'itemFocusFill'), 0);
  await expectWidth(hs, cellFill(omitted, 1, omittedItem, 'rowFocusFill'), 0);

  await hs.remote.keyDown('Down');
  try {
    await position(hs, 5);
  } finally {
    await hs.remote.keyUp('Down');
  }
  const beforeBottomMove = await position(hs, 5);
  const hiddenDeliveries = await text(hs, deliveryLabel);
  await hs.remote.press('Right');
  await position(hs, 5, beforeBottomMove.focusedItemIndex + 1);
  expect(await text(hs, deliveryLabel)).toBe(hiddenDeliveries);

  await hs.remote.keyDown('Up');
  try {
    await position(hs, 0);
  } finally {
    await hs.remote.keyUp('Up');
  }
  const restored = await position(hs, 0);
  await expectWidth(hs, cellFill(restored, 0, restored.focusedItemIndex, 'itemFocusFill'), CELL_TRACK_WIDTH);
  await expectWidth(hs, cellFill(restored, 0, restored.focusedItemIndex, 'rowFocusFill'), CELL_TRACK_WIDTH);
  expect(await text(hs, cellFill(restored, 0, restored.focusedItemIndex, 'progressDeliveryCount'))).toMatch(/^Progress deliveries: [1-9]\d*$/);
}, 120_000);
