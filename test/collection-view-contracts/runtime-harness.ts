/* eslint-disable @typescript-eslint/no-explicit-any */
import { vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({ PlatformTaskAppInitializer: {}, default: {} }));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('@hs-src/hosanna-ui/async/AsyncApi.ts', () => ({ AsyncCommand: { inject: vi.fn() } }));

import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { HorizontalRow } from '@hs-src/hosanna-list/HorizontalRow';
import { GridRow } from '@hs-src/hosanna-list/GridRow';
import { ListRow } from '@hs-src/hosanna-list/ListRow';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { VerticalFixedFocusAnimationStrategy } from '@hs-src/hosanna-list/focusStrategies/VerticalFixedFocusAnimationStrategy';
import { VerticalFloatingFocusAnimationStrategy } from '@hs-src/hosanna-list/focusStrategies/VerticalFloatingFocusAnimationStrategy';
import { VerticalHybridFocusAnimationStrategy } from '@hs-src/hosanna-list/focusStrategies/VerticalHybridFocusAnimationStrategy';

export { GridRow, HorizontalRow, ListRow };
export type VerticalStrategy = 'floating' | 'fixed' | 'hybrid';
export type ContractRowClass = typeof HorizontalRow | typeof GridRow | typeof ListRow;
let prepared = false;

export function prepareContractRuntime(): void {
  if (prepared) return;
  prepared = true;
  addWebGlobals();
  const collectionViewDSLManager = {
    onItemSelected: vi.fn(), onItemLongPressSelected: vi.fn(), onOptionsKeyPressed: vi.fn(),
    onItemFocused: vi.fn(), onItemBlurred: vi.fn(), onInputEvent: vi.fn().mockReturnValue(false),
  };
  const nodePool = {
    get: vi.fn(() => ({ visible: false, text: '', update: vi.fn(), appendChild: vi.fn() })),
    release: vi.fn(),
  };
  const fontManager = { getFontWithKey: vi.fn(() => ({})) };
  const viewFragmentProvider = { getViewFragment: vi.fn(), synchronizeRemovedViews: vi.fn() };
  const timerService = {
    registerTickable: vi.fn(),
    unregisterTickable: vi.fn(),
    setTimeout: vi.fn(),
    clearTimeout: vi.fn(),
  };
  const hosannaDevice = {
    screenInfo: { safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } },
    getScreenInfo: vi.fn(() => ({ safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 } })),
  };
  prepareUITestEnv({
    __hs_container: {
      viewManager: new ViewManager(), collectionViewDSLManager, nodePool, fontManager, viewFragmentProvider,
      timerService, hosannaDevice,
      dataSourceRowLoadingManager: { startRowLoading: vi.fn(), stopRowLoading: vi.fn() },
      rowCallbacksProvider: { getCallbacksForRow: vi.fn().mockReturnValue(undefined) },
      textToSpeechManager: { getEnabled: vi.fn().mockReturnValue(false), sayAudioItem: vi.fn() },
    },
    __hs_ioc: {
      resolve: vi.fn((key: string) => {
        if (key === 'collectionViewDSLManager') return collectionViewDSLManager;
        if (key === 'nodePool') return nodePool;
        if (key === 'fontManager') return fontManager;
        if (key === 'viewFragmentProvider') return viewFragmentProvider;
        if (key === 'focusManager') return {
          setFocus: vi.fn(), focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
        };
        return undefined;
      }),
    },
  });
}

export function createBareCollectionView(strategy: VerticalStrategy = 'floating'): any {
  prepareContractRuntime();
  const collectionView = new CollectionViewView() as any;
  collectionView.applyStateChanges();
  collectionView.container = {
    id: 'scrolling', appendChild: vi.fn(), removeChild: vi.fn(), clippingRect: [0, 0, 1920, 1080],
  };
  collectionView.overlaysContainer = { appendChild: vi.fn(), removeChild: vi.fn() };
  collectionView.stickyRowsContainer = { id: 'sticky', appendChild: vi.fn(), removeChild: vi.fn() };
  Object.assign(collectionView, {
    rows: [], stickyRows: [], numberOfItems: 0, isContentSet: true, isRendered: true,
    isAnimating: false, virtualY: 0, targetVirtualY: 0, focusedIndices: [0, 0],
    targetIndices: [0, 0], firstVisibleRow: 0, lastVisibleRow: 0,
  });
  collectionView.buildExpectedHeaderChain = () => [];
  collectionView.getStickyRows = () => [];
  collectionView.verticalFocusAnimationStrategy = strategy === 'fixed'
    ? new VerticalFixedFocusAnimationStrategy(collectionView)
    : strategy === 'hybrid'
      ? new VerticalHybridFocusAnimationStrategy(collectionView)
      : new VerticalFloatingFocusAnimationStrategy(collectionView);
  return collectionView;
}

export interface RealRowDefinition {
  id: string;
  itemCount: number;
  itemIds?: readonly string[];
  settings: Record<string, unknown>;
  rowClass?: ContractRowClass;
  variableWidths?: number[];
  variablePositions?: number[];
}

export function mountRealRow(
  collectionView: any,
  definition: RealRowDefinition,
  rowIndex = collectionView.rows.length,
): { row: any; renderedCellPositions: Map<number, [number, number]> } {
  const RowClass = definition.rowClass ?? HorizontalRow;
  const row = new RowClass() as any;
  const itemIds = definition.itemIds ?? Array.from(
    { length: definition.itemCount },
    (_, index) => `${definition.id}-item-${index}`,
  );
  if (itemIds.length !== definition.itemCount) {
    throw new Error(
      `Row "${definition.id}" expected ${definition.itemCount} item IDs, received ${itemIds.length}`,
    );
  }
  row.mount(collectionView, {
    id: definition.id,
    index: rowIndex,
    items: itemIds.map((id) => ({ id })),
    data: { label: definition.id },
    settings: definition.settings,
  });
  const layout = row.layout as any;
  if (definition.variableWidths || definition.variablePositions) {
    if (!definition.variableWidths || !definition.variablePositions) {
      throw new Error(`Variable-width row "${definition.id}" requires both widths and positions`);
    }
    if (!row.isVariableWidth) {
      throw new Error(`Variable-width row "${definition.id}" must set settings.isVariableWidth`);
    }
    if (typeof layout.setCellWidthsAndPositions !== 'function') {
      throw new Error(`Row "${definition.id}" does not support variable-width geometry`);
    }
    layout.setCellWidthsAndPositions(definition.variableWidths, definition.variablePositions);
    if (layout.getHorizontalVirtualPositionForIndex(1) !== (definition.variablePositions[1] ?? 0)) {
      throw new Error(`Variable-width geometry was not installed for row "${definition.id}"`);
    }
  }
  let cellIndex = 0;
  const renderedCellPositions = new Map<number, [number, number]>();
  layout.instancePool = {
    get: vi.fn(() => {
      const cell: any = {
        index: cellIndex++, viewFragment: undefined, focusable: true, setVisible: vi.fn(),
        setContent: vi.fn(), applyViewStatus: vi.fn(), applyScale: vi.fn(), reset: vi.fn(), row,
      };
      cell.renderAt = vi.fn((x: number, y: number) => renderedCellPositions.set(cell.index, [x, y]));
      return cell;
    }),
    release: vi.fn(),
  };
  layout.nodePool = {
    get: vi.fn(() => ({ visible: false, update: vi.fn(), appendChild: vi.fn() })), release: vi.fn(),
  };
  layout.fontManager = { getFontWithKey: vi.fn(() => ({})) };
  layout.viewFragmentProvider = { synchronizeRemovedViews: vi.fn() };
  layout.headerLabel = { update: vi.fn(), visible: false };
  row.index = rowIndex;
  row.renderedListPosition = rowIndex * ((Number(definition.settings.height) || 0) + 21);
  row.screenYPosition = Array.isArray(definition.settings.screenPosition)
    ? Number(definition.settings.screenPosition[1]) || 0 : 0;
  row.isOnScreen = true;
  row.focusedIndex = 0;
  row.layout.focusedIndex = 0;
  collectionView.rows = [...collectionView.rows, row];
  collectionView.numberOfItems = collectionView.rows.length;
  return { row, renderedCellPositions };
}

export function createRealCollection(
  strategy: VerticalStrategy,
  definitions: RealRowDefinition[],
): { collectionView: any; rows: any[]; renderedCellPositions: Array<Map<number, [number, number]>> } {
  const collectionView = createBareCollectionView(strategy);
  const mounted = definitions.map((definition, index) => mountRealRow(collectionView, definition, index));
  collectionView.rows = mounted.map(({ row }) => row);
  collectionView.hasStickyRows = collectionView.rows.some((row: { sectionHeader: boolean }) => row.sectionHeader);
  collectionView.numberOfItems = collectionView.rows.length;
  collectionView.firstVisibleRow = 0;
  collectionView.lastVisibleRow = Math.max(0, collectionView.rows.length - 1);
  collectionView.focusedIndices = [0, 0];
  collectionView.targetIndices = [0, 0];
  collectionView.invalidateRowLayout(0, true);
  return {
    collectionView,
    rows: collectionView.rows,
    renderedCellPositions: mounted.map(({ renderedCellPositions }) => renderedCellPositions),
  };
}

export function settleCollectionView(collectionView: any, frameMilliseconds = 50): void {
  for (let frame = 0; frame < 200 && collectionView.isAnimating; frame++) collectionView._tick(frameMilliseconds);
  collectionView._tick(0);
}

export interface RuntimeStateSignature {
  focus: [number, number];
  target: [number, number];
  virtualY: number;
  targetVirtualY: number;
  visible: [number, number];
  sticky: number[];
  rows: Array<{
    index: number;
    renderedY: number;
    screenY: number;
    virtualX: number;
  }>;
}

export function captureRuntimeState(collectionView: any): RuntimeStateSignature {
  const round = (value: unknown) => Math.round(Number(value) * 1000) / 1000;
  return {
    focus: [...collectionView.focusedIndices] as [number, number],
    target: [...collectionView.targetIndices] as [number, number],
    virtualY: round(collectionView.virtualY),
    targetVirtualY: round(collectionView.targetVirtualY),
    visible: [collectionView.firstVisibleRow, collectionView.lastVisibleRow],
    sticky: (collectionView.stickyRows ?? []).map((row: { index: number }) => row.index),
    rows: collectionView.rows.map((row: any) => ({
      index: row.index,
      renderedY: round(row.renderedListPosition),
      screenY: round(row.screenYPosition),
      virtualX: round(row.layout?.virtualPosition ?? row.virtualPosition ?? 0),
    })),
  };
}

export function settleCollectionViewWithTrace(
  collectionView: any,
  frameMilliseconds = 50,
): RuntimeStateSignature[] {
  const frames: RuntimeStateSignature[] = [];
  const hasActiveAnimation = () =>
    collectionView.isAnimating || collectionView.rows.some((row: { isAnimating?: boolean }) => row.isAnimating);
  for (let frame = 0; frame < 200 && hasActiveAnimation(); frame++) {
    collectionView._tick(frameMilliseconds);
    frames.push(captureRuntimeState(collectionView));
  }
  collectionView._tick(0);
  if (frames.length === 0 || frames[frames.length - 1]?.focus.join(',') !== collectionView.focusedIndices.join(',')) {
    frames.push(captureRuntimeState(collectionView));
  }
  return frames;
}
