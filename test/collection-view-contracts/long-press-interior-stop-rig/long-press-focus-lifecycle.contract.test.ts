/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { CollectionViewSupplementaryView } from '@hs-src/hosanna-list/CollectionViewSupplementaryView';
import { GridRow } from '@hs-src/hosanna-list/GridRow';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { ListRow } from '@hs-src/hosanna-list/ListRow';
import { NativeKeyInputSequencer } from '@hs-src/hosanna-ui/lib/input/NativeKeyInputSequencer';
import { KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import {
  createRealCollection,
  prepareContractRuntime,
  settleCollectionView,
  type ContractRowClass,
  type VerticalStrategy,
} from '../runtime-harness';
import {
  getLongPressContractHeaderSettings,
  longPressContractBaseSettings,
  longPressContractItemIds,
  longPressContractRows,
  longPressContractStrategies,
  type LongPressContractRowType,
} from './long-press-interior-stop.fixture';

const LONG_PRESS_THRESHOLD_MS = 500;
const LONG_PRESS_UPDATE_INTERVAL_MS = 100;
const LAST_ROW_INDEX = longPressContractRows.length - 1;

type FocusSlot =
  | { kind: 'cell'; rowIndex: number; itemIndex: number }
  | { kind: 'header' | 'footer'; rowIndex: number };

interface ScheduledTimer {
  callback: () => void;
  dueAt: number;
  id: number;
}

class NativeInputDriver {
  readonly dispatched: HsInputEvent[] = [];

  private nextTimerId = 1;
  private now = 0;
  private timers: ScheduledTimer[] = [];
  private readonly sequencer: NativeKeyInputSequencer;

  constructor(private readonly collectionView: any) {
    this.sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'collection-view-long-press-contract',
      now: () => this.now,
      longPressDuration: LONG_PRESS_THRESHOLD_MS,
      longPressUpdateInterval: LONG_PRESS_UPDATE_INTERVAL_MS,
      setTimeout: (callback, delay) => {
        const timer = { callback, dueAt: this.now + delay, id: this.nextTimerId++ };
        this.timers.push(timer);
        return timer.id;
      },
      clearTimeout: (timerId) => {
        this.timers = this.timers.filter((timer) => timer.id !== timerId);
      },
      dispatch: (event) => {
        this.collectionView.onInputEvent(event);
        this.dispatched.push({ ...event });
      },
    });
  }

  keyDown(rawKey: 'up' | 'down'): void {
    expect(this.sequencer.onKeyEvent(rawKey, true)).toBe(true);
  }

  keyUp(rawKey: 'up' | 'down'): void {
    expect(this.sequencer.onKeyEvent(rawKey, false)).toBe(true);
  }

  tap(rawKey: 'up' | 'down'): void {
    this.keyDown(rawKey);
    this.advanceBy(10);
    this.keyUp(rawKey);
  }

  triggerLongPress(): void {
    this.advanceBy(LONG_PRESS_THRESHOLD_MS);
  }

  repeatOnce(): void {
    this.advanceBy(LONG_PRESS_UPDATE_INTERVAL_MS);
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
}

const rowClasses: Record<LongPressContractRowType, ContractRowClass> = {
  HorizontalRow,
  GridRow,
  ListRow,
};

function createMixedCollection(strategy: VerticalStrategy) {
  const { collectionView, rows } = createRealCollection(
    strategy,
    longPressContractRows.map((definition) => ({
      id: definition.id,
      itemCount: definition.itemCount,
      itemIds: longPressContractItemIds[definition.id],
      rowClass: rowClasses[definition.rowType],
      settings: {
        ...longPressContractBaseSettings,
        rowType: definition.rowType,
        height: definition.height,
        cellSize: definition.cellSize,
        spacing: definition.spacing,
        ...(definition.rowType === 'GridRow' ? { numCols: 4 } : {}),
        headerSettings: getLongPressContractHeaderSettings(definition.headerMode),
      },
    })),
  );
  collectionView.id = 'long-press-mixed-collection';
  collectionView.rowSpacing = 30;
  collectionView.floatingFocusAreaHeight = 990;
  collectionView.viewportHeight = 990;
  collectionView.fastScrollDuration = 100;

  const supplementaryViews = new Map<number, CollectionViewSupplementaryView>();
  for (let rowIndex = 0; rowIndex < longPressContractRows.length; rowIndex++) {
    const definition = longPressContractRows[rowIndex];
    if (definition.headerMode === 'hidden') continue;
    const header = new CollectionViewSupplementaryView();
    header.configure(
      rows[rowIndex],
      'header',
      getLongPressContractHeaderSettings(definition.headerMode),
      '',
      {} as any,
    );
    rows[rowIndex].layout.headerSupplementaryView = header;
    supplementaryViews.set(rowIndex, header);
  }
  collectionView.invalidateRowLayout(0, true);
  return { collectionView, rows, supplementaryViews };
}

function focusSlot(collectionView: any): FocusSlot {
  const supplementary = collectionView.focusedSupplementary as
    | { kind: 'header' | 'footer'; rowIndex: number }
    | undefined;
  return supplementary === undefined
    ? {
      kind: 'cell',
      rowIndex: collectionView.focusedIndices[0],
      itemIndex: collectionView.focusedIndices[1],
    }
    : { ...supplementary };
}

function setFocusedCell(collectionView: any, rowIndex: number, itemIndex = 0): void {
  collectionView.jumpToRow(rowIndex, itemIndex, true);
  collectionView.focusedIndices = [rowIndex, itemIndex];
  collectionView.targetIndices = [rowIndex, itemIndex];
  collectionView.startIndices = [rowIndex, itemIndex];
  collectionView.rows[rowIndex].focusedIndex = itemIndex;
  collectionView.rows[rowIndex].layout.focusedIndex = itemIndex;
  collectionView.focusedSupplementary = undefined;
}

function expectOnlyCellSlots(slots: FocusSlot[]): void {
  expect(slots.length).toBeGreaterThan(0);
  expect(slots.every((slot) => slot.kind === 'cell')).toBe(true);
}

function tickUntilInteriorRow(
  collectionView: any,
  direction: 'down' | 'up',
  startRow: number,
): FocusSlot[] {
  const slots: FocusSlot[] = [focusSlot(collectionView)];
  for (let frame = 0; frame < 400; frame++) {
    collectionView._tick(5);
    slots.push(focusSlot(collectionView));
    const rowIndex = collectionView.focusedIndices[0];
    if (direction === 'down' && rowIndex > startRow && rowIndex < LAST_ROW_INDEX) return slots;
    if (direction === 'up' && rowIndex > 0 && rowIndex < startRow) return slots;
  }
  throw new Error(`CollectionView did not expose an interior ${direction} row from ${startRow}`);
}

function settleAllInteractionWork(collectionView: any): void {
  for (let frame = 0; frame < 400; frame++) {
    collectionView._tick(25);
    const rowIsAnimating = collectionView.rows.some((row: { isAnimating?: boolean }) => row.isAnimating);
    const hasQueuedWork = collectionView.pendingInteractionReplay !== undefined ||
      collectionView.interactions.nextActions.length > 0;
    if (!collectionView.isAnimating && !rowIsAnimating && !hasQueuedWork) {
      collectionView._tick(0);
      return;
    }
  }
  throw new Error(
    `CollectionView did not settle: focus=${collectionView.focusedIndices.join(',')}, ` +
    `target=${collectionView.targetIndices.join(',')}`,
  );
}

function dispatchUnownedLongPressEnd(collectionView: any, key: Key): HsInputEvent {
  const event = {
    type: 'keyEvent',
    key,
    keyState: KeyState.LongPressEnd,
    preventDefault: false,
    sourceAdapter: 'collection-view-long-press-contract',
  } as HsInputEvent;
  collectionView.onInputEvent(event);
  return event;
}

beforeAll(prepareContractRuntime);

beforeEach(() => {
  AppUtils.register('measurementUtils', {
    getTextSize: vi.fn(() => ({ width: 100, height: 36 })),
  });
  AppUtils.register('notificationCenter', {
    dispatch: vi.fn(),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
  });
});

describe('CollectionView accelerated long-press focus lifecycle', () => {
  it('owns the deterministic mixed-row supplementary fixture', () => {
    expect([HorizontalRow.name, GridRow.name, ListRow.name]).toEqual([
      'HorizontalRow',
      'GridRow',
      'ListRow',
    ]);
    expect(longPressContractRows.map((row) => [row.id, row.rowType, row.headerMode])).toEqual([
      ['h0-focusable', 'HorizontalRow', 'focusable'],
      ['h1-focusable', 'GridRow', 'focusable'],
      ['h2-focusable', 'ListRow', 'focusable'],
      ['p3-passive', 'HorizontalRow', 'passive'],
      ['h4-focusable', 'GridRow', 'focusable'],
      ['x5-hidden', 'ListRow', 'hidden'],
      ['h6-focusable', 'HorizontalRow', 'focusable'],
      ['h7-focusable', 'GridRow', 'focusable'],
    ]);
    const itemIds = Object.values(longPressContractItemIds).flat();
    expect(itemIds).toHaveLength(56);
    expect(new Set(itemIds).size).toBe(itemIds.length);
  });

  it.each(longPressContractStrategies)(
    'targets the last row from a cell without taking intermediate headers under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      const driver = new NativeInputDriver(collectionView);

      driver.keyDown('down');
      driver.triggerLongPress();

      expect(collectionView.targetIndices[0]).toBe(LAST_ROW_INDEX);
      expect(collectionView.focusedIndices[0]).toBe(0);
      expect(collectionView.isAnimating).toBe(true);
      const slots = tickUntilInteriorRow(collectionView, 'down', 0);
      expectOnlyCellSlots(slots);
    },
  );

  it.each(longPressContractStrategies)(
    'settles a released Down hold on an interior cell under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      const driver = new NativeInputDriver(collectionView);
      driver.keyDown('down');
      driver.triggerLongPress();
      driver.repeatOnce();
      const slots = tickUntilInteriorRow(collectionView, 'down', 0);
      const rowBeforeRelease = collectionView.focusedIndices[0];

      driver.keyUp('down');
      settleCollectionView(collectionView);

      expect(driver.dispatched.map((event) => event.keyState)).toEqual([
        KeyState.None,
        KeyState.LongPress,
        KeyState.LongPressUpdate,
        KeyState.LongPressEnd,
      ]);
      expect(collectionView.focusedIndices[0]).toBeGreaterThanOrEqual(rowBeforeRelease);
      expect(collectionView.focusedIndices[0]).toBeLessThan(LAST_ROW_INDEX);
      expect(collectionView.targetIndices).toEqual(collectionView.focusedIndices);
      expect(focusSlot(collectionView).kind).toBe('cell');
      expectOnlyCellSlots([...slots, focusSlot(collectionView)]);
      const stoppedIndices = [...collectionView.focusedIndices];
      collectionView._tick(1000);
      expect(collectionView.focusedIndices).toEqual(stoppedIndices);
    },
  );

  it.each(longPressContractStrategies)(
    'reaches the last row cell when a Down hold finishes under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      const driver = new NativeInputDriver(collectionView);
      driver.keyDown('down');
      driver.triggerLongPress();
      settleCollectionView(collectionView);

      expect(collectionView.focusedIndices[0]).toBe(LAST_ROW_INDEX);
      expect(collectionView.targetIndices[0]).toBe(LAST_ROW_INDEX);
      expect(focusSlot(collectionView)).toEqual({ kind: 'cell', rowIndex: LAST_ROW_INDEX, itemIndex: 4 });
    },
  );

  it.each(longPressContractStrategies)(
    'ignores an unowned LongPressEnd under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      setFocusedCell(collectionView, 3);
      const event = dispatchUnownedLongPressEnd(collectionView, Key.Down);

      expect(event.preventDefault).toBe(true);
      expect(collectionView.focusedIndices).toEqual([3, 0]);
      expect(collectionView.targetIndices).toEqual([3, 0]);
      expect(collectionView.isAnimating).toBe(false);
    },
  );

  it.each(longPressContractStrategies)(
    'restores a header row cell on short Down but accelerates from its header under %s focus',
    (strategy) => {
      const shortFixture = createMixedCollection(strategy);
      const shortDriver = new NativeInputDriver(shortFixture.collectionView);
      shortDriver.tap('up');
      expect(focusSlot(shortFixture.collectionView)).toEqual({ kind: 'header', rowIndex: 0 });
      shortDriver.tap('down');
      expect(focusSlot(shortFixture.collectionView)).toEqual({ kind: 'cell', rowIndex: 0, itemIndex: 0 });

      const heldFixture = createMixedCollection(strategy);
      const heldDriver = new NativeInputDriver(heldFixture.collectionView);
      heldDriver.tap('up');
      expect(focusSlot(heldFixture.collectionView)).toEqual({ kind: 'header', rowIndex: 0 });
      heldDriver.keyDown('down');
      heldDriver.triggerLongPress();

      expect(focusSlot(heldFixture.collectionView).kind).toBe('cell');
      expect(heldFixture.collectionView.targetIndices[0]).toBe(LAST_ROW_INDEX);
      expect(heldFixture.collectionView.isAnimating).toBe(true);
    },
  );

  it.each(longPressContractStrategies)(
    'takes the current header on short Up but skips all headers on held Up under %s focus',
    (strategy) => {
      const shortFixture = createMixedCollection(strategy);
      setFocusedCell(shortFixture.collectionView, 4);
      const shortDriver = new NativeInputDriver(shortFixture.collectionView);
      shortDriver.tap('up');
      expect(focusSlot(shortFixture.collectionView)).toEqual({ kind: 'header', rowIndex: 4 });

      const heldFixture = createMixedCollection(strategy);
      setFocusedCell(heldFixture.collectionView, 6);
      const heldDriver = new NativeInputDriver(heldFixture.collectionView);
      heldDriver.keyDown('up');
      heldDriver.triggerLongPress();

      expect(focusSlot(heldFixture.collectionView).kind).toBe('cell');
      expect(heldFixture.collectionView.targetIndices[0]).toBe(0);
      const slots = tickUntilInteriorRow(heldFixture.collectionView, 'up', 6);
      expectOnlyCellSlots(slots);
      heldDriver.keyUp('up');
      settleCollectionView(heldFixture.collectionView);
      expect(heldFixture.collectionView.focusedIndices[0]).toBeGreaterThan(0);
      expect(heldFixture.collectionView.focusedIndices[0]).toBeLessThan(6);
      expect(focusSlot(heldFixture.collectionView).kind).toBe('cell');
    },
  );

  for (const interiorCase of [
    { name: 'GridRow second line', rowIndex: 1, itemIndex: 4, expectedItemIndex: 0 },
    { name: 'ListRow second item', rowIndex: 2, itemIndex: 1, expectedItemIndex: 0 },
  ] as const) {
    it.each(longPressContractStrategies)(
      `keeps short Up inside ${interiorCase.name} before taking its header under %s focus`,
      (strategy) => {
        const { collectionView } = createMixedCollection(strategy);
        setFocusedCell(collectionView, interiorCase.rowIndex, interiorCase.itemIndex);
        const driver = new NativeInputDriver(collectionView);

        expect(collectionView.rows[interiorCase.rowIndex].focusedIndex).toBe(interiorCase.itemIndex);
        expect([
          collectionView.rows[interiorCase.rowIndex].content.items.length,
          collectionView.rows[interiorCase.rowIndex].layout.numberOfItems,
        ]).toEqual(interiorCase.rowIndex === 1 ? [8, 8] : [4, 4]);
        if (interiorCase.rowIndex === 1) {
          expect(collectionView.rows[interiorCase.rowIndex].numCols).toBe(4);
        }
        expect([
          collectionView.rows[interiorCase.rowIndex].constructor.name,
          collectionView.rows[interiorCase.rowIndex].layout.constructor.name,
        ]).toEqual(interiorCase.rowIndex === 1
          ? ['GridRow', 'GridRowLayout']
          : ['ListRow', 'ListRowLayout']);
        expect(collectionView.getNextItemIndexWhenMovingVerticallyWithinRow(
          interiorCase.rowIndex,
          -1,
        )).toBe(interiorCase.expectedItemIndex);

        driver.tap('up');
        settleAllInteractionWork(collectionView);

        expect(collectionView.focusedIndices).toEqual([
          interiorCase.rowIndex,
          interiorCase.expectedItemIndex,
        ]);
        expect(focusSlot(collectionView)).toEqual({
          kind: 'cell',
          rowIndex: interiorCase.rowIndex,
          itemIndex: interiorCase.expectedItemIndex,
        });

        driver.tap('up');
        expect(focusSlot(collectionView)).toEqual({
          kind: 'header',
          rowIndex: interiorCase.rowIndex,
        });
      },
    );
  }

  it.each(longPressContractStrategies)(
    'reaches the first row cell when an Up hold finishes under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      setFocusedCell(collectionView, 6);
      const driver = new NativeInputDriver(collectionView);
      driver.keyDown('up');
      driver.triggerLongPress();
      settleCollectionView(collectionView);

      expect(collectionView.focusedIndices[0]).toBe(0);
      expect(collectionView.targetIndices[0]).toBe(0);
      expect(focusSlot(collectionView)).toEqual({ kind: 'cell', rowIndex: 0, itemIndex: 0 });
    },
  );

  it.each(longPressContractStrategies)(
    'retains short-press header stops after a hold under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      const driver = new NativeInputDriver(collectionView);
      driver.keyDown('down');
      driver.triggerLongPress();
      tickUntilInteriorRow(collectionView, 'down', 0);
      driver.keyUp('down');
      settleCollectionView(collectionView);

      setFocusedCell(collectionView, 3);
      const shortDriver = new NativeInputDriver(collectionView);
      shortDriver.tap('down');
      expect(focusSlot(collectionView)).toEqual({ kind: 'header', rowIndex: 4 });
    },
  );

  it.each(longPressContractStrategies)(
    'preserves mixed-row header/cell order across rapid Down presses under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      setFocusedCell(collectionView, 1);
      const driver = new NativeInputDriver(collectionView);
      driver.tap('down');
      driver.tap('down');
      driver.tap('down');
      driver.tap('down');
      settleAllInteractionWork(collectionView);

      expect(collectionView.focusedIndices).toEqual([2, 1]);
      expect(focusSlot(collectionView)).toEqual({ kind: 'cell', rowIndex: 2, itemIndex: 1 });
    },
  );

  it.each(longPressContractStrategies)(
    'preserves mixed-row header/cell order across rapid Up presses under %s focus',
    (strategy) => {
      const { collectionView } = createMixedCollection(strategy);
      setFocusedCell(collectionView, 4);
      const driver = new NativeInputDriver(collectionView);
      driver.tap('up');
      driver.tap('up');
      driver.tap('up');
      driver.tap('up');
      settleAllInteractionWork(collectionView);

      expect(collectionView.focusedIndices[0]).toBe(2);
      expect(focusSlot(collectionView)).toEqual({ kind: 'header', rowIndex: 2 });
    },
  );
});
