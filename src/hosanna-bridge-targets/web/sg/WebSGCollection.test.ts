import { beforeAll, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { WebSGCollection } from './WebSGCollection';
import { WebSGGroup } from './WebSGGroup';

function row(length: number) {
  return { cells: Array.from({ length }, () => ({ view: new WebSGGroup(), focus: vi.fn() })) };
}

describe('virtual SceneGraph collections', () => {
  beforeAll(() => {
    prepareUITestEnv({ __hs_container: {} });
  });

  it('scrolls fixed rows, skips empty rows and signals repeated selections', () => {
    const list = new WebSGCollection('rowlist');
    list.itemSize = [200, 100];
    list.rowItemSize = [[100, 100]];
    list.rowFocusAnimationStyle = 'fixedFocusWrap';
    list.vertFocusAnimationStyle = 'fixedFocusWrap';
    const selected: unknown[] = [];
    list.observeField('rowItemSelected', event => selected.push(event.getData()));
    const rows = [row(3), row(0), row(2)];
    list.setRows(rows);
    list.setFocus(true);
    expect(list.subtype()).toBe('RowList');
    expect(list.handleKey('left')).toBe(true);
    expect(list.rowItemFocused).toEqual([0, 2]);
    expect(rows[0].cells[2].view.translation).toEqual([0, 0]);
    expect(rows[0].cells[0].view.translation).toEqual([100, 0]);
    expect(rows[0].cells[2].focus).toHaveBeenLastCalledWith(true, true);
    list.handleKey('down');
    expect(list.rowItemFocused).toEqual([2, 0]);
    expect(rows[0].cells[2].view.visible).toBe(false);
    list.handleKey('OK');
    list.handleKey('OK');
    expect(selected).toEqual([
      [2, 0],
      [2, 0],
    ]);
    list.handleKey('down');
    expect(list.rowItemFocused).toEqual([0, 2]);
    list.setRows([]);
    expect(list.rowItemFocused).toEqual([-1, -1]);
    expect(list.handleKey('OK')).toBe(false);
  });

  it('keeps the floating column and clamps a ragged final row', () => {
    const list = new WebSGCollection('rowlist');
    list.itemSize = [200, 100];
    list.rowItemSize = [[100, 100]];
    list.setRows([row(2), row(2), row(1)]);
    list.handleKey('right');
    list.handleKey('down');
    expect(list.rowItemFocused).toEqual([1, 1]);
    list.handleKey('down');
    expect(list.rowItemFocused).toEqual([2, 0]);
    expect(list.handleKey('down')).toBe(false);
    expect(list.handleKey('right')).toBe(false);
  });

  it.each(['postergrid', 'markupgrid'] as const)('reports flat selection in a %s', kind => {
    const grid = new WebSGCollection(kind);
    grid.basePosterSize = grid.itemSize = [100, 50];
    grid.numColumns = 2;
    grid.numRows = 1;
    const rows = [row(2), row(1)];
    grid.setRows(rows);
    expect(grid.handleKey('left')).toBe(false);
    grid.handleKey('right');
    grid.handleKey('down');
    grid.handleKey('OK');
    expect(grid.itemUnfocused).toBe(1);
    expect(grid.itemSelected).toBe(2);
    expect(rows[1].cells[0].view.translation).toEqual([0, 0]);
    expect(rows[0].cells[1].view.visible).toBe(false);
  });
});
