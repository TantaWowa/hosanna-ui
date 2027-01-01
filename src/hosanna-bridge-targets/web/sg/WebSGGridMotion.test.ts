import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import type { IROSGNodeEvent } from '../../common/sg-api';
import { WebSGCollection, type CollectionKind } from './WebSGCollection';
import { WebSGGroup } from './WebSGGroup';

function makeGrid(kind: CollectionKind = 'markupgrid', count = 5) {
  const grid = new WebSGCollection(kind);
  grid.itemSize = grid.basePosterSize = grid.isRowList ? [300, 100] : [180, 100];
  grid.numColumns = grid.isList || grid.isRowList ? 1 : 3;
  grid.numRows = 2;
  grid.rowItemSize = [[100, 100]];
  const events: string[] = [];
  const create = vi.fn(() => ({ view: new WebSGGroup(), focus: vi.fn(), progress: vi.fn() }));
  const rows = Array.from({ length: count }, () => ({
    cells: Array.from({ length: grid.isRowList ? 4 : grid.numColumns }, () => create),
  }));
  grid.setRows(rows);
  grid.setFocus(true);
  for (const field of [
    'itemFocused',
    'itemUnfocused',
    'itemSelected',
    'rowItemFocused',
    'scrollingStatus',
    'vertFocusDirection',
    'horizFocusDirection',
  ]) {
    grid.observeField(field, (event: IROSGNodeEvent<unknown>) => events.push(field + '=' + event.getData()));
  }
  return { grid, events, create };
}

describe('ArrayGrid remote motion', () => {
  beforeAll(() => prepareUITestEnv({ __hs_container: {} }));
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps the initial RowList column until a frame after the key press', () => {
    const { grid } = makeGrid('rowlist');
    const request = vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValueOnce(100);
    grid.handleKey('right');
    const [frame] = request.mock.calls[0];
    request.mockRestore();
    frame(performance.now() - 0.5);
    expect(grid.currFocusColumn).toBe(-1);
    vi.advanceTimersByTime(16);
    expect(grid.currFocusColumn).toBeGreaterThan(0);
    vi.advanceTimersByTime(400);
    expect(grid.currFocusColumn).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('splits focus between cells, then settles one frame after the axis lands', () => {
    const { grid, events, create } = makeGrid();
    grid.handleKey('right');
    expect(events).toEqual(['scrollingStatus=true', 'itemUnfocused=0', 'horizFocusDirection=right']);
    vi.advanceTimersByTime(80);
    // The HD probe glides one pitch in a third of a second.
    expect(grid.currFocusColumn).toBeCloseTo(1 - (1 - 0.08 * 3) ** 3, 3);
    expect(grid.itemFocused).toBe(0);
    const [a, b] = create.mock.results;
    expect(a.value.focus).toHaveBeenLastCalledWith(false, true);
    expect(b.value.focus).not.toHaveBeenCalledWith(true, true);
    expect(a.value.progress.mock.lastCall[0] + b.value.progress.mock.lastCall[0]).toBeCloseTo(1);
    vi.advanceTimersByTime(256);
    expect(grid.currFocusColumn).toBe(1);
    expect(grid.scrollingStatus).toBe(true);
    vi.advanceTimersByTime(32);
    expect(events.slice(3)).toEqual(['itemFocused=1', 'scrollingStatus=false', 'horizFocusDirection=none']);
    expect(b.value.focus).toHaveBeenLastCalledWith(true, true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['markupgrid', 'postergrid'] as const)('queues a wrap and holds one pulse through release on %s', kind => {
    const { grid, events } = makeGrid(kind);
    grid.jump(10);
    events.length = 0;
    grid.handleKey('down');
    vi.advanceTimersByTime(150);
    grid.handleKey('down');
    vi.advanceTimersByTime(720);
    expect(events).toEqual([
      'scrollingStatus=true',
      'itemUnfocused=10',
      'vertFocusDirection=down',
      'itemFocused=1',
      'scrollingStatus=false',
      'vertFocusDirection=none',
    ]);
    grid.handleKey('down', true);
    vi.advanceTimersByTime(1200);
    expect(grid.itemFocused).toBe(1);
    grid.releaseKey('down');
    vi.advanceTimersByTime(400);
    expect(grid.itemFocused).toBe(13);
    grid.handleKey('right', true);
    vi.advanceTimersByTime(1200);
    expect(grid.itemFocused).toBe(13);
    grid.releaseKey('right');
    vi.advanceTimersByTime(32);
    expect(grid.itemFocused).toBe(14);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('selects the newest target, republishes focus only when interrupted, and cancels stale frames', () => {
    const { grid, events } = makeGrid();
    grid.handleKey('right');
    vi.advanceTimersByTime(80);
    grid.handleKey('right');
    vi.advanceTimersByTime(80);
    grid.handleKey('OK');
    expect(events.slice(-5)).toEqual([
      'itemFocused=2',
      'scrollingStatus=false',
      'horizFocusDirection=none',
      'itemFocused=2',
      'itemSelected=2',
    ]);
    events.length = 0;
    grid.handleKey('OK');
    vi.advanceTimersByTime(600);
    expect(events).toEqual(['itemSelected=2']);
    expect(grid.currFocusColumn).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reverses continuously, then interrupts a diagonal move with a synchronous jump', () => {
    const { grid, events } = makeGrid();
    grid.handleKey('right');
    vi.advanceTimersByTime(96);
    const position = grid.currFocusColumn;
    grid.handleKey('left');
    expect(grid.currFocusColumn).toBe(position);
    vi.advanceTimersByTime(32);
    expect(grid.currFocusColumn).toBeLessThan(position);
    vi.advanceTimersByTime(400);
    expect(grid.itemFocused).toBe(0);
    expect(events).not.toContain('itemFocused=1');
    grid.animate(7);
    vi.advanceTimersByTime(400);
    expect(grid.currFocusColumn).toBe(1);
    expect(grid.horizFocusDirection).toBe('none');
    expect(grid.currFocusRow).toBeGreaterThan(1);
    expect(grid.currFocusRow).toBeLessThan(2);
    grid.jump(4);
    expect(grid.itemFocused).toBe(4);
    expect(grid.scrollingStatus).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['markuplist', 'labellist'] as const)(
    'finishes a %s while blurred and recovers focus without an extra blur',
    kind => {
      const { grid, events } = makeGrid(kind, 10);
      grid.animate(3);
      vi.advanceTimersByTime(160);
      expect(grid.currFocusRow).toBeCloseTo(1.82, 1);
      grid.setFocus(false);
      vi.advanceTimersByTime(600);
      expect(grid.currFocusRow).toBe(3);
      expect(grid.itemFocused).toBe(0);
      grid.setFocus(true);
      expect(grid.itemFocused).toBe(3);
      expect(events.filter(e => e.startsWith('itemUnfocused'))).toEqual(['itemUnfocused=0']);
      grid.animate(6);
      vi.advanceTimersByTime(112);
      grid.setFocus(false);
      vi.advanceTimersByTime(96);
      grid.setFocus(true);
      expect(grid.itemFocused).toBe(6);
      expect(grid.scrollingStatus).toBe(true);
      vi.advanceTimersByTime(600);
      expect(events.filter(e => e === 'itemFocused=6')).toHaveLength(2);
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  it('does not create all intermediate items or leave frame work after content replacement', () => {
    const { grid, create } = makeGrid('markuplist', 10000);
    grid.jump(8000);
    grid.handleKey('down', true);
    vi.advanceTimersByTime(180);
    expect(create.mock.calls.length).toBeLessThanOrEqual(6);
    grid.setRows([]);
    expect(grid.itemFocused).toBe(-1);
    expect(grid.scrollingStatus).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps rapid presses moving forward across a list wrap with one final callback', () => {
    const { grid, events } = makeGrid('labellist', 5);
    grid.jump(4);
    events.length = 0;
    grid.handleKey('down');
    vi.advanceTimersByTime(128);
    grid.handleKey('down');
    expect(grid.currFocusRow).toBeGreaterThan(4.95);
    vi.advanceTimersByTime(80);
    expect(grid.currFocusRow).toBeCloseTo(0.69, 1);
    vi.advanceTimersByTime(192);
    expect(events).toEqual([
      'scrollingStatus=true',
      'itemUnfocused=4',
      'vertFocusDirection=down',
      'itemFocused=1',
      'scrollingStatus=false',
      'vertFocusDirection=none',
    ]);
  });

  it('slows at the list divider before easing out on release', () => {
    const { grid } = makeGrid('labellist', 10);
    grid.jump(6);
    grid.handleKey('down', true);
    vi.advanceTimersByTime(960);
    expect(grid.currFocusRow).toBeCloseTo(9.54, 1);
    vi.advanceTimersByTime(240);
    expect(grid.currFocusRow).toBeCloseTo(0.55, 1);
    grid.releaseKey('down');
    vi.advanceTimersByTime(155);
    expect(grid.itemFocused).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('settles a jump to the current destination and lets a later observer replace the content', () => {
    const { grid, events } = makeGrid();
    grid.handleKey('right');
    vi.advanceTimersByTime(96);
    grid.jump(1);
    expect(grid.currFocusColumn).toBe(1);
    expect(grid.itemFocused).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
    grid.observeField('scrollingStatus', () => {
      if (grid.scrollingStatus) grid.setRows([]);
    });
    grid.handleKey('down');
    expect(grid.itemFocused).toBe(-1);
    expect(events[events.length - 1]).toBe('itemFocused=-1');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves a new move started by the focus observer running', () => {
    const { grid } = makeGrid();
    grid.observeField('itemFocused', () => {
      if (grid.itemFocused === 1) grid.handleKey('down');
    });
    grid.handleKey('right');
    vi.advanceTimersByTime(384);
    expect(grid.scrollingStatus).toBe(true);
    expect(grid.vertFocusDirection).toBe('down');
    vi.advanceTimersByTime(384);
    expect(grid.itemFocused).toBe(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses row progress on a diagonal, with no intermediate tile taking focus', () => {
    const { grid, create } = makeGrid();
    grid.jump(2);
    grid.animate(7);
    vi.advanceTimersByTime(64);
    const tile = (i: number) => create.mock.results[i].value.progress.mock.lastCall[0];
    expect(tile(2)).toBeCloseTo(1 - grid.currFocusRow);
    expect(tile(1)).toBe(0);
    expect(tile(4)).toBe(0);
    vi.advanceTimersByTime(176);
    expect(tile(7)).toBeCloseTo(grid.currFocusRow - 1);
    vi.advanceTimersByTime(480);
    expect(grid.itemFocused).toBe(7);
  });

  it('gives a RowList its intermediate landing before a hold repeats', () => {
    const { grid, events } = makeGrid('rowlist');
    grid.handleKey('down', true);
    vi.advanceTimersByTime(400);
    expect(grid.rowItemFocused).toEqual([1, 0]);
    expect(grid.scrollingStatus).toBe(true);
    expect(grid.itemFocused).toBe(0);
    vi.advanceTimersByTime(800);
    grid.releaseKey('down');
    vi.advanceTimersByTime(400);
    expect(events.filter(e => e.startsWith('rowItemFocused='))).toEqual(['rowItemFocused=1,0', 'rowItemFocused=4,0']);
    expect(grid.itemFocused).toBe(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['right', 0, 2, '0,3'],
    ['left', 0, 1, '0,0'],
    ['down', 3, 1, '4,1'],
    ['up', 1, 1, '0,1'],
  ] as const)('reports a RowList hold one step from the %s edge only on release', (key, row, column, focus) => {
    const { grid, events } = makeGrid('rowlist');
    grid.jump([row, column]);
    events.length = 0;
    grid.handleKey(key, true);
    vi.advanceTimersByTime(1200);
    expect(grid.scrollingStatus).toBe(true);
    expect(events.filter(e => e.startsWith('rowItemFocused='))).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    grid.releaseKey(key);
    expect(events.filter(e => e.startsWith('rowItemFocused='))).toEqual(['rowItemFocused=' + focus]);
    expect(grid.scrollingStatus).toBe(false);
  });

  it.each(['markupgrid', 'rowlist'] as const)('eases a held %s across the available cells', kind => {
    const { grid } = makeGrid(kind);
    grid.vertFocusAnimationStyle = 'floatingFocus';
    // OS 16.0.4, five rows. Accelerate once after the first landing,
    // coast through the interior rows and slow into the last one.
    grid.handleKey('down', true);
    for (const [ms, row] of [
      [608, 1.1],
      [112, 1.48],
      [288, 2.5],
      [304, 3.6],
      [128, 3.95],
    ]) {
      vi.advanceTimersByTime(ms);
      expect(Math.abs(grid.currFocusRow - row)).toBeLessThan(0.05);
    }
    vi.advanceTimersByTime(200);
    grid.releaseKey('down');
    expect(grid.itemFocused).toBe(kind === 'rowlist' ? 4 : 12);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('accelerates then brakes when only one more tile follows the hold pause', () => {
    const { grid } = makeGrid('rowlist');
    grid.jump([0, 1]);
    grid.handleKey('right', true);
    vi.advanceTimersByTime(608);
    expect(grid.currFocusColumn).toBeCloseTo(2.17, 1);
    vi.advanceTimersByTime(112);
    expect(grid.currFocusColumn).toBeCloseTo(2.72, 1);
    vi.advanceTimersByTime(160);
    expect(grid.currFocusColumn).toBe(3);
    grid.releaseKey('right');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('publishes horizontal and vertical RowList focus on opposite sides of the falling edge', () => {
    const { grid, events } = makeGrid('rowlist');
    grid.handleKey('right');
    vi.advanceTimersByTime(400);
    expect(events).toEqual(['scrollingStatus=true', 'rowItemFocused=0,1', 'scrollingStatus=false']);
    grid.handleKey('down');
    vi.advanceTimersByTime(400);
    expect(events.slice(-4)).toEqual([
      'itemFocused=1',
      'scrollingStatus=false',
      'rowItemFocused=1,1',
      'vertFocusDirection=none',
    ]);
    grid.handleKey('up');
    grid.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
