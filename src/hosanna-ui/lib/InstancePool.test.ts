/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach } from 'vitest';
import { InstancePool } from './InstancePool';
import { IReusable } from '../hosanna-api';
import { VIEW_PHASE_MOUNTED, VIEW_PHASE_UNMOUNTED } from './instance-pool-debug-types';

class MockReusable implements IReusable {
  _cacheKey = '';
  onWillReuse() {}
  onWillRelease() {}
}

describe('InstancePool', () => {
  let instancePool: InstancePool;

  beforeEach(() => {
    instancePool = new InstancePool();
  });

  describe('acquire', () => {
    it('should acquire a new instance when pool is empty', () => {
      const instance = instancePool.get('MockReusable', MockReusable);
      expect(instance).toBeInstanceOf(MockReusable);
    });

    it('stores class defaults by class name for getClassDefaults', () => {
      class ReusableWithPending implements IReusable {
        _cacheKey = '';
        pendingState = { foo: 1 };
        onWillReuse() {}
        onWillRelease() {}
      }
      instancePool.get('ReusableWithPending', ReusableWithPending);
      expect(instancePool.getClassDefaults('ReusableWithPending')).toEqual({ foo: 1 });
    });

    it('should acquire an instance from the pool if available', () => {
      const instance = new MockReusable();
      instance._cacheKey = 'MockReusable';
      instancePool.release(instance);
      const acquiredInstance = instancePool.get('MockReusable', MockReusable);
      expect(acquiredInstance).toBe(instance);
    });

    // removed out-of-date test
  });

  describe('release', () => {
    it('should release an instance back to the pool', () => {
      const instance = new MockReusable();
      instance._cacheKey = 'MockReusable';
      instancePool.release(instance);
      const acquiredInstance = instancePool.get('MockReusable', MockReusable);
      expect(acquiredInstance).toBe(instance);
    });

    // removed out-of-date test

    it('should create a new pool entry if classType does not exist', () => {
      const instance = new MockReusable();
      instance._cacheKey = 'MockReusable';
      instancePool.release(instance);
      expect(instancePool['pool']['MockReusable']).toContain(instance);
    });

    describe('prepopulate', () => {
      it('should prepopulate the pool with the specified number of instances', () => {
        instancePool.prepopulate('MockReusable', MockReusable, 3);
        expect(instancePool['pool']['MockReusable'].length).toBe(3);
        instancePool['pool']['MockReusable'].forEach(instance => {
          expect(instance).toBeInstanceOf(MockReusable);
        });
      });

      it('should set the _cacheKey for each prepopulated instance', () => {
        instancePool.prepopulate('MockReusable', MockReusable, 2);
        instancePool['pool']['MockReusable'].forEach(instance => {
          expect(instance._cacheKey).toBe('MockReusable');
        });
      });

      it('should add to the existing pool if it already contains instances', () => {
        instancePool.prepopulate('MockReusable', MockReusable, 2);
        instancePool.prepopulate('MockReusable', MockReusable, 3);
        expect(instancePool['pool']['MockReusable'].length).toBe(5);
      });
    });
  });

  describe('in-use tracking and debug snapshots', () => {
    it('reads parent metadata and keeps the renderer receiver when a view is reused', () => {
      class PooledView extends MockReusable {
        id = 0;
        _hid = 'child';
        parent = { _hid: 'parent', id: 7, __viewClassName: 'Panel' };
        renderer = { owner: { id: 'group' }, getParent() { return this.owner; } };
        viewPhase = VIEW_PHASE_MOUNTED;
      }
      const view = instancePool.get('PooledView', PooledView);
      instancePool.release(view);
      expect(instancePool.get('PooledView', PooledView)).toBe(view);
      expect(instancePool.getInUseSnapshotForDebug().PooledView).toMatchObject([{
        key: 'child', id: '0', parentHid: 'parent', parentViewId: '7',
        parentClassName: 'Panel', rendererParentId: 'group', isDangling: false,
      }]);
    });

    it('handles a renderer with a non-callable getParent field', () => {
      class PartialView extends MockReusable {
        parent = {};
        renderer = { getParent: false };
        viewPhase = VIEW_PHASE_MOUNTED;
      }
      instancePool.get('PartialView', PartialView);
      expect(instancePool.getDanglingRowsForDebug()).toMatchObject([{
        className: 'PartialView', hasRenderer: true, rendererParentId: undefined,
      }]);
    });

    it('registers inUseByClassName on get and removes on release', () => {
      const a = instancePool.get('MockReusable', MockReusable);
      const map = instancePool['inUseByClassName'] as Record<string, Record<string, IReusable>>;
      expect(Object.keys(map['MockReusable'] ?? {}).length).toBe(1);
      instancePool.release(a);
      expect(map['MockReusable'] == null || Object.keys(map['MockReusable']).length).toBe(0);
    });

    it('assigns distinct __poolKey when _hid is absent for two concurrent instances', () => {
      const a = instancePool.get('MockReusable', MockReusable);
      const b = instancePool.get('MockReusable', MockReusable);
      expect((a as any).__poolKey).toBeDefined();
      expect((b as any).__poolKey).toBeDefined();
      expect((a as any).__poolKey).not.toBe((b as any).__poolKey);
      instancePool.release(a);
      instancePool.release(b);
    });

    it('getPoolCounts total equals free plus in-use', () => {
      instancePool.prepopulate('MockReusable', MockReusable, 2);
      const c1 = instancePool.get('MockReusable', MockReusable);
      const counts = instancePool.getPoolCounts()['MockReusable'];
      expect(counts.total).toBe(counts.free + 1);
      instancePool.release(c1);
      const counts2 = instancePool.getPoolCounts()['MockReusable'];
      expect(counts2.total).toBe(counts2.free);
    });

    it('getDanglingRowsForDebug flags Unmounted in-use', () => {
      const v = instancePool.get('MockReusable', MockReusable) as any;
      v.viewPhase = VIEW_PHASE_UNMOUNTED;
      const dangling = instancePool.getDanglingRowsForDebug();
      expect(dangling.some((d) => d.isDangling && d.danglingReason?.includes('Unmounted'))).toBe(true);
      instancePool.release(v);
    });

    it('getDanglingRowsForDebug flags Mounted without parent or viewOwner', () => {
      const v = instancePool.get('MockReusable', MockReusable) as any;
      v.viewPhase = VIEW_PHASE_MOUNTED;
      v.parent = undefined;
      v.viewOwner = undefined;
      const dangling = instancePool.getDanglingRowsForDebug();
      expect(dangling.some((d) => d.className === 'MockReusable' && d.isDangling)).toBe(true);
      instancePool.release(v);
    });

    it('getDanglingRowsForDebug does not flag Mounted with parent', () => {
      const v = instancePool.get('MockReusable', MockReusable) as any;
      v.viewPhase = VIEW_PHASE_MOUNTED;
      v.parent = { _hid: 'p1' };
      v.viewOwner = undefined;
      v.renderer = undefined;
      const snapshot = instancePool.getInUseSnapshotForDebug()['MockReusable'];
      const row = snapshot.find((r) => r.key === (v as any).__poolKey);
      expect(row?.isDangling).toBe(false);
      instancePool.release(v);
    });
  });
});