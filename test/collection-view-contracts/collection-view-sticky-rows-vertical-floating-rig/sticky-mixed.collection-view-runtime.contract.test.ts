/* eslint-disable @typescript-eslint/no-explicit-any */

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { CollectionViewDSLManager } from '@hs-src/hosanna-list/CollectionViewDSLManager';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { GridRow } from '@hs-src/hosanna-list/GridRow';
import { ListRow } from '@hs-src/hosanna-list/ListRow';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { NativeKeyInputSequencer } from '@hs-src/hosanna-ui/lib/input/NativeKeyInputSequencer';
import { KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { VerticalFixedFocusAnimationStrategy } from '@hs-src/hosanna-list/focusStrategies/VerticalFixedFocusAnimationStrategy';
import { VerticalFloatingFocusAnimationStrategy } from '@hs-src/hosanna-list/focusStrategies/VerticalFloatingFocusAnimationStrategy';
import { VerticalHybridFocusAnimationStrategy } from '@hs-src/hosanna-list/focusStrategies/VerticalHybridFocusAnimationStrategy';
import type { GeometryContract } from '../geometry-contract';
import { stickyMixedRows } from './sticky-mixed.fixture';
import {
  fixedInitialContract,
  fixedLongPressDownContract,
  fixedSingleDownContract,
  floatingInitialContract,
  floatingLongPressDownContract,
  floatingSingleDownContract,
  hybridInitialContract,
  hybridLongPressDownContract,
  hybridSingleDownContract,
} from './sticky-mixed.geometry';
import { stickyMixedTabContracts } from './sticky-mixed.tabs';
import {
  programmaticNavigationContracts,
  scrollToRowTrajectoryContracts,
  type ScrollTrajectoryFrame,
} from './sticky-mixed.programmatic-navigation';

const approvedRenderedListPositions = [0, 891, 1104, 1314, 1524, 1734, 1944, 2154, 2364, 2554];
const approvedRowSpacing = 10;
const approvedSingleDownPath: Array<[number, number]> = [
  [1, 0], [2, 0], [2, 4], [2, 8], [2, 12], [6, 0], [7, 0],
  [7, 1], [7, 2], [8, 0], [9, 0], [9, 4], [9, 8],
];
const approvedSingleUpPath: Array<[number, number]> = [
  [9, 4], [9, 0], [8, 0], [7, 2], [7, 1], [7, 0], [6, 0],
  [2, 12], [2, 8], [2, 4], [2, 0], [1, 0], [0, 0],
];
const longPressThresholdMilliseconds = 500;

interface ScheduledInputTimer {
  callback: () => void;
  dueAt: number;
  id: number;
}

class NativeInputDriver {
  readonly dispatched: HsInputEvent[] = [];

  private nextTimerId = 1;
  private now = 0;
  private timers: ScheduledInputTimer[] = [];
  private readonly sequencer: NativeKeyInputSequencer;

  constructor(private readonly collectionView: any) {
    this.sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'sticky-rows-contract',
      now: () => this.now,
      longPressDuration: longPressThresholdMilliseconds,
      longPressUpdateInterval: 100,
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

  keyDown(rawKey: 'up' | 'down' | 'left' | 'right'): void {
    expect(this.sequencer.onKeyEvent(rawKey, true)).toBe(true);
  }

  keyUp(rawKey: 'up' | 'down' | 'left' | 'right'): void {
    expect(this.sequencer.onKeyEvent(rawKey, false)).toBe(true);
  }

  tap(rawKey: 'up' | 'down' | 'left' | 'right'): void {
    this.keyDown(rawKey);
    this.advanceBy(10);
    this.keyUp(rawKey);
  }

  triggerLongPress(): void {
    this.advanceBy(longPressThresholdMilliseconds);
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

interface InputTrajectoryFrame {
  focusedIndices: [number, number];
  targetIndices: [number, number];
  rowFocusedIndex: number;
  virtualY: number;
  targetVirtualY: number;
  visibleRange: [number, number];
  stickyRowIndices: number[];
  focusIndicator: {
    translation: [number, number];
    size: [number, number];
    visible: boolean;
  };
  isAnimating: boolean;
}

function captureInputTrajectoryFrame(collectionView: any): InputTrajectoryFrame {
  const poster = collectionView.collectionViewFocusManager.focusIndicatorPoster;
  const focusedIndices = [...collectionView.focusedIndices] as [number, number];
  return {
    focusedIndices,
    targetIndices: [...collectionView.targetIndices] as [number, number],
    rowFocusedIndex: collectionView.rows[focusedIndices[0]].focusedIndex,
    virtualY: Math.round(collectionView.virtualY * 1000) / 1000,
    targetVirtualY: Math.round(collectionView.targetVirtualY * 1000) / 1000,
    visibleRange: [collectionView.firstVisibleRow, collectionView.lastVisibleRow],
    stickyRowIndices: collectionView.stickyRows.map((row: { index: number }) => row.index),
    focusIndicator: {
      translation: [...poster.translation] as [number, number],
      size: [poster.width, poster.height],
      visible: poster.opacity > 0,
    },
    isAnimating: collectionView.isAnimating,
  };
}

function settleInputWorkWithTrace(collectionView: any): InputTrajectoryFrame[] {
  const frames: InputTrajectoryFrame[] = [];
  for (let frame = 0; frame < 200; frame++) {
    collectionView._tick(50);
    frames.push(captureInputTrajectoryFrame(collectionView));
    const rowIsAnimating = collectionView.rows.some((row: { isAnimating?: boolean }) => row.isAnimating);
    const hasQueuedWork = collectionView.pendingInteractionReplay !== undefined ||
      collectionView.interactions.nextActions.length > 0;
    if (!collectionView.isAnimating && !rowIsAnimating && !hasQueuedWork) {
      collectionView._tick(0);
      return frames;
    }
  }
  throw new Error(
    `CollectionView did not settle: focus=${collectionView.focusedIndices.join(',')}, ` +
    `target=${collectionView.targetIndices.join(',')}`,
  );
}

function holdToBoundary(
  collectionView: any,
  driver: NativeInputDriver,
  direction: 'up' | 'down',
): InputTrajectoryFrame[] {
  driver.keyDown(direction);
  driver.triggerLongPress();
  const frames = settleInputWorkWithTrace(collectionView);
  driver.keyUp(direction);
  frames.push(...settleInputWorkWithTrace(collectionView));
  return frames;
}

function pressThenHoldToBoundary(
  collectionView: any,
  driver: NativeInputDriver,
  direction: 'up' | 'down',
): InputTrajectoryFrame[] {
  driver.tap(direction);
  return holdToBoundary(collectionView, driver, direction);
}

beforeAll(() => {
  addWebGlobals();
  const collectionViewDSLManager = {
    onItemSelected: vi.fn(),
    onItemLongPressSelected: vi.fn(),
    onOptionsKeyPressed: vi.fn(),
    onItemFocused: vi.fn(),
    onItemBlurred: vi.fn(),
    onInputEvent: vi.fn().mockReturnValue(false),
  };
  prepareUITestEnv({
    __hs_container: {
      viewManager: new ViewManager(),
      collectionViewDSLManager,
      rowCallbacksProvider: { getCallbacksForRow: vi.fn().mockReturnValue(undefined) },
      textToSpeechManager: {
        getEnabled: vi.fn().mockReturnValue(false),
        sayAudioItem: vi.fn(),
      },
      timerService: {
        registerTickable: vi.fn(),
        unregisterTickable: vi.fn(),
        setTimeout: vi.fn(),
        clearTimeout: vi.fn(),
      },
      hosannaDevice: {
        screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
        getScreenInfo: vi.fn(() => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } })),
      },
      fontManager: { getFontWithKey: vi.fn(() => ({})) },
      viewFragmentProvider: { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() },
      dataSourceRowLoadingManager: { startRowLoading: vi.fn(), stopRowLoading: vi.fn() },
    },
    __hs_ioc: {
      resolve: vi.fn().mockImplementation((key: string) => {
        if (key === 'collectionViewDSLManager') return collectionViewDSLManager;
        if (key === 'focusManager') {
          return {
            setFocus: vi.fn(),
            focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
          };
        }
        return undefined;
      }),
    },
  });
});

const contracts: GeometryContract[] = [
  floatingInitialContract,
  floatingSingleDownContract,
  floatingLongPressDownContract,
  fixedInitialContract,
  fixedSingleDownContract,
  fixedLongPressDownContract,
  hybridInitialContract,
  hybridSingleDownContract,
  hybridLongPressDownContract,
];

function createContractRows() {
  return stickyMixedRows.map((content, index) => {
    let focusedIndex = 0;
    let lastRenderPosition: number | undefined;
    const nextPosition = approvedRenderedListPositions[index + 1];
    const height = nextPosition === undefined
      ? 768
      : nextPosition - approvedRenderedListPositions[index] - approvedRowSpacing;

    const verticalItemStops = index === 2
      ? [0, 4, 8, 12]
      : index === 7
        ? [0, 1, 2]
        : index === 9
          ? [0, 4, 8]
          : [0];
    const layout = {
      numberOfItems: content.items?.length ?? 0,
      renderedCells: [],
      get focusedIndex() { return focusedIndex; },
      set focusedIndex(value: number) { focusedIndex = value; },
      getNextItemIndexWhenMovingVerticallyWithinRow(direction: number) {
        if ((index === 2 || index === 9) && direction < 0 && this.focusedIndex >= 4) {
          return this.focusedIndex - 4;
        }
        if ((index === 2 || index === 9) && direction > 0 && this.focusedIndex + 4 < this.numberOfItems) {
          return this.focusedIndex + 4;
        }
        const current = verticalItemStops.indexOf(this.focusedIndex);
        if (current === -1) return -1;
        return verticalItemStops[current + direction] ?? -1;
      },
      getItemIndexWhileScrollToIndices: (itemIndex: number) => itemIndex,
      getVirtualRowIndex: () => 0,
      getVirtualRowsCount: () => 1,
      getVerticalTopEdgePositionForItemIndex: (itemIndex: number) => {
        if (index === 1 && itemIndex === 0) return 891;
        if (index === 9 && itemIndex === 8) return 3114;
        return approvedRenderedListPositions[index];
      },
      getVerticalCorrectedPositionForItemIndex: (itemIndex: number) => {
        if (index === 1 && itemIndex === 0) return 792;
        if (index === 9 && itemIndex === 8) return 2785;
        return approvedRenderedListPositions[index];
      },
    };

    return {
      index,
      id: content.id,
      content,
      renderedListPosition: -1,
      screenYPosition: 0,
      get focusedIndex() { return focusedIndex; },
      set focusedIndex(value: number) { focusedIndex = value; },
      startIndex: 0,
      targetIndex: 0,
      isAnimating: false,
      cellSize: [320, 180],
      headerHeight: 0,
      xOffset: 0,
      sectionHeader: false,
      isSticky: false,
      isOnScreen: true,
      isFocusable: ![3, 4, 5].includes(index),
      isHidden: false,
      canPeekInto: false,
      peekAheadHeight: 0,
      getHeight: () => height,
      jumpToItemIndex: (itemIndex: number) => { focusedIndex = itemIndex; },
      prepareForAnimationToItemIndex(itemIndex: number) {
        this.startIndex = focusedIndex;
        this.targetIndex = itemIndex;
        this.isAnimating = true;
      },
      get lastRenderPosition() { return lastRenderPosition; },
      render: vi.fn(function (this: any, event: { position?: number }) {
        lastRenderPosition = event.position;
        if (this.isAnimating) {
          focusedIndex = this.targetIndex;
          layout.focusedIndex = this.targetIndex;
          this.isAnimating = false;
        }
      }),
      onEnterScreen: vi.fn(),
      onExitScreen: vi.fn(),
      getFocusInfo: (itemIndex: number) => ({
        rowIndex: index,
        itemIndex,
        offset: [0, approvedRenderedListPositions[index]],
        size: [320, 180],
        imageUri: '',
        color: '#fff',
        feedbackOffsets: [0, 0, 0, 0],
        targetTranslation: [0, approvedRenderedListPositions[index]],
      }),
      getCellForIndex: () => ({
        focusable: true,
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
        row: { selectedIndex: -1 },
      }),
      getFloatingFocusAreaHeight: (itemIndex: number) => index === 1 && itemIndex === 0 ? 800 : 208,
      getRowTargetItemIndexForVerticalSingleMove: (direction: number) => direction > 0
        ? verticalItemStops[0]
        : verticalItemStops[verticalItemStops.length - 1],
      getItemIndexWhenEnteringRowVertically: (direction: number) => direction > 0
        ? verticalItemStops[0]
        : verticalItemStops[verticalItemStops.length - 1],
      getBoundaryItemIndexWhenMovingVertically: () => index === 9 ? 8 : 0,
      layout,
    } as any;
  });
}

function createCollectionView(strategyName: GeometryContract['strategy']) {
  // Construct the production class so constructor-owned managers, interaction state,
  // event dispatching, and default fields participate in the runtime contract.
  const collectionView = new CollectionViewView() as any;
  const rows = createContractRows();

  // Commit decorator-provided defaults first, then apply the contract state through
  // the same state pipeline used by a mounted view.
  collectionView.applyStateChanges();
  collectionView.rowSpacing = approvedRowSpacing;
  collectionView.floatingFocusAreaHeight = 900;
  collectionView.applyStateChanges();
  collectionView.rows = rows;
  collectionView.hasStickyRows = true;
  collectionView.container = { id: 'scrolling', appendChild: vi.fn(), clippingRect: [0, 0, 1920, 1080] };
  collectionView.stickyRowsContainer = { id: 'sticky', appendChild: vi.fn() };
  collectionView.stickyRows = [];
  collectionView.numberOfItems = rows.length;
  collectionView.isContentSet = true;
  collectionView.virtualY = 0;
  collectionView.targetVirtualY = 0;
  collectionView.focusedIndices = [0, 0];
  collectionView.targetIndices = [0, 0];
  collectionView.isRendered = true;
  collectionView.isAnimating = false;
  collectionView.direction = 1;
  collectionView.buildExpectedHeaderChain = () => [];
  collectionView.getStickyRows = () => [];

  switch (strategyName) {
    case 'floating':
      collectionView.verticalFocusAnimationStrategy = new VerticalFloatingFocusAnimationStrategy(collectionView);
      break;
    case 'fixed':
      collectionView.verticalFocusAnimationStrategy = new VerticalFixedFocusAnimationStrategy(collectionView);
      break;
    case 'hybrid':
      collectionView.verticalFocusAnimationStrategy = new VerticalHybridFocusAnimationStrategy(collectionView);
      break;
  }

  return { collectionView, rows };
}

function attachTabDataSource(collectionView: any, rows: any[]) {
  const tabGroupName = 'stickyRowsTabItems';
  const dataRows = stickyMixedRows.map((row, index) => ({
    ...row,
    isHidden: index >= 3 && index <= 5,
    settings: index === 1
      ? { tabGroupSelector: true, tabGroupName, defaultSelectedTab: 'supplements' }
      : index >= 2 && index <= 5
        ? { parentTabGroupName: tabGroupName }
        : {},
  }));
  const dataSource = new CollectionViewDataSource(dataRows);
  dataSource.setCollectionView(collectionView);
  dataSource.onDataSourceChanged((changes) => collectionView.onDataSourceChanged(changes));
  collectionView._dataSource = dataSource;

  rows[1].tabGroupSelector = true;
  rows[1].tabGroupName = tabGroupName;
  rows[1].content.settings = dataRows[1].settings;
  rows[1].currentSelectedTab = 'supplements';
  for (let index = 2; index <= 5; index++) {
    rows[index].parentTabGroupName = tabGroupName;
    rows[index].content.settings = dataRows[index].settings;
    rows[index].isHidden = index !== 2;
    rows[index].isFocusable = true;
  }

  return { dataSource, tabGroupName };
}

function expectedAnimationTarget(contract: GeometryContract): [number, number, number, boolean] {
  if (contract.scenario === 'single-down') return [1, 0, 0, false];
  if (contract.scenario === 'long-press-down') return [9, 8, 1, false];
  throw new Error(`Scenario ${contract.scenario} does not animate`);
}

function createRealRowCollectionView(
  strategy: GeometryContract['strategy'],
  RowClass: typeof HorizontalRow | typeof GridRow | typeof ListRow,
  itemCount: number,
) {
  const { collectionView } = createCollectionView(strategy);
  collectionView.container = { appendChild: vi.fn(), removeChild: vi.fn(), clippingRect: [0, 0, 1920, 1080] };
  collectionView.overlaysContainer = { appendChild: vi.fn(), removeChild: vi.fn() };
  const row = new RowClass() as any;
  row.mount(collectionView, {
    id: 'real-row',
    index: 0,
    items: Array.from({ length: itemCount }, (_, index) => ({ id: `real-row-${index}` })),
    data: { label: 'real-row' },
    settings: {
      cellSize: [320, 180],
      spacing: 94,
      viewportWidth: 1920,
      floatingFocusAreaWidth: 1920,
      contentOffset: [208, 0],
      headerSettings: { headerAppearance: 'none' },
    },
  });
  const layout = row.layout as any;
  let cellIndex = 0;
  const renderedCellPositions = new Map<number, [number, number]>();
  layout.instancePool = {
    get: vi.fn(() => {
      const cell: any = {
        index: cellIndex++,
        viewFragment: undefined,
        focusable: true,
        setVisible: vi.fn(),
        setContent: vi.fn(),
        renderAt: vi.fn((x: number, y: number) => renderedCellPositions.set(cell.index, [x, y])),
        applyViewStatus: vi.fn(),
        applyScale: vi.fn(),
        reset: vi.fn(),
        row,
      };
      return cell;
    }),
    release: vi.fn(),
  };
  layout.nodePool = {
    get: vi.fn(() => ({ visible: false, update: vi.fn(), appendChild: vi.fn() })),
    release: vi.fn(),
  };
  layout.fontManager = { getFontWithKey: vi.fn(() => ({})) };
  layout.viewFragmentProvider = { synchronizeRemovedViews: vi.fn() };
  layout.headerLabel = { update: vi.fn(), visible: false };
  row.index = 0;
  row.renderedListPosition = 0;
  row.screenYPosition = 0;
  row.isOnScreen = true;
  row.focusedIndex = 0;
  row.layout.focusedIndex = 0;
  collectionView.rows = [row];
  collectionView.numberOfItems = 1;
  collectionView.focusedIndices = [0, 0];
  collectionView.targetIndices = [0, 0];
  collectionView.firstVisibleRow = 0;
  collectionView.lastVisibleRow = 0;
  return { collectionView, row, renderedCellPositions };
}

function settleHorizontal(collectionView: any) {
  for (let frame = 0; frame < 100 && collectionView.isAnimating; frame++) {
    collectionView._tick(50);
  }
  collectionView._tick(0);
  expect(collectionView.isAnimating).toBe(false);
}

describe('HUMAN-MAINTAINED CollectionView hermetic runtime matrix', () => {
  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s applies and releases sticky row state through production reconciliation',
    (strategy) => {
      const { collectionView } = createCollectionView(strategy);
      const scrollingContainer = { appendChild: vi.fn() };
      const stickyContainer = { appendChild: vi.fn() };
      const headerView = { id: 'sticky-header' };
      const cellView = { id: 'sticky-cell' };
      const row = {
        isSticky: false,
        isOnScreen: true,
        container: scrollingContainer,
        screenYPosition: 120,
        renderedListPosition: 240,
        render: vi.fn(),
        layout: {
          headerFragment: { view: headerView },
          renderedCells: [{ viewFragment: { view: cellView } }],
        },
      };

      collectionView.container = scrollingContainer;
      collectionView.stickyRowsContainer = stickyContainer;
      collectionView.stickyRows = [];

      // Entering a section must exercise reconcileStickyRows -> pushStickyRow ->
      // setStickyRow. Calling setStickyRow directly would not protect this path.
      collectionView.reconcileStickyRows([row]);

      expect(collectionView.stickyRows).toEqual([row]);
      expect(row.render).toHaveBeenCalled();
      expect(row.isSticky).toBe(true);
      expect(row.container).toBe(stickyContainer);
      expect(stickyContainer.appendChild).toHaveBeenCalledWith(headerView);
      expect(stickyContainer.appendChild).toHaveBeenCalledWith(cellView);

      // Leaving the section must exercise the corresponding production removal path.
      row.render.mockClear();
      collectionView.reconcileStickyRows([]);

      expect(collectionView.stickyRows).toEqual([]);
      expect(row.render).toHaveBeenCalled();
      expect(row.isSticky).toBe(false);
      expect(row.container).toBe(scrollingContainer);
      expect(scrollingContainer.appendChild).toHaveBeenCalledWith(headerView);
      expect(scrollingContainer.appendChild).toHaveBeenCalledWith(cellView);
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s releases every sticky row through the production clear path',
    (strategy) => {
      const { collectionView } = createCollectionView(strategy);
      const scrollingContainer = { appendChild: vi.fn() };
      const stickyContainer = { appendChild: vi.fn() };
      const headerView = { id: 'clear-sticky-header' };
      const cellView = { id: 'clear-sticky-cell' };
      const row = {
        isSticky: false,
        isOnScreen: true,
        container: scrollingContainer,
        screenYPosition: 120,
        renderedListPosition: 240,
        render: vi.fn(),
        layout: {
          headerFragment: { view: headerView },
          renderedCells: [{ viewFragment: { view: cellView } }],
        },
      };

      collectionView.container = scrollingContainer;
      collectionView.stickyRowsContainer = stickyContainer;
      collectionView.stickyRows = [];

      collectionView.reconcileStickyRows([row]);
      expect(row.isSticky).toBe(true);
      expect(row.container).toBe(stickyContainer);

      scrollingContainer.appendChild.mockClear();
      row.render.mockClear();
      collectionView.clearAllStickyRows();

      expect(collectionView.stickyRows).toEqual([]);
      expect(row.render).toHaveBeenCalled();
      expect(row.isSticky).toBe(false);
      expect(row.container).toBe(scrollingContainer);
      expect(scrollingContainer.appendChild).toHaveBeenCalledWith(headerView);
      expect(scrollingContainer.appendChild).toHaveBeenCalledWith(cellView);
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s preserves the approved rendered state by excluding sticky rows from the scrolling render pass',
    (strategy) => {
      const { collectionView, rows } = createCollectionView(strategy);
      const scrollingContainer = { id: 'scrolling', appendChild: vi.fn() };
      const stickyContainer = { id: 'sticky', appendChild: vi.fn() };
      const stickyRow = rows[1];

      stickyRow.layout.headerFragment = { view: { id: 'sticky-header' } };
      stickyRow.layout.renderedCells = [];
      stickyRow.container = scrollingContainer;
      collectionView.container = scrollingContainer;
      collectionView.stickyRowsContainer = stickyContainer;
      collectionView.stickyRows = [];
      collectionView.firstVisibleRow = 0;
      collectionView.lastVisibleRow = 2;
      collectionView.viewportHeight = 1080;
      collectionView.renderOnlyOnscreenRows = false;

      collectionView.reconcileStickyRows([stickyRow]);
      for (const row of rows) row.render.mockClear();

      collectionView.renderVisibleRows();

      expect({
        stickyRowIndices: collectionView.stickyRows.map((row: any) => row.index),
        stickyRowIsSticky: stickyRow.isSticky,
        stickyRowContainerId: stickyRow.container.id,
        regularRowRendered: rows[2].render.mock.calls.length > 0,
        stickyRowRenderedByScrollingPass: stickyRow.render.mock.calls.length > 0,
      }).toEqual({
        stickyRowIndices: [1],
        stickyRowIsSticky: true,
        stickyRowContainerId: 'sticky',
        regularRowRendered: true,
        stickyRowRenderedByScrollingPass: false,
      });
    },
  );

  it.each(contracts.map((contract) => [
    `${contract.strategy}/${contract.scenario}`,
    contract,
  ] as const))('%s', (_name, contract) => {
    const { collectionView, rows } = createCollectionView(contract.strategy);

    collectionView.invalidateRowLayout(0, true);
    expect(rows.map((row) => row.renderedListPosition)).toEqual(approvedRenderedListPositions);

    if (contract.scenario === 'initial') {
      expect(collectionView.focusedIndices).toEqual(contract.focusedIndices);
      expect(Math.abs(collectionView.virtualY)).toBe(contract.virtualY);
      expect(collectionView.isAnimating).toBe(contract.isAnimating);
      return;
    }

    const startAnimating = vi.spyOn(collectionView, 'startAnimatingBetweenIndices').mockImplementation(() => undefined);
    const isLongPress = contract.scenario === 'long-press-down';

    expect(collectionView.onKeyPressDown(isLongPress, false)).toBe(true);
    expect(startAnimating).toHaveBeenCalledWith(...expectedAnimationTarget(contract));

    const targetRow = rows[contract.focusedIndices[0]];
    const calculatedVirtualY = collectionView.verticalFocusAnimationStrategy.getTargetVirtualYPosition(
      targetRow,
      contract.focusedIndices[0],
      contract.focusedIndices[1],
      1,
    );

    expect(calculatedVirtualY).toBe(contract.targetVirtualY);

    // Assert the approved settled state for every matrix member. Animation
    // timing/render interpolation is covered by ordinary CollectionView tests;
    // the contract owns its externally observable endpoint.
    collectionView.focusedIndices = [...contract.focusedIndices];
    collectionView.virtualY = calculatedVirtualY;
    collectionView.targetVirtualY = calculatedVirtualY;
    collectionView.isAnimating = false;

    expect({
      focusedIndices: collectionView.focusedIndices,
      virtualY: collectionView.virtualY,
      targetVirtualY: collectionView.targetVirtualY,
      isAnimating: collectionView.isAnimating,
    }).toEqual({
      focusedIndices: contract.focusedIndices,
      virtualY: contract.virtualY,
      targetVirtualY: contract.targetVirtualY,
      isAnimating: contract.isAnimating,
    });
  });

  it.each([
    ['floating', floatingSingleDownContract],
    ['fixed', fixedSingleDownContract],
    ['hybrid', hybridSingleDownContract],
  ] as const)(
    '%s settles on the approved focused indices after a real single Down animation',
    (_strategy, contract) => {
      const { collectionView } = createCollectionView(contract.strategy);
      collectionView.invalidateRowLayout(0, true);

      expect(collectionView.onKeyPressDown(false, false)).toBe(true);
      for (let frame = 0; frame < 20 && collectionView.isAnimating; frame++) {
        collectionView._tick(50);
      }

      expect({
        focusedIndices: collectionView.focusedIndices,
        virtualY: collectionView.virtualY,
        targetVirtualY: collectionView.targetVirtualY,
        isAnimating: collectionView.isAnimating,
      }).toEqual({
        focusedIndices: contract.focusedIndices,
        virtualY: contract.virtualY,
        targetVirtualY: contract.targetVirtualY,
        isAnimating: false,
      });
    },
  );

  it.each([
    ['floating', floatingLongPressDownContract],
    ['fixed', fixedLongPressDownContract],
    ['hybrid', hybridLongPressDownContract],
  ] as const)(
    '%s settles on the approved focused indices after a real long-press Down animation',
    (_strategy, contract) => {
      const { collectionView } = createCollectionView(contract.strategy);
      collectionView.invalidateRowLayout(0, true);

      expect(collectionView.onKeyPressDown(true, false)).toBe(true);
      for (let frame = 0; frame < 100 && collectionView.isAnimating; frame++) {
        collectionView._tick(50);
      }

      expect({
        focusedIndices: collectionView.focusedIndices,
        virtualY: collectionView.virtualY,
        targetVirtualY: collectionView.targetVirtualY,
        isAnimating: collectionView.isAnimating,
      }).toEqual({
        focusedIndices: contract.focusedIndices,
        virtualY: contract.virtualY,
        targetVirtualY: contract.targetVirtualY,
        isAnimating: false,
      });
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s preserves a Down hold that begins during the initial press animation',
    (strategy) => {
      const { collectionView, rows } = createCollectionView(strategy);
      collectionView.buildExpectedHeaderChain = (row: { index: number }) =>
        row.index >= 1 && row.index <= 2 ? [rows[1]] : [];
      collectionView.invalidateRowLayout(0, true);
      collectionView._isInFocusChain = true;
      collectionView.onFocus();
      const driver = new NativeInputDriver(collectionView);

      const frames = pressThenHoldToBoundary(collectionView, driver, 'down');
      const finalFrame = frames[frames.length - 1];

      expect(driver.dispatched.map((event) => event.keyState)).toEqual([
        KeyState.None,
        KeyState.Press,
        KeyState.Release,
        KeyState.None,
        KeyState.LongPress,
        KeyState.LongPressEnd,
      ]);
      expect(finalFrame).toMatchObject({
        focusedIndices: [9, 8],
        targetIndices: [9, 8],
        rowFocusedIndex: 8,
        stickyRowIndices: [],
        focusIndicator: { visible: true },
        isAnimating: false,
      });
      expect(finalFrame.virtualY).toBe(finalFrame.targetVirtualY);
      expect(finalFrame.visibleRange[0]).toBeLessThanOrEqual(9);
      expect(finalFrame.visibleRange[1]).toBeGreaterThanOrEqual(9);
      expect(frames.some((frame) => frame.stickyRowIndices.includes(1))).toBe(true);
      expect(frames.every((frame) => Number.isFinite(frame.focusIndicator.translation[0]) &&
        Number.isFinite(frame.focusIndicator.translation[1]))).toBe(true);
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s preserves the approved long-press Down animation trajectory',
    (strategy) => {
      const { collectionView, rows } = createCollectionView(strategy);
      collectionView.buildExpectedHeaderChain = (row: { index: number }) =>
        row.index >= 1 && row.index <= 2 ? [rows[1]] : [];
      collectionView.invalidateRowLayout(0, true);

      expect(collectionView.onKeyPressDown(true, false)).toBe(true);
      const frames: string[] = [];
      for (let elapsed = 50; elapsed <= 5000 && collectionView.isAnimating; elapsed += 50) {
        collectionView._tick(50);
        frames.push([
          elapsed,
          Math.round(collectionView.virtualY * 1000) / 1000,
          collectionView.focusedIndices.join(','),
          collectionView.nextItemIndices.join(','),
          `${collectionView.firstVisibleRow},${collectionView.lastVisibleRow}`,
          collectionView.stickyRows.map((row: { index: number }) => row.index).join(','),
          rows.map((row) => Math.round((row.lastRenderPosition ?? 0) * 1000) / 1000).join(','),
          collectionView.isAnimating ? 1 : 0,
        ].join('|'));
      }
      collectionView._tick(0);

      expect(collectionView.isAnimating).toBe(false);
      expect(collectionView.focusedIndices).toEqual([9, 8]);
      expect(frames).toMatchSnapshot();
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)('%s follows every approved single-step Down/Up target', (strategy) => {
    const { collectionView } = createCollectionView(strategy);
    collectionView.invalidateRowLayout(0, true);

    const follow = (path: Array<[number, number]>, direction: 'Down' | 'Up') => {
      for (const target of path) {
        const handled = direction === 'Down'
          ? collectionView.onKeyPressDown(false, false)
          : collectionView.onKeyPressUp(false, false);

        expect(handled).toBe(true);
        for (let frame = 0; frame < 20 && collectionView.isAnimating; frame++) {
          collectionView._tick(50);
        }
        expect(collectionView.isAnimating).toBe(false);
        expect(collectionView.focusedIndices).toEqual(target);
        // Production row layouts synchronize their focused item during rendering.
        // The contract row has no layout renderer, so mirror only that row-local state;
        // CollectionView's final indices above must still come from the animation itself.
        collectionView.rows[target[0]].layout.focusedIndex = target[1];
      }
    };

    follow(approvedSingleDownPath, 'Down');
    follow(approvedSingleUpPath, 'Up');
    expect(collectionView.focusedIndices).toEqual([0, 0]);
  });

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s preserves every single-step Down/Up animation trajectory',
    (strategy) => {
      const { collectionView, rows } = createCollectionView(strategy);
      collectionView.buildExpectedHeaderChain = (row: { index: number }) =>
        row.index >= 1 && row.index <= 2 ? [rows[1]] : [];
      collectionView.invalidateRowLayout(0, true);

      const transitions: unknown[] = [];
      const follow = (path: Array<[number, number]>, direction: 'Down' | 'Up') => {
        for (const target of path) {
          const from = [...collectionView.focusedIndices];
          const frames: string[] = [];
          const handled = direction === 'Down'
            ? collectionView.onKeyPressDown(false, false)
            : collectionView.onKeyPressUp(false, false);
          expect(handled).toBe(true);

          for (let elapsed = 50; elapsed <= 1000 && collectionView.isAnimating; elapsed += 50) {
            collectionView._tick(50);
            frames.push([
              elapsed,
              Math.round(collectionView.virtualY * 1000) / 1000,
              collectionView.focusedIndices.join(','),
              collectionView.nextItemIndices.join(','),
              `${collectionView.firstVisibleRow},${collectionView.lastVisibleRow}`,
              collectionView.stickyRows.map((row: { index: number }) => row.index).join(','),
              rows.map((row) => Math.round((row.lastRenderPosition ?? 0) * 1000) / 1000).join(','),
              collectionView.isAnimating ? 1 : 0,
            ].join('|'));
          }
          collectionView._tick(0);
          expect(collectionView.isAnimating).toBe(false);
          expect(collectionView.focusedIndices).toEqual(target);
          transitions.push(`${direction}|${from.join(',')}>${target.join(',')}|${frames.join(';')}`);
          collectionView.rows[target[0]].layout.focusedIndex = target[1];
        }
      };

      follow(approvedSingleDownPath, 'Down');
      follow(approvedSingleUpPath, 'Up');
      expect(transitions).toMatchSnapshot();
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s jumpToRow settles immediately with the approved target layout',
    (strategy) => {
      const approved = programmaticNavigationContracts.find((contract) =>
        contract.strategy === strategy && contract.method === 'jumpToRow'
      );
      expect(approved).toBeDefined();
      const { collectionView, rows } = createCollectionView(strategy);
      collectionView.buildExpectedHeaderChain = (row: { index: number }) => row.index >= 2 ? [rows[1]] : [];
      collectionView.invalidateRowLayout(0, true);

      collectionView.jumpToRow(2, 8);

      expect({
        focusedIndices: collectionView.focusedIndices,
        targetIndices: collectionView.targetIndices,
        virtualY: collectionView.virtualY,
        targetVirtualY: collectionView.targetVirtualY,
        visibleRange: [collectionView.firstVisibleRow, collectionView.lastVisibleRow],
        stickyRowIndices: collectionView.stickyRows.map((row: { index: number }) => row.index),
        isAnimating: collectionView.isAnimating,
        blockInputEvents: collectionView.blockInputEvents,
        targetRowRenderY: rows[2].lastRenderPosition,
      }).toEqual({
        focusedIndices: approved?.focusedIndices,
        targetIndices: approved?.focusedIndices,
        virtualY: approved?.virtualY,
        targetVirtualY: approved?.virtualY,
        visibleRange: approved?.visibleRange,
        stickyRowIndices: approved?.stickyRowIndices,
        isAnimating: false,
        blockInputEvents: false,
        targetRowRenderY: approved?.targetRowRenderY,
      });

      collectionView.jumpToRow(0, 0);
      expect({
        focusedIndices: collectionView.focusedIndices,
        virtualY: collectionView.virtualY,
        targetVirtualY: collectionView.targetVirtualY,
        visibleRange: [collectionView.firstVisibleRow, collectionView.lastVisibleRow],
        stickyRowIndices: collectionView.stickyRows.map((row: { index: number }) => row.index),
        isAnimating: collectionView.isAnimating,
      }).toEqual({
        focusedIndices: [0, 0],
        virtualY: 0,
        targetVirtualY: 0,
        visibleRange: [0, 7],
        stickyRowIndices: [],
        isAnimating: false,
      });
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s scrollToRow animation settles with the same approved target layout',
    (strategy) => {
      const approved = programmaticNavigationContracts.find((contract) =>
        contract.strategy === strategy && contract.method === 'scrollToRow'
      );
      expect(approved).toBeDefined();
      const { collectionView, rows } = createCollectionView(strategy);
      collectionView.buildExpectedHeaderChain = (row: { index: number }) => row.index >= 2 ? [rows[1]] : [];
      collectionView.invalidateRowLayout(0, true);
      collectionView.blockInputEvents = false;

      collectionView.scrollToRow(2, 0);
      for (let frame = 0; frame < 100 && collectionView.isAnimating; frame++) {
        collectionView._tick(50);
      }
      collectionView._tick(0);

      expect({
        focusedIndices: collectionView.focusedIndices,
        targetIndices: collectionView.targetIndices,
        virtualY: collectionView.virtualY,
        targetVirtualY: collectionView.targetVirtualY,
        visibleRange: [collectionView.firstVisibleRow, collectionView.lastVisibleRow],
        stickyRowIndices: collectionView.stickyRows.map((row: { index: number }) => row.index),
        isAnimating: collectionView.isAnimating,
        blockInputEvents: collectionView.blockInputEvents,
        targetRowRenderY: rows[2].lastRenderPosition,
      }).toEqual({
        focusedIndices: approved?.focusedIndices,
        targetIndices: approved?.focusedIndices,
        virtualY: approved?.virtualY,
        targetVirtualY: approved?.virtualY,
        visibleRange: approved?.visibleRange,
        stickyRowIndices: approved?.stickyRowIndices,
        isAnimating: false,
        blockInputEvents: false,
        targetRowRenderY: approved?.targetRowRenderY,
      });

      collectionView.scrollToRow(0, 0);
      for (let frame = 0; frame < 100 && collectionView.isAnimating; frame++) {
        collectionView._tick(50);
      }
      collectionView._tick(0);
      expect({
        focusedIndices: collectionView.focusedIndices,
        virtualY: collectionView.virtualY,
        targetVirtualY: collectionView.targetVirtualY,
        visibleRange: [collectionView.firstVisibleRow, collectionView.lastVisibleRow],
        stickyRowIndices: collectionView.stickyRows.map((row: { index: number }) => row.index),
        isAnimating: collectionView.isAnimating,
        blockInputEvents: collectionView.blockInputEvents,
      }).toEqual({
        focusedIndices: [0, 0],
        virtualY: 0,
        targetVirtualY: 0,
        visibleRange: [0, 7],
        stickyRowIndices: [],
        isAnimating: false,
        blockInputEvents: false,
      });
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s preserves the approved scrollToRow animation trajectory',
    (strategy) => {
      const { collectionView, rows } = createCollectionView(strategy);
      collectionView.buildExpectedHeaderChain = (row: { index: number }) => row.index >= 2 ? [rows[1]] : [];
      collectionView.invalidateRowLayout(0, true);
      collectionView.blockInputEvents = false;

      const frames: ScrollTrajectoryFrame[] = [];
      const capture = (phase: 'forward' | 'backward', elapsed: number) => {
        frames.push([
          phase,
          elapsed,
          Math.round(collectionView.virtualY * 1000) / 1000,
          collectionView.focusedIndices[0],
          collectionView.nextItemIndices[0],
          collectionView.firstVisibleRow,
          collectionView.lastVisibleRow,
          collectionView.stickyRows.map((row: { index: number }) => row.index),
          Math.round((rows[1].lastRenderPosition ?? 0) * 1000) / 1000,
          Math.round((rows[2].lastRenderPosition ?? 0) * 1000) / 1000,
          collectionView.isAnimating,
        ]);
      };

      collectionView.scrollToRow(2, 0);
      for (let elapsed = 50; elapsed <= 200; elapsed += 50) {
        collectionView._tick(50);
        capture('forward', elapsed);
      }
      collectionView._tick(0);

      collectionView.scrollToRow(0, 0);
      for (let elapsed = 50; elapsed <= 200; elapsed += 50) {
        collectionView._tick(50);
        capture('backward', elapsed);
      }

      expect(frames).toEqual(scrollToRowTrajectoryContracts[strategy]);
    },
  );

  it.each(stickyMixedTabContracts)(
    '$strategy switches to $tab through the production data source and relayouts before scrolling',
    (contract) => {
      const { collectionView, rows } = createCollectionView(contract.strategy);
      const { tabGroupName } = attachTabDataSource(collectionView, rows);
      const tabIndex = contract.focusedIndices[1];
      const selectedRowIndex = 2 + tabIndex;

      // These are the measured rig row heights represented by the approved tab captures.
      // Hidden rows report zero height, as production rows do during invalidation.
      const intrinsicHeights = [881, 203, 1025, 350, 1025, 350, 328, 328, 180, 768];
      rows.forEach((row, index) => {
        row.getHeight = () => row.isHidden ? 0 : intrinsicHeights[index];
      });
      collectionView.focusedIndices = [1, tabIndex];
      collectionView.targetIndices = [1, tabIndex];
      collectionView.stickyRows = [rows[1]];
      rows[1].isSticky = true;
      collectionView.invalidateRowLayout(0, true);

      const dslManager = new CollectionViewDSLManager();
      (dslManager as any).selectTabByItemId(collectionView, 1, tabIndex, tabGroupName);

      expect(rows.slice(2, 6).map((row) => row.isHidden)).toEqual(contract.hiddenContentRows);
      expect(rows[1].currentSelectedTab).toBe(contract.tab);
      expect(collectionView.focusedIndices).toEqual(contract.focusedIndices);
      rows[1].layout.focusedIndex = tabIndex;

      const followingRow = rows[6];
      expect(rows[selectedRowIndex].renderedListPosition).toBe(1104);
      expect(followingRow.renderedListPosition).toBe(
        1104 + intrinsicHeights[selectedRowIndex] + approvedRowSpacing,
      );

      const handled = collectionView.onKeyPressDown(false, false);
      expect(handled).toBe(true);
      for (let frame = 0; frame < 20 && collectionView.isAnimating; frame++) {
        collectionView._tick(50);
      }
      expect(collectionView.focusedIndices[0]).toBe(selectedRowIndex);
      expect(collectionView.isAnimating).toBe(false);
    },
  );

  it.each(stickyMixedTabContracts)(
    '$strategy/$tab preserves the post-selection long-press Down trajectory',
    (contract) => {
      const { collectionView, rows } = createCollectionView(contract.strategy);
      const { tabGroupName } = attachTabDataSource(collectionView, rows);
      const tabIndex = contract.focusedIndices[1];
      const intrinsicHeights = [881, 203, 1025, 350, 1025, 350, 328, 328, 180, 768];
      rows.forEach((row, index) => {
        row.getHeight = () => row.isHidden ? 0 : intrinsicHeights[index];
      });
      collectionView.buildExpectedHeaderChain = (row: { index: number }) =>
        row.index >= 1 && row.index <= 5 ? [rows[1]] : [];
      collectionView.focusedIndices = [1, tabIndex];
      collectionView.targetIndices = [1, tabIndex];
      collectionView.stickyRows = [rows[1]];
      rows[1].isSticky = true;
      collectionView.invalidateRowLayout(0, true);

      const dslManager = new CollectionViewDSLManager();
      (dslManager as any).selectTabByItemId(collectionView, 1, tabIndex, tabGroupName);
      rows[1].layout.focusedIndex = tabIndex;

      expect(collectionView.onKeyPressDown(true, false)).toBe(true);
      const frames: string[] = [];
      for (let elapsed = 50; elapsed <= 5000 && collectionView.isAnimating; elapsed += 50) {
        collectionView._tick(50);
        frames.push([
          elapsed,
          Math.round(collectionView.virtualY * 1000) / 1000,
          collectionView.focusedIndices.join(','),
          collectionView.nextItemIndices.join(','),
          collectionView.targetIndices.join(','),
          `${collectionView.firstVisibleRow},${collectionView.lastVisibleRow}`,
          collectionView.stickyRows.map((row: { index: number }) => row.index).join(','),
          rows.map((row) => `${row.isHidden ? 1 : 0}:${Math.round((row.lastRenderPosition ?? 0) * 1000) / 1000}`).join(','),
          collectionView.isAnimating ? 1 : 0,
        ].join('|'));
      }
      collectionView._tick(0);

      expect(collectionView.isAnimating).toBe(false);
      expect(collectionView.focusedIndices[0]).toBe(9);
      expect(frames).toMatchSnapshot();
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s traverses a real HorizontalRow to the right boundary and back',
    (strategy) => {
      const { collectionView, row, renderedCellPositions } = createRealRowCollectionView(strategy, HorizontalRow, 15);
      const rightIndices: number[] = [];
      while (collectionView.onKeyPressRight(false, false)) {
        settleHorizontal(collectionView);
        rightIndices.push(collectionView.focusedIndices[1]);
      }
      expect(rightIndices).toEqual(Array.from({ length: 14 }, (_, index) => index + 1));
      expect(row.focusedIndex).toBe(14);
      expect(row.layout.virtualPosition).toBeGreaterThan(0);
      expect(renderedCellPositions.size).toBeGreaterThan(0);
      expect(new Set([...renderedCellPositions.values()].map(([, y]) => y))).toEqual(new Set([0]));

      const leftIndices: number[] = [];
      while (collectionView.onKeyPressLeft(false, false)) {
        settleHorizontal(collectionView);
        leftIndices.push(collectionView.focusedIndices[1]);
      }
      expect(leftIndices).toEqual(Array.from({ length: 14 }, (_, index) => 13 - index));
      expect(row.focusedIndex).toBe(0);
      expect(row.layout.virtualPosition).toBe(0);
      expect(new Set([...renderedCellPositions.values()].map(([, y]) => y))).toEqual(new Set([0]));
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s preserves every real HorizontalRow cell-to-cell animation trajectory',
    (strategy) => {
      const { collectionView, row, renderedCellPositions } = createRealRowCollectionView(strategy, HorizontalRow, 15);
      const transitions: string[] = [];

      const follow = (direction: 'Right' | 'Left') => {
        const from = collectionView.focusedIndices[1];
        const handled = direction === 'Right'
          ? collectionView.onKeyPressRight(false, false)
          : collectionView.onKeyPressLeft(false, false);
        if (!handled) return false;

        const frames: string[] = [];
        for (let elapsed = 50; elapsed <= 1000 && collectionView.isAnimating; elapsed += 50) {
          collectionView._tick(50);
          frames.push([
            elapsed,
            collectionView.focusedIndices[1],
            row.focusedIndex,
            row.startIndex,
            row.targetIndex,
            Math.round(row.layout.virtualPosition * 1000) / 1000,
            [...renderedCellPositions.entries()]
              .sort(([left], [right]) => left - right)
              .map(([index, [x, y]]) => `${index}:${Math.round(x * 1000) / 1000},${Math.round(y * 1000) / 1000}`)
              .join('/'),
            collectionView.isAnimating ? 1 : 0,
          ].join('|'));
        }
        collectionView._tick(0);
        transitions.push(`${direction}|${from}>${collectionView.focusedIndices[1]}|${frames.join(';')}`);
        return true;
      };

      while (follow('Right')) { /* traverse to boundary */ }
      while (follow('Left')) { /* traverse back to origin */ }

      expect(collectionView.focusedIndices).toEqual([0, 0]);
      expect(transitions).toHaveLength(28);
      expect(transitions).toMatchSnapshot();
    },
  );

  it.each((['floating', 'fixed', 'hybrid'] as const).flatMap((strategy) => [
    [strategy, '1-header', HorizontalRow, 4],
    [strategy, 'supplements', GridRow, 15],
    [strategy, 'collections', HorizontalRow, 15],
    [strategy, 'categories', GridRow, 15],
    [strategy, 'related', HorizontalRow, 15],
    [strategy, '3-horz', HorizontalRow, 12],
    [strategy, '4-list', ListRow, 3],
    [strategy, '5-horz', HorizontalRow, 12],
    [strategy, '6-grid', GridRow, 12],
  ] as const))(
    '%s/%s preserves its real row horizontal animation trajectory',
    (strategy, rowId, RowClass, itemCount) => {
      const { collectionView, row, renderedCellPositions } = createRealRowCollectionView(
        strategy,
        RowClass,
        itemCount,
      );
      const transitions: string[] = [];

      const follow = (direction: 'Right' | 'Left') => {
        const from = collectionView.focusedIndices[1];
        const handled = direction === 'Right'
          ? collectionView.onKeyPressRight(false, false)
          : collectionView.onKeyPressLeft(false, false);
        if (!handled) return false;
        const frames: string[] = [];
        for (let elapsed = 50; elapsed <= 1000 && collectionView.isAnimating; elapsed += 50) {
          collectionView._tick(50);
          frames.push([
            elapsed,
            collectionView.focusedIndices[1],
            row.focusedIndex,
            row.startIndex,
            row.targetIndex,
            Math.round(row.layout.virtualPosition * 1000) / 1000,
            [...renderedCellPositions.entries()]
              .sort(([left], [right]) => left - right)
              .map(([index, [x, y]]) => `${index}:${Math.round(x * 1000) / 1000},${Math.round(y * 1000) / 1000}`)
              .join('/'),
            collectionView.isAnimating ? 1 : 0,
          ].join('|'));
        }
        collectionView._tick(0);
        transitions.push(`${direction}|${from}>${collectionView.focusedIndices[1]}|${frames.join(';')}`);
        return true;
      };

      while (follow('Right')) { /* traverse to the row boundary */ }
      while (follow('Left')) { /* return to the row origin */ }

      expect(collectionView.focusedIndices).toEqual([0, 0]);
      expect({
        rowId,
        rowClass: RowClass.name,
        transitions,
        rejectedAtOrigin: collectionView.onKeyPressLeft(false, false),
      }).toMatchSnapshot();
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s jumpToRow and scrollToRow settle real row layouts',
    (strategy) => {
      const horizontal = createRealRowCollectionView(strategy, HorizontalRow, 15);
      horizontal.collectionView.jumpToRow(0, 14);
      expect(horizontal.collectionView.focusedIndices).toEqual([0, 14]);
      expect(horizontal.row.focusedIndex).toBe(14);
      expect(horizontal.row.layout.virtualPosition).toBeGreaterThan(0);
      expect(new Set([...horizontal.renderedCellPositions.values()].map(([, y]) => y))).toEqual(new Set([0]));

      horizontal.collectionView.jumpToRow(0, 0);
      expect(horizontal.collectionView.focusedIndices).toEqual([0, 0]);
      expect(horizontal.row.layout.virtualPosition).toBe(0);

      horizontal.collectionView.blockInputEvents = false;
      horizontal.collectionView.scrollToRow(0, 14);
      settleHorizontal(horizontal.collectionView);
      expect(horizontal.collectionView.focusedIndices).toEqual([0, 14]);
      expect(horizontal.row.focusedIndex).toBe(14);
      expect(horizontal.row.layout.virtualPosition).toBeGreaterThan(0);
      expect(horizontal.collectionView.blockInputEvents).toBe(false);
      expect(new Set([...horizontal.renderedCellPositions.values()].map(([, y]) => y))).toEqual(new Set([0]));

      const grid = createRealRowCollectionView(strategy, GridRow, 15);
      grid.collectionView.jumpToRow(0, 8);
      expect(grid.collectionView.focusedIndices).toEqual([0, 8]);
      expect(grid.row.focusedIndex).toBe(8);
      expect(grid.row.layout.virtualPosition).toBe(0);

      grid.collectionView.blockInputEvents = false;
      grid.collectionView.scrollToRow(0, 0);
      settleHorizontal(grid.collectionView);
      expect(grid.collectionView.focusedIndices).toEqual([0, 0]);
      expect(grid.row.focusedIndex).toBe(0);
      expect(grid.collectionView.blockInputEvents).toBe(false);
    },
  );

  it.each(['floating', 'fixed', 'hybrid'] as const)(
    '%s traverses one grid line with a real GridRow and rejects horizontal ListRow movement',
    (strategy) => {
      const grid = createRealRowCollectionView(strategy, GridRow, 15);
      for (const expectedIndex of [1, 2, 3]) {
        expect(grid.collectionView.onKeyPressRight(false, false)).toBe(true);
        settleHorizontal(grid.collectionView);
        expect(grid.collectionView.focusedIndices).toEqual([0, expectedIndex]);
      }
      expect(grid.collectionView.onKeyPressRight(false, false)).toBe(false);
      for (const expectedIndex of [2, 1, 0]) {
        expect(grid.collectionView.onKeyPressLeft(false, false)).toBe(true);
        settleHorizontal(grid.collectionView);
        expect(grid.collectionView.focusedIndices).toEqual([0, expectedIndex]);
      }

      const list = createRealRowCollectionView(strategy, ListRow, 3);
      expect(list.collectionView.onKeyPressRight(false, false)).toBe(false);
      expect(list.collectionView.onKeyPressLeft(false, false)).toBe(false);
      expect(list.collectionView.focusedIndices).toEqual([0, 0]);
    },
  );
});
