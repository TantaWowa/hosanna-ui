/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi, beforeAll } from 'vitest';
import { ViewManager } from './ViewManager';
import { BaseView } from '../views/lib/BaseView';
import { prepareUITestEnv } from './test-utils';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ViewState } from '../views/lib/view-api';
import { ViewPhase } from './renderer-api';

class TestView extends BaseView<ViewState, ISGNGroup> {
  applyStateChanges() {
    // Mock implementation
  }

  layoutChildren() {
    // Mock implementation
  }
}

/** Re-invalidates self once during first apply — needs a second state pass after dedupe map clears per batch. */
class ReentrantStateView extends BaseView<ViewState, ISGNGroup> {
  applyCount = 0;
  manager!: ViewManager;

  applyStateChanges() {
    this.applyCount++;
    if (this.applyCount === 1) {
      this.manager.invalidateViewState(this);
    }
  }

  layoutChildren() {
    // Mock implementation
  }
}

describe('ViewManager', () => {
  let viewManager: ViewManager;
  let testView: TestView;

  beforeAll(() => {
    global.document = {
      cookie: 'example.com/path1=cookie1; example.com/path2=cookie2; another.com/path1=cookie3',
    } as Document;
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          invalidateViewState: vi.fn(),
        } as Partial<ViewManager>,
      },
    });
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: {},
        appendChild: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      };
    });

    vi.mock('../async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  beforeEach(() => {
    viewManager = new ViewManager();
    testView = new TestView();
  });

  describe('invalidateViewState', () => {
    it('should add a view to dirtyViews when invalidateViewState is called', () => {
      viewManager.invalidateViewState(testView);
      expect(viewManager['dirtyViews']).toContain(testView);
    });

    it('only marks the view dirty through forceInvalidateViewState', () => {
      const markDirtySpy = vi.spyOn(testView, 'markStateDirtyForViewManager');
      viewManager.invalidateViewState(testView);
      expect(markDirtySpy).not.toHaveBeenCalled();

      viewManager.forceInvalidateViewState(testView);
      expect(markDirtySpy).toHaveBeenCalledTimes(1);
      expect(viewManager['dirtyViews']).toContain(testView);
    });
  });

  describe('invalidateViewLayout', () => {
    it('should add a view to layoutInvalidatedViews when invalidateViewLayout is called', () => {
      viewManager.invalidateViewLayout(testView);
      expect(viewManager['layoutInvalidatedViews']).toContain(testView);
    });
  });

  describe('_tick', () => {
    it('should process dirty views and apply state changes during _tick', () => {
      const applyStateChangesSpy = vi.spyOn(testView, 'applyStateChanges');
      viewManager.invalidateViewState(testView);
      viewManager._tick();
      expect(applyStateChangesSpy).toHaveBeenCalled();
      expect(viewManager['dirtyViews']).toHaveLength(0);
    });

    it('should run applyStateChanges again when a view re-invalidates itself during apply', () => {
      const v = new ReentrantStateView();
      v.manager = viewManager;
      viewManager.invalidateViewState(v);
      viewManager._tick();
      expect(v.applyCount).toBe(2);
      expect(viewManager['dirtyViews']).toHaveLength(0);
    });

    it('should process layout invalidated views and layout children during _tick', () => {
      const layoutChildrenSpy = vi.spyOn(testView, 'layoutChildren');
      viewManager.invalidateViewLayout(testView);
      viewManager._tick();
      expect(layoutChildrenSpy).toHaveBeenCalled();
      expect(viewManager['layoutInvalidatedViews']).toHaveLength(0);
    });

    it.skip('should drain pendingCleanup and call release on detached views after state and layout', () => {
      (testView as any).viewBuilder = { release: vi.fn() };
      const releaseSpy = vi.spyOn(testView, 'release');
      testView.viewPhase = ViewPhase.Mounted;
      (testView as any).parent = undefined;
      viewManager.registerForCleanup(testView);
      viewManager._tick();
      expect(releaseSpy).toHaveBeenCalledTimes(1);
      expect(viewManager['pendingCleanup']).toHaveLength(0);
    });

    it('should skip registerForCleanup views that have been re-parented before drain', () => {
      const releaseSpy = vi.spyOn(testView, 'release');
      testView.viewPhase = ViewPhase.Mounted;
      (testView as any).parent = {} as any;
      viewManager.registerForCleanup(testView);
      viewManager._tick();
      expect(releaseSpy).not.toHaveBeenCalled();
    });
  });

  describe('error registration and tracking', () => {
    it('registers and tracks views with errors and allows unregister', () => {
      const errorObj: any = { error: new Error('e'), errorType: 'KnownError', errorField: { Hosanna: 'id', SG: '' } };
      const v = new TestView();
      // Attach a minimal renderer stub to satisfy clearErrors path
      (v as any).renderer = {
        mount: vi.fn(),
        unmount: vi.fn(),
        update: vi.fn(),
      } as any;
      // Provide viewManager on view for clearErrors call path
      (v as any).viewManager = viewManager;
      viewManager.registerControlWithError(errorObj, v as any);
      expect(viewManager['viewsWithErrors'].some((x: any) => x === v)).toBe(true);

      viewManager.unregisterControlWithError(v as any);
      expect(viewManager['viewsWithErrors'].length).toBe(0);
    });

    it('clearViewsWithErrors clears tracking and calls clearErrors on each view', () => {
      const errorObj: any = { error: new Error('e'), errorType: 'KnownError', errorField: { Hosanna: 'id', SG: '' } };
      const v = new TestView();
      (v as any).renderer = {
        mount: vi.fn(),
        unmount: vi.fn(),
        update: vi.fn(),
      } as any;
      (v as any).viewManager = viewManager;
      const clearErrorsSpy = vi.spyOn(v, 'clearErrors');
      viewManager.registerControlWithError(errorObj, v as any);
      viewManager.clearViewsWithErrors();
      expect(clearErrorsSpy).toHaveBeenCalled();
      expect(viewManager['viewsWithErrors']).toHaveLength(0);
      expect(viewManager.getViewsWithErrors()).toEqual([]);
    });

    it('getViewsWithErrors returns empty array if none', () => {
      expect(viewManager.getViewsWithErrors()).toEqual([]);
    });
  });
});
