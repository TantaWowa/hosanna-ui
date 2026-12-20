import { describe, expect, it, vi } from 'vitest';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import type { CollectionViewState, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionEventType, DataSourceChangeType, type IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { hsView } from './bindings';
import { CollectionView, Grid, Shelf, useCollection } from './collections';
import type { HostedSolidContext } from './host';
import { boundary, useFocusable } from './navigation';
import { hsRead, type Props } from './properties';
import { createEffect, createRoot, createSignal, onCleanup, withContext } from './solid';

const movies = Array.from({ length: 240 }, (_, i) => Object.freeze({ id: 'm' + i, title: 'Movie ' + i }));

function mount(cell = (_props: Props) => hsView('group', {}), initial = movies, gridId = 'all') {
  const pool = new InstancePool();
  prepareUITestEnv({ __hs_container: { instancePool: pool, viewManager: {}, appConfig: {} } });
  let state!: CollectionViewState;
  let active!: () => boolean;
  const focus = vi.fn();
  const select = vi.fn();
  const jump = vi.fn((row: number, index: number) => {
    view.focusedIndices = [row, index];
    state.onItemFocus?.({ type: CollectionEventType.ItemFocused, view, rowIndex: row, itemIndex: index });
  });
  const view = {
    focusedIndices: [0, 0], jumpToRow: jump, getRowForIndex: (index: number) => state.dataSource!.getRow(index),
  } as unknown as CollectionViewView;
  const host = {
    mountView(struct, focused, mounted) {
      state = struct.state;
      active = focused;
      pool.release(struct);
      mounted?.(view);
      return new WebSGGroup();
    },
  } satisfies Pick<HostedSolidContext, 'mountView'>;
  const [items, replace] = createSignal(initial);
  const [shelf, setShelf] = createSignal(initial.slice(0, 4));
  let controller!: ReturnType<typeof useCollection>;
  let cover!: ReturnType<typeof useFocusable>;
  let close!: () => void;
  const dispose = createRoot(stop => {
    withContext('hosanna', host, () => boundary('RootFocusBoundary', {}, () => {
      controller = useCollection();
      const element = hsView(CollectionView, {
        id: 'home', controller, width: 1100, height: 540, onItemFocus: focus, onItemSelected: select,
      }, {}, () => [
        hsView(Shelf, { id: 'popular', cellSize: [250, 135], cell, spacing: 30 }, { items: shelf }),
        hsView(Grid, { id: gridId, cellSize: [250, 160], cell, columns: 4 }, { items }),
      ]);
      close = createRoot(release => { cover = useFocusable({ focusId: 'details' }); return release; });
      return element;
    }));
    return stop;
  });
  const choose = (row: number, index: number) => state.onItemSelected?.({
    type: CollectionEventType.ItemSelected, view, rowIndex: row, itemIndex: index,
  });
  return { state, controller, focus, select, jump, choose, dispose, active, cover, close, replace, setShelf, pool };
}

describe('Solid collection declarations', () => {
  it('mounts one native collection and preserves a chosen row, item and position when covered', () => {
    const { state, controller, jump, choose, active, cover, close, dispose } = mount();
    const source = state.dataSource!;
    expect(source.getRow(0).settings).toMatchObject({
      rowType: 'HorizontalRow', height: 135, spacing: 30, focusStrategy: 'focusOnPreviousItem',
      focusSettings: { horizAnimSettings: 'hybrid' },
    });
    expect(source.getRow(1).settings).toMatchObject({ rowType: 'GridRow', numCols: 4 });
    expect(controller.focused()?.item).toBe(movies[0]);
    expect(controller.selected()).toBeUndefined();
    expect(controller.jumpTo('all', 'missing')).toBe(false);
    expect(controller.jumpTo('all', 'm228')).toBe(true);
    expect(jump).toHaveBeenCalledExactlyOnceWith(1, 228);
    choose(1, 228);
    expect(controller.selected()).toEqual({ rowId: 'all', row: 1, index: 228, item: movies[228] });
    expect(cover.focus()).toBe(true);
    expect(active()).toBe(false);
    close();
    expect(active()).toBe(true);
    expect(controller.focused()).toEqual(controller.selected());
    expect(jump).toHaveBeenCalledTimes(1);
    dispose();
    expect(controller.jumpTo('popular', 'm0')).toBe(false);
    expect(controller.focused()).toBeUndefined();
    expect(controller.selected()).toBeUndefined();
  });

  it('refreshes immutable data in place, follows the same ID after reordering and clears empty rows', () => {
    const { state, controller, jump, choose, setShelf, replace, select, focus, close, dispose } = mount();
    const source = state.dataSource!;
    const changes = vi.fn();
    source.onDataSourceChanged(changes);
    const first = source.getRow(0);
    const second = source.getRow(1);
    const unmodified = second.items[0];
    jump(1, 2);
    choose(1, 2);
    const revised = Object.freeze({ id: 'm2', title: 'Revised' });
    const next = movies.slice();
    next[2] = revised;
    replace(next);
    expect(changes.mock.calls).toEqual([[[expect.objectContaining({ changeType: DataSourceChangeType.UpdateItem, rowId: 'all' })]]]);
    expect(source.getRow(0)).toBe(first);
    expect(source.getRow(1)).toBe(second);
    expect(second.items[0]).toBe(unmodified);
    expect(controller.focused()?.item).toBe(revised);
    expect(controller.selected()?.item).toBe(revised);
    expect(jump).toHaveBeenCalledTimes(1);
    replace([next[0], revised]);
    expect(jump).toHaveBeenLastCalledWith(1, 1);
    expect(controller.selected()?.index).toBe(1);
    expect(controller.focused()?.index).toBe(1);
    expect(focus).toHaveBeenLastCalledWith(controller.focused());
    choose(1, 1);
    expect(select).toHaveBeenLastCalledWith({ row: 1, rowId: 'all', index: 1, item: revised });
    setShelf([]);
    replace([]);
    expect(controller.focused()).toBeUndefined();
    expect(controller.selected()).toBeUndefined();
    expect(first.isHidden).toBe(true);
    expect(second.isHidden).toBe(true);
    choose(1, 0);
    expect(select).toHaveBeenCalledTimes(2);
    replace([movies[10]]);
    expect(second.isHidden).toBe(false);
    expect(controller.focused()?.item).toBe(movies[10]);
    close();
    dispose();
    const before = changes.mock.calls.length;
    replace(movies);
    choose(1, 0);
    expect(changes).toHaveBeenCalledTimes(before);
    expect(select).toHaveBeenCalledTimes(2);
  });

  it('does not reuse stale native indices when the first nonempty row returns', () => {
    const { controller, jump, setShelf, replace, close, dispose } = mount();
    jump(1, 2);
    setShelf([]);
    replace([]);
    replace(movies);
    expect(controller.focused()).toEqual({ row: 1, rowId: 'all', index: 0, item: movies[0] });
    expect(jump).toHaveBeenLastCalledWith(1, 0);
    close();
    dispose();
  });

  it('keeps a reordered grid selection and falls back within that grid when its last item disappears', () => {
    const { controller, choose, cover, close, replace, setShelf, dispose } = mount(undefined, movies.slice(0, 4));
    const shared = movies[2];
    setShelf([shared]);
    controller.jumpTo('all', shared.id);
    choose(1, 2);
    cover.focus();
    replace([movies[0], movies[1], movies[3], shared]);
    expect(controller.focused()).toMatchObject({ rowId: 'all', index: 3, item: shared });
    expect(controller.selected()).toEqual(controller.focused());
    replace([movies[0], movies[1], movies[3]]);
    close();
    expect(controller.selected()).toBeUndefined();
    expect(controller.focused()).toMatchObject({ rowId: 'all', index: 2, item: movies[3] });
    dispose();
  });

  it('applies a delayed refresh while covered without moving focus or selecting twice', () => {
    const { state, controller, jump, choose, focus, select, cover, active, close, dispose, replace } = mount();
    const changes = vi.fn();
    const source = state.dataSource!;
    const row = source.getRow(1);
    source.onDataSourceChanged(changes);
    controller.jumpTo('all', 'm228');
    choose(1, 228);
    expect(cover.focus()).toBe(true);
    const refreshed = movies.map(movie => ({ id: movie.id, title: movie.title + ' updated' }));
    replace(refreshed);
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes.mock.calls[0][0]).toHaveLength(2);
    expect(source.getRow(1)).toBe(row);
    expect(active()).toBe(false);
    close();
    expect(active()).toBe(true);
    expect(controller.focused()?.item).toBe(refreshed[228]);
    expect(controller.selected()?.item).toBe(refreshed[228]);
    expect(jump).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(2);
    expect(select).toHaveBeenCalledTimes(1);
    dispose();
  });

  it('distinguishes case-sensitive item IDs and JavaScript object keys', () => {
    const items = ['m', 'M', '__proto__', 'constructor'].map(id => ({ id, title: id }));
    const { controller, close, dispose } = mount(undefined, items);
    expect(controller.jumpTo('all', 'M')).toBe(true);
    expect(controller.focused()?.item).toBe(items[1]);
    close();
    dispose();
  });

  it('rejects missing or repeated row and item IDs', () => {
    expect(() => mount(undefined, movies, 'POPULAR')).toThrow(/row id/);
    expect(() => mount(undefined, [movies[0], movies[0]])).toThrow(/item id/);
    expect(() => mount(undefined, [{ id: '', title: 'Empty' }])).toThrow(/item id/);
  });

  it('updates only the new occupant of a recycled holder and detaches each subscription once', () => {
    const [pulse, tick] = createSignal(0);
    const draws: string[] = [];
    const cleanup = vi.fn();
    const { state, pool, close, replace, dispose } = mount(props => {
      const item = () => hsRead<typeof movies[number]>(props, 'item');
      const original = item().id;
      onCleanup(() => cleanup(original));
      createEffect(() => {
        draws.push([hsRead(props, 'rowId'), hsRead(props, 'index'), item().title, pulse()].join('/'));
      });
      return hsView('group', {});
    });
    const acquire = state.cellFactory!;
    const data = state.dataSource!.getRow(1);
    const row = {
      index: 1, cellSize: [250, 160], cellSettingsKey: data.settings!.cellSettingsKey, container: new WebSGGroup(),
    } as unknown as IBaseCollectionViewRow;
    const cell = acquire(pool);
    cell.index = 0;
    cell.setContent(row, data.items[0]);
    const holder = cell.getFocusHolder();
    pool.release(cell);
    const reused = acquire(pool);
    expect(reused.getFocusHolder()).toBe(holder);
    reused.index = 228;
    reused.setContent(row, data.items[228]);
    const revised = movies.slice();
    revised[228] = { id: 'm228', title: 'Updated' };
    replace(revised);
    reused.setContent(row, data.items[228]);
    const refreshed = revised.map(movie => ({ id: movie.id, title: movie.title + ' again' }));
    replace(refreshed);
    reused.setContent(row, data.items[228]);
    tick(1);
    expect(draws).toEqual([
      'all/0/Movie 0/0', 'all/228/Movie 228/0', 'all/228/Updated/0', 'all/228/Updated again/0', 'all/228/Updated again/1',
    ]);
    expect(cleanup.mock.calls).toEqual([['m0']]);
    pool.release(reused);
    close();
    dispose();
    tick(2);
    expect(draws).toHaveLength(5);
    expect(cleanup.mock.calls).toEqual([['m0'], ['m228']]);
  });

  it('diagnoses row declarations outside their owner', () => {
    expect(() => Shelf({})).toThrow(/CollectionView/);
    expect(() => Grid({})).toThrow(/CollectionView/);
    expect(() => CollectionView({})).toThrow(/hosted SolidScreen/);
  });
});
