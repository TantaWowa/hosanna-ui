import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { WebSGGroup } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGGroup';
import type { CollectionViewState } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewRowFocusStrategy, RowFocusAnimationStrategy, type IBaseCollectionViewRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { InstancePool } from '@hs-src/hosanna-ui/lib/InstancePool';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { hsView } from './bindings';
import { currentSolidHost, type HostedSolidContext } from './host';
import { hsRead, type Props } from './properties';
import { createResource } from './resources';
import { contextValue, createEffect, createRoot, onCleanup, withContext } from './solid';
import { mountSolidCollection, type SolidCellProps, type SolidRowFocus, withSolidRowFocus } from './SolidCollectionView';

describe('Solid shelf focus', () => {
  it('leaves omitted options alone and keeps row layout and feedback when opting in', () => {
    const settings = { cellSettingsKey: 'poster', focusSettings: { canLongPress: true } };
    expect(withSolidRowFocus(settings)).toBe(settings);
    expect(withSolidRowFocus(settings, { animation: 'hybrid', entry: 'leadingEdge' })).toEqual({
      cellSettingsKey: 'poster',
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnLeadingEdgeItem,
      focusSettings: { canLongPress: true, horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
    });
    expect(settings).toEqual({ cellSettingsKey: 'poster', focusSettings: { canLongPress: true } });
  });

  it('only offers entry policies supported by each native horizontal strategy', () => {
    expectTypeOf<{ animation: 'hybrid'; entry: 'closest' }>().not.toMatchTypeOf<SolidRowFocus>();
    expectTypeOf<{ animation: 'floating'; entry: 'leadingEdge' }>().not.toMatchTypeOf<SolidRowFocus>();
  });

  it('uses the native previous and closest strategies with their matching animations', () => {
    expect(withSolidRowFocus({}, { animation: 'hybrid', entry: 'previous' })).toEqual({
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
      focusSettings: { horizAnimSettings: RowFocusAnimationStrategy.Hybrid },
    });
    expect(withSolidRowFocus({}, { animation: 'floating', entry: 'closest' })).toEqual({
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnClosestItem,
      focusSettings: { horizAnimSettings: RowFocusAnimationStrategy.Floating },
    });
  });
});

describe('Solid CollectionView templates', () => {
  it('binds under deferred provider scope, updates in place and drops subscriptions before the holder is reused', () => {
    const pool = new InstancePool();
    prepareUITestEnv({ __hs_container: { instancePool: pool, viewManager: {}, appConfig: {} } });
    const first = { id: 'a', title: 'First' };
    const source = new CollectionViewDataSource([{ id: 'places', data: {}, items: [first] }]);
    const pending = new HsPromise<string>();
    const draws: string[] = [];
    const cleanup = vi.fn();
    let settings!: CollectionViewState;
    const host = {
      mountView(struct) {
        settings = struct.state;
        pool.release(struct);
        return new WebSGGroup();
      },
    } satisfies Pick<HostedSolidContext, 'mountView'>;
    const render = vi.fn((input: SolidCellProps<typeof first>) => {
      expect(currentSolidHost()).toBe(host);
      const album = contextValue<string>('album');
      const props = input as unknown as Props;
      const item = () => hsRead<typeof first>(props, 'item');
      const [title] = createResource(() => item().id === 'a' ? pending : undefined);
      createEffect(() => {
        draws.push([album, title() ?? item().title, hsRead(props, 'row'), hsRead(props, 'col'),
          hsRead(props, 'width'), hsRead(props, 'height'), input.focused()].join(' '));
      });
      onCleanup(cleanup);
      return hsView('group', {});
    });
    const dispose = createRoot(stop => {
      withContext('hosanna', host, () => withContext('album', 'Travel', () =>
        mountSolidCollection({ id: 'cards', dataSource: source }, { photo: render, stamp: render })));
      return stop;
    });
    expect(currentSolidHost()).toBeUndefined();
    const row = {
      index: 2, cellSize: [320, 240], container: new WebSGGroup(), cellSettingsKey: 'photo',
    } as unknown as IBaseCollectionViewRow;
    const acquire = settings.cellFactory!;
    const cell = acquire(pool);
    cell.index = 0;
    cell.applyViewStatus(ViewStatus.Focused);
    cell.setContent(row, first);
    const holder = cell.getFocusHolder()!;
    const child = holder.getChild(0);
    expect(draws[draws.length - 1]).toBe('Travel First 2 0 320 240 true');
    const revised = { ...first, title: 'Revised' };
    source.updateItem('places', 0, revised, true);
    cell.setContent(row, revised);
    row.cellSize = [340, 250];
    cell.setContent(row, revised);
    cell.applyViewStatus(ViewStatus.Normal);
    expect(draws[draws.length - 1]).toBe('Travel Revised 2 0 340 250 false');
    expect(render).toHaveBeenCalledOnce();
    expect(holder.getChild(0)).toBe(child);
    pool.release(cell);
    expect(cleanup).toHaveBeenCalledOnce();
    expect(holder.getChildCount()).toBe(0);
    expect(row.container.getChildCount()).toBe(0);
    const next = acquire(pool);
    row.cellSettingsKey = 'stamp';
    next.index = 8;
    const other = { id: 'b', title: 'Next' };
    next.setContent(row, other);
    expect(next.getFocusHolder()).toBe(holder);
    expect(draws[draws.length - 1]).toBe('Travel Next 2 8 340 250 false');
    const before = draws.length;
    pending.resolve('stale');
    expect(draws).toHaveLength(before);
    next.recycle();
    pool.release(next);
    dispose();
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(pool.getPoolCounts().SolidCell).toEqual({ total: 1, free: 1 });
  });

  it('requires a hosted screen', () => {
    expect(() => mountSolidCollection({}, {})).toThrow(/hosted SolidScreen/);
  });
});
