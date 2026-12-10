/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Direction } from '@hs-src/hosanna-bridge-core/api';
import { FocusManager } from '@hs-src/hosanna-bridge-lib/FocusManager';
import { NativeKeyInputSequencer } from '@hs-src/hosanna-ui/lib/input/NativeKeyInputSequencer';
import { KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import type { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { ButtonView } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroupView } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroupView } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { CollectionViewSupplementaryView } from './CollectionViewSupplementaryView';
import type { CollectionViewView } from './CollectionView';
import {
  captureRuntimeState,
  createRealCollection,
  prepareContractRuntime,
  settleCollectionViewWithTrace,
} from '../../test/collection-view-contracts/runtime-harness';
import type { RuntimeStateSignature } from '../../test/collection-view-contracts/runtime-harness';

const LONG_PRESS_THRESHOLD_MS = 500;
const LONG_PRESS_UPDATE_INTERVAL_MS = 100;
const collectionViewSource = readFileSync(resolve(__dirname, 'CollectionView.ts'), 'utf8');

describe('CollectionView Roku long-press source contract', () => {
  it('keeps the boundary direction check free of runtime enum lookups', () => {
    // Direction is a TypeScript-only contract in Roku output. Accessing
    // NavigationDirection.None generates an invalid module dereference on device.
    expect(collectionViewSource).toContain("if (direction === 'none') return false;");
    expect(collectionViewSource).not.toContain('NavigationDirection.None');
  });

  it('guards non-view focus targets before view comparisons', () => {
    const methodStart = collectionViewSource.indexOf('private hasExplicitLongPressFocusHandoff');
    const methodEnd = collectionViewSource.indexOf('private handleCollectionInputKey', methodStart);
    const methodSource = collectionViewSource.slice(methodStart, methodEnd);
    const typeGuard = "if (!target || typeof target !== 'object') return false;";
    const identityCheck = 'if (target === this || this.containsChild';

    expect(methodStart).toBeGreaterThan(-1);
    expect(methodSource).toContain(typeGuard);
    expect(methodSource.indexOf(typeGuard)).toBeLessThan(methodSource.indexOf(identityCheck));
    expect(methodSource).not.toContain('target === NextViewFocus.');
  });
});

interface ScheduledTimer {
  callback: () => void;
  dueAt: number;
  id: number;
}

interface DispatchedInput {
  focusId: string | undefined;
  frames: RuntimeStateSignature[];
  keyState: KeyState;
  preventDefault: boolean;
  settledIndices: [number, number];
}

interface FocusTopology {
  collectionView: CollectionViewView;
  focusManager: FocusManager;
}

type RowSupplementaryConfiguration = 'none' | 'header' | 'footer' | 'header-and-footer';

interface CollectionFixtureOptions {
  itemCount?: number;
  rowSupplementaries?: readonly RowSupplementaryConfiguration[];
}

/**
 * Deterministic native-key clock. It runs the real NativeKeyInputSequencer but lets
 * each test advance exactly one physical hold threshold/update at a time.
 */
class HeldKeyDriver {
  readonly dispatched: DispatchedInput[] = [];

  private nextTimerId = 1;
  private now = 0;
  private timers: ScheduledTimer[] = [];
  private readonly sequencer: NativeKeyInputSequencer;

  constructor(
    private readonly topology: FocusTopology,
    private readonly settleAfterDispatch = true,
  ) {
    this.sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'collection-focus-handoff-regression',
      now: () => this.now,
      longPressDuration: LONG_PRESS_THRESHOLD_MS,
      longPressUpdateInterval: LONG_PRESS_UPDATE_INTERVAL_MS,
      setTimeout: (callback, delay) => {
        const timer = {
          callback,
          dueAt: this.now + delay,
          id: this.nextTimerId++,
        };
        this.timers.push(timer);
        return timer.id;
      },
      clearTimeout: (timerId) => {
        this.timers = this.timers.filter((timer) => timer.id !== timerId);
      },
      dispatch: (event) => this.dispatch(event),
    });
  }

  press(rawKey: 'up' | 'down' | 'left' | 'right'): void {
    expect(this.sequencer.onKeyEvent(rawKey, true)).toBe(true);
  }

  triggerLongPress(): void {
    this.advanceBy(LONG_PRESS_THRESHOLD_MS);
  }

  repeatOnce(): void {
    this.advanceBy(LONG_PRESS_UPDATE_INTERVAL_MS);
  }

  release(rawKey: 'up' | 'down' | 'left' | 'right'): void {
    expect(this.sequencer.onKeyEvent(rawKey, false)).toBe(true);
  }

  tickCollection(milliseconds: number): void {
    (this.topology.collectionView as any)._tick(milliseconds);
  }

  settleCollection(): RuntimeStateSignature[] {
    return settleCollectionViewWithTrace(this.topology.collectionView as any);
  }

  private advanceBy(milliseconds: number): void {
    const targetTime = this.now + milliseconds;
    while (true) {
      this.timers.sort((left, right) => left.dueAt - right.dueAt || left.id - right.id);
      const timer = this.timers[0];
      if (!timer || timer.dueAt > targetTime) break;
      this.timers.shift();
      this.now = timer.dueAt;
      timer.callback();
    }
    this.now = targetTime;
  }

  private dispatch(event: HsInputEvent): void {
    this.topology.focusManager.handleInputEvent(event);
    const frames = this.settleAfterDispatch
      ? settleCollectionViewWithTrace(this.topology.collectionView as any)
      : [captureRuntimeState(this.topology.collectionView as any)];
    this.dispatched.push({
      focusId: this.topology.focusManager.focusedView?.id,
      frames,
      keyState: event.keyState,
      preventDefault: event.preventDefault,
      settledIndices: [...this.topology.collectionView.focusedIndices],
    });
  }
}

beforeAll(() => {
  prepareContractRuntime();
});

beforeEach(() => {
  AppUtils.register('measurementUtils', {
    getTextSize: vi.fn(() => ({ width: 100, height: 50 })),
  });
  AppUtils.register('notificationCenter', {
    dispatch: vi.fn(),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  });
});

function makeButton(id: string): ButtonView {
  const button = new ButtonView();
  button.id = id;
  button.text = id;
  return button;
}

function createCollectionView(
  id: string,
  rowCount: number,
  itemCountOrOptions: number | CollectionFixtureOptions,
): CollectionViewView {
  const options = typeof itemCountOrOptions === 'number'
    ? { itemCount: itemCountOrOptions }
    : itemCountOrOptions;
  const itemCount = options.itemCount ?? 8;
  const rowSupplementaries = options.rowSupplementaries ?? [];
  const { collectionView } = createRealCollection(
    'floating',
    Array.from({ length: rowCount }, (_, rowIndex) => ({
      id: `${id}-row-${rowIndex}`,
      itemCount,
      settings: {
        rowType: 'HorizontalRow',
        height: 120,
        cellSize: [100, 80],
        spacing: 10,
        contentOffset: [0, 0],
        viewportWidth: 800,
        screenPosition: [0, 0],
        headerSettings: rowSupplementaries[rowIndex] === 'header' ||
          rowSupplementaries[rowIndex] === 'header-and-footer'
          ? { headerAppearance: 'onTop', height: 36, isFocusable: true }
          : { headerAppearance: 'none', height: 0 },
        footerSettings: rowSupplementaries[rowIndex] === 'footer' ||
          rowSupplementaries[rowIndex] === 'header-and-footer'
          ? { footerAppearance: 'onTop', height: 24 }
          : { footerAppearance: 'none', height: 0 },
        focusSettings: { feedbackOffsets: [0, 0, 0, 0] },
      },
    })),
  );
  collectionView.id = id;
  collectionView.viewportHeight = 360;
  collectionView.fastScrollDuration = 100;
  collectionView.invalidateRowLayout(0, true);
  for (const [rowIndex, supplementaryConfiguration] of rowSupplementaries.entries()) {
    const row = collectionView.rows[rowIndex];
    if (!row) continue;
    if (supplementaryConfiguration === 'header' || supplementaryConfiguration === 'header-and-footer') {
      const header = new CollectionViewSupplementaryView();
      header.configure(
        row,
        'header',
        { headerAppearance: 'onTop', height: 36, isFocusable: true },
        '',
        {} as any,
      );
      row.layout.headerSupplementaryView = header;
    }
    if (supplementaryConfiguration === 'footer' || supplementaryConfiguration === 'header-and-footer') {
      const footer = new CollectionViewSupplementaryView();
      footer.configure(
        row,
        'footer',
        { footerAppearance: 'onTop', height: 24 },
        '',
        {} as any,
      );
      row.layout.footerSupplementaryView = footer;
    }
  }
  return collectionView as CollectionViewView;
}

function wireTopology(
  GroupClass: typeof HGroupView | typeof VGroupView,
  collectionView: CollectionViewView,
  controls: Array<ButtonView | CollectionViewView>,
): FocusTopology {
  const focusManager = new FocusManager();
  focusManager.setNavigationRepeatInterval(0);
  AppUtils.register('focusManager', focusManager);

  const root = new BaseView<ViewState>();
  root.id = 'focus-handoff-root';
  const group = new GroupClass();
  group.id = 'focus-handoff-group';

  for (const view of [group, ...controls]) {
    (view as any).focusManager = focusManager;
    root.addSubView(view as any);
  }

  (group as any).children = controls;
  (group as any).childrenById = Object.fromEntries(controls.map((view) => [view.id, view]));
  group.parent = root;
  (root as any).children = [group];
  (root as any).childrenById = { [group.id]: group };
  for (const view of controls) {
    view.parent = group;
  }

  return { collectionView, focusManager };
}

function setCollectionFocusMap(
  collectionView: CollectionViewView,
  nextFocusMap: Partial<Record<Direction, string>>,
): void {
  (collectionView as any).state = {
    ...(collectionView as any).state,
    nextFocusMap,
  };
}

function expectOnlyOneLongPressEnd(driver: HeldKeyDriver): void {
  expect(driver.dispatched.filter(({ keyState }) => keyState === KeyState.LongPressEnd)).toHaveLength(1);
}

function expectKeyStates(driver: HeldKeyDriver, expected: KeyState[]): void {
  expect(driver.dispatched.map(({ keyState }) => keyState)).toEqual(expected);
}

function expectKeyStatesSince(driver: HeldKeyDriver, startIndex: number, expected: KeyState[]): void {
  expect(driver.dispatched.slice(startIndex).map(({ keyState }) => keyState)).toEqual(expected);
}

function tickUntilInteriorRow(
  driver: HeldKeyDriver,
  collectionView: CollectionViewView,
  startRow: number,
): number {
  const lastRow = collectionView.rows.length - 1;
  for (let frame = 0; frame < 100; frame++) {
    driver.tickCollection(5);
    const rowIndex = collectionView.focusedIndices[0];
    if (rowIndex > startRow && rowIndex < lastRow) {
      expect(collectionView.focusedIndices[1]).toBe(0);
      return rowIndex;
    }
  }
  throw new Error(
    `CollectionView did not expose an interior row while moving from ${startRow} to ${lastRow}; ` +
    `focused=${collectionView.focusedIndices.join(',')}`,
  );
}

function tickUntilEarlierInteriorRow(
  driver: HeldKeyDriver,
  collectionView: CollectionViewView,
  startRow: number,
): number {
  for (let frame = 0; frame < 100; frame++) {
    driver.tickCollection(5);
    const rowIndex = collectionView.focusedIndices[0];
    if (rowIndex > 0 && rowIndex < startRow) {
      expect(collectionView.focusedIndices[1]).toBe(0);
      return rowIndex;
    }
  }
  throw new Error(
    `CollectionView did not expose an earlier interior row while moving up from ${startRow}; ` +
    `focused=${collectionView.focusedIndices.join(',')}`,
  );
}

function releaseAndExpectStableInteriorRow(
  driver: HeldKeyDriver,
  collectionView: CollectionViewView,
  rawKey: 'up' | 'down',
): number {
  driver.release(rawKey);
  driver.settleCollection();
  const stopped = collectionView.focusedIndices[0];
  expect(stopped).toBeGreaterThan(0);
  expect(stopped).toBeLessThan(collectionView.rows.length - 1);
  expect(collectionView.focusedIndices[1]).toBe(0);
  const stoppedIndices = [...collectionView.focusedIndices];
  driver.tickCollection(1000);
  driver.settleCollection();
  expect(collectionView.focusedIndices).toEqual(stoppedIndices);
  return stopped;
}

function expectRealSupplementaryFixture(
  collectionView: CollectionViewView,
  rowSupplementaries: readonly RowSupplementaryConfiguration[],
): ReturnType<typeof vi.spyOn>[] {
  const footerFocusSpies: ReturnType<typeof vi.spyOn>[] = [];
  for (const [rowIndex, configuration] of rowSupplementaries.entries()) {
    const layout = collectionView.rows[rowIndex]!.layout;
    const expectsHeader = configuration === 'header' || configuration === 'header-and-footer';
    const expectsFooter = configuration === 'footer' || configuration === 'header-and-footer';
    expect(layout.headerSupplementaryView?.canReceiveFocus() ?? false).toBe(expectsHeader);
    expect(layout.footerSupplementaryView?.canReceiveFocus() ?? false).toBe(false);
    expect(layout.footerSupplementaryView !== undefined).toBe(expectsFooter);
    if (layout.footerSupplementaryView) {
      footerFocusSpies.push(vi.spyOn(layout.footerSupplementaryView, 'setFocused'));
    }
  }
  return footerFocusSpies;
}

const LIFECYCLE_FIXTURES: ReadonlyArray<{
  name: string;
  rowSupplementaries: readonly RowSupplementaryConfiguration[];
}> = [
  {
    name: 'plain rows',
    rowSupplementaries: Array.from({ length: 12 }, () => 'none' as const),
  },
  {
    name: 'focusable headers on every row',
    rowSupplementaries: Array.from({ length: 12 }, () => 'header' as const),
  },
  {
    name: 'passive footers on every row',
    rowSupplementaries: Array.from({ length: 12 }, () => 'footer' as const),
  },
  {
    name: 'focusable headers and passive footers on every row',
    rowSupplementaries: Array.from({ length: 12 }, () => 'header-and-footer' as const),
  },
  {
    name: 'interleaved none/header/footer/header+footer rows',
    rowSupplementaries: [
      'none', 'header', 'footer', 'header-and-footer',
      'footer', 'none', 'header-and-footer', 'header',
      'header-and-footer', 'footer', 'header', 'none',
    ],
  },
];

describe('CollectionView held directional focus handoff', () => {
  it('adopts a held Down/Up lifecycle, traverses real rows, and continues through a VGroup focus map', () => {
    const aboveFirst = makeButton('above-first');
    const aboveLast = makeButton('above-last');
    const collectionView = createCollectionView('vertical-collection', 3, 2);
    const belowFirst = makeButton('below-first');
    const belowLast = makeButton('below-last');
    const topology = wireTopology(
      VGroupView,
      collectionView,
      [aboveFirst, aboveLast, collectionView, belowFirst, belowLast],
    );
    setCollectionFocusMap(collectionView, {
      [Direction.Up]: aboveLast.id,
      [Direction.Down]: belowFirst.id,
    });

    topology.focusManager.setFocus(aboveFirst);
    const down = new HeldKeyDriver(topology);
    down.press('down');
    expect(topology.focusManager.focusedView).toBe(aboveFirst);

    down.triggerLongPress();
    expect(topology.focusManager.focusedView).toBe(aboveLast);
    down.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 0]);

    down.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices[0]).toBe(2);
    expect(collectionView.rows[2]?.focusedIndex).toBe(collectionView.focusedIndices[1]);
    expect([...new Set(down.dispatched.at(-1)!.frames.map(({ focus }) => focus[0]))]).toEqual([0, 1, 2]);

    down.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(belowFirst);
    down.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(belowLast);

    const beforeDownRelease = [...collectionView.focusedIndices];
    down.release('down');
    expect(topology.focusManager.focusedView).toBe(belowLast);
    expect(collectionView.focusedIndices).toEqual(beforeDownRelease);
    expectOnlyOneLongPressEnd(down);

    const up = new HeldKeyDriver(topology);
    up.press('up');
    up.triggerLongPress();
    expect(topology.focusManager.focusedView).toBe(belowFirst);
    up.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices[0]).toBe(2);

    up.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices[0]).toBe(0);
    expect(collectionView.rows[0]?.focusedIndex).toBe(collectionView.focusedIndices[1]);
    expect([...new Set(up.dispatched.at(-1)!.frames.map(({ focus }) => focus[0]))]).toEqual([2, 1, 0]);

    up.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(aboveLast);
    up.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(aboveFirst);

    const beforeUpRelease = [...collectionView.focusedIndices];
    up.release('up');
    expect(topology.focusManager.focusedView).toBe(aboveFirst);
    expect(collectionView.focusedIndices).toEqual(beforeUpRelease);
    expectOnlyOneLongPressEnd(up);
  });

  it('continues one held Right/Left lifecycle across real HorizontalRow items and an HGroup', () => {
    const leftFirst = makeButton('left-first');
    const leftLast = makeButton('left-last');
    const collectionView = createCollectionView('horizontal-collection', 1, 4);
    const rightFirst = makeButton('right-first');
    const rightLast = makeButton('right-last');
    const topology = wireTopology(
      HGroupView,
      collectionView,
      [leftFirst, leftLast, collectionView, rightFirst, rightLast],
    );
    setCollectionFocusMap(collectionView, {
      [Direction.Left]: leftLast.id,
      [Direction.Right]: rightFirst.id,
    });

    topology.focusManager.setFocus(leftFirst);
    const right = new HeldKeyDriver(topology);
    right.press('right');
    right.triggerLongPress();
    expect(topology.focusManager.focusedView).toBe(leftLast);
    right.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 0]);

    right.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 3]);
    expect(collectionView.rows[0]?.focusedIndex).toBe(3);
    expect([...new Set(right.dispatched.at(-1)!.frames.map(({ focus }) => focus[1]))]).toEqual([0, 1, 2, 3]);

    right.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(rightFirst);
    right.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(rightLast);
    const beforeRightRelease = [...collectionView.focusedIndices];
    right.release('right');
    expect(topology.focusManager.focusedView).toBe(rightLast);
    expect(collectionView.focusedIndices).toEqual(beforeRightRelease);
    expectOnlyOneLongPressEnd(right);

    const left = new HeldKeyDriver(topology);
    left.press('left');
    left.triggerLongPress();
    expect(topology.focusManager.focusedView).toBe(rightFirst);
    left.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 3]);

    left.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 0]);
    expect(collectionView.rows[0]?.focusedIndex).toBe(0);
    expect([...new Set(left.dispatched.at(-1)!.frames.map(({ focus }) => focus[1]))]).toEqual([3, 2, 1, 0]);

    left.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(leftLast);
    left.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(leftFirst);
    const beforeLeftRelease = [...collectionView.focusedIndices];
    left.release('left');
    expect(topology.focusManager.focusedView).toBe(leftFirst);
    expect(collectionView.focusedIndices).toEqual(beforeLeftRelease);
    expectOnlyOneLongPressEnd(left);
  });

  it('admits only FocusManager-paced updates for inbound adoption and outbound handoff', () => {
    const before = makeButton('paced-before');
    const collectionView = createCollectionView('paced-collection', 1, 3);
    const after = makeButton('paced-after');
    const topology = wireTopology(HGroupView, collectionView, [before, collectionView, after]);
    setCollectionFocusMap(collectionView, { [Direction.Right]: after.id });
    topology.focusManager.setNavigationRepeatInterval(180);
    const navigate = vi.spyOn(topology.focusManager, 'focusOnNextControlInDirection');
    topology.focusManager.setFocus(before);

    const right = new HeldKeyDriver(topology);
    right.press('right');
    right.triggerLongPress();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 0]);

    // The sequencer updates every 100 ms, below FocusManager's 180 ms cadence.
    // This tick bubbles as ordinary input and CollectionView contains it.
    right.repeatOnce();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(right.dispatched.at(-1)).toMatchObject({
      keyState: KeyState.LongPressUpdate,
      preventDefault: true,
      settledIndices: [0, 0],
    });

    // At 200 ms the accepted tick is marked for focus resolution, so the collection
    // adopts the already-active physical hold and traverses its real row.
    right.repeatOnce();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 2]);

    // The next throttled update is contained; the following accepted tick hands the
    // same gesture to the authored external edge.
    right.repeatOnce();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(topology.focusManager.focusedView).toBe(collectionView);
    right.repeatOnce();
    expect(navigate).toHaveBeenCalledTimes(3);
    expect(topology.focusManager.focusedView).toBe(after);

    right.release('right');
    expect(topology.focusManager.focusedView).toBe(after);
    expect(collectionView.focusedIndices).toEqual([0, 2]);
    expectOnlyOneLongPressEnd(right);
  });

  it('contains held repeats at a CollectionView boundary when no nextFocusMap edge is authored', () => {
    const collectionView = createCollectionView('contained-collection', 1, 4);
    const topology = wireTopology(HGroupView, collectionView, [collectionView]);
    const dispatchInputEvent = vi.spyOn(
      (collectionView as any).eventDispatcher,
      'dispatchInputEvent',
    );
    topology.focusManager.setFocus(collectionView);

    const right = new HeldKeyDriver(topology);
    right.press('right');
    right.triggerLongPress();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 3]);
    const dispatchCountAtBoundary = dispatchInputEvent.mock.calls.length;
    expect(dispatchCountAtBoundary).toBeGreaterThan(0);

    right.repeatOnce();
    right.repeatOnce();
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 3]);
    const boundaryUpdates = right.dispatched.filter(({ keyState }) => keyState === KeyState.LongPressUpdate);
    expect(boundaryUpdates).toHaveLength(2);
    expect(boundaryUpdates.every(({ preventDefault }) => preventDefault)).toBe(true);
    expect(dispatchInputEvent).toHaveBeenCalledTimes(dispatchCountAtBoundary);

    right.release('right');
    expect(topology.focusManager.focusedView).toBe(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 3]);
    expectOnlyOneLongPressEnd(right);
  });
});

describe('CollectionView held directional start/stop lifecycle', () => {
  it.each(LIFECYCLE_FIXTURES)(
    'starts and releases wholly inside a collection with $name, then accepts a fresh hold',
    ({ name, rowSupplementaries }) => {
      const collectionView = createCollectionView(`inside-${name}`, rowSupplementaries.length, {
        itemCount: 3,
        rowSupplementaries,
      });
      const topology = wireTopology(VGroupView, collectionView, [collectionView]);
      const footerFocusSpies = expectRealSupplementaryFixture(collectionView, rowSupplementaries);
      topology.focusManager.setFocus(collectionView);
      const down = new HeldKeyDriver(topology, false);

      down.press('down');
      down.triggerLongPress();
      expect(topology.focusManager.focusedView).toBe(collectionView);
      const firstInteriorRow = tickUntilInteriorRow(down, collectionView, 0);
      expect(firstInteriorRow).toBeLessThan(collectionView.rows.length - 1);
      down.repeatOnce();
      expect(collectionView.focusedIndices[0]).toBe(firstInteriorRow);
      const firstStoppedRow = releaseAndExpectStableInteriorRow(down, collectionView, 'down');
      expect(firstStoppedRow).toBeGreaterThanOrEqual(firstInteriorRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStates(down, [
        KeyState.None,
        KeyState.LongPress,
        KeyState.LongPressUpdate,
        KeyState.LongPressEnd,
      ]);

      const secondHoldStart = down.dispatched.length;
      down.press('down');
      down.triggerLongPress();
      const secondInteriorRow = tickUntilInteriorRow(down, collectionView, firstStoppedRow);
      expect(secondInteriorRow).toBeGreaterThan(firstStoppedRow);
      down.repeatOnce();
      expect(collectionView.focusedIndices[0]).toBe(secondInteriorRow);
      const secondStoppedRow = releaseAndExpectStableInteriorRow(down, collectionView, 'down');
      expect(secondStoppedRow).toBeGreaterThanOrEqual(secondInteriorRow);
      expect(secondStoppedRow).toBeGreaterThan(firstStoppedRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStatesSince(
        down,
        secondHoldStart,
        [KeyState.None, KeyState.LongPress, KeyState.LongPressUpdate, KeyState.LongPressEnd],
      );
      expect(down.dispatched.filter(({ keyState }) => keyState === KeyState.LongPressEnd)).toHaveLength(2);
      for (const footerFocus of footerFocusSpies) expect(footerFocus).not.toHaveBeenCalled();
    },
  );

  it.each(LIFECYCLE_FIXTURES)(
    'enters a collection with $name during a hold, releases inside, then accepts a fresh hold',
    ({ name, rowSupplementaries }) => {
      const before = makeButton(`before-${name}`);
      const collectionView = createCollectionView(`entered-${name}`, rowSupplementaries.length, {
        itemCount: 3,
        rowSupplementaries,
      });
      const after = makeButton(`after-${name}`);
      const topology = wireTopology(VGroupView, collectionView, [before, collectionView, after]);
      const footerFocusSpies = expectRealSupplementaryFixture(collectionView, rowSupplementaries);
      topology.focusManager.setFocus(before);
      const down = new HeldKeyDriver(topology, false);

      down.press('down');
      down.triggerLongPress();
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expect(collectionView.focusedIndices).toEqual([0, 0]);
      down.repeatOnce();
      const firstInteriorRow = tickUntilInteriorRow(down, collectionView, 0);
      expect(firstInteriorRow).toBeLessThan(collectionView.rows.length - 1);
      const firstStoppedRow = releaseAndExpectStableInteriorRow(down, collectionView, 'down');
      expect(firstStoppedRow).toBeGreaterThanOrEqual(firstInteriorRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStates(down, [
        KeyState.None,
        KeyState.LongPress,
        KeyState.LongPressUpdate,
        KeyState.LongPressEnd,
      ]);

      const secondHoldStart = down.dispatched.length;
      down.press('down');
      down.triggerLongPress();
      const secondInteriorRow = tickUntilInteriorRow(down, collectionView, firstStoppedRow);
      expect(secondInteriorRow).toBeGreaterThan(firstStoppedRow);
      down.repeatOnce();
      expect(collectionView.focusedIndices[0]).toBe(secondInteriorRow);
      const secondStoppedRow = releaseAndExpectStableInteriorRow(down, collectionView, 'down');
      expect(secondStoppedRow).toBeGreaterThanOrEqual(secondInteriorRow);
      expect(secondStoppedRow).toBeGreaterThan(firstStoppedRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStatesSince(
        down,
        secondHoldStart,
        [KeyState.None, KeyState.LongPress, KeyState.LongPressUpdate, KeyState.LongPressEnd],
      );
      expect(down.dispatched.filter(({ keyState }) => keyState === KeyState.LongPressEnd)).toHaveLength(2);
      for (const footerFocus of footerFocusSpies) expect(footerFocus).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: 'focusable headers', configuration: 'header' as const },
    { name: 'focusable headers with passive footers', configuration: 'header-and-footer' as const },
  ])(
    'continues one hold from $name into the rows, releases inside, then accepts a fresh hold',
    ({ name, configuration }) => {
      const rowSupplementaries = Array.from({ length: 12 }, () => configuration);
      const collectionView = createCollectionView(`focused-${name}`, rowSupplementaries.length, {
        itemCount: 3,
        rowSupplementaries,
      });
      const topology = wireTopology(VGroupView, collectionView, [collectionView]);
      const footerFocusSpies = expectRealSupplementaryFixture(collectionView, rowSupplementaries);
      topology.focusManager.setFocus(collectionView);
      const header = collectionView.rows[0]!.layout.headerSupplementaryView!;
      const setHeaderFocused = vi.spyOn(header, 'setFocused');

      const primeHeader = new HeldKeyDriver(topology, false);
      primeHeader.press('up');
      primeHeader.release('up');
      expectKeyStates(primeHeader, [KeyState.None, KeyState.Press, KeyState.Release]);
      expect(setHeaderFocused).toHaveBeenLastCalledWith(true);

      const down = new HeldKeyDriver(topology, false);
      down.press('down');
      down.triggerLongPress();
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expect(collectionView.focusedIndices).toEqual([0, 0]);
      expect(setHeaderFocused).toHaveBeenLastCalledWith(false);
      down.repeatOnce();
      const firstInteriorRow = tickUntilInteriorRow(down, collectionView, 0);
      expect(firstInteriorRow).toBeGreaterThan(0);
      const firstStoppedRow = releaseAndExpectStableInteriorRow(down, collectionView, 'down');
      expect(firstStoppedRow).toBeGreaterThanOrEqual(firstInteriorRow);
      expectKeyStates(down, [
        KeyState.None,
        KeyState.LongPress,
        KeyState.LongPressUpdate,
        KeyState.LongPressEnd,
      ]);

      const freshHoldStart = down.dispatched.length;
      down.press('down');
      down.triggerLongPress();
      const interiorRow = tickUntilInteriorRow(down, collectionView, 0);
      expect(interiorRow).toBeGreaterThan(0);
      down.repeatOnce();
      expect(collectionView.focusedIndices[0]).toBe(interiorRow);
      const stoppedRow = releaseAndExpectStableInteriorRow(down, collectionView, 'down');
      expect(stoppedRow).toBeGreaterThanOrEqual(interiorRow);
      expect(stoppedRow).toBeGreaterThan(firstStoppedRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStatesSince(
        down,
        freshHoldStart,
        [KeyState.None, KeyState.LongPress, KeyState.LongPressUpdate, KeyState.LongPressEnd],
      );
      for (const footerFocus of footerFocusSpies) expect(footerFocus).not.toHaveBeenCalled();
    },
  );

  it.each([
    { name: 'focusable headers', configuration: 'header' as const },
    { name: 'focusable headers with passive footers', configuration: 'header-and-footer' as const },
  ])(
    'continues one Up hold from an interior cell through $name, releases inside, then accepts a fresh hold',
    ({ name, configuration }) => {
      const rowSupplementaries = Array.from({ length: 12 }, () => configuration);
      const collectionView = createCollectionView(`focused-up-${name}`, rowSupplementaries.length, {
        itemCount: 3,
        rowSupplementaries,
      });
      const topology = wireTopology(VGroupView, collectionView, [collectionView]);
      const footerFocusSpies = expectRealSupplementaryFixture(collectionView, rowSupplementaries);
      const initialRow = 8;
      collectionView.jumpToRow(initialRow, 0, true);
      topology.focusManager.setFocus(collectionView);
      expect(collectionView.focusedIndices).toEqual([initialRow, 0]);
      const initialHeader = collectionView.rows[initialRow]!.layout.headerSupplementaryView!;
      const setInitialHeaderFocused = vi.spyOn(initialHeader, 'setFocused');
      const up = new HeldKeyDriver(topology, false);

      up.press('up');
      up.triggerLongPress();
      expect(setInitialHeaderFocused).not.toHaveBeenCalledWith(true);
      expect(collectionView.focusedIndices).toEqual([initialRow, 0]);
      up.repeatOnce();
      expect(setInitialHeaderFocused).not.toHaveBeenCalledWith(true);
      const firstInteriorRow = tickUntilEarlierInteriorRow(up, collectionView, initialRow);
      const firstStoppedRow = releaseAndExpectStableInteriorRow(up, collectionView, 'up');
      expect(firstStoppedRow).toBeLessThanOrEqual(firstInteriorRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStates(up, [
        KeyState.None,
        KeyState.LongPress,
        KeyState.LongPressUpdate,
        KeyState.LongPressEnd,
      ]);

      const freshHeader = collectionView.rows[firstStoppedRow]!.layout.headerSupplementaryView!;
      const setFreshHeaderFocused = vi.spyOn(freshHeader, 'setFocused');
      const freshHoldStart = up.dispatched.length;
      up.press('up');
      up.triggerLongPress();
      expect(setFreshHeaderFocused).not.toHaveBeenCalledWith(true);
      up.repeatOnce();
      expect(setFreshHeaderFocused).not.toHaveBeenCalledWith(true);
      const secondInteriorRow = tickUntilEarlierInteriorRow(up, collectionView, firstStoppedRow);
      const secondStoppedRow = releaseAndExpectStableInteriorRow(up, collectionView, 'up');
      expect(secondStoppedRow).toBeLessThanOrEqual(secondInteriorRow);
      expect(secondStoppedRow).toBeLessThan(firstStoppedRow);
      expect(topology.focusManager.focusedView).toBe(collectionView);
      expectKeyStatesSince(
        up,
        freshHoldStart,
        [KeyState.None, KeyState.LongPress, KeyState.LongPressUpdate, KeyState.LongPressEnd],
      );
      for (const footerFocus of footerFocusSpies) expect(footerFocus).not.toHaveBeenCalled();
    },
  );
});
