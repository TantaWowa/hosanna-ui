import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GridRow } from './GridRow';
import { HorizontalRow } from './HorizontalRow';
import { ListRow } from './ListRow';
import { EPGProgramLayout } from './EPGProgramLayout';
import { BaseCell } from './BaseCell';
import { DynamicCell } from './DynamicCell';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import type { IViewFragment } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { createBareCollectionView, mountRealRow, prepareContractRuntime } from '../../test/collection-view-contracts/runtime-harness';

beforeAll(prepareContractRuntime);

/** Custom cells own presentation only; the layout owns percentage membership. */
class CustomFocusPercentCell extends BaseCell {
  supportsFocusPercent = true;
  supportsRowFocusPercent = true;
  focusPercent: number | undefined;
  rowFocusPercent: number | undefined;
  visible = false;
  samples: number[][] = [];
  activeAtLifecycle: string[] = [];

  setFocusPercents(item: number, row: number): void {
    this.focusPercent = item;
    this.rowFocusPercent = row;
    this.samples.push([item, row]);
  }

  override setVisible(visible: boolean): void {
    if (!visible && this._focusPercentRegistration?.owner) this.activeAtLifecycle.push('hide');
    this.visible = visible;
  }

  override reset(): void {
    if (this._focusPercentRegistration?.owner) this.activeAtLifecycle.push('reset');
    super.reset();
  }

  override onWillRelease(): void {
    if (this._focusPercentRegistration?.owner) this.activeAtLifecycle.push('release');
    super.onWillRelease();
  }
}

function customCellRow(kind: 'horizontal' | 'grid' | 'variable' | 'list' | 'epg') {
  const collectionView = createBareCollectionView('floating');
  const grid = kind === 'grid';
  const rowType = grid ? 'GridRow' : kind === 'list' ? 'ListRow' : 'HorizontalRow';
  const { row } = mountRealRow(collectionView, {
    id: 'custom-row', itemCount: 80, rowClass: grid ? GridRow : kind === 'list' ? ListRow : HorizontalRow,
    settings: {
      rowType, height: 1080, isVariableWidth: kind === 'variable' || kind === 'epg',
      cellSize: [180, 140], spacing: 12, numCols: 5,
      viewportWidth: 960, viewportHeight: 420,
      headerSettings: { headerAppearance: 'none', height: 0 },
      focusSettings: { feedbackOffsets: [0, 0, 0, 0] },
    },
  });
  row.layout.releaseAllCells();
  if (kind === 'variable') {
    row.layout.setCellWidthsAndPositions(
      row.content.items.map((_item: unknown, index: number) => index % 2 === 0 ? 180 : 220),
      row.content.items.map((_item: unknown, index: number) => Math.floor(index / 2) * 424 + index % 2 * 192),
    );
  }
  if (kind === 'epg') {
    for (let index = 0; index < row.content.items.length; index++) {
      Object.assign(row.content.items[index], { startSec: index * 200, endSec: (index + 1) * 200 });
    }
    const layout = new EPGProgramLayout();
    Reflect.set(layout, 'appConfig', { get: () => undefined });
    layout.assignRow(row);
    row.layout = layout;
  }
  const pool = new InstancePool();
  pool.prepopulate('custom-focus-cell', CustomFocusPercentCell, 80);
  row.cellSettingsKey = 'custom-focus-cell';
  row.layout.instancePool = pool;
  collectionView._isInFocusChain = true;
  row.layout.calculateVisibleCells(0, 0, false);
  const manager = collectionView.collectionViewFocusManager;
  manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
  const cell = row.layout.getRenderedCell(0) as CustomFocusPercentCell;
  cell.samples = [];
  return { collectionView, row, manager, pool, cell };
}

it.each(['item', 'row'] as const)('initializes %s-only progress enabled during content binding before showing the presentation', capability => {
  const { row, pool } = customCellRow('horizontal');
  row.layout.releaseAllCells();
  row.content.items = [{ id: 'late-opt-in' }];
  const cell = new CustomFocusPercentCell();
  cell.supportsFocusPercent = false;
  cell.supportsRowFocusPercent = false;
  const bindContent = cell.setContent.bind(cell);
  vi.spyOn(cell, 'setContent').mockImplementation((nextRow, item) => {
    bindContent(nextRow, item);
    // Binding creates a new hidden presentation and discovers its capability.
    cell.visible = false;
    cell.supportsFocusPercent = capability === 'item';
    cell.supportsRowFocusPercent = capability === 'row';
  });
  const visibilityWhenSampled: boolean[] = [];
  const applySample = cell.setFocusPercents.bind(cell);
  vi.spyOn(cell, 'setFocusPercents').mockImplementation((item, rowPercent) => {
    visibilityWhenSampled.push(cell.visible);
    applySample(item, rowPercent);
  });
  const progressWhenShown: (number | undefined)[] = [];
  const setVisible = cell.setVisible.bind(cell);
  vi.spyOn(cell, 'setVisible').mockImplementation(visible => {
    // getCell may show the unbound cell before content creates its presentation.
    if (visible && cell.item !== undefined) {
      progressWhenShown.push(capability === 'item' ? cell.focusPercent : cell.rowFocusPercent);
    }
    setVisible(visible);
  });
  vi.spyOn(pool, 'get').mockReturnValue(cell);

  row.layout.calculateVisibleCells(0, 0, false);

  expect(row.layout.getRenderedCell(0)).toBe(cell);
  expect(cell.samples).toEqual([[1, 1]]);
  expect(visibilityWhenSampled).toEqual([false]);
  expect(progressWhenShown).toEqual([1]);
  expect(cell.visible).toBe(true);
});

it.each(['item', 'row'] as const)('rediscovers %s progress changed during binding of the same item', capability => {
  const { row, manager, cell } = customCellRow('grid');
  const sameItem = cell.item;
  manager.unregisterFocusPercentCell(cell);
  cell.supportsFocusPercent = false;
  cell.supportsRowFocusPercent = false;
  cell.samples = [];
  const bindContent = cell.setContent.bind(cell);
  const binding = vi.spyOn(cell, 'setContent').mockImplementation((nextRow, item) => {
    expect(item).toBe(sameItem);
    bindContent(nextRow, item);
    cell.visible = false;
    cell.supportsFocusPercent = capability === 'item';
    cell.supportsRowFocusPercent = capability === 'row';
  });
  const visibilityWhenSampled: boolean[] = [];
  const applySample = cell.setFocusPercents.bind(cell);
  vi.spyOn(cell, 'setFocusPercents').mockImplementation((item, rowPercent) => {
    visibilityWhenSampled.push(cell.visible);
    applySample(item, rowPercent);
  });

  row.layout.calculateVisibleCells(0, 0, false);

  expect(binding).toHaveBeenCalled();
  expect(cell.item).toBe(sameItem);
  expect(cell._focusPercentRegistration?.owner).toBe(manager);
  expect(cell.samples).toEqual([[1, 1]]);
  expect(visibilityWhenSampled).toEqual([false]);
  expect(cell.visible).toBe(true);
});

it('shows a retained cell when applying its status disables percentage support', () => {
  const { row, manager, cell } = customCellRow('grid');
  manager.unregisterFocusPercentCell(cell);
  cell.visible = false;
  vi.spyOn(cell, 'applyViewStatus').mockImplementation(() => {
    cell.supportsFocusPercent = false;
    cell.supportsRowFocusPercent = false;
  });

  row.layout.calculateVisibleCells(0, 0, false);

  expect(cell.visible).toBe(true);
  expect(cell._focusPercentRegistration?.owner).toBeUndefined();
  expect(cell.samples).toEqual([]);
});

describe.each(['horizontal', 'grid'] as const)('custom cell percentage lifetime, %s', kind => {
  it('stops hidden delivery and initializes the same registration on row re-entry', () => {
    const { collectionView, row, manager, cell } = customCellRow(kind);
    const registration = cell._focusPercentRegistration;

    row.layout.onExitScreen();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.5);

    expect(cell.visible).toBe(false);
    expect(cell.samples).toEqual([]);
    expect(registration?.owner).toBeUndefined();
    expect(registration?.cell).toBeUndefined();

    row.layout.onEnterScreen();

    expect(row.layout.getRenderedCell(0)).toBe(cell);
    expect(cell._focusPercentRegistration).toBe(registration);
    expect(registration?.owner).toBe(manager);
    expect(cell.visible).toBe(true);
    expect(cell.samples).toEqual([[0.5, 1]]);
    expect(cell.activeAtLifecycle).toEqual([]);
  });

  it('detaches before reset and release, then reuses storage for the next binding', () => {
    const { row, manager, pool, cell } = customCellRow(kind);
    const registration = cell._focusPercentRegistration;
    const previousItem = cell.item;

    row.layout.releaseAllCells();
    manager.renderWhileMovingBetweenItems(1);

    expect(cell.row).toBeUndefined();
    expect(cell.samples).toEqual([]);
    expect(registration?.owner).toBeUndefined();
    expect(registration?.cell).toBeUndefined();
    expect(cell.activeAtLifecycle).toEqual([]);
    expect(pool.getPoolCounts()['custom-focus-cell'].free).toBe(80);

    row.layout.calculateVisibleCells(0, 0, false);

    expect(row.layout.renderedCells).toContain(cell);
    expect(cell.item).not.toBe(previousItem);
    expect(cell._focusPercentRegistration).toBe(registration);
    expect(registration?.owner).toBe(manager);
    expect(cell.samples).toEqual([[cell.index === 0 ? 1 : 0, 1]]);
  });

  it('detaches cells leaving the visible window before hiding and pooling them', () => {
    const { collectionView, row, manager, cell } = customCellRow(kind);
    const registration = cell._focusPercentRegistration;

    row.layout.calculateVisibleCells(kind === 'grid' ? 0 : 1920, kind === 'grid' ? -2000 : 0, false);
    expect(row.layout.renderedCells).not.toContain(cell);
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.5);

    expect(cell.visible).toBe(false);
    expect(cell.samples).toEqual([]);
    expect(registration?.owner).toBeUndefined();
    expect(registration?.cell).toBeUndefined();
    expect(cell.activeAtLifecycle).toEqual([]);
  });
});

it.each(['variable', 'list', 'epg'] as const)('detaches custom cells leaving the %s layout visible window', kind => {
  const { collectionView, row, manager, cell } = customCellRow(kind);
  const registration = cell._focusPercentRegistration;
  expect(registration?.owner).toBe(manager);

  row.layout.calculateVisibleCells(kind === 'list' ? 0 : 1920, kind === 'list' ? -2000 : 0, false);
  expect(row.layout.renderedCells).not.toContain(cell);
  manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
  manager.renderWhileMovingBetweenItems(0.5);

  expect(cell.visible).toBe(false);
  expect(cell.samples).toEqual([]);
  expect(registration?.owner).toBeUndefined();
  expect(registration?.cell).toBeUndefined();
  expect(cell.activeAtLifecycle).toEqual([]);
});

function mixedGrid() {
  const collectionView = createBareCollectionView('floating');
  const { row } = mountRealRow(collectionView, {
    id: 'mixed-grid', itemCount: 400, rowClass: GridRow,
    settings: {
      rowType: 'GridRow', height: 1080, cellSize: [180, 140], cellPadding: 12,
      numCols: 5, viewportWidth: 960, viewportHeight: 1080,
      headerSettings: { headerAppearance: 'none', height: 0 },
      focusSettings: { feedbackOffsets: [0, 0, 0, 0] },
    },
  });
  row.layout.releaseAllCells();
  expect(row).toBeInstanceOf(GridRow);
  row.numCols = 5;
  row.useMixedCellStyleKeys = true;
  for (let i = 0; i < row.content.items.length; i++) row.content.items[i].cellSettingsKey = `mixed-${i % 4}`;
  const callbacks = vi.fn();
  const provider = {
    getViewFragmentByStyleKey: (key: string): IViewFragment => {
      const kind = Number(key.slice(-1));
      return {
        id: key, styleKey: key, viewStatus: ViewStatus.Normal,
        view: { translation: [0, 0], visible: false, getParent: () => row.container },
        dataMap: {}, dataMapViewsById: {}, viewsById: {},
        callbacks: {
          onFocusPercentChanged: kind === 1 || kind === 3 ? [callbacks] : undefined,
          onRowFocusPercentChanged: kind === 2 || kind === 3 ? [callbacks] : undefined,
        },
      } as unknown as IViewFragment;
    },
    appendChild: vi.fn(), synchronizeRemovedViews: vi.fn(),
    markFragmentForRemoval: vi.fn(), releaseFragment: vi.fn(),
    applyViewStatus: (fragment: IViewFragment, status: ViewStatus) => { fragment.viewStatus = status; },
  };
  const pool = new InstancePool();
  const acquire = pool.get.bind(pool);
  const cells = new Set<DynamicCell>();
  vi.spyOn(pool, 'get').mockImplementation((key, clazz) => {
    const cell = acquire(key, clazz) as DynamicCell;
    Reflect.set(cell, 'viewFragmentProvider', provider);
    Reflect.set(cell, 'appConfig', { get: () => ({ children: [] }) });
    cells.add(cell);
    return cell;
  });
  row.layout.instancePool = pool;
  collectionView._isInFocusChain = true;
  row.layout.calculateVisibleCells(0, 0, false);
  const manager = collectionView.collectionViewFocusManager;
  manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
  callbacks.mockClear();
  return { collectionView, row, manager, cells, callbacks };
}

describe('focus percentage mixed-grid lifecycle', () => {
  it('configures a custom cell that omits both optional capabilities', () => {
    const { row, manager } = mixedGrid();
    const cell = new BaseCell();
    cell.index = 0;
    const visible = vi.spyOn(cell, 'setVisible');
    vi.spyOn(row.layout.instancePool, 'get').mockReturnValue(cell);
    row.layout.releaseAllCells();
    row.content.items = [{ id: 'plain-custom-cell' }];
    const register = vi.spyOn(manager, 'registerFocusPercentCell');
    expect(() => row.layout.calculateVisibleCells(0, 0, false)).not.toThrow();
    expect(cell).not.toHaveProperty('supportsFocusPercent');
    expect(cell).not.toHaveProperty('supportsRowFocusPercent');
    expect(visible).toHaveBeenCalledWith(true);
    expect(register).not.toHaveBeenCalled();
  });
  it('does not attempt registration for unchanged visible bindings', () => {
    const { row, manager, callbacks } = mixedGrid();
    const register = vi.spyOn(manager, 'registerFocusPercentCell');
    for (let pass = 0; pass < 40; pass++) row.layout.calculateVisibleCells(0, 0, false);
    expect(register.mock.calls.length).toBe(0);
    expect(callbacks).not.toHaveBeenCalled();
  });

  it.each(['hide', 'release'])('unregisters each active DynamicCell only once during layout %s', lifecycle => {
    const { row, manager } = mixedGrid();
    const activeCells = (row.layout.renderedCells as DynamicCell[])
      .filter(cell => cell._focusPercentRegistration?.owner === manager);
    const unregister = vi.spyOn(manager, 'unregisterFocusPercentCell');

    if (lifecycle === 'hide') row.layout.onExitScreen();
    if (lifecycle === 'release') row.layout.releaseAllCells();

    expect(activeCells.length).toBeGreaterThan(0);
    expect(unregister).toHaveBeenCalledTimes(activeCells.length);
    for (const cell of activeCells) expect(cell._focusPercentRegistration?.owner).toBeUndefined();
  });

  it('reuses recipient storage through hide, re-entry and actual pooled rebinding', () => {
    const { row, manager, cells, callbacks } = mixedGrid();
    const records = new Map<DynamicCell, unknown>();
    const seenItems = new Map<DynamicCell, string>();
    let rebindings = 0;
    for (let pass = 0; pass < 160; pass++) {
      const step = pass < 80 ? pass : 159 - pass;
      row.layout.calculateVisibleCells(0, -step * 35, false);
      for (const cell of row.layout.renderedCells as DynamicCell[]) {
        if (!cell.supportsFocusPercent && !cell.supportsRowFocusPercent) continue;
        const record = Reflect.get(cell, '_focusPercentRegistration') ?? Reflect.get(manager, 'percentRecipients')[cell._hid];
        expect(record).toBeDefined();
        if (records.has(cell)) expect(record === records.get(cell)).toBe(true);
        records.set(cell, record);
        if (seenItems.has(cell) && seenItems.get(cell) !== cell.item?.id) rebindings++;
        seenItems.set(cell, cell.item!.id);
      }
    }
    expect(rebindings).toBeGreaterThan(0);
    expect(cells.size).toBeLessThan(100);
    const retained = row.layout.renderedCells.find((cell: DynamicCell) => cell.supportsRowFocusPercent) as DynamicCell;
    const record = Reflect.get(retained, '_focusPercentRegistration');
    row.layout.onExitScreen();
    callbacks.mockClear();
    manager.renderWhileMovingBetweenItems(0.5);
    expect(callbacks).not.toHaveBeenCalled();
    row.layout.calculateVisibleCells(0, 0, false);
    expect(Reflect.get(retained, '_focusPercentRegistration')).toBe(record);
  });

  it('updates capability changes and clears ownership on manager reset', () => {
    const { collectionView, row, manager, callbacks } = mixedGrid();
    const cell = row.layout.getRenderedCell(1) as DynamicCell;
    const record = cell._focusPercentRegistration;
    cell.supportsRowFocusPercent = true;
    row.layout.calculateVisibleCells(0, 0, false);
    expect(cell._focusPercentRegistration).toBe(record);
    expect(record?.supportsRowFocusPercent).toBe(true);
    manager.reset();
    expect(record?.owner).toBeUndefined();
    row.layout.calculateVisibleCells(0, 0, false);
    expect(record?.owner).toBe(manager);
    cell.supportsFocusPercent = false;
    cell.supportsRowFocusPercent = false;
    row.layout.calculateVisibleCells(0, 0, false);
    expect(record?.owner).toBeUndefined();
    callbacks.mockClear();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.5);
    expect(cell.focusPercent).toBe(0);
  });

  it('detaches the old owner when a pooled cell moves between collections', () => {
    const first = mixedGrid();
    const second = mixedGrid();
    second.row.layout.releaseAllCells();
    const cell = first.row.layout.getRenderedCell(1) as DynamicCell;
    const record = cell._focusPercentRegistration;
    const detach = vi.spyOn(first.manager, 'unregisterFocusPercentCell');
    cell.row = second.row;
    second.manager.registerFocusPercentCell(cell);
    expect(detach).toHaveBeenCalledExactlyOnceWith(cell);
    expect(cell._focusPercentRegistration).toBe(record);
    expect(record?.owner).toBe(second.manager);
    first.manager.unregisterFocusPercentCell(cell);
    expect(record?.owner).toBe(second.manager);
    cell.setVisible(false);
    expect(record?.owner).toBeUndefined();
    expect(record?.cell).toBeUndefined();
  });
});
