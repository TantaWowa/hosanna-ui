import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import type { IROSGNodeEvent } from '../../common/sg-api';
import { WebSGCollection, type CollectionKind } from './WebSGCollection';
import { WebSGGroup } from './WebSGGroup';

// These contracts measure settled positions. The separate motion suite
// checks frame timing with the default animation setting.
function makeGrid(kind: CollectionKind, focused = true) {
  const grid = new WebSGCollection(kind);
  if (focused) grid.setFocus(true);
  return grid;
}

function press(grid: WebSGCollection, key: string) {
  const handled = grid.handleKey(key);
  vi.runAllTimers();
  return handled;
}

function row(length: number) {
  return { cells: Array.from({ length }, () => ({ view: new WebSGGroup(), focus: vi.fn() })) };
}

describe('virtual SceneGraph collections', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  beforeAll(() => {
    prepareUITestEnv({ __hs_container: {} });
  });

  it('keeps empty content rows addressable and signals repeated selections', () => {
    const list = makeGrid('rowlist');
    list.itemSize = [200, 100];
    list.rowItemSize = [[100, 100]];
    list.rowFocusAnimationStyle = 'fixedFocusWrap';
    list.vertFocusAnimationStyle = 'fixedFocusWrap';
    const selected: unknown[] = [];
    list.observeField('rowItemSelected', (event: IROSGNodeEvent<unknown>) => selected.push(event.getData()));
    const rows = [row(3), row(0), row(2)];
    list.setRows(rows);
    list.setFocus(true);
    expect(list.subtype()).toBe('RowList');
    expect(press(list, 'left')).toBe(true);
    expect(list.rowItemFocused).toEqual([0, 2]);
    expect(rows[0].cells[2].view.translation).toEqual([0, 0]);
    expect(rows[0].cells[0].view.translation).toEqual([100, 0]);
    expect(rows[0].cells[2].focus).toHaveBeenLastCalledWith(true, true);
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([1, -1]);
    expect(press(list, 'OK')).toBe(false);
    expect(press(list, 'right')).toBe(false);
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([2, 0]);
    expect(rows[0].cells[2].view.visible).toBe(false);
    press(list, 'OK');
    press(list, 'OK');
    expect(selected).toEqual([
      [2, 0],
      [2, 0],
    ]);
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([0, 2]);
    list.setRows([]);
    expect(list.rowItemFocused).toEqual([-1, -1]);
    expect(press(list, 'OK')).toBe(false);
  });

  it('keeps the floating column and clamps a ragged final row', () => {
    const list = makeGrid('rowlist');
    list.itemSize = [200, 100];
    list.rowItemSize = [[100, 100]];
    list.setRows([row(2), row(2), row(1)]);
    press(list, 'right');
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([1, 1]);
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([2, 0]);
    expect(press(list, 'down')).toBe(false);
    expect(press(list, 'right')).toBe(false);
  });

  it('preserves the visible slot across scrolled mixed-width rows and creates only visited cells', () => {
    const list = makeGrid('rowlist', false);
    list.itemSize = [600, 260];
    list.rowItemSize = [
      [200, 125],
      [150, 200],
    ];
    list.numRows = 2;
    const make = vi.fn(() => row(1).cells[0]);
    const rows = Array.from({ length: 10 }, () => ({ cells: Array.from({ length: 12 }, () => make) }));
    list.setRows(rows);
    const focused: unknown[] = [];
    list.observeField('rowItemFocused', (event: IROSGNodeEvent<unknown>) => focused.push(event.getData()));
    list.setFocus(true);
    list.setFocus(true);
    expect(focused).toEqual([[0, 0]]);
    expect(make).toHaveBeenCalledTimes(7);
    expect(make.mock.results[3].value.view.translation).toEqual([0, 260]);
    for (let i = 0; i < 4; i++) press(list, 'right');
    expect(list.rowItemFocused).toEqual([0, 4]);
    expect(make).toHaveBeenCalledTimes(9);
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([1, 3]);
    expect(make.mock.results[3].value.view.translation).toEqual([0, 0]);
    press(list, 'up');
    expect(list.rowItemFocused).toEqual([0, 4]);
    expect(make).toHaveBeenCalledTimes(13);
  });

  it('holds the PosterGrid focus row in place and wraps the next visible row at the boundary', () => {
    const grid = makeGrid('postergrid');
    grid.basePosterSize = [100, 60];
    grid.numRows = 2;
    const rows = [row(1), row(1), row(1)];
    grid.setRows(rows);
    press(grid, 'up');
    expect(grid.itemFocused).toBe(2);
    expect(rows[2].cells[0].view.translation).toEqual([0, 0]);
    expect(rows[0].cells[0].view.visible).toBe(true);
    expect(rows[0].cells[0].view.translation).toEqual([0, 60]);
    press(grid, 'down');
    expect(grid.itemFocused).toBe(0);
    expect(rows[2].cells[0].view.visible).toBe(false);
  });

  it.each(['postergrid', 'markupgrid'] as const)('reports flat selection in a %s', kind => {
    const grid = makeGrid(kind);
    grid.basePosterSize = grid.itemSize = [100, 50];
    grid.numColumns = 2;
    grid.numRows = 1;
    const rows = [row(2), row(1)];
    grid.setRows(rows);
    expect(press(grid, 'left')).toBe(false);
    press(grid, 'right');
    press(grid, 'down');
    press(grid, 'OK');
    expect(grid.itemUnfocused).toBe(1);
    expect(grid.itemSelected).toBe(2);
    expect(rows[1].cells[0].view.translation).toEqual([0, 0]);
    expect(rows[0].cells[1].view.visible).toBe(false);
  });

  // Ultra 4850X, OS 16.0.4, 1080p. Right on a 200-wide tile row, Down, Up.
  it.each([
    [150, 0, 4, 3, 4],
    [100, 20, 4, 4, 4],
    [100, 0, 4, 5, 4],
    [99, 0, 4, 5, 4],
    [101, 0, 4, 4, 4],
    [150, 0, 1, 2, 1],
    [140, 20, 4, 2, 3],
  ])('lands on a fully visible tile at width %i gap %i after %i Rights', (width, gap, moves, down, up) => {
    const list = makeGrid('rowlist');
    list.itemSize = [600, 260];
    list.rowItemSize = [
      [200, 125],
      [width, 200],
    ];
    list.rowItemSpacing = [
      [0, 0],
      [gap, 0],
    ];
    list.numRows = 2;
    list.setRows([row(12), row(12)]);
    for (let i = 0; i < moves; i++) press(list, 'right');
    press(list, 'down');
    expect(list.rowItemFocused).toEqual([1, down]);
    expect(list.subBoundingRect('focusItem')).toEqual({ x: down * (width + gap), y: 0, width, height: 200 });
    press(list, 'up');
    expect(list.rowItemFocused).toEqual([0, up]);
  });

  it.each([
    ['floatingFocus', 1920, [350, 47], [2, 2, 1, 1], 785],
    ['floatingFocus', 1458, [119, 0], [1, 1, 0, 0], 369],
    ['fixedFocusWrap', 1920, [350, 47], [0, 0, 24, 0], 47],
    ['fixedFocusWrap', 1458, [119, 0], [0, 0, 24, 0], 0],
  ] as const)('keeps per-row offsets for %s at width %i', (style, width, inset, expected, x) => {
    const list = makeGrid('rowlist');
    list.itemSize = [width, 254];
    list.rowItemSize = [
      [1220, 591],
      [351, 197],
    ];
    list.rowItemSpacing = [
      [54, 0],
      [18, 0],
    ];
    list.rowHeights = [648, 254];
    list.rowFocusAnimationStyle = style;
    list.focusXOffset = [...inset];
    list.setRows([row(25), row(3), row(25), row(5), row(25)]);
    for (let i = 0; i < 4; i++) press(list, 'right');
    expect(list.subBoundingRect('focusItem').x).toBe(inset[0]);
    const actual = ['down', 'down', 'left', 'up'].map((key, i) => {
      press(list, key);
      if (!i) expect(list.subBoundingRect('focusItem').x).toBe(x);
      return list.rowItemFocused[1];
    });
    expect(actual).toEqual(expected);
  });

  it('measures hidden and off-window slots without constructing the item component', () => {
    const grid = makeGrid('markupgrid');
    const make = vi.fn(() => row(1).cells[0]);
    grid.visible = false;
    grid.numRows = 2;
    grid.itemSize = [300, 60];
    grid.itemSpacing = [0, 10];
    grid.setRows(Array.from({ length: 5 }, () => ({ cells: [make] })));
    const before = make.mock.calls.length;
    expect(grid.subBoundingRect('item4')).toEqual({ x: 0, y: 280, width: 300, height: 60 });
    expect(grid.localSubBoundingRect('item4')).toEqual({ x: 0, y: 0, width: 300, height: 60 });
    expect(make).toHaveBeenCalledTimes(before);
    grid.jump(4);
    expect(grid.subBoundingRect('item0').y).toBe(-280);
    expect(grid.subBoundingRect('item3').y).toBe(-70);
    expect(grid.subBoundingRect('focusItem').y).toBe(0);
  });

  it('uses absolute track overrides, per-item widths and the uniform fallback past the final override', () => {
    const grid = makeGrid('markupgrid');
    grid.itemSize = [100, 100];
    grid.itemSpacing = [10, 10];
    grid.columnWidths = [150, 80];
    grid.rowHeights = [60, 90];
    grid.numColumns = 2;
    grid.numRows = 2;
    grid.setRows([row(2), row(2)]);
    expect(grid.subBoundingRect('item3')).toEqual({ x: 160, y: 70, width: 80, height: 90 });
    const list = makeGrid('rowlist');
    list.itemSize = [600, 100];
    list.numRows = 3;
    list.rowHeights = [150, 80];
    list.rowSpacings = [10, 40];
    list.rowItemSize = [[100, 100]];
    list.rowItemSpacing = [[18, 0]];
    list.setRows([row(1), row(1), { ...row(3), widths: [351, 156, 156] }]);
    expect(list.subBoundingRect('item2_1')).toEqual({ x: 369, y: 280, width: 156, height: 100 });
    expect(list.subBoundingRect('item2_3')).toEqual({ x: 0, y: 280, width: 0, height: 0 });
    expect(list.localBoundingRect()).toEqual({ x: -22, y: -22, width: 644, height: 424 });
  });
  it('preserves the focused row on removal, then clears and refills without a stale selection', () => {
    const list = makeGrid('rowlist');
    list.itemSize = [320, 120];
    list.rowItemSize = [[100, 80]];
    const rows = [row(3), row(2), row(1)].map(content => ({ ...content, key: {} }));
    list.setRows(rows);
    list.setFocus(true);
    list.jump([1, 1]);
    list.setRows(rows.slice(1), { edit: true });
    expect(list.rowItemFocused).toEqual([0, 1]);
    expect(list.itemFocused).toBe(0);
    expect(list.subBoundingRect('focusItem')).toEqual({ x: 100, y: 0, width: 100, height: 80 });
    rows[1].cells[1].focus.mockImplementation(() => {
      expect(list.itemFrame(0, 1)).toMatchObject({ width: 0, height: 0 });
    });
    list.setRows([], { edit: true });
    expect(list.itemFocused).toBe(-1);
    expect(list.rowItemFocused).toEqual([-1, -1]);
    expect(rows[1].cells[1].focus).toHaveBeenLastCalledWith(false, false);
    expect(press(list, 'OK')).toBe(false);
    list.setRows([rows[2]], { edit: true });
    expect(list.rowItemFocused).toEqual([0, 0]);
    expect(press(list, 'OK')).toBe(true);
    expect(list.rowItemSelected).toEqual([0, 0]);
  });

  it('clips a wrapped previous tile while keeping its reported layout position linear', () => {
    const list = makeGrid('rowlist');
    list.itemSize = [500, 100];
    list.rowItemSize = [[200, 80]];
    list.rowItemSpacing = [[20, 0]];
    list.rowFocusAnimationStyle = 'fixedFocusWrap';
    list.focusXOffset = [100];
    const data = row(6);
    list.setRows([data]);
    expect(data.cells[5].view.translation).toEqual([-120, 0]);
    expect(list.subBoundingRect('item0_5').x).toEqual(1200);
    press(list, 'left');
    expect(data.cells[5].view.translation).toEqual([100, 0]);
    expect(data.cells[0].view.translation).toEqual([320, 0]);
    expect(list.subBoundingRect('item0_0').x).toEqual(-1000);
  });
});
