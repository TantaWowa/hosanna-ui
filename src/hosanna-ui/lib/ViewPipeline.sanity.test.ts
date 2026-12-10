/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
vi.mock('../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

import { NodePool } from './NodePool';
import { ViewManager } from './ViewManager';
import { prepareUITestEnv } from './test-utils';
import { ViewPhase } from './renderer-api';
import { BaseView } from '../views/lib/BaseView';
import { ViewState } from '../views/lib/view-api';

class ReentrantStateView extends BaseView<ViewState, ISGNGroup> {
  applyCount = 0;
  viewManagerRef!: ViewManager;

  override applyStateChanges(): void {
    this.applyCount++;
    if (this.applyCount === 1) {
      this.viewManagerRef.invalidateViewState(this);
    }
  }
}

class LayoutProbeView extends BaseView<ViewState, ISGNGroup> {
  measureCount = 0;
  layoutCount = 0;

  protected override measure(): void {
    this.measureCount++;
    this.calculatedWidth = 240;
    this.calculatedHeight = 80;
    this.isLayoutDirty = false;
  }

  override layoutChildren(): void {
    this.layoutCount++;
  }
}

function createFocusManager(): IFocusManager {
  return {
    setFocus: vi.fn(),
    focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
  } as unknown as IFocusManager;
}

function injectViewDependencies(view: BaseView<ViewState, ISGNGroup>, viewManager: ViewManager, focusManager: IFocusManager) {
  (view as any).viewManager = viewManager;
  (view as any).nodePool = new NodePool();
  (view as any).focusManager = focusManager;
}

describe('hosanna-ui sanity: view pipeline', () => {
  let viewManager: ViewManager;
  let focusManager: IFocusManager;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
      },
      __hs_ioc: {
        resolve: vi.fn().mockReturnValue(undefined),
      },
    });

    global.document.createElement = vi.fn().mockImplementation((tagName: string) => ({
      tagName,
      id: '',
      style: {},
      children: [] as any[],
      appendChild: vi.fn(),
      insertBefore: vi.fn(),
      remove: vi.fn(),
      removeChild: vi.fn(),
      setAttribute: vi.fn(),
      querySelector: vi.fn().mockReturnValue(undefined),
      parentElement: { removeChild: vi.fn() },
      getBoundingClientRect: vi.fn().mockReturnValue({ left: 0, top: 0, width: 0, height: 0 }),
    })) as any;

    AppUtils.register('instancePool', { get: vi.fn(), release: vi.fn() } as any);
  });

  beforeEach(() => {
    viewManager = new ViewManager();
    focusManager = createFocusManager();
  });

  it('sanity: BaseView applies state and mounts cleanly', () => {
    const view = new BaseView<ViewState>();
    injectViewDependencies(view as any, viewManager, focusManager);
    (view as any).parent = {} as any;

    view.setState({ id: 'sanity-view', width: 120, height: 40 });
    view.applyStateChanges();

    expect((view as any).state.id).toBe('sanity-view');
    expect(view.calculatedWidth).toBe(120);
    expect(view.calculatedHeight).toBe(40);
    expect(view.viewPhase).toBe(ViewPhase.Mounted);
    expect((view as any).isDirty).toBe(false);
  });

  it('sanity: BaseView addChild and removeChild maintain parent ownership', () => {
    const parent = new BaseView<ViewState>();
    const child = new BaseView<ViewState>();
    injectViewDependencies(parent as any, viewManager, focusManager);
    injectViewDependencies(child as any, viewManager, focusManager);
    (parent as any).renderer = (parent as any).createRenderer();
    child.id = 'child-sanity';

    const invalidateLayoutSpy = vi.spyOn(parent, 'invalidateLayout');

    parent.addChild(child);
    expect(parent.children).toContain(child as any);
    expect(child.parent).toBe(parent);
    expect(invalidateLayoutSpy).toHaveBeenCalled();

    parent.removeChild(child);
    expect(parent.children).not.toContain(child as any);
    expect(child.parent).toBeUndefined();
  });

  it('sanity: ViewManager tick handles reentrant state and layout passes', () => {
    const reentrantView = new ReentrantStateView();
    injectViewDependencies(reentrantView as any, viewManager, focusManager);
    reentrantView.viewManagerRef = viewManager;

    const layoutView = new LayoutProbeView();
    injectViewDependencies(layoutView as any, viewManager, focusManager);
    layoutView.viewPhase = ViewPhase.Mounted;
    layoutView.id = 'layout-probe';

    viewManager.invalidateViewState(reentrantView);
    viewManager.invalidateViewLayout(layoutView);
    viewManager._tick();

    expect(reentrantView.applyCount).toBe(2);
    expect(layoutView.measureCount).toBe(1);
    expect(layoutView.layoutCount).toBe(1);
  });
});
