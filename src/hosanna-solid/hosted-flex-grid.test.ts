import { describe, expect, it, vi } from 'vitest';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import type { CollectionViewState, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionEventType, RowFocusAnimationStrategy, VerticalFocusAnimationType, type IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { hsView } from './bindings';
import type { HostedSolidContext } from './host';
import {
  createFlexGrid, createFocusHighlightPlugin, defineFlexGrid, fixedFocusStrategy, floatingFocusStrategy, floatingFocusYStrategy,
} from './hosted-flex-grid';
import { boundary, type HostedNavigation } from './navigation';
import { hsRead, type Props } from './properties';
import { createEffect, createRoot, createSignal, withContext } from './solid';

const fixed = { strategy: fixedFocusStrategy };

function mount(props: Props = {}) {
  const pool = new InstancePool();
  prepareUITestEnv({ __hs_container: { instancePool: pool, viewManager: {}, appConfig: {} } });
  let state!: CollectionViewState;
  const focus = vi.fn();
  const ref = vi.fn();
  const navigation: HostedNavigation = { createStack: vi.fn() };
  const setFocus = (row: number, col: number) => {
    view.focusedIndices = [row, col];
    state.onItemFocus?.({ view, type: CollectionEventType.ItemFocused, rowIndex: row, itemIndex: col });
  };
  const snap = vi.fn(setFocus);
  const scroll = vi.fn(setFocus);
  let ready = false;
  const applyStateChanges = vi.fn(() => { ready = true; });
  const view = {
    focusedIndices: [0, 0], jumpToRow: snap, scrollToRow: scroll, applyStateChanges,
    getRowForIndex: (row: number) => ready ? state.dataSource!.getRow(row) : undefined,
  } as unknown as CollectionViewView;
  const host = {
    mountView(struct, _active, mounted) {
      state = struct.state;
      pool.release(struct);
      mounted?.(view);
      return new WebSGGroup();
    },
  } satisfies Pick<HostedSolidContext, 'mountView'>;
  const Grid = defineFlexGrid();
  const dispose = createRoot(stop => {
    withContext('hosanna', host, () => withContext('hosted-navigation', navigation, () =>
      boundary('RootFocusBoundary', {}, () => Grid({
        focusId: {}, focus: { horizontal: fixed, vertical: fixed }, cellSize: [300, 200],
        numRows: 3, numCols: 2, getCellComponent: () => () => undefined,
        onFocusChanged: focus, gridHandleRef: ref, ...props,
      }))));
    return stop;
  });
  const handle = ref.mock.calls[0][0] as ReturnType<typeof createFlexGrid>;
  return { pool, view, handle, state, ref, dispose, focus, snap, scroll, navigation, setFocus };
}

describe('hosted FlexGrid', () => {
  it('commits pending CollectionView rows before applying a non-zero initial target', () => {
    const { handle, view, snap, dispose } = mount({ rows: [[1], [2], [3, 4]], initialFocus: [2, 1] });
    expect(snap.mock.calls).toEqual([[2, 1]]);
    expect(handle.focusedItem()).toBe(4);
    expect(handle.jumpTo(0, 0, false)).toBe(true);
    expect(view.applyStateChanges).toHaveBeenCalledOnce();
    dispose();
  });

  it('animates a nearby two-argument jump and respects an explicit false', () => {
    const { handle, scroll, snap, dispose } = mount({ rows: [[1, 2]] });
    expect(handle.jumpTo(0, 1)).toBe(true);
    expect(scroll.mock.calls).toEqual([[0, 1]]);
    expect(handle.jumpTo(0, 0, false)).toBe(true);
    expect(snap.mock.calls).toEqual([[0, 0]]);
    dispose();
  });

  it('keeps the handle and untouched card records through loading, replacement and repeated jumps', () => {
    const a = { id: 'a' };
    const b = { id: 'b' };
    const [rows, update] = createSignal([[a, b], undefined, [a, b]]);
    const missing = vi.fn();
    const selected = vi.fn(() => true);
    const { handle, state, view, snap, ref, focus, dispose } = mount({
      rows, jumpTo: [2, 1], onJumpToDataNeeded: missing, onItemSelected: selected,
    });
    const source = state.dataSource!;
    const untouched = source.getRow(0).items[0];
    const row = source.getRow(2);
    expect(missing.mock.calls).toEqual([[2, 1]]);
    expect(snap).not.toHaveBeenCalled();
    update([[a, b], [a], [a, b]]);
    expect(snap.mock.calls).toEqual([[2, 1]]);
    expect(handle.focusedItem()).toBe(b);
    const revised = { id: 'b', name: 'revised' };
    handle.updateRows(2, [[a, revised]]);
    expect(handle.focusedItem()).toBe(revised);
    expect(handle.jumpTo(2, 1, false)).toBe(true);
    expect(source.getRow(0).items[0]).toBe(untouched);
    expect(source.getRow(2)).toBe(row);
    expect(focus.mock.calls).toEqual([[0, 0, a], [2, 1, b]]);
    state.onItemSelected?.({ view, type: CollectionEventType.ItemSelected, rowIndex: 2, itemIndex: 1 });
    expect(selected.mock.calls).toEqual([[2, 1, revised]]);
    expect(ref.mock.calls).toEqual([[handle]]);
    dispose();
    expect(ref.mock.calls).toEqual([[handle], [undefined]]);
    expect(handle.jumpTo(0, 0)).toBe(false);
  });

  it.each([undefined, []])('retries when a deferred or empty row loads fewer columns than requested (%#)', placeholder => {
    const missing = vi.fn();
    const { handle, snap, focus, dispose } = mount({
      rows: [[1, 2], [3, 4], placeholder], jumpTo: [2, 8], onJumpToDataNeeded: missing,
    });
    expect(snap).not.toHaveBeenCalled();
    expect(missing.mock.calls).toEqual(placeholder ? [] : [[2, 1]]);
    handle.updateRows(2, [[5]]);
    handle.updateRows(0, [[1, 9]]);
    expect(snap.mock.calls).toEqual([[2, 0]]);
    expect(focus.mock.calls).toEqual([[0, 0, 1], [2, 0, 5]]);
    expect(handle.jumpTo(2, 7, false)).toBe(true);
    expect(snap).toHaveBeenCalledTimes(2);
    expect(focus).toHaveBeenCalledTimes(2);
    dispose();
  });

  it('leaves focus with the viewer after a D-pad move until a new target is declared', () => {
    const [target, request] = createSignal([2, 1]);
    const { handle, snap, setFocus, dispose } = mount({ rows: [[1, 2], [3]], jumpTo: target });
    setFocus(0, 1);
    handle.updateRows(2, [[4, 5]]);
    request([2, 1]);
    expect(snap).not.toHaveBeenCalled();
    expect(handle.focusedItem()).toBe(2);
    request([2, 0]);
    expect(snap.mock.calls).toEqual([[2, 0]]);
    expect(handle.focusedItem()).toBe(4);
    dispose();
  });

  it('publishes only changed coordinates and hands declined navigation to the active boundary', () => {
    const edge = vi.fn();
    const { handle, focus, setFocus, dispose, navigation } = mount({ onEdgeReached: edge, declineUnhandledNavigation: true });
    const rows: number[] = [];
    const cols: number[] = [];
    createEffect(() => { rows.push(handle.focusedRow()); });
    createEffect(() => { cols.push(handle.focusedCol()); });
    setFocus(0, 1);
    setFocus(0, 1);
    setFocus(1, 1);
    expect(rows).toEqual([0, 1]);
    expect(cols).toEqual([0, 1]);
    expect(focus).toHaveBeenCalledTimes(3);
    expect(navigation.root?.('right', true)).toBe(false);
    navigation.root?.('right', false);
    expect(edge.mock.calls).toEqual([['right']]);
    dispose();
  });

  it('rebinds card props and ends the old occupant before its pooled holder is reused', () => {
    const draws: string[] = [];
    const active: (() => boolean)[] = [];
    const identities: object[] = [];
    const card = (props: Props) => {
      active.push(hsRead(props, 'isActive'));
      identities.push(hsRead(props, 'gridKey'));
      createEffect(() => {
        const focused = hsRead<() => boolean>(props, 'focused');
        draws.push([hsRead(props, 'item'), hsRead(props, 'row'), hsRead(props, 'col'), focused()].join('/'));
      });
      return hsView('group', {});
    };
    const { pool, handle, state, dispose } = mount({
      rows: [undefined, ['Paris', 'London']], getCellComponent: () => card,
      plugins: [createFocusHighlightPlugin({ visible: () => false })],
    });
    const row = {
      index: 0, cellSize: [300, 200], container: new WebSGGroup(), cellSettingsKey: 'grid.default',
    } as unknown as IBaseCollectionViewRow;
    const acquire = state.cellFactory!;
    const source = state.dataSource!;
    const cell = acquire(pool);
    cell.index = 0;
    cell.applyViewStatus(ViewStatus.Focused);
    cell.setContent(row, source.getRow(0).items[0]);
    const holder = cell.getFocusHolder();
    expect(draws[draws.length - 1]).toBe('/0/0/true');
    handle.updateRows(0, [['Berlin']]);
    cell.setContent(row, source.getRow(0).items[0]);
    expect(draws[draws.length - 1]).toBe('Berlin/0/0/true');
    expect(active).toHaveLength(1);
    expect(active[0]()).toBe(true);
    pool.release(cell);
    expect(active[0]()).toBe(false);
    const next = acquire(pool);
    next.index = 1;
    row.index = 1;
    next.setContent(row, source.getRow(1).items[1]);
    expect(next.getFocusHolder()).toBe(holder);
    expect(draws[draws.length - 1]).toBe('London/1/1/false');
    expect(identities[1]).toBe(identities[0]);
    pool.release(next);
    dispose();
  });

  it('only clips the mounted collection when the SDK caller requests it', () => {
    const normal = mount({});
    expect(normal.state).not.toHaveProperty('clippingRect');
    normal.dispose();
    const clipped = mount({ enableClipping: true, width: 900, height: 420 });
    expect(clipped.state.clippingRect).toEqual([0, 0, 900, 420]);
    clipped.dispose();
  });

  it('uses CollectionView row geometry and hold timing and reports a requested non-native threshold', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const { state, dispose } = mount({
        focus: { horizontal: { strategy: floatingFocusStrategy }, vertical: { strategy: floatingFocusYStrategy } },
        plugins: [createFocusHighlightPlugin()], rowHeights: [305], rowCellWidths: [228],
        smoothScroll: true, smoothScrollConfig: { holdDelay: 400, msPerStep: 333 },
      });
      expect(state.dataSource!.getRow(0).settings).toMatchObject({
        cellSize: [228, 305], focusSettings: { canLongPress: true, horizAnimSettings: RowFocusAnimationStrategy.Floating },
      });
      expect(state.verticalFocusAnimationType).toBe(VerticalFocusAnimationType.Floating);
      expect(state.fastScrollDuration).toBe(333);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/500 ms.*holdDelay/), 400);
      dispose();
      warn.mockClear();
      mount({ smoothScroll: true, smoothScrollConfig: { holdDelay: 500 } }).dispose();
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('rejects a shelf mounted inside a grid cell even with its own focusId', () => {
    createRoot(dispose => {
      expect(() => withContext('flex-grid-cell', true, () => mount({ focusId: {} }))).toThrow(/nested or bare/);
      dispose();
    });
  });

  it.each([
    [{ focus: { horizontal: { strategy: { name: 'fixed' } }, vertical: fixed } }, /custom horizontal/],
    [{ focus: { horizontal: fixed, vertical: { strategy: {} } } }, /custom vertical/],
    [{ focusId: undefined }, /nested or bare/],
    [{ pool: {} }, /shared pools/],
    [{ plugins: [{}] }, /custom or multiple plugins/],
    [{ captureKeyPress: true }, /captureKeyPress/],
  ] as const)('rejects unsupported SDK features (%#)', (options, diagnostic) => {
    expect(() => mount(options)).toThrow(diagnostic);
  });
});
