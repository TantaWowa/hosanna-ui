import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BaseCell } from './BaseCell';
import { CollectionViewFocusManager } from './CollectionViewFocusManager';
import { CollectionViewFocusIndicatorTransitionType } from './CollectionViewAPI';
import { CollectionViewSupplementaryView } from './CollectionViewSupplementaryView';
import { FocusManager } from '@hs-src/hosanna-bridge-lib/FocusManager';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import {
  createRealCollection,
  prepareContractRuntime,
  settleCollectionView,
} from '../../test/collection-view-contracts/runtime-harness';

beforeAll(prepareContractRuntime);

/** A retained renderer probe; navigation, layout, and focus ownership stay real. */
class PercentCell extends BaseCell {
  supportsFocusPercent = true;
  supportsRowFocusPercent = true;
  focusPercent: number | undefined;
  rowFocusPercent: number | undefined;
  readonly focusChanges: number[] = [];
  readonly rowChanges: number[] = [];

  setFocusPercents = vi.fn((focusPercent: number, rowFocusPercent: number, force = false) => {
    const changedFocus = this.supportsFocusPercent && (force || this.focusPercent !== focusPercent);
    const changedRow = this.supportsRowFocusPercent && (force || this.rowFocusPercent !== rowFocusPercent);
    if (this.supportsFocusPercent) this.focusPercent = focusPercent;
    if (this.supportsRowFocusPercent) this.rowFocusPercent = rowFocusPercent;
    if (changedFocus) this.focusChanges.push(focusPercent);
    if (changedRow) this.rowChanges.push(rowFocusPercent);
  });

  override applyViewStatus(status: ViewStatus): void {
    this.viewStatus = status;
  }

  override onWillRelease(): void {
    this.row?.parent?.getFocusManager()?.unregisterFocusPercentCell?.(this);
    super.onWillRelease();
  }

  override setVisible(visible: boolean): void {
    if (!visible) this.row?.parent?.getFocusManager()?.unregisterFocusPercentCell?.(this);
  }

  clearChanges(): void {
    this.focusChanges.length = 0;
    this.rowChanges.length = 0;
    this.setFocusPercents.mockClear();
  }
}

class PercentHeader extends CollectionViewSupplementaryView {
  supportsRowFocusPercent = true;
  rowFocusPercent: number | undefined;
  readonly changes: number[] = [];

  override setRowFocusPercent(value: number, force = false): void {
    if (force || this.rowFocusPercent !== value) this.changes.push(value);
    this.rowFocusPercent = value;
  }
}

function createFixture(supported = true) {
  const { collectionView, rows } = createRealCollection('floating', Array.from({ length: 3 }, (_, rowIndex) => ({
    id: `percent-row-${rowIndex}`,
    itemCount: 5,
    settings: {
      rowType: 'HorizontalRow',
      height: 180,
      cellSize: [180, 140],
      spacing: 12,
      contentOffset: [0, 0],
      viewportWidth: 1200,
      screenPosition: [0, 0],
      headerSettings: { headerAppearance: 'none', height: 0 },
      focusSettings: { feedbackOffsets: [0, 0, 0, 0] },
    },
  })));
  collectionView.id = 'percent-collection';
  collectionView.viewPhase = ViewPhase.Mounted;
  collectionView._isInFocusChain = true;
  collectionView.isFocused = true;
  const manager: CollectionViewFocusManager = collectionView.collectionViewFocusManager;
  const cells: PercentCell[][] = [];
  for (const row of rows) {
    row.layout.releaseAllCells();
    const created: PercentCell[] = [];
    row.layout.instancePool = {
      get: vi.fn(() => {
        const cell = new PercentCell();
        cell.supportsFocusPercent = supported;
        cell.supportsRowFocusPercent = supported;
        created.push(cell);
        return cell;
      }),
      release: vi.fn((cell: PercentCell) => cell.onWillRelease()),
    };
    row.layout.calculateVisibleCells(0, row.renderedListPosition, false);
    cells.push(created);
  }
  manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
  for (const cell of cells.flat()) cell.clearChanges();
  return { collectionView, rows, manager, cells };
}

function addHeader(fixture: ReturnType<typeof createFixture>, rowIndex: number, selectable = false): PercentHeader {
  const row = fixture.rows[rowIndex];
  const header = new PercentHeader();
  header.configure(row, 'header', { headerAppearance: 'onTop', height: 30, isFocusable: selectable }, '', {});
  row.layout.headerSupplementaryView = header;
  fixture.manager.registerRowFocusPercentHeader(rowIndex, header);
  header.changes.length = 0;
  return header;
}

function cellValues(cells: PercentCell[]): Array<[number | undefined, number | undefined]> {
  return cells.map((cell) => [cell.focusPercent, cell.rowFocusPercent]);
}

describe('CollectionView focus percentages', () => {
  it.each([
    CollectionViewFocusIndicatorTransitionType.Continuous,
    CollectionViewFocusIndicatorTransitionType.Instant,
    CollectionViewFocusIndicatorTransitionType.StartEnd,
  ])('updates only the two horizontal endpoints independently of %s indicator styling', (transitionType) => {
    const fixture = createFixture();
    const { collectionView, manager, cells } = fixture;
    const header = addHeader(fixture, 0);
    collectionView.focusIndicatorTransitionType = transitionType;
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
    for (const cell of cells.flat()) cell.clearChanges();

    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.25);

    expect(cellValues(cells[0])).toEqual([[0.75, 1], [0.25, 1], [0, 1], [0, 1], [0, 1]]);
    expect(cells[0].slice(2).every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    expect(cells[0].every((cell) => cell.rowChanges.length === 0)).toBe(true);
    expect(header.changes).toEqual([]);
    expect(cells.slice(1).flat().every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    expect(cells[0][0].viewStatus).toBe(ViewStatus.Focused);
    expect(cells[0][1].viewStatus).toBe(ViewStatus.Normal);

    manager.renderWhileMovingBetweenItems(1);

    expect(cellValues(cells[0])).toEqual([[0, 1], [1, 1], [0, 1], [0, 1], [0, 1]]);
    expect(cells[0][0].viewStatus).toBe(ViewStatus.Normal);
    expect(cells[0][1].viewStatus).toBe(ViewStatus.Focused);
  });

  it('shares vertical progress across supported cells and complex headers of just the two changing rows', () => {
    const fixture = createFixture();
    const { collectionView, manager, cells } = fixture;
    const headers = [addHeader(fixture, 0), addHeader(fixture, 1), addHeader(fixture, 2)];

    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 2));
    manager.renderWhileMovingBetweenItems(0.4);

    expect(cellValues(cells[0])).toEqual([[0.6, 0.6], [0, 0.6], [0, 0.6], [0, 0.6], [0, 0.6]]);
    expect(cellValues(cells[1])).toEqual([[0, 0.4], [0, 0.4], [0.4, 0.4], [0, 0.4], [0, 0.4]]);
    expect(headers.map((header) => header.rowFocusPercent)).toEqual([0.6, 0.4, 0]);
    expect(cells[2].every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    expect(headers[2].changes).toEqual([]);

    manager.renderWhileMovingBetweenItems(1);

    expect(cells[0].every((cell) => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
    expect(cellValues(cells[1])).toEqual([[0, 1], [0, 1], [1, 1], [0, 1], [0, 1]]);
    expect(headers.map((header) => header.rowFocusPercent)).toEqual([0, 1, 0]);
  });

  it('skips duplicate progress values and leaves unsupported components untouched', () => {
    const { collectionView, manager, cells } = createFixture();
    const unsupported = cells[0][2];
    manager.unregisterFocusPercentCell(unsupported);
    unsupported.supportsFocusPercent = false;
    unsupported.supportsRowFocusPercent = false;
    manager.registerFocusPercentCell(unsupported);
    unsupported.clearChanges();

    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.5);
    for (const cell of cells.flat()) cell.clearChanges();
    manager.renderWhileMovingBetweenItems(0.5);

    expect(cells.flat().every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
  });

  it('does no recipient work or capability discovery during unused-feature target acceptance and ticks', () => {
    const { collectionView, manager, cells } = createFixture(false);
    const supportReads = vi.fn(() => false);
    for (const cell of cells.flat()) {
      Object.defineProperty(cell, 'supportsFocusPercent', { get: supportReads });
      Object.defineProperty(cell, 'supportsRowFocusPercent', { get: supportReads });
    }
    const getRows = vi.spyOn(collectionView, 'getRows');
    // Include acceptance, interruptions, reversals and completion in the observed
    // interval. These work assertions are not a substitute for timed comparisons.
    for (const [rowIndex, itemIndex] of [[0, 1], [0, 2], [0, 1], [1, 1], [0, 1]]) {
      manager.setNextFocusInfo(collectionView.getFocusInfo(rowIndex, itemIndex));
      for (const progress of [0.1, 0.2, 0.3, 0.4, 0.5]) manager.renderWhileMovingBetweenItems(progress);
    }
    manager.renderWhileMovingBetweenItems(1);

    expect(supportReads).not.toHaveBeenCalled();
    expect(getRows).not.toHaveBeenCalled();
    expect(cells.flat().every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    expect(cells[0][1].viewStatus).toBe(ViewStatus.Focused);
    expect(Reflect.get(manager, 'percentRecipientCount')).toBe(0);
  });

  it('keeps disabled recipients unregistered across repeated visible-range changes and cell reuse', () => {
    const { collectionView, manager, rows } = createFixture(false);
    const row = rows[0];
    row.layout.releaseAllCells();
    row.viewportWidth = 384;
    const available: PercentCell[] = [];
    const created: PercentCell[] = [];
    const previousItems = new Map<PercentCell, string | undefined>();
    let rebindings = 0;
    const acquire = vi.fn(() => {
      const reused = available.pop();
      if (reused) return reused;
      const cell = new PercentCell();
      cell.supportsFocusPercent = false;
      cell.supportsRowFocusPercent = false;
      created.push(cell);
      return cell;
    });
    row.layout.instancePool = {
      get: acquire,
      release: vi.fn((cell: PercentCell) => {
        cell.onWillRelease();
        cell.reset();
        available.push(cell);
      }),
    };
    const register = vi.spyOn(manager, 'registerFocusPercentCell');

    for (let cycle = 0; cycle < 4; cycle++) {
      for (const firstIndex of [0, 3]) {
        row.layout.calculateVisibleCells(firstIndex * 192, row.lastRenderedY, false);
        expect(row.layout.renderedCells.map(cell => cell.index)).toEqual(firstIndex === 0 ? [0, 1, 2] : [3, 4]);
        for (const cell of created) {
          if (cell.item && previousItems.has(cell) && previousItems.get(cell) !== cell.item.id) rebindings++;
          if (cell.item) previousItems.set(cell, cell.item.id);
        }
        manager.setNextFocusInfo(collectionView.getFocusInfo(0, firstIndex));
        manager.renderWhileMovingBetweenItems(0.5);
        manager.renderWhileMovingBetweenItems(1);
      }
    }

    expect(rebindings).toBeGreaterThan(0);
    expect(row.layout.instancePool.release).toHaveBeenCalled();
    expect(acquire.mock.calls.length).toBeGreaterThan(created.length);
    expect(register).not.toHaveBeenCalled();
    expect(created.every(cell => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    expect(Reflect.get(manager, 'percentRecipientCount')).toBe(0);
    expect(created.every(cell => cell._focusPercentRegistration === undefined)).toBe(true);
  });

  it('does not clamp a separate percentage sample on callbacks-disabled movement ticks', () => {
    const { collectionView, manager } = createFixture(false);
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    const min = vi.spyOn(Math, 'min');
    const max = vi.spyOn(Math, 'max');
    try {
      for (const progress of [0.1, 0.2, 0.3, 0.4, 0.5]) manager.renderWhileMovingBetweenItems(progress);

      expect(min).not.toHaveBeenCalled();
      expect(max).not.toHaveBeenCalled();
    } finally {
      min.mockRestore();
      max.mockRestore();
    }
  });

  it.each([
    { focus: true, row: false },
    { focus: false, row: true },
  ])('supports independent field capabilities: $focus item focus, $row row focus', ({ focus, row }) => {
    const { collectionView, manager, cells } = createFixture(false);
    for (const cell of cells.flat()) {
      cell.supportsFocusPercent = focus;
      cell.supportsRowFocusPercent = row;
      manager.registerFocusPercentCell(cell);
      cell.clearChanges();
    }

    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);

    expect(cells[0][0].focusPercent).toBe(focus ? 0.75 : undefined);
    expect(cells[0][0].rowFocusPercent).toBe(row ? 0.75 : undefined);
    expect(cells[1][0].focusPercent).toBe(focus ? 0.25 : undefined);
    expect(cells[1][0].rowFocusPercent).toBe(row ? 0.25 : undefined);
    if (!row) {
      expect(cells.flat().every((cell) => cell.rowChanges.length === 0)).toBe(true);
      expect(cells[1].slice(1).every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    }
    if (!focus) expect(cells.flat().every((cell) => cell.focusChanges.length === 0)).toBe(true);
  });

  it('keeps the active values when the same target is accepted again during a held movement', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.4);
    for (const cell of cells.flat()) cell.clearChanges();

    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));

    expect(cells.flat().every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    manager.renderWhileMovingBetweenItems(0.6);
    expect(cells[0][0].focusPercent).toBeCloseTo(0.4);
    expect(cells[0][1].focusPercent).toBeCloseTo(0.6);
  });

  it('retires the old source once when a third target replaces an unfinished transition', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.4);
    for (const cell of cells.flat()) cell.clearChanges();

    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 2));

    expect(cells[0][0].focusChanges).toEqual([0]);
    expect(cells[0][1].focusPercent).toBe(0.4);
    expect(cells[0][2].focusPercent).toBe(0);
    cells[0][0].clearChanges();
    manager.renderWhileMovingBetweenItems(0.5);
    expect(cells[0][1].focusPercent).toBe(0.2);
    expect(cells[0][2].focusPercent).toBe(0.5);
    manager.renderWhileMovingBetweenItems(1);
    expect(cells[0][0].setFocusPercents).not.toHaveBeenCalled();
    expect(cellValues(cells[0])).toEqual([[0, 1], [0, 1], [1, 1], [0, 1], [0, 1]]);
  });

  it('initializes a newly bound cell and header at the current in-flight row percentage', () => {
    const fixture = createFixture();
    const { collectionView, manager, cells, rows } = fixture;
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.3);
    const original = cells[1][4];
    manager.unregisterFocusPercentCell(original);
    const replacement = new PercentCell();
    replacement.row = rows[1];
    replacement.index = 4;

    manager.registerFocusPercentCell(replacement);
    const header = addHeader(fixture, 1);

    expect([replacement.focusPercent, replacement.rowFocusPercent]).toEqual([0, 0.3]);
    expect(header.rowFocusPercent).toBe(0.3);
    original.clearChanges();
    manager.renderWhileMovingBetweenItems(0.6);
    expect(original.setFocusPercents).not.toHaveBeenCalled();
    expect(replacement.rowFocusPercent).toBe(0.6);
    expect(header.rowFocusPercent).toBe(0.6);
  });

  it('keeps the published values zero after list blur even if navigation finishes later', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
    manager.renderWhileMovingBetweenItems(0.25);
    collectionView._isInFocusChain = false;
    collectionView.isFocused = false;

    collectionView.onBlur();
    expect(cells.flat().every((cell) => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
    manager.renderWhileMovingBetweenItems(1);
    expect(cells.flat().every((cell) => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
  });

  it('restores current motion progress when the list regains focus before settling', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.25);
    collectionView._isInFocusChain = false;
    collectionView.onBlur();
    manager.renderWhileMovingBetweenItems(0.5);
    collectionView._isInFocusChain = true;
    collectionView.isFocused = true;

    collectionView.onFocus();

    expect(cellValues(cells[0])).toEqual([[0.5, 1], [0.5, 1], [0, 1], [0, 1], [0, 1]]);
    manager.renderWhileMovingBetweenItems(1);
    expect(cellValues(cells[0])).toEqual([[0, 1], [1, 1], [0, 1], [0, 1], [0, 1]]);
  });

  it('restores row percentages before descendant-focus callbacks rebind supported cells', () => {
    const { collectionView, manager, cells } = createFixture();
    collectionView._isInFocusChain = false;
    collectionView.onBlur();
    const root = new BaseView();
    root.id = 'percent-owner';
    const descendant = new BaseView();
    descendant.id = 'percent-descendant';
    root.addSubView(collectionView);
    root.addSubView(descendant);
    descendant.parent = collectionView;
    const globalFocusManager = new FocusManager();
    collectionView.focusManager = globalFocusManager;
    const onFocus = vi.spyOn(collectionView, 'onFocus');
    const observedRows: Array<number | undefined> = [];
    collectionView.eventHandlers.onFocusedChildChange = () => {
      observedRows.push(cells[0][1].rowFocusPercent);
      manager.registerFocusPercentCell(cells[0][0]);
    };

    globalFocusManager.setFocus(descendant, true);

    expect(onFocus).not.toHaveBeenCalled();
    expect(observedRows).toEqual([1]);
    expect(cells[0].every((cell) => cell.rowFocusPercent === 1)).toBe(true);
    expect(cells[0][0].focusPercent).toBe(1);
  });

  it('keeps row focus on a selectable header, clears cell focus, and restores the remembered cell', () => {
    const fixture = createFixture();
    const { collectionView, cells } = fixture;
    const header = addHeader(fixture, 0, true);

    expect(collectionView.onKeyPressUp(false, false)).toBe(true);
    expect(cells[0].every((cell) => cell.rowFocusPercent === 1 && cell.focusPercent === 0)).toBe(true);
    expect(header.rowFocusPercent).toBe(1);
    collectionView._isInFocusChain = false;
    collectionView.onBlur();
    expect(header.rowFocusPercent).toBe(0);
    expect(cells[0].every((cell) => cell.rowFocusPercent === 0)).toBe(true);
    collectionView._isInFocusChain = true;
    collectionView.onFocus();
    expect(header.rowFocusPercent).toBe(1);
    expect(cells[0].every((cell) => cell.focusPercent === 0)).toBe(true);

    expect(collectionView.onKeyPressDown(false, false)).toBe(true);
    expect(cells[0][0].focusPercent).toBe(1);
    expect(header.changes).toEqual([0, 1]);
  });

  it('drives percentages through real horizontal and vertical key navigation without changing settled indices', () => {
    const { collectionView, cells } = createFixture();

    expect(collectionView.onKeyPressRight(false, false)).toBe(true);
    collectionView._tick(40);
    collectionView._tick(40);
    expect(cells[0][1].focusPercent).toBeGreaterThan(0);
    expect(cells[0][1].focusPercent).toBeLessThan(1);
    expect(cells[0].every((cell) => cell.rowFocusPercent === 1)).toBe(true);
    settleCollectionView(collectionView);
    expect(collectionView.focusedIndices).toEqual([0, 1]);
    expect(cells[0][1].focusPercent).toBe(1);

    expect(collectionView.onKeyPressDown(false, false)).toBe(true);
    collectionView._tick(40);
    expect(cells[1][0].rowFocusPercent).toBeGreaterThan(0);
    expect(cells[1][0].rowFocusPercent).toBeLessThan(1);
    settleCollectionView(collectionView);
    expect(collectionView.focusedIndices[0]).toBe(1);
    expect(cells[0].every((cell) => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
    expect(cells[1].every((cell) => cell.rowFocusPercent === 1)).toBe(true);
    expect(cells[1].filter((cell) => cell.focusPercent === 1)).toHaveLength(1);
  });

  it('settles programmatic jumps and retires both endpoints of an interrupted transition', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.4);

    collectionView.jumpToRow(2, 3, true);

    expect(collectionView.focusedIndices).toEqual([2, 3]);
    expect(cells.slice(0, 2).flat().every((cell) => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
    const visibleCells: PercentCell[] = collectionView.getRowForIndex(2).layout.renderedCells;
    expect(visibleCells.every((cell) => cell.rowFocusPercent === 1)).toBe(true);
    expect(visibleCells.filter((cell) => cell.focusPercent === 1).map((cell) => cell.index)).toEqual([3]);
  });

  it('updates transient pointer feedback without committing indices, then settles a committed pointer focus', () => {
    const { collectionView, cells, rows } = createFixture();

    expect(collectionView.focusItemAtPoint({ x: 420, y: 50 }, { mode: 'hover', commit: false })).toBe(true);

    expect(collectionView.focusedIndices).toEqual([0, 0]);
    expect(cellValues(cells[0])).toEqual([[0, 1], [0, 1], [1, 1], [0, 1], [0, 1]]);

    expect(collectionView.focusItemAtPoint(
      { x: 620, y: rows[1].renderedListPosition + 50 },
      { mode: 'hover', commit: true },
    )).toBe(true);

    expect(collectionView.focusedIndices).toEqual([1, 3]);
    expect(cells[0].every((cell) => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
    expect(cellValues(cells[1])).toEqual([[0, 1], [0, 1], [0, 1], [1, 1], [0, 1]]);
  });

  it('restores committed focus after blur clears an uncommitted pointer hover', () => {
    const { collectionView, cells } = createFixture();
    collectionView.focusItemAtPoint({ x: 420, y: 50 }, { mode: 'hover', commit: false });
    expect(collectionView.focusedIndices).toEqual([0, 0]);
    expect(cells[0][2].focusPercent).toBe(1);
    collectionView._isInFocusChain = false;
    collectionView.isFocused = false;

    collectionView.onBlur();
    collectionView._isInFocusChain = true;
    collectionView.isFocused = true;
    collectionView.onFocus();

    expect(collectionView.focusedIndices).toEqual([0, 0]);
    expect(cellValues(cells[0])).toEqual([[1, 1], [0, 1], [0, 1], [0, 1], [0, 1]]);
  });

  it('reverses an accepted active pair from its current values without touching a third cell', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.4);

    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 0));
    manager.renderWhileMovingBetweenItems(0);

    expect(cells[0][0].focusPercent).toBeCloseTo(0.6);
    expect(cells[0][1].focusPercent).toBeCloseTo(0.4);
    manager.renderWhileMovingBetweenItems(0.5);
    expect(cells[0][0].focusPercent).toBeCloseTo(0.8);
    expect(cells[0][1].focusPercent).toBeCloseTo(0.2);
    manager.renderWhileMovingBetweenItems(1);
    expect(cellValues(cells[0])).toEqual([[1, 1], [0, 1], [0, 1], [0, 1], [0, 1]]);
    expect(cells[0].slice(2).every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
  });

  it('rebinds a pooled instance without letting its previous row transition write into the new row', () => {
    const { collectionView, manager, cells, rows } = createFixture();
    const reused = cells[0][0];
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.2);
    manager.unregisterFocusPercentCell(reused);
    reused.row = rows[2];
    reused.index = 4;
    manager.registerFocusPercentCell(reused, true);
    reused.clearChanges();

    manager.renderWhileMovingBetweenItems(0.7);

    expect([reused.focusPercent, reused.rowFocusPercent]).toEqual([0, 0]);
    expect(reused.setFocusPercents).not.toHaveBeenCalled();
    manager.unregisterFocusPercentCell(reused);
    manager.reset();
    expect(reused.setFocusPercents).not.toHaveBeenCalled();
  });

  it('keeps remaining recipients attached after first, last, middle, and swapped-slot removals', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    const removed = new Set<PercentCell>();
    const removalOrder = [0, 2, 4, 3, 1];
    for (let step = 0; step < removalOrder.length; step++) {
      const cell = cells[1][removalOrder[step]];
      manager.unregisterFocusPercentCell(cell);
      manager.unregisterFocusPercentCell(cell);
      removed.add(cell);
      for (const recipient of cells[1]) recipient.clearChanges();

      const progress = (step + 1) / 10;
      manager.renderWhileMovingBetweenItems(progress);

      for (const recipient of cells[1]) {
        if (removed.has(recipient)) {
          expect(recipient.setFocusPercents).not.toHaveBeenCalled();
        } else {
          expect(recipient.rowChanges).toEqual([progress]);
        }
      }
    }
    manager.registerFocusPercentCell(cells[1][4]);
    expect(cells[1][4].rowFocusPercent).toBe(0.5);
    manager.renderWhileMovingBetweenItems(0.75);
    expect(cells[1][4].rowFocusPercent).toBe(0.75);
    expect(cells[1].slice(0, 4).every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
  });

  it.each([32, 256])('clears %i row listeners with linear total array work', (count) => {
    const { manager, rows } = createFixture(false);
    const recipients = Array.from({ length: count }, (_, index) => {
      const cell = new PercentCell();
      cell.row = rows[1];
      cell.index = index;
      manager.registerFocusPercentCell(cell);
      return cell;
    });
    const row = Reflect.get(manager, 'percentRows')['percent-row-1'];
    let indexedAccesses = 0;
    // Count actual array reads/writes, including shifts inside splice, without timing noise.
    row.rowCells = new Proxy(row.rowCells, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) indexedAccesses++;
        return Reflect.get(target, key, receiver);
      },
      set(target, key, value, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) indexedAccesses++;
        return Reflect.set(target, key, value, receiver);
      },
    });

    for (const cell of recipients) {
      const before = indexedAccesses;
      manager.unregisterFocusPercentCell(cell);
      expect(indexedAccesses - before).toBeLessThanOrEqual(3);
    }

    expect(indexedAccesses).toBeLessThanOrEqual(count * 3);
    expect(row.rowCells).toHaveLength(0);
  });

  it('does not search row listeners when removing an item-only recipient', () => {
    const { collectionView, manager, cells } = createFixture();
    const itemOnly = cells[1][4];
    manager.unregisterFocusPercentCell(itemOnly);
    itemOnly.supportsRowFocusPercent = false;
    manager.registerFocusPercentCell(itemOnly);
    const row = Reflect.get(manager, 'percentRows')['percent-row-1'];
    const indexedRead = vi.fn();
    row.rowCells = new Proxy(row.rowCells, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) indexedRead();
        return Reflect.get(target, key, receiver);
      },
    });

    manager.unregisterFocusPercentCell(itemOnly);

    expect(indexedRead).not.toHaveBeenCalled();
    itemOnly.clearChanges();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.5);
    expect(cells[1].slice(0, 4).every((cell) => cell.rowFocusPercent === 0.5)).toBe(true);
    expect(itemOnly.setFocusPercents).not.toHaveBeenCalled();
  });

  it.each([
    { trigger: 4, remove: [4] },
    { trigger: 4, remove: [0] },
    { trigger: 2, remove: [4] },
    { trigger: 2, remove: [1] },
    { trigger: 4, remove: [4, 3, 2] },
    { trigger: 4, remove: [0, 1, 2, 3, 4] },
  ])('keeps delivery safe when cell $trigger removes $remove during a row callback', ({ trigger, remove }) => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    const callbackCell = cells[1][trigger];
    const applySample = callbackCell.setFocusPercents.getMockImplementation()!;
    callbackCell.setFocusPercents.mockImplementationOnce((focusPercent, rowFocusPercent, force) => {
      applySample(focusPercent, rowFocusPercent, force);
      for (const index of remove) manager.unregisterFocusPercentCell(cells[1][index]);
    });

    manager.renderWhileMovingBetweenItems(0.5);

    for (let index = 0; index < cells[1].length; index++) {
      if (!remove.includes(index)) expect(cells[1][index].rowChanges).toEqual([0.5]);
      cells[1][index].clearChanges();
    }
    manager.renderWhileMovingBetweenItems(0.75);
    for (let index = 0; index < cells[1].length; index++) {
      if (remove.includes(index)) {
        expect(cells[1][index].setFocusPercents).not.toHaveBeenCalled();
      } else {
        expect(cells[1][index].rowChanges).toEqual([0.75]);
      }
    }
  });

  it('detaches a hidden row and initializes its retained cells on screen re-entry', () => {
    const { collectionView, manager, cells, rows } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);

    rows[1].onExitScreen();
    for (const cell of cells[1]) cell.clearChanges();
    manager.renderWhileMovingBetweenItems(0.75);
    expect(cells[1].every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    rows[1].onEnterScreen();

    expect(cells[1].every((cell) => cell.rowFocusPercent === 0.75)).toBe(true);
    expect(cells[1][0].focusPercent).toBe(0.75);
  });

  it('releases all percentage recipients through CollectionView cleanup before the manager resets', () => {
    const fixture = createFixture();
    const { collectionView, manager, cells } = fixture;
    const header = addHeader(fixture, 0);
    collectionView.timerService = { unregisterTickable: vi.fn() };
    collectionView.instancePool = { release: vi.fn((row: { onWillRelease(): void }) => row.onWillRelease()) };
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.4);

    collectionView.cleanup();
    for (const cell of cells.flat()) cell.clearChanges();
    header.changes.length = 0;
    manager.renderWhileMovingBetweenItems(0.75);
    manager.syncFocusPercentFocusChain();

    expect(collectionView.getRows()).toEqual([]);
    expect(cells.flat().every((cell) => cell.setFocusPercents.mock.calls.length === 0)).toBe(true);
    expect(header.changes).toEqual([]);
  });

  it('ignores detaching a supported header that was never registered', () => {
    const { collectionView, manager, cells } = createFixture(false);
    const source = cells[0][0];
    source.supportsFocusPercent = true;
    manager.registerFocusPercentCell(source);
    const hiddenHeader = new PercentHeader();

    manager.unregisterRowFocusPercentHeader(hiddenHeader);
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.5);

    expect(source.focusPercent).toBe(0.5);
    expect(hiddenHeader.changes).toEqual([]);
  });
});

describe('retained focus percentage cell registrations', () => {
  it.each([
    { focus: true, row: true, identity: 'content' },
    { focus: true, row: false, identity: 'row' },
    { focus: false, row: true, identity: 'index' },
  ])('skips row resolution, focus checks and sampling for unchanged $identity-key registrations', ({ focus, row, identity }) => {
    const { collectionView, manager, cells, rows } = createFixture(false);
    if (identity !== 'content') rows[0].content.id = '';
    rows[0].id = identity === 'row' ? 'fallback-row' : '';
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
    const retained = cells[0][0];
    retained.supportsFocusPercent = focus;
    retained.supportsRowFocusPercent = row;
    manager.registerFocusPercentCell(retained);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);
    retained.clearChanges();
    const resolveRow = vi.spyOn(collectionView, 'getRowForIndex');
    const readFocus = vi.spyOn(collectionView, 'isInFocusChain');
    const progress = Reflect.get(manager, 'focusPercent');
    const readProgress = vi.fn(() => progress);
    Object.defineProperty(manager, 'focusPercent', { get: readProgress });

    for (let repeat = 0; repeat < 20; repeat++) manager.registerFocusPercentCell(retained);

    expect(resolveRow).not.toHaveBeenCalled();
    expect(readFocus).not.toHaveBeenCalled();
    expect(readProgress).not.toHaveBeenCalled();
    expect(retained.setFocusPercents).not.toHaveBeenCalled();
  });

  it('skips retained registration work while a changed visible range initializes newly bound cells', () => {
    const { collectionView, manager, cells, rows } = createFixture();
    const row = rows[0];
    row.viewportWidth = 384;
    row.layout.calculateVisibleCells(0, row.lastRenderedY, false);
    const retained = cells[0][1];
    const bind = vi.spyOn(retained, 'setContent');
    retained.clearChanges();
    const resolveRow = vi.spyOn(collectionView, 'getRowForIndex');
    const readFocus = vi.spyOn(collectionView, 'isInFocusChain');
    const register = manager.registerFocusPercentCell.bind(manager);
    const retainedWork: number[][] = [];
    vi.spyOn(manager, 'registerFocusPercentCell').mockImplementation((cell, force) => {
      const rowReads = resolveRow.mock.calls.length;
      const focusReads = readFocus.mock.calls.length;
      register(cell, force);
      if (cell === retained) retainedWork.push([
        resolveRow.mock.calls.length - rowReads,
        readFocus.mock.calls.length - focusReads,
      ]);
    });

    row.layout.calculateVisibleCells(192, row.lastRenderedY, false);

    expect(row.layout.getRenderedCell(1)).toBe(retained);
    expect(bind).toHaveBeenCalledWith(row, row.content.items[1]);
    expect(retainedWork).toEqual([]);
    expect(retained.setFocusPercents).not.toHaveBeenCalled();
    const newlyBound = row.layout.getRenderedCell(3);
    expect(newlyBound).not.toBe(cells[0][3]);
    expect(newlyBound.setFocusPercents).toHaveBeenCalledWith(0, 1, true);
  });

  it.each(['force', 'detach', 'reset'] as const)('still initializes an unchanged cell after %s', (reason) => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);
    const retained = cells[1][0];
    if (reason === 'detach') manager.unregisterFocusPercentCell(retained);
    if (reason === 'reset') manager.reset();
    retained.clearChanges();

    manager.registerFocusPercentCell(retained, reason === 'force');

    const expected = reason === 'reset' ? 0 : 0.25;
    expect(retained.setFocusPercents).toHaveBeenCalledExactlyOnceWith(expected, expected, true);
  });

  it.each(['focusPercent', 'rowFocusPercent'] as const)('reinitializes a custom cell that cleared its supported %s value', (field) => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);
    const retained = cells[1][0];
    retained[field] = undefined;
    retained.clearChanges();

    manager.registerFocusPercentCell(retained);

    expect(retained.setFocusPercents).toHaveBeenCalledExactlyOnceWith(0.25, 0.25, false);
    expect([retained.focusPercent, retained.rowFocusPercent]).toEqual([0.25, 0.25]);
  });

  it('rebinds when the logical row ID changes on the same row object and item index', () => {
    const { collectionView, manager, cells, rows } = createFixture(false);
    const retained = cells[0][0];
    retained.supportsFocusPercent = true;
    retained.supportsRowFocusPercent = true;
    manager.registerFocusPercentCell(retained);
    retained.clearChanges();
    rows[0].content.id = 'replacement-row';

    manager.registerFocusPercentCell(retained);

    expect(retained.setFocusPercents).toHaveBeenCalledExactlyOnceWith(0, 0, true);
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
    expect([retained.focusPercent, retained.rowFocusPercent]).toEqual([1, 1]);
  });

  it.each(['internal-row', ''])('preserves focus progress with an empty content ID and row ID "%s"', (rowId) => {
    const { collectionView, manager, cells, rows } = createFixture(false);
    rows[0].content.id = '';
    rows[0].id = rowId;
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
    const cell = cells[0][0];
    cell.supportsFocusPercent = true;
    cell.supportsRowFocusPercent = true;
    manager.registerFocusPercentCell(cell);
    expect([cell.focusPercent, cell.rowFocusPercent]).toEqual([1, 1]);

    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);

    expect([cell.focusPercent, cell.rowFocusPercent]).toEqual([0.75, 0.75]);
  });

  it('keeps a stable logical row registered when its collection index changes', () => {
    const { collectionView, manager, cells, rows } = createFixture(false);
    const retained = cells[0][0];
    retained.supportsFocusPercent = true;
    retained.supportsRowFocusPercent = true;
    manager.registerFocusPercentCell(retained);
    retained.clearChanges();
    collectionView.rows = [rows[1], rows[0], rows[2]];
    rows[0].index = 1;
    rows[1].index = 0;
    const resolveRow = vi.spyOn(collectionView, 'getRowForIndex');

    manager.registerFocusPercentCell(retained);

    expect(resolveRow).not.toHaveBeenCalled();
    expect(retained.setFocusPercents).not.toHaveBeenCalled();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 0));
    manager.renderWhileMovingBetweenItems(0.5);
    expect([retained.focusPercent, retained.rowFocusPercent]).toEqual([0.5, 0.5]);
  });
});

describe('focus percentage header registrations', () => {
  it.each([32, 256])('removes headers among %i registered rows without enumeration or growing lookup work', (count) => {
    const { manager } = createFixture(false);
    const headers = Array.from({ length: count }, (_, index) => {
      const header = new PercentHeader();
      manager.registerRowFocusPercentHeader(index + 10, header);
      return header;
    });
    const enumerateRows = vi.fn();
    let rowReads = 0;
    let maxRemovalReads = 0;
    Reflect.set(manager, 'percentRows', new Proxy(Reflect.get(manager, 'percentRows'), {
      ownKeys(target) {
        enumerateRows();
        return Reflect.ownKeys(target);
      },
      get(target, key, receiver) {
        rowReads++;
        return Reflect.get(target, key, receiver);
      },
    }));

    for (let index = headers.length - 1; index >= 0; index--) {
      const before = rowReads;
      manager.unregisterRowFocusPercentHeader(headers[index]);
      maxRemovalReads = Math.max(maxRemovalReads, rowReads - before);
    }

    expect(enumerateRows).not.toHaveBeenCalled();
    expect(maxRemovalReads).toBeLessThanOrEqual(3);
    expect(rowReads).toBeLessThanOrEqual(count * 3);
  });

  it('keeps a replacement header registered when the old header detaches later', () => {
    const fixture = createFixture(false);
    const { collectionView, manager } = fixture;
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    const oldHeader = addHeader(fixture, 1);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);
    const replacement = addHeader(fixture, 1);
    expect(replacement.rowFocusPercent).toBe(0.25);
    oldHeader.changes.length = 0;
    const rowReads = vi.fn();
    Reflect.set(manager, 'percentRows', new Proxy(Reflect.get(manager, 'percentRows'), {
      get(target, key, receiver) {
        rowReads();
        return Reflect.get(target, key, receiver);
      },
    }));

    manager.unregisterRowFocusPercentHeader(oldHeader);
    expect(rowReads).not.toHaveBeenCalled();
    manager.renderWhileMovingBetweenItems(0.5);

    expect(oldHeader.changes).toEqual([]);
    expect(replacement.changes).toEqual([0.5]);
    manager.unregisterRowFocusPercentHeader(replacement);
    const focusReads = vi.spyOn(collectionView, 'isInFocusChain');
    manager.renderWhileMovingBetweenItems(0.75);
    expect(focusReads).not.toHaveBeenCalled();
    expect(replacement.changes).toEqual([0.5]);
  });

  it('keeps repeated registration and removal idempotent, including unknown assigned IDs', () => {
    const fixture = createFixture(false);
    const { collectionView, manager } = fixture;
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    addHeader(fixture, 2);
    const header = addHeader(fixture, 0);
    manager.registerRowFocusPercentHeader(0, header);
    manager.registerRowFocusPercentHeader(0, header);
    expect(header.changes).toEqual([]);
    manager.registerRowFocusPercentHeader(0, header, true);
    expect(header.changes).toEqual([1]);
    manager.unregisterRowFocusPercentHeader(header);
    const unknown = new PercentHeader();
    unknown._hid = 'unregistered-header';
    const rowReads = vi.fn();
    Reflect.set(manager, 'percentRows', new Proxy(Reflect.get(manager, 'percentRows'), {
      get(target, key, receiver) {
        rowReads();
        return Reflect.get(target, key, receiver);
      },
    }));

    manager.unregisterRowFocusPercentHeader(header);
    manager.unregisterRowFocusPercentHeader(unknown);
    expect(rowReads).not.toHaveBeenCalled();
    const focusReads = vi.spyOn(collectionView, 'isInFocusChain');
    manager.renderWhileMovingBetweenItems(0.5);
    expect(focusReads).not.toHaveBeenCalled();
    manager.registerRowFocusPercentHeader(0, header);
    expect(header.changes).toEqual([1, 1]);
    collectionView._isInFocusChain = false;
    manager.syncFocusPercentFocusChain();
    expect(header.rowFocusPercent).toBe(0);
  });

  it('detaches a header from its saved row when it is registered for another row', () => {
    const fixture = createFixture(false);
    const { collectionView, manager, rows } = fixture;
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    const reused = addHeader(fixture, 0);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);
    reused.configure(rows[2], 'header', { headerAppearance: 'onTop', height: 30 }, '', {});

    manager.registerRowFocusPercentHeader(2, reused);
    expect(reused.rowFocusPercent).toBe(0);
    reused.changes.length = 0;
    const focusReads = vi.spyOn(collectionView, 'isInFocusChain');
    manager.renderWhileMovingBetweenItems(0.5);

    expect(focusReads).not.toHaveBeenCalled();
    expect(reused.changes).toEqual([]);
    manager.unregisterRowFocusPercentHeader(reused);
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(2, 0));
    expect(reused.changes).toEqual([]);
  });

  it('forgets old header registrations on reset before the same row is registered again', () => {
    const fixture = createFixture(false);
    const { collectionView, manager } = fixture;
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    const oldHeader = addHeader(fixture, 0);
    manager.reset();
    const replacement = addHeader(fixture, 0);
    const rowReads = vi.fn();
    Reflect.set(manager, 'percentRows', new Proxy(Reflect.get(manager, 'percentRows'), {
      get(target, key, receiver) {
        rowReads();
        return Reflect.get(target, key, receiver);
      },
    }));

    manager.unregisterRowFocusPercentHeader(oldHeader);
    expect(rowReads).not.toHaveBeenCalled();
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(0, 0));
    expect(replacement.rowFocusPercent).toBe(1);
    expect(oldHeader.changes).toEqual([]);
    manager.unregisterRowFocusPercentHeader(replacement);
    manager.registerRowFocusPercentHeader(1, oldHeader);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.5);
    expect(oldHeader.rowFocusPercent).toBe(0.5);
  });

  it('allows a header to detach from its forced initial callback without retaining the registration', () => {
    const { collectionView, manager } = createFixture(false);
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    const header = new PercentHeader();
    const applySample = header.setRowFocusPercent.bind(header);
    vi.spyOn(header, 'setRowFocusPercent').mockImplementationOnce((value, force) => {
      applySample(value, force);
      manager.unregisterRowFocusPercentHeader(header);
    });

    manager.registerRowFocusPercentHeader(0, header);
    expect(header.changes).toEqual([1]);
    const focusReads = vi.spyOn(collectionView, 'isInFocusChain');
    manager.renderWhileMovingBetweenItems(0.5);
    expect(focusReads).not.toHaveBeenCalled();
    expect(header.changes).toEqual([1]);
    manager.registerRowFocusPercentHeader(0, header);
    collectionView._isInFocusChain = false;
    manager.syncFocusPercentFocusChain();
    expect(header.changes).toEqual([1, 1, 0]);
  });
});

describe('mixed-recipient focus transitions', () => {
  it('retains the same endpoint pair across repeated listening-cell reversals', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    const source = Reflect.get(manager, 'percentSource');
    const target = Reflect.get(manager, 'percentTarget');
    for (let index = 0; index < 8; index++) {
      manager.renderWhileMovingBetweenItems(0.5);
      manager.setNextFocusInfo(collectionView.getFocusInfo(0, index % 2));
      expect(Reflect.get(manager, 'percentSource')).toBe(source);
      expect(Reflect.get(manager, 'percentTarget')).toBe(target);
      expect((cells[0][0].focusPercent ?? 0) + (cells[0][1].focusPercent ?? 0)).toBeCloseTo(1);
    }
    manager.renderWhileMovingBetweenItems(1);
    expect(cellValues(cells[0])).toEqual([[0, 1], [1, 1], [0, 1], [0, 1], [0, 1]]);
  });

  it.each(['other-row cell', 'other-row header', 'other-item focus-only cell'] as const)(
    'reuses endpoints and skips frame delivery with an unrelated %s', (listener) => {
      const fixture = createFixture(false);
      const { collectionView, manager, cells } = fixture;
      collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
      if (listener === 'other-row header') {
        addHeader(fixture, 2);
      } else {
        const cell = listener === 'other-row cell' ? cells[2][0] : cells[0][4];
        cell.supportsFocusPercent = true;
        cell.supportsRowFocusPercent = listener === 'other-row cell';
        manager.registerFocusPercentCell(cell);
      }
      manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
      // Identity is the allocation contract: repeated navigation retains this pair.
      const source = Reflect.get(manager, 'percentSource');
      const target = Reflect.get(manager, 'percentTarget');
      manager.renderWhileMovingBetweenItems(0.4);
      manager.setNextFocusInfo(collectionView.getFocusInfo(0, 0));
      const focusReads = vi.spyOn(collectionView, 'isInFocusChain');

      for (const progress of [0.1, 0.2, 0.3, 0.4, 0.5]) manager.renderWhileMovingBetweenItems(progress);

      expect(focusReads).not.toHaveBeenCalled();
      expect(Reflect.get(manager, 'percentSource')).toBe(source);
      expect(Reflect.get(manager, 'percentTarget')).toBe(target);
      // Suppressing delivery must not suppress the logical reversal clock.
      for (const cell of cells[0].slice(0, 2)) {
        cell.supportsFocusPercent = true;
        cell.supportsRowFocusPercent = true;
        manager.registerFocusPercentCell(cell);
      }
      expect(cells[0][0].focusPercent).toBeCloseTo(0.8);
      expect(cells[0][1].focusPercent).toBeCloseTo(0.2);
      manager.renderWhileMovingBetweenItems(0.75);
      expect(cells[0][0].focusPercent).toBeCloseTo(0.9);
      expect(cells[0][1].focusPercent).toBeCloseTo(0.1);
    },
  );

  it('retires a listening source when both replacement endpoints have no listeners', () => {
    const fixture = createFixture(false);
    const { collectionView, manager, cells } = fixture;
    const source = cells[0][0];
    source.supportsFocusPercent = true;
    source.supportsRowFocusPercent = true;
    manager.registerFocusPercentCell(source);
    const header = addHeader(fixture, 0);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.4);
    expect(source.focusPercent).toBeCloseTo(0.6);
    source.clearChanges();
    header.changes.length = 0;

    manager.setNextFocusInfo(collectionView.getFocusInfo(2, 0));
    manager.renderWhileMovingBetweenItems(0.5);

    expect(source.focusChanges).toEqual([0]);
    expect(source.rowChanges).toEqual([0]);
    expect(header.changes).toEqual([0]);
  });

  it('activates and deactivates late headers without waking delivery for unrelated listeners', () => {
    const fixture = createFixture(false);
    const { collectionView, manager } = fixture;
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    addHeader(fixture, 2);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.25);
    const header = addHeader(fixture, 1);
    expect(header.rowFocusPercent).toBe(0.25);
    manager.renderWhileMovingBetweenItems(0.5);
    expect(header.rowFocusPercent).toBe(0.5);

    manager.unregisterRowFocusPercentHeader(header);
    header.changes.length = 0;
    const focusReads = vi.spyOn(collectionView, 'isInFocusChain');
    manager.renderWhileMovingBetweenItems(0.75);
    expect(focusReads).not.toHaveBeenCalled();
    expect(header.changes).toEqual([]);

    manager.registerRowFocusPercentHeader(1, header);
    expect(header.rowFocusPercent).toBe(0.75);
    collectionView._isInFocusChain = false;
    manager.syncFocusPercentFocusChain();
    expect(header.rowFocusPercent).toBe(0);
    collectionView._isInFocusChain = true;
    manager.syncFocusPercentFocusChain();
    expect(header.rowFocusPercent).toBe(0.75);
  });

  it('disables delivery after the active cell is rebound to an unrelated row', () => {
    const fixture = createFixture(false);
    const { collectionView, manager, cells, rows } = fixture;
    collectionView.focusIndicatorTransitionType = CollectionViewFocusIndicatorTransitionType.Instant;
    addHeader(fixture, 2);
    const cell = cells[0][0];
    cell.supportsFocusPercent = true;
    cell.supportsRowFocusPercent = true;
    manager.registerFocusPercentCell(cell);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
    manager.renderWhileMovingBetweenItems(0.25);
    expect(cell.focusPercent).toBe(0.75);

    manager.unregisterFocusPercentCell(cell);
    cell.row = rows[2];
    cell.index = 4;
    manager.registerFocusPercentCell(cell);
    cell.clearChanges();
    const focusReads = vi.spyOn(collectionView, 'isInFocusChain');
    manager.renderWhileMovingBetweenItems(0.5);

    expect(focusReads).not.toHaveBeenCalled();
    expect(cell.setFocusPercents).not.toHaveBeenCalled();
    expect([cell.focusPercent, cell.rowFocusPercent]).toEqual([0, 0]);
  });

  it('keeps supplementary-only recipients in delivery when neither item endpoint listens', () => {
    const fixture = createFixture(false);
    const { collectionView, manager } = fixture;
    const header = addHeader(fixture, 2);
    manager.setFocusPercentSupplementary(2);
    expect(header.rowFocusPercent).toBe(1);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    manager.renderWhileMovingBetweenItems(0.5);
    expect(header.rowFocusPercent).toBe(1);

    collectionView._isInFocusChain = false;
    manager.syncFocusPercentFocusChain();
    expect(header.rowFocusPercent).toBe(0);
    collectionView._isInFocusChain = true;
    manager.syncFocusPercentFocusChain();
    expect(header.rowFocusPercent).toBe(1);
    manager.setFocusPercentSupplementary();
    expect(header.rowFocusPercent).toBe(0);
  });

  it.each(['header', 'row cell'] as const)('clears a late %s on blur after its row stopped receiving samples', (recipient) => {
    const fixture = createFixture(false);
    const { collectionView, manager, cells } = fixture;
    const unrelated = cells[1][4];
    unrelated.supportsFocusPercent = true;
    manager.registerFocusPercentCell(unrelated);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 0));
    const oldHeader = addHeader(fixture, 1);
    manager.renderWhileMovingBetweenItems(0);
    manager.unregisterRowFocusPercentHeader(oldHeader);
    manager.renderWhileMovingBetweenItems(0.4);

    const late = recipient === 'header' ? addHeader(fixture, 1) : cells[1][2];
    if (late instanceof PercentCell) {
      late.supportsRowFocusPercent = true;
      manager.registerFocusPercentCell(late);
    }
    expect(late.rowFocusPercent).toBe(0.4);
    collectionView._isInFocusChain = false;
    manager.syncFocusPercentFocusChain();

    expect(late.rowFocusPercent).toBe(0);
    collectionView._isInFocusChain = true;
    manager.syncFocusPercentFocusChain();
    expect(late.rowFocusPercent).toBe(0.4);
  });
});

describe('zero-recipient focus transitions', () => {
  it.each([
    CollectionViewFocusIndicatorTransitionType.Continuous,
    CollectionViewFocusIndicatorTransitionType.Instant,
    CollectionViewFocusIndicatorTransitionType.StartEnd,
  ])('initializes the first supported cells after a partially completed %s reversal', (transitionType) => {
    const { collectionView, manager, cells } = createFixture(false);
    collectionView.focusIndicatorTransitionType = transitionType;
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(0.4);
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 0));
    manager.renderWhileMovingBetweenItems(0.5);
    for (const cell of cells[0]) {
      cell.supportsFocusPercent = true;
      cell.supportsRowFocusPercent = true;
      manager.registerFocusPercentCell(cell);
    }
    expect(cells[0][0].focusPercent).toBeCloseTo(0.8);
    expect(cells[0][1].focusPercent).toBeCloseTo(0.2);
    expect(cells[0].every(cell => cell.rowFocusPercent === 1)).toBe(true);
    manager.renderWhileMovingBetweenItems(1);
    expect(cellValues(cells[0])).toEqual([[1, 1], [0, 1], [0, 1], [0, 1], [0, 1]]);
  });

  it('preserves late-acquisition progress when rendering settled geometry during a transition', () => {
    const { collectionView, manager, cells } = createFixture(false);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
    manager.renderWhileMovingBetweenItems(0.4);
    manager.setAndRenderFocusInfo(collectionView.getFocusInfo(1, 1), true);
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
    for (const cell of cells.flat()) {
      cell.supportsFocusPercent = true;
      cell.supportsRowFocusPercent = true;
      manager.registerFocusPercentCell(cell);
    }

    expect(cells[0][0].focusPercent).toBeCloseTo(0.6);
    expect(cells[1][1].focusPercent).toBeCloseTo(0.4);
    expect(cells[0].every(cell => cell.rowFocusPercent === 0.6)).toBe(true);
    expect(cells[1].every(cell => cell.rowFocusPercent === 0.4)).toBe(true);
  });

  it.each(['completion', 'jump', 'reset'] as const)(
    'initializes late recipients from settled endpoints after a %s without listeners', (settlement) => {
      const fixture = createFixture(false);
      const { collectionView, manager, cells } = fixture;
      manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
      manager.renderWhileMovingBetweenItems(0.4);
      if (settlement === 'completion') manager.setFocusComplete();
      if (settlement === 'reset') manager.reset();
      if (settlement !== 'completion') manager.setAndRenderFocusInfo(collectionView.getFocusInfo(1, 1));
      manager.setNextFocusInfo(collectionView.getFocusInfo(2, 2));
      manager.renderWhileMovingBetweenItems(0.25);
      for (const cell of cells.flat()) {
        cell.supportsFocusPercent = true;
        cell.supportsRowFocusPercent = true;
        manager.registerFocusPercentCell(cell);
      }

      expect(cells[0].every(cell => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
      expect(cells[1][1].focusPercent).toBe(0.75);
      expect(cells[2][2].focusPercent).toBe(0.25);
      expect([addHeader(fixture, 1).rowFocusPercent, addHeader(fixture, 2).rowFocusPercent]).toEqual([0.75, 0.25]);
    },
  );

  it.each([false, true])('keeps percentage samples bounded with initial listeners=%s', (supported) => {
    const { collectionView, manager, cells } = createFixture(supported);
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 1));
    manager.renderWhileMovingBetweenItems(-0.2);
    for (const cell of cells[0]) {
      cell.supportsFocusPercent = true;
      cell.supportsRowFocusPercent = true;
      manager.registerFocusPercentCell(cell);
    }
    expect(cellValues(cells[0])).toEqual([[1, 1], [0, 1], [0, 1], [0, 1], [0, 1]]);

    manager.renderWhileMovingBetweenItems(1.2);

    expect(cells[0][0].focusChanges.every(value => value >= 0 && value <= 1)).toBe(true);
    expect(cells[0][1].focusChanges.every(value => value >= 0 && value <= 1)).toBe(true);
    expect(cellValues(cells[0])).toEqual([[0, 1], [1, 1], [0, 1], [0, 1], [0, 1]]);
  });

  it('initializes first custom headers after a third-row interruption without recipients', () => {
    const fixture = createFixture(false);
    const { collectionView, manager } = fixture;
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
    manager.renderWhileMovingBetweenItems(0.25);
    manager.setNextFocusInfo(collectionView.getFocusInfo(2, 2));
    manager.renderWhileMovingBetweenItems(0.5);
    const headers = [addHeader(fixture, 0), addHeader(fixture, 1), addHeader(fixture, 2)];
    expect(headers.map(header => header.rowFocusPercent)).toEqual([0, 0.125, 0.5]);
    manager.renderWhileMovingBetweenItems(1);
    expect(headers.map(header => header.rowFocusPercent)).toEqual([0, 0, 1]);
  });

  it('preserves progress after all recipients detach, focus reverses, and recipients return', () => {
    const { collectionView, manager, cells } = createFixture();
    manager.setNextFocusInfo(collectionView.getFocusInfo(1, 1));
    manager.renderWhileMovingBetweenItems(0.4);
    for (const cell of cells.flat()) manager.unregisterFocusPercentCell(cell);
    manager.setNextFocusInfo(collectionView.getFocusInfo(0, 0));
    manager.renderWhileMovingBetweenItems(0.5);
    collectionView._isInFocusChain = false;
    manager.syncFocusPercentFocusChain();
    for (const cell of cells.flat()) manager.registerFocusPercentCell(cell, true);
    expect(cells.flat().every(cell => cell.focusPercent === 0 && cell.rowFocusPercent === 0)).toBe(true);
    collectionView._isInFocusChain = true;
    manager.syncFocusPercentFocusChain();
    expect(cells[0][0].focusPercent).toBeCloseTo(0.8);
    expect(cells[1][1].focusPercent).toBeCloseTo(0.2);
    expect(cells[0].every(cell => Math.abs((cell.rowFocusPercent ?? 0) - 0.8) < 0.0001)).toBe(true);
    expect(cells[1].every(cell => Math.abs((cell.rowFocusPercent ?? 0) - 0.2) < 0.0001)).toBe(true);
  });
});
