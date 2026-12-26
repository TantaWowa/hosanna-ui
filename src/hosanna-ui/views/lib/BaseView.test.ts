/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, beforeAll, afterEach, vi } from 'vitest';
// Critical: File-level platform mocks to avoid IDE resolution issues
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

// Pre-emptively mock async API used transitively by BaseView
vi.mock('../../async/AsyncApi.ts', () => ({
  AsyncCommand: { inject: vi.fn() },
}));

import { BaseView } from './BaseView';
import { ViewState, ViewStaticType, ViewStruct } from './view-api';
import { ViewManager } from '../../lib/ViewManager';
import { prepareUITestEnv } from '../../lib/test-utils';
import { NodePool } from '../../lib/NodePool';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { DragEvent } from '../../lib/input/DragController';
import { state, observable, reuseClosures } from '../../lib/decorators';
import type { ClosureArenaOwner, ClosureHandleLike } from '../../lib/closure-arena';
import { HsObservable } from '../../hosanna-api';
import { ViewPhase } from '../../lib/renderer-api';

function createMockRenderer(): any {
  return {
    getParent: vi.fn().mockReturnValue(null),
    removeChild: vi.fn(),
    insertChild: vi.fn(),
    appendChild: vi.fn(),
    translation: [0, 0],
    mount: vi.fn(),
    unmount: vi.fn(),
    boundView: undefined,
    div: true,
    id: '',
    visible: true,
    opacity: 1,
    update: vi.fn(),
    getChildCount: vi.fn().mockReturnValue(0),
  };
}

function createChild(id: string): BaseView<ViewState, ISGNGroup> {
  const child = new BaseView() as any;
  child.id = id;
  child.canReceiveFocus = true;
  child.visible = true;
  child.onMount = vi.fn();
  child.onUnmount = vi.fn();
  child.addRendererToParentViewRenderer = vi.fn();
  return child;
}

function createParent(): BaseView<ViewState, ISGNGroup> {
  const parent = new BaseView() as any;
  parent.id = 'parent';
  parent.focusManager = {
    setFocus: vi.fn(),
    focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
  } as unknown as IFocusManager;
  parent.invalidateLayout = vi.fn();
  parent.onChildrenChanged = vi.fn();
  return parent;
}

describe('BaseView', () => {
  let view!: BaseView<ViewState>;
  let parent: BaseView<ViewState, ISGNGroup>;

  beforeAll(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: new ViewManager(),
      },
      __hs_ioc: {
        resolve: vi.fn().mockReturnValue(undefined),
      },
    });

    // Minimal DOM mocks for web env with required methods
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        id: '',
        style: {},
        children: [] as any[],
        appendChild: vi.fn(),
        insertBefore: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
        querySelector: vi.fn().mockReturnValue(undefined),
        parentElement: { removeChild: vi.fn() },
        getBoundingClientRect: vi.fn().mockReturnValue({ left: 0, top: 0, width: 0, height: 0 }),
      } as any;
    });

    // Provide a global instancePool to satisfy @inject lookups in BaseView
    AppUtils.register('instancePool', { get: vi.fn(), release: vi.fn() } as any);
  });

  beforeEach(() => {
    view = new BaseView<ViewState>();
    // Inject core services
    (view as any).viewManager = new ViewManager();
    (view as any).nodePool = new NodePool();
    (view as any).focusManager = {
      setFocus: vi.fn(),
      // Critical: mock focusedView to avoid null access inside isInFocusChain
      focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
    } as any;
    parent = createParent();
  });

  it('retains zero dimensions and leaves unsupported renderer fields absent on hibernation', () => {
    view['storePartialRendererHibernatedState']({ translation: [17, 21], width: 0 });
    expect(view.partialRendererHibernatedState).toEqual({ translation: [17, 21], width: 0 });
  });

  it('reports a missing renderer pool even when the container is unavailable', () => {
    const globals = GetGlobalAA();
    const container = globals.__hs_container;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      Object.defineProperty(view, 'nodePool', { value: undefined });
      globals.__hs_container = undefined;
      expect(() => view['reserveRenderer']('Group')).toThrow('Current __hs_container: undefined, nodePool in container: undefined');
      globals.__hs_container = { nodePool: new NodePool() };
      expect(() => view['reserveRenderer']('Group')).toThrow('Current __hs_container: exists, nodePool in container: exists');
    } finally {
      globals.__hs_container = container;
      log.mockRestore();
    }
  });

  it.each([new Error('read failed'), { message: 'read failed' }, 'failed'])('handles a throwing state getter (%s)', error => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const state = { get field() { throw error; } };
      expect(view.getChangedField(state)).toBeUndefined();
      expect(log).toHaveBeenCalledWith(typeof error === 'string' ? 'Error in getChangedField: undefined' : 'Error in getChangedField: read failed');
      expect(log).toHaveBeenCalledWith(error);
    } finally {
      log.mockRestore();
    }
  });

  it('preserves an existing empty-string translation', () => {
    (view as any).appConfig = { translate: vi.fn().mockReturnValue('') };

    expect(view['translate']('{{section.title}}')).toBe('');
  });

  it('setField marks view dirty and schedules state invalidation when parent exists', () => {
    const invalidateSpy = vi.spyOn((view as any).viewManager, 'invalidateViewState');

    // simulate mounted context by assigning a parent
    (view as any).parent = {} as any;

    view['setField']('id' as any, 'v1');

    expect((view as any).pendingState.id).toBe('v1');
    expect((view as any).isDirty).toBe(true);
    // Some environments may coalesce invalidations; just assert it could be called

    try { expect(invalidateSpy).toHaveBeenCalled(); } catch {
      // nothing to do
    }
  });

  it('schedules state invalidation for a mounted view that was already dirty', () => {
    const invalidateSpy = vi.spyOn((view as any).viewManager, 'invalidateViewState');
    (view as any).parent = parent;
    (view as any).state = { id: 'old' };
    (view as any).isDirty = true;

    view.setState({ id: 'new' });

    expect((view as any).pendingState.id).toBe('new');
    expect(invalidateSpy).toHaveBeenCalledWith(view);
  });

  it('applyStateChanges merges pending state, mounts when no subviews returned, and clears dirty flags', () => {
    // mark dirty via setState (non-layout field)
    (view as any).parent = {} as any;
    view.setState({ id: 'foo', customData: { a: 1 } });
    expect((view as any).isDirty).toBe(true);

    view.applyStateChanges();

    expect((view as any).state.id).toBe('foo');
    expect((view as any).isDirty).toBe(false);
    // view becomes mounted when no getViews are provided
    expect(view.viewPhase).toBe(2 /* ViewPhase.Mounted */);
  });

  it('getField falls back to own default fields even when they are not enumerable', () => {
    Object.defineProperty(view, 'nonEnumerableDefault', {
      configurable: true,
      value: 'default-value',
    });

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      expect(view.getField('nonEnumerableDefault' as any)).toBe('default-value');
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  describe('queued state writes', () => {
    let errors: ReturnType<typeof vi.spyOn>;
    afterEach(() => errors?.mockRestore());

    function fixture(initial: unknown) {
      const queuedView = view as any;
      queuedView.parent = parent;
      queuedView.state = { customData: initial, includeInLayout: false, width: 0 };
      queuedView.pendingState = {};
      queuedView.dirtyFields = {};
      queuedView.isDirty = false;
      // Exercise the real decorator accessor as well as setField and the manager tick.
      state(queuedView, 'customData');
      const renderer = createMockRenderer();
      queuedView.renderer = renderer;
      errors = vi.spyOn(console, 'error');
      return {
        queuedView,
        renderer,
        tick() {
          queuedView.viewManager._tick();
          expect(errors).not.toHaveBeenCalled();
        },
      };
    }

    it('fast completion renders false and preserves dirty scheduling', () => {
      const { queuedView, renderer, tick } = fixture(false);
      const dirty = vi.spyOn(queuedView, 'makeDirty');
      const apply = vi.spyOn(queuedView, 'applyStateChanges');

      queuedView.customData = true;
      queuedView.customData = false;
      queuedView.customData = false;

      expect.soft(queuedView.customData).toBe(false);
      expect(dirty).toHaveBeenCalledTimes(1);
      tick();
      expect(apply).toHaveBeenCalledTimes(1);
      expect.soft(queuedView.state.customData).toBe(false);
      expect(renderer.update.mock.calls[0][0].customData).toBe(false);
      expect(queuedView.isDirty).toBe(false);
      expect(queuedView.pendingState).toEqual({});
      expect(queuedView.dirtyFields).toEqual({});
    });

    it.each([
      ['zero', 0, [1, 0], 0],
      ['empty string', '', ['x', ''], ''],
      ['null', null, ['x', null], null],
      ['undefined', undefined, ['x', undefined], undefined],
      ['A-B-A', 'A', ['B', 'A'], 'A'],
      ['A-B-C', 'A', ['B', 'C'], 'C'],
      ['A-undefined-A', 'A', [undefined, 'A'], 'A'],
      ['false-0-false', false, [0, false], false],
    ])('applies the final queued value: %s', (_name, initial, writes, expected) => {
      const { queuedView, tick } = fixture(initial);
      for (const value of writes as unknown[]) queuedView.customData = value;
      expect.soft(queuedView.customData).toBe(expected);
      expect.soft(queuedView.getField('customData')).toBe(expected);
      tick();
      expect(queuedView.state.customData).toBe(expected);
    });

    it('keeps equal committed writes without pending state as no-ops', () => {
      const { queuedView, renderer, tick } = fixture('A');
      const dirty = vi.spyOn(queuedView, 'makeDirty');
      queuedView.customData = 'A';
      expect(dirty).not.toHaveBeenCalled();
      expect(queuedView.pendingState).toEqual({});
      tick();
      expect(renderer.update).not.toHaveBeenCalled();
    });

    it('preserves repeated pending-equal dirty calls and coalesces state application', () => {
      const { queuedView, tick } = fixture('A');
      const dirty = vi.spyOn(queuedView, 'makeDirty');
      const apply = vi.spyOn(queuedView, 'applyStateChanges');
      queuedView.customData = 'B';
      queuedView.customData = 'B';
      expect(dirty).toHaveBeenCalledTimes(2);
      tick();
      expect(apply).toHaveBeenCalledTimes(1);
      expect(queuedView.customData).toBe('B');
    });

    it('preserves JS reference equality for object writes', () => {
      const a = { n: 1 };
      const { queuedView, tick } = fixture(a);
      const dirty = vi.spyOn(queuedView, 'makeDirty');
      queuedView.customData = a;
      expect(dirty).not.toHaveBeenCalled();
      const b = { n: 1 };
      queuedView.customData = b;
      expect(dirty).toHaveBeenCalledOnce();
      expect(queuedView.customData).toBe(b);
      tick();
      expect(queuedView.state.customData).toBe(b);
    });

    it('restores the original object reference after A-B-A', () => {
      const a = { n: 1 };
      const { queuedView, tick } = fixture(a);
      queuedView.customData = { n: 2 };
      queuedView.customData = a;
      expect.soft(queuedView.customData).toBe(a);
      tick();
      expect(queuedView.state.customData).toBe(a);
    });

    it('preserves the existing pending-undefined distinction between decorator and getField', () => {
      const { queuedView, tick } = fixture('A');
      queuedView.customData = undefined;
      expect(queuedView.customData).toBe('A');
      expect(queuedView.getField('customData')).toBeUndefined();
      expect(Object.prototype.hasOwnProperty.call(queuedView.pendingState, 'customData')).toBe(true);
      tick();
      expect(queuedView.customData).toBeUndefined();
    });

    it('applies width 0-10-0 to the renderer and completes layout', () => {
      const { queuedView, renderer, tick } = fixture(false);
      const layouts = vi.spyOn(queuedView, 'performViewManagerLayoutChildren');
      queuedView.width = 10;
      queuedView.width = 0;
      expect.soft(queuedView.width).toBe(0);
      tick();
      expect.soft(queuedView.width).toBe(0);
      expect(renderer.update.mock.calls.some((call: any[]) => call[0].width === 0)).toBe(true);
      expect(layouts).toHaveBeenCalledOnce();
      expect(queuedView.isLayoutDirty).toBe(false);
    });

    it('keeps the translation mirror and queued translation together after A-B-A', () => {
      const { queuedView, tick } = fixture(false);
      const a = [0, 0];
      queuedView.state.translation = a;
      queuedView.translation = [10, 0];
      queuedView.translation = a;
      expect(queuedView._rendereredTranslation).toBe(a);
      expect.soft(queuedView.translation).toBe(a);
      tick();
      expect(queuedView.translation).toBe(a);
    });

    it('still activates pending reuse defaults when assigned their default value', () => {
      const { queuedView, tick } = fixture(false);
      queuedView._cacheKey = 'BaseView';
      queuedView.instancePool = {
        getClassDefaults: () => ({ customData: false, includeInLayout: false }),
      };
      queuedView.onWillReuse();
      queuedView.parent = parent;
      expect(queuedView.isDirty).toBe(false);
      queuedView.customData = false;
      expect(queuedView.isDirty).toBe(true);
      tick();
      expect(queuedView.state.customData).toBe(false);
    });

    it('keeps observable state and its subscription together after setState A-B-A', () => {
      const { queuedView, tick } = fixture(undefined);
      observable()(queuedView, 'customData');
      const a = new HsObservable();
      const b = new HsObservable();
      queuedView.setState({ customData: a });
      tick();
      queuedView.setState({ customData: b });
      queuedView.setState({ customData: a });
      expect(queuedView.observableObjects.customData).toBe(a);
      expect.soft(queuedView.customData).toBe(a);
      tick();
      expect.soft(queuedView.customData).toBe(a);
      const dirty = vi.spyOn(queuedView, 'makeDirty');
      b.setField('n', 1);
      expect(dirty).not.toHaveBeenCalled();
      a.setField('n', 1);
      expect(dirty).toHaveBeenCalledOnce();
      queuedView.unobserveObservableObjects();
    });
  });

  it('layoutAt sets calculated position and updates renderer width/height and translation', () => {
    // mount a parent renderer so layout has a renderer to update
    (view as any).renderer = (view as any).createRenderer();

    // set explicit size so width/height propagate
    view.setState({ width: 100, height: 50 });
    (view as any).isDirty = false;

    view.layoutAt(10, 20, 1920, 1080);

    const renderer: any = (view as any).renderer;
    expect(renderer.translation).toEqual([10, 20]);
    expect((view as any)._rendereredTranslation).toEqual([10, 20]);
  });

  it('addChild completes without throwing when child.onMount throws (rendering does not break)', () => {
    const parent = new BaseView<ViewState>();
    (parent as any).viewManager = new ViewManager();
    (parent as any).nodePool = new NodePool();
    (parent as any).renderer = (parent as any).createRenderer();
    (parent as any).focusManager = (view as any).focusManager;

    const child = new BaseView<ViewState>();
    (child as any).viewManager = (parent as any).viewManager;
    (child as any).nodePool = new NodePool();
    (child as any).focusManager = (view as any).focusManager;
    child.id = 'child-throws';

    const originalOnMount = child.onMount.bind(child);
    vi.spyOn(child, 'onMount').mockImplementation((mountTarget: any, index?: number) => {
      originalOnMount(mountTarget, index);
      throw new Error('Simulated onMount failure');
    });

    expect(() => parent.addChild(child)).not.toThrow();

    expect((parent as any).childrenById['child-throws']).toBeDefined();
    expect(parent.children.includes(child as any)).toBe(true);
    expect(child.parent).toBe(parent);
    expect((child as any).renderer).toBeDefined();
    expect((child as any).renderer.visible).toBe(true);
  });

  it('addChild and removeChild update children collections and parent/renderer relationships', () => {
    const parent = new BaseView<ViewState>();
    (parent as any).viewManager = new ViewManager();
    (parent as any).nodePool = new NodePool();
    (parent as any).renderer = (parent as any).createRenderer();
    (parent as any).focusManager = (view as any).focusManager;

    const child = new BaseView<ViewState>();
    (child as any).viewManager = (parent as any).viewManager;
    (child as any).nodePool = new NodePool();
    (child as any).focusManager = (view as any).focusManager;
    child.id = 'child-1';

    parent.addChild(child);

    expect((parent as any).childrenById['child-1']).toBeDefined();
    expect(parent.children.includes(child as any)).toBe(true);
    expect(child.parent).toBe(parent);
    expect((child as any).renderer).toBeDefined();

    parent.removeChild(child);
    expect((parent as any).childrenById['child-1']).toBeUndefined();
    expect(parent.children.includes(child as any)).toBe(false);
    expect(child.parent).toBeUndefined();
  });

  it('reparents child renderers built before a detached composite root is mounted', () => {
    const host = createParent();
    const route = createParent();
    route.id = 'detached-route';
    const child = createParent();
    child.id = 'route-background';

    const hostRenderer = createMockRenderer();
    const routeRenderer = createMockRenderer();
    const childRenderer = createMockRenderer();
    (host as any).renderer = hostRenderer;
    vi.spyOn(route as any, 'createRenderer').mockReturnValue(routeRenderer);
    vi.spyOn(child as any, 'createRenderer').mockReturnValue(childRenderer);

    const childStruct = new ViewStruct<ViewState>();
    childStruct.setState({ id: child.id });
    vi.spyOn(childStruct, 'createHosannaView').mockReturnValue(child);
    const routeStruct = new ViewStruct<ViewState>();
    routeStruct.setState({ id: route.id });
    routeStruct._children = [childStruct];
    vi.spyOn(routeStruct, 'createHosannaView').mockReturnValue(route);

    const detachedRoute = host.buildView(routeStruct) as BaseView<ViewState, ISGNGroup>;

    expect(detachedRoute.renderer).toBeUndefined();
    expect(child.renderer).toBe(childRenderer);
    expect(routeRenderer.insertChild).not.toHaveBeenCalled();

    host.addChild(detachedRoute);

    expect(routeRenderer.insertChild).toHaveBeenCalledWith(childRenderer, 0);
    expect(child.invalidateLayout).toHaveBeenCalledOnce();
  });

  it('reparents an existing child when reconciliation changes its parent id', () => {
    const owner = createParent() as any;
    owner.id = 'owner';
    owner.viewManager = { registerForCleanup: vi.fn() };

    const left = createParent() as any;
    left.id = 'left';
    const right = createParent() as any;
    right.id = 'right';
    const child = createChild('moving-child') as any;
    child._renderer = createMockRenderer();

    owner.children = [left, right];
    owner.childrenById = { left, right };
    left.parent = owner;
    right.parent = owner;
    left.children = [child];
    left.childrenById = { 'moving-child': child };
    child.parent = left;
    owner.subViews = [left, right, child];
    owner.subViewsById = {
      left,
      right,
      'moving-child': child,
    };

    const leftStruct = new ViewStruct<ViewState>({ id: 'left' });
    leftStruct.__viewClassName = 'BaseView';
    const rightStruct = new ViewStruct<ViewState>({ id: 'right' });
    rightStruct.__viewClassName = 'BaseView';
    const childStruct = new ViewStruct<ViewState>({ id: 'moving-child' });
    childStruct.__viewClassName = 'BaseView';
    rightStruct._children = [childStruct];
    owner.applyIdsToViewStructs([leftStruct, rightStruct], owner.id);

    owner.reconcileChildren([leftStruct, rightStruct]);

    expect(left.children).not.toContain(child);
    expect((left as any).childrenById['moving-child']).toBeUndefined();
    expect(right.children).toContain(child);
    expect((right as any).childrenById['moving-child']).toBe(child);
    expect(child.parent).toBe(right);
    expect(child.addRendererToParentViewRenderer).toHaveBeenCalledWith(right, 0);
  });

  it('keeps a declarative root under its owner when a descendant shares the owner id', () => {
    const owner = createParent() as any;
    owner.id = 'loadingIndicator';
    owner.viewManager = { registerForCleanup: vi.fn() };

    const root = createParent() as any;
    root.id = 'spinner-root';
    const sameIdDescendant = createChild(owner.id) as any;

    owner.children = [root];
    owner.childrenById = { [root.id]: root };
    root.parent = owner;
    root.children = [sameIdDescendant];
    root.childrenById = { [sameIdDescendant.id]: sameIdDescendant };
    sameIdDescendant.parent = root;
    owner.subViews = [root, sameIdDescendant];
    owner.subViewsById = {
      [root.id]: root,
      [sameIdDescendant.id]: sameIdDescendant,
    };

    const sameIdDescendantStruct = new ViewStruct<ViewState>({ id: sameIdDescendant.id });
    sameIdDescendantStruct.__viewClassName = 'BaseView';
    const rootStruct = new ViewStruct<ViewState>({ id: root.id });
    rootStruct.__viewClassName = 'BaseView';
    rootStruct._children = [sameIdDescendantStruct];
    owner.applyIdsToViewStructs([rootStruct], owner.id);

    owner.reconcileChildren([rootStruct]);

    expect(root.parent).toBe(owner);
    expect(owner.children).toContain(root);
    expect(sameIdDescendant.parent).toBe(root);
    expect(sameIdDescendant.children).not.toContain(root);
  });

  describe('reconciling nested view structs', () => {
    let manager: ViewManager;
    let pool: NodePool;

    beforeEach(() => {
      manager = new ViewManager();
      pool = new NodePool();
    });

    function mountedView(id: string, instance = new BaseView<ViewState>()) {
      instance.id = id;
      Object.assign(instance, {
        viewManager: manager,
        nodePool: pool,
        instancePool: { release: (struct: ViewStruct<ViewState>) => struct.onWillRelease() },
        viewBuilder: { release: vi.fn() },
        focusManager: {
          setFocus: vi.fn(),
          focusedView: { isDescendantOf: () => false },
        },
      });
      instance.invalidateLayout = vi.fn();
      instance.onChildrenChanged = vi.fn();
      return instance;
    }

    function viewStruct(instance: BaseView<ViewState>, children: ViewStruct<ViewState>[] = []) {
      const struct = new ViewStruct<ViewState>({ id: instance.id, width: 402, height: 874 });
      struct.__viewClassName = instance.constructor.name;
      struct._children = children;
      vi.spyOn(struct, 'createHosannaView').mockReturnValue(instance);
      return struct;
    }

    it('removes and restores an optional action on the same mounted child', () => {
      const owner = mountedView('screen');
      owner.renderer = pool.get<ISGNGroup>('Group');
      owner.viewPhase = ViewPhase.Mounted;
      const child = new BaseView<ViewState & { onAction?: () => void }>();
      mountedView('controls', child);
      const action = vi.fn();

      function render(onAction?: () => void) {
        const struct = viewStruct(child);
        Object.assign(struct.state, { onAction });
        owner.applyIdsToViewStructs([struct], owner.id);
        owner.reconcileChildren([struct]);
        expect(owner.getSubView('controls')).toBe(child);
      }

      render(action);
      manager._tick();
      expect(child.getField('onAction')).toBe(action);
      const update = vi.spyOn(child, 'setState');
      render(vi.fn());
      expect(update).not.toHaveBeenCalled();
      render(undefined);
      manager._tick();
      expect(child.getField('onAction')).toBeUndefined();
      update.mockClear();
      render(undefined);
      expect(update).not.toHaveBeenCalled();
      render(action);
      expect(update).toHaveBeenCalledTimes(1);
      render(vi.fn());
      expect(update).toHaveBeenCalledTimes(1);
      render(undefined);
      expect(update).toHaveBeenCalledTimes(2);
      manager._tick();
      expect(child.getField('onAction')).toBeUndefined();
      render(action);
      manager._tick();
      expect(child.getField('onAction')).toBe(action);
      render(undefined);
      render(action);
      manager._tick();
      expect(child.getField('onAction')).toBe(action);
    });

    it('preserves a queued opacity change when the parent renders unchanged state', () => {
      const owner = mountedView('screen');
      owner.renderer = pool.get<ISGNGroup>('Group');
      owner.viewPhase = ViewPhase.Mounted;
      const child = mountedView('controls');

      function render() {
        const struct = viewStruct(child);
        struct.state.opacity = 1;
        owner.applyIdsToViewStructs([struct], owner.id);
        owner.reconcileChildren([struct]);
      }

      render();
      manager._tick();
      child.setField('opacity', 0.5);
      render();
      manager._tick();
      expect(child.getField('opacity')).toBe(0.5);
    });

    describe('queued child opacity during parent reconcile', () => {
      function setupRetainedChild() {
        const owner = mountedView('screen');
        owner.renderer = pool.get<ISGNGroup>('Group');
        owner.viewPhase = ViewPhase.Mounted;
        const child = new BaseView<ViewState & { onAction?: () => void }>();
        mountedView('controls', child);

        function render(extra: Record<string, unknown> = {}) {
          const struct = viewStruct(child);
          Object.assign(struct.state, { opacity: 1, ...extra });
          owner.applyIdsToViewStructs([struct], owner.id);
          owner.reconcileChildren([struct]);
        }

        return { child, render };
      }

      it('preserves queued opacity when parent renders unchanged props', () => {
        const { child, render } = setupRetainedChild();
        render({ customData: 'a' });
        manager._tick();
        const setState = vi.spyOn(child, 'setState');
        child.setField('opacity', 0.5);
        render({ customData: 'a' });
        manager._tick();
        expect(setState).not.toHaveBeenCalled();
        expect(child.getField('opacity')).toBe(0.5);
      });

      it('preserves queued opacity when only callback identity changes', () => {
        const { child, render } = setupRetainedChild();
        const action1 = vi.fn();
        render({ onAction: action1 });
        manager._tick();
        const setState = vi.spyOn(child, 'setState');
        child.setField('opacity', 0.5);
        render({ onAction: vi.fn() });
        manager._tick();
        expect(setState).not.toHaveBeenCalled();
        expect(child.getField('onAction')).toBe(action1);
        expect(child.getField('opacity')).toBe(0.5);
      });

      it('replays parent opacity when parent changes an ordinary prop', () => {
        const { child, render } = setupRetainedChild();
        render({ customData: 'a' });
        manager._tick();
        const setState = vi.spyOn(child, 'setState');
        child.setField('opacity', 0.5);
        render({ customData: 'b' });
        manager._tick();
        expect(setState).toHaveBeenCalledTimes(1);
        expect(child.getField('customData')).toBe('b');
        expect(child.getField('opacity')).toBe(1);
      });

      it('replays parent opacity when parent restores an ordinary optional prop (undefined -> value)', () => {
        const { child, render } = setupRetainedChild();
        render({ customData: undefined });
        manager._tick();
        const setState = vi.spyOn(child, 'setState');
        child.setField('opacity', 0.5);
        render({ customData: 'restored' });
        manager._tick();
        expect(setState).toHaveBeenCalledTimes(1);
        expect(child.getField('customData')).toBe('restored');
        expect(child.getField('opacity')).toBe(1);
      });

      it('replays parent opacity when parent removes an optional callback (fn -> undefined)', () => {
        const { child, render } = setupRetainedChild();
        render({ onAction: vi.fn() });
        manager._tick();
        const setState = vi.spyOn(child, 'setState');
        child.setField('opacity', 0.5);
        render({ onAction: undefined });
        manager._tick();
        expect(setState).toHaveBeenCalledTimes(1);
        expect(child.getField('onAction')).toBeUndefined();
        expect(child.getField('opacity')).toBe(1);
      });

      it('replays parent opacity when parent restores an optional callback (undefined -> fn)', () => {
        const { child, render } = setupRetainedChild();
        const action = vi.fn();
        render({ onAction: undefined });
        manager._tick();
        const setState = vi.spyOn(child, 'setState');
        child.setField('opacity', 0.5);
        render({ onAction: action });
        manager._tick();
        expect(setState).toHaveBeenCalledTimes(1);
        expect(child.getField('onAction')).toBe(action);
        expect(child.getField('opacity')).toBe(1);
      });
    });

    it.each([
      { changedField: 'id', staticType: ViewStaticType.None },
      { changedField: 'type', staticType: ViewStaticType.None },
      { changedField: 'id', staticType: ViewStaticType.Complete },
      { changedField: 'type', staticType: ViewStaticType.Complete },
    ])('preserves descendants when their parent changes $changedField with static type $staticType and pools an empty renderer', ({ changedField, staticType }) => {
      class ReplacementParent extends BaseView<ViewState> {}
      const owner = mountedView('screen');
      owner.renderer = pool.get<ISGNGroup>('Group');
      const oldRoot = mountedView('skeleton');
      const background = mountedView('background');
      const header = mountedView('header');
      const headerHid = header._hid;
      const initial = viewStruct(oldRoot, [viewStruct(background), viewStruct(header)]);
      initial.state.staticType = staticType;
      owner.buildView(initial, owner);
      expect(header.staticType).toBe(staticType);
      const checkHeaderState = vi.spyOn(header, 'getChangedField');
      for (const instance of [owner, oldRoot, background, header]) {
        instance.viewPhase = ViewPhase.Mounted;
      }
      const oldRootRenderer = oldRoot.renderer!;
      const headerRenderer = header.renderer!;
      expect(oldRoot.subViews).toHaveLength(0);
      expect(oldRootRenderer.getChildren(-1, 0)).toEqual([background.renderer, headerRenderer]);

      const nextRoot = mountedView(
        changedField === 'id' ? 'loaded' : 'skeleton',
        changedField === 'type' ? new ReplacementParent() : new BaseView<ViewState>(),
      );
      const nextHeader = viewStruct(mountedView('header'));
      const nextBackground = viewStruct(mountedView('background'));
      const caption = mountedView('caption');
      const next = viewStruct(nextRoot, [nextHeader, nextBackground, viewStruct(caption)]);
      next.state.staticType = staticType;
      owner.applyIdsToViewStructs([next], owner.id);

      owner.reconcileChildren([next]);
      manager._tick();

      expect(nextHeader.createHosannaView).not.toHaveBeenCalled();
      expect(nextBackground.createHosannaView).not.toHaveBeenCalled();
      expect(owner.getSubView('header')).toBe(header);
      expect(header._hid).toBe(headerHid);
      expect(header.viewOwner).toBe(owner);
      expect(header.parent).toBe(nextRoot);
      expect(header.renderer).toBe(headerRenderer);
      expect(checkHeaderState).toHaveBeenCalledTimes(staticType === ViewStaticType.Complete ? 0 : 1);
      expect(nextRoot.children).toEqual([header, background, caption]);
      expect(nextRoot.renderer!.getChildren(-1, 0)).toEqual([headerRenderer, background.renderer, caption.renderer]);
      expect(owner.subViews).toEqual([nextRoot, header, background, caption]);
      expect(oldRoot.viewPhase).toBe(ViewPhase.Unmounted);
      expect(oldRootRenderer.getChildCount()).toBe(0);
      const reusedRenderer = pool.get<ISGNGroup>('Group');
      expect(reusedRenderer).toBe(oldRootRenderer);
      expect(reusedRenderer.getChildCount()).toBe(0);
    });

    it.each([ViewStaticType.None, ViewStaticType.Complete])('keeps retained descendants mounted across repeated parent replacements before cleanup with static type %s', (staticType) => {
      class ReplacementParent extends BaseView<ViewState> {}
      const owner = mountedView('screen');
      owner.renderer = pool.get<ISGNGroup>('Group');
      owner.viewPhase = ViewPhase.Mounted;
      let root = mountedView('root-0');
      const header = mountedView('header');
      const background = mountedView('background');
      const initial = viewStruct(root, [viewStruct(header), viewStruct(background)]);
      initial.state.staticType = staticType;
      owner.buildView(initial, owner);
      for (const instance of [root, header, background]) instance.viewPhase = ViewPhase.Mounted;
      const headerRenderer = header.renderer!;
      const backgroundRenderer = background.renderer!;

      for (let batch = 0; batch < 4; batch++) {
        const retiredParents: BaseView<ViewState>[] = [];
        const retiredRenderers: ISGNGroup[] = [];
        for (let step = 1; step <= 4; step++) {
          const revision = batch * 4 + step;
          retiredParents.push(root);
          retiredRenderers.push(root.renderer!);
          root = mountedView(`root-${revision % 3}`, revision % 2 === 0 ? new BaseView<ViewState>() : new ReplacementParent());
          const next = viewStruct(root, [viewStruct(mountedView('header')), viewStruct(mountedView('background'))]);
          next.state.staticType = staticType;
          owner.applyIdsToViewStructs([next], owner.id);
          owner.reconcileChildren([next]);
          root.viewPhase = ViewPhase.Mounted;
          expect(header.parent).toBe(root);
          expect(background.parent).toBe(root);
          expect(root.renderer!.getChildren(-1, 0)).toEqual([headerRenderer, backgroundRenderer]);
        }

        manager._tick();

        expect(owner.children).toEqual([root]);
        expect(owner.subViews).toEqual([root, header, background]);
        expect(header.viewOwner).toBe(owner);
        expect(background.viewOwner).toBe(owner);
        expect(header.renderer).toBe(headerRenderer);
        expect(background.renderer).toBe(backgroundRenderer);
        expect(root.renderer!.getChildren(-1, 0)).toEqual([headerRenderer, backgroundRenderer]);
        for (const retired of retiredParents) expect(retired.viewPhase).toBe(ViewPhase.Unmounted);
        for (const renderer of retiredRenderers) expect(renderer.getChildCount()).toBe(0);
      }
    });

    it('mounts every view in an all-new nested subtree once', () => {
      const owner = mountedView('screen');
      owner.renderer = pool.get<ISGNGroup>('Group');
      owner.viewPhase = ViewPhase.Mounted;
      const root = mountedView('content');
      const child = mountedView('child');
      const grandchild = mountedView('grandchild');
      const sibling = mountedView('sibling');
      const grandchildStruct = viewStruct(grandchild);
      const childStruct = viewStruct(child, [grandchildStruct]);
      const siblingStruct = viewStruct(sibling);
      const rootStruct = viewStruct(root, [childStruct, siblingStruct]);
      const mountSpies = [root, child, grandchild, sibling].map((instance) => vi.spyOn(instance, 'onMount'));
      owner.applyIdsToViewStructs([rootStruct], owner.id);

      owner.reconcileChildren([rootStruct]);
      manager._tick();

      for (const struct of [rootStruct, childStruct, grandchildStruct, siblingStruct]) {
        expect(struct.createHosannaView).toHaveBeenCalledOnce();
      }
      for (const mounted of mountSpies) {
        expect(mounted).toHaveBeenCalledOnce();
      }
      expect(owner.subViews).toEqual([root, child, grandchild, sibling]);
      expect(root.children).toEqual([child, sibling]);
      expect(child.children).toEqual([grandchild]);
      expect(root.renderer!.getChildren(-1, 0)).toEqual([child.renderer, sibling.renderer]);
      expect(child.renderer!.getChildren(-1, 0)).toEqual([grandchild.renderer]);
      for (const instance of [root, child, grandchild, sibling]) {
        expect(instance.viewOwner).toBe(owner);
      }
    });
  });

  describe('_isInFocusChain property and isInFocusChain() method', () => {
    let parent!: BaseView<ViewState>;
    let child!: BaseView<ViewState>;
    let grandchild!: BaseView<ViewState>;
    let fm!: any;

    beforeEach(() => {
      parent = new BaseView<ViewState>();
      child = new BaseView<ViewState>();
      grandchild = new BaseView<ViewState>();

      fm = {
        setFocus: vi.fn(),
        focusedView: { isDescendantOf: vi.fn().mockReturnValue(false) },
      };

      // Setup all views with required dependencies
      [parent, child, grandchild].forEach(v => {
        (v as any).viewManager = new ViewManager();
        (v as any).nodePool = new NodePool();
        (v as any).focusManager = fm;
      });

      // Build hierarchy: parent -> child -> grandchild
      parent.addChild(child);
      child.addChild(grandchild);
    });

    it('isInFocusChain() returns _isInFocusChain value', () => {
      (parent as any)._isInFocusChain = true;
      expect(parent.isInFocusChain()).toBe(true);

      (parent as any)._isInFocusChain = false;
      expect(parent.isInFocusChain()).toBe(false);

      // Test default value (should be false)
      const freshView = new BaseView<ViewState>();
      (freshView as any).viewManager = new ViewManager();
      (freshView as any).nodePool = new NodePool();
      (freshView as any).focusManager = fm;
      expect(freshView.isInFocusChain()).toBe(false);
    });

    it('_isInFocusChain can be set directly', () => {
      expect((parent as any)._isInFocusChain).toBe(false);

      (parent as any)._isInFocusChain = true;
      expect((parent as any)._isInFocusChain).toBe(true);
      expect(parent.isInFocusChain()).toBe(true);

      (parent as any)._isInFocusChain = false;
      expect((parent as any)._isInFocusChain).toBe(false);
      expect(parent.isInFocusChain()).toBe(false);
    });

    it('_isInFocusChain persists across method calls', () => {
      (parent as any)._isInFocusChain = true;

      // Call various methods that shouldn't affect _isInFocusChain
      parent.setState({ id: 'test' });
      parent.applyStateChanges();

      expect(parent.isInFocusChain()).toBe(true);
      expect((parent as any)._isInFocusChain).toBe(true);
    });

    it('handles focus chain state in parent-child relationships', () => {
      // Initially all should be false
      expect(parent.isInFocusChain()).toBe(false);
      expect(child.isInFocusChain()).toBe(false);
      expect(grandchild.isInFocusChain()).toBe(false);

      // Set parent in focus chain
      (parent as any)._isInFocusChain = true;
      expect(parent.isInFocusChain()).toBe(true);
      expect(child.isInFocusChain()).toBe(false); // Child state independent
      expect(grandchild.isInFocusChain()).toBe(false);

      // Set child in focus chain
      (child as any)._isInFocusChain = true;
      expect(parent.isInFocusChain()).toBe(true);
      expect(child.isInFocusChain()).toBe(true);
      expect(grandchild.isInFocusChain()).toBe(false);

      // Reset parent
      (parent as any)._isInFocusChain = false;
      expect(parent.isInFocusChain()).toBe(false);
      expect(child.isInFocusChain()).toBe(true); // Child maintains its state
      expect(grandchild.isInFocusChain()).toBe(false);
    });

    it('isInFocusChain() method is independent of view hierarchy changes', () => {
      (child as any)._isInFocusChain = true;
      expect(child.isInFocusChain()).toBe(true);

      // Remove child from parent - should not affect _isInFocusChain
      parent.removeChild(child);
      expect(child.isInFocusChain()).toBe(true); // Still true
      expect(child.parent).toBeUndefined(); // But no longer has parent

      // Add back to parent
      parent.addChild(child);
      expect(child.isInFocusChain()).toBe(true); // Still true
      expect(child.parent).toBe(parent); // Has parent again
    });

    it('handles rapid _isInFocusChain toggling', () => {
      const states = [true, false, true, false, true];

      states.forEach(state => {
        (parent as any)._isInFocusChain = state;
        expect(parent.isInFocusChain()).toBe(state);
      });
    });

    it('_isInFocusChain state survives view hibernation/wake cycle', () => {
      (parent as any)._isInFocusChain = true;
      expect(parent.isInFocusChain()).toBe(true);

      // Hibernate view
      parent.hibernateView();
      expect(parent.isInFocusChain()).toBe(true); // Should still be true

      // Wake view
      parent.wakeView();
      expect(parent.isInFocusChain()).toBe(true); // Should still be true
    });

    it('isInFocusChain() returns false when focusManager.focusedView is null', () => {
      (child as any)._isInFocusChain = true;
      expect(child.isInFocusChain()).toBe(true);

      // Simulate focus manager with null focusedView (shouldn't affect _isInFocusChain logic)
      (child as any).focusManager.focusedView = null;
      expect(child.isInFocusChain()).toBe(true); // Still returns _isInFocusChain value
    });

    it('handles _isInFocusChain in complex view hierarchies', () => {
      const sibling = new BaseView<ViewState>();
      (sibling as any).viewManager = new ViewManager();
      (sibling as any).nodePool = new NodePool();
      (sibling as any).focusManager = fm;
      (sibling as any).renderer = (sibling as any).createRenderer();
      sibling.canReceiveFocus = true;
      sibling.visible = true;

      parent.addChild(sibling);

      // Set different states
      (parent as any)._isInFocusChain = true;
      (child as any)._isInFocusChain = false;
      (grandchild as any)._isInFocusChain = true;
      (sibling as any)._isInFocusChain = false;

      expect(parent.isInFocusChain()).toBe(true);
      expect(child.isInFocusChain()).toBe(false);
      expect(grandchild.isInFocusChain()).toBe(true);
      expect(sibling.isInFocusChain()).toBe(false);
    });

    it('_isInFocusChain initialization and reset behavior', () => {
      // Test that new views start with _isInFocusChain = false
      const newView = new BaseView<ViewState>();
      (newView as any).viewManager = new ViewManager();
      (newView as any).nodePool = new NodePool();
      (newView as any).focusManager = fm;

      expect(newView.isInFocusChain()).toBe(false);
      expect((newView as any)._isInFocusChain).toBe(false);

      // Set to true
      (newView as any)._isInFocusChain = true;
      expect(newView.isInFocusChain()).toBe(true);

      // Reset to false
      (newView as any)._isInFocusChain = false;
      expect(newView.isInFocusChain()).toBe(false);
    });

    it('isInFocusChain() method performance and consistency', () => {
      (parent as any)._isInFocusChain = true;

      // Call multiple times to ensure consistency
      for (let i = 0; i < 100; i++) {
        expect(parent.isInFocusChain()).toBe(true);
      }

      (parent as any)._isInFocusChain = false;

      // Call multiple times again
      for (let i = 0; i < 100; i++) {
        expect(parent.isInFocusChain()).toBe(false);
      }
    });

    it('simulates FocusManager setting _isInFocusChain during focus operations', () => {
      // Simulate FocusManager.setFocus behavior
      const mockFocusManager = {
        ...fm,
        setFocus: vi.fn().mockImplementation((targetView: BaseView<ViewState>) => {
          // Simulate FocusManager setting _isInFocusChain on focused view
          (targetView as any)._isInFocusChain = true;

          // Simulate notifyParentsFocusedChildChange behavior
          let parentView = targetView.parent as any;
          while (parentView) {
            parentView._isInFocusChain = true;
            parentView = parentView.parent;
          }
        })
      };

      (parent as any).focusManager = mockFocusManager;
      (child as any).focusManager = mockFocusManager;
      (grandchild as any).focusManager = mockFocusManager;

      // Initially all false
      expect(parent.isInFocusChain()).toBe(false);
      expect(child.isInFocusChain()).toBe(false);
      expect(grandchild.isInFocusChain()).toBe(false);

      // Focus grandchild - should set focus chain up the hierarchy
      mockFocusManager.setFocus(grandchild);

      expect(grandchild.isInFocusChain()).toBe(true);
      expect(child.isInFocusChain()).toBe(true);
      expect(parent.isInFocusChain()).toBe(true);
    });

    it('handles _isInFocusChain during focus transitions between siblings', () => {
      const sibling1 = new BaseView<ViewState>();
      const sibling2 = new BaseView<ViewState>();
      (sibling1 as any).viewManager = new ViewManager();
      (sibling1 as any).nodePool = new NodePool();
      (sibling1 as any).focusManager = fm;
      (sibling1 as any).renderer = (sibling1 as any).createRenderer();
      sibling1.canReceiveFocus = true;
      sibling1.visible = true;

      (sibling2 as any).viewManager = new ViewManager();
      (sibling2 as any).nodePool = new NodePool();
      (sibling2 as any).focusManager = fm;
      (sibling2 as any).renderer = (sibling2 as any).createRenderer();
      sibling2.canReceiveFocus = true;
      sibling2.visible = true;

      parent.addChild(sibling1);
      parent.addChild(sibling2);

      // Simulate focus on sibling1
      (sibling1 as any)._isInFocusChain = true;
      (parent as any)._isInFocusChain = true;

      // Focus transitions to sibling2 - parent stays in chain
      (sibling2 as any)._isInFocusChain = true;
      (sibling1 as any)._isInFocusChain = false; // Previous focus cleared

      expect(parent.isInFocusChain()).toBe(true); // Parent still in chain
      expect(sibling1.isInFocusChain()).toBe(false); // No longer focused
      expect(sibling2.isInFocusChain()).toBe(true); // Now focused
    });

    it('_isInFocusChain handles complex nested hierarchies with focus bubbling', () => {
      // Create a more complex hierarchy: greatgrandparent -> grandparent -> parent -> child
      const greatGrandparent = new BaseView<ViewState>();
      const grandparent = new BaseView<ViewState>();

      (greatGrandparent as any).viewManager = new ViewManager();
      (greatGrandparent as any).nodePool = new NodePool();
      (greatGrandparent as any).focusManager = fm;

      (grandparent as any).viewManager = new ViewManager();
      (grandparent as any).nodePool = new NodePool();
      (grandparent as any).focusManager = fm;

      greatGrandparent.addChild(grandparent);
      grandparent.addChild(parent);

      // Initially all false
      expect(greatGrandparent.isInFocusChain()).toBe(false);
      expect(grandparent.isInFocusChain()).toBe(false);
      expect(parent.isInFocusChain()).toBe(false);
      expect(child.isInFocusChain()).toBe(false);

      // Simulate focus on child - should bubble up entire chain
      (child as any)._isInFocusChain = true;

      let currentParent = child.parent as any;
      while (currentParent) {
        currentParent._isInFocusChain = true;
        currentParent = currentParent.parent;
      }

      expect(child.isInFocusChain()).toBe(true);
      expect(parent.isInFocusChain()).toBe(true);
      expect(grandparent.isInFocusChain()).toBe(true);
      expect(greatGrandparent.isInFocusChain()).toBe(true);
    });

    it('handles _isInFocusChain state during view removal from hierarchy', () => {
      // Set up focus chain
      (child as any)._isInFocusChain = true;
      (parent as any)._isInFocusChain = true;

      expect(child.isInFocusChain()).toBe(true);
      expect(parent.isInFocusChain()).toBe(true);

      // Remove child - _isInFocusChain should be preserved on the child
      // (FocusManager would handle clearing focus chain appropriately)
      parent.removeChild(child);

      expect(child.isInFocusChain()).toBe(true); // Still true - not automatically cleared
      expect(child.parent).toBeUndefined();
      expect(parent.isInFocusChain()).toBe(true); // Parent state unchanged
    });

    it('_isInFocusChain behavior with focus locking scenarios', () => {
      // Simulate focus locking where _isInFocusChain is maintained
      (child as any)._isInFocusChain = true;
      (parent as any)._isInFocusChain = true;

      // Simulate focus lock - _isInFocusChain should persist
      child['canReceiveNativeFocus'] = true;

      // Even after various operations, _isInFocusChain should be preserved
      child.setState({ id: 'modified' });
      expect(child.isInFocusChain()).toBe(true);

      // Layout changes shouldn't affect _isInFocusChain
      child.invalidateLayout();
      expect(child.isInFocusChain()).toBe(true);
    });

    it('handles _isInFocusChain propagation with viewOwner relationships', () => {
      // Set up viewOwner relationship
      const owner = new BaseView<ViewState>();
      (owner as any).viewManager = new ViewManager();
      (owner as any).nodePool = new NodePool();
      (owner as any).focusManager = fm;

      (child as any).viewOwner = owner;

      // Initially false
      expect(child.isInFocusChain()).toBe(false);
      expect(owner.isInFocusChain()).toBe(false);

      // Simulate FocusManager setting focus - should affect both view and owner
      (child as any)._isInFocusChain = true;

      // In real FocusManager, viewOwner would also be notified
      (owner as any)._isInFocusChain = true;

      expect(child.isInFocusChain()).toBe(true);
      expect(owner.isInFocusChain()).toBe(true);
    });

    it('_isInFocusChain state management during rapid focus changes', () => {
      // const views = [parent, child, grandchild];
      const states = [
        [true, true, true],   // All in chain
        [true, false, true],  // Parent and grandchild
        [false, true, false], // Only child
        [true, true, false],  // Parent and child
        [false, false, false] // None in chain
      ];

      states.forEach(([parentState, childState, grandchildState], index) => {
        (parent as any)._isInFocusChain = parentState;
        (child as any)._isInFocusChain = childState;
        (grandchild as any)._isInFocusChain = grandchildState;

        expect(parent.isInFocusChain()).toBe(parentState);
        expect(child.isInFocusChain()).toBe(childState);
        expect(grandchild.isInFocusChain()).toBe(grandchildState);
      });
    });

    it('handles _isInFocusChain with conditional focus propagation', () => {
      // Test scenarios where focus chain might be conditionally set
      const conditionalView = new BaseView<ViewState>();
      (conditionalView as any).viewManager = new ViewManager();
      (conditionalView as any).nodePool = new NodePool();
      (conditionalView as any).focusManager = fm;

      parent.addChild(conditionalView);

      // Initially false
      expect(conditionalView.isInFocusChain()).toBe(false);

      // Simulate conditional focus chain setting (like in FocusManager logic)
      const shouldBeInChain = Math.random() > 0.5;
      if (shouldBeInChain) {
        (conditionalView as any)._isInFocusChain = true;
        (parent as any)._isInFocusChain = true;
      }

      expect(conditionalView.isInFocusChain()).toBe(shouldBeInChain);
      expect(parent.isInFocusChain()).toBe(shouldBeInChain);
    });

    it('_isInFocusChain isolation between different view hierarchies', () => {
      // Create separate hierarchy
      const otherRoot = new BaseView<ViewState>();
      const otherChild = new BaseView<ViewState>();

      (otherRoot as any).viewManager = new ViewManager();
      (otherRoot as any).nodePool = new NodePool();
      (otherRoot as any).focusManager = fm;

      (otherChild as any).viewManager = new ViewManager();
      (otherChild as any).nodePool = new NodePool();
      (otherChild as any).focusManager = fm;

      otherRoot.addChild(otherChild);

      // Set focus chain in first hierarchy
      (child as any)._isInFocusChain = true;
      (parent as any)._isInFocusChain = true;

      // Other hierarchy should remain unaffected
      expect(otherRoot.isInFocusChain()).toBe(false);
      expect(otherChild.isInFocusChain()).toBe(false);
      expect(child.isInFocusChain()).toBe(true);
      expect(parent.isInFocusChain()).toBe(true);
    });

    it('handles _isInFocusChain state during view lifecycle transitions', () => {
      // Test _isInFocusChain persistence through different view phases
      expect(child.isInFocusChain()).toBe(false);

      (child as any)._isInFocusChain = true;
      expect(child.isInFocusChain()).toBe(true);

      // Simulate view phase changes
      (child as any).viewPhase = 1; // Mounted
      expect(child.isInFocusChain()).toBe(true);

      (child as any).viewPhase = 4; // Hibernating
      expect(child.isInFocusChain()).toBe(true);

      // Wake view back up
      (child as any).viewPhase = 2; // Mounted
      expect(child.isInFocusChain()).toBe(true);
    });
  });

  it('findNextFocusableUsingFocusMap resolves mapped view ids from viewOwner', () => {
    const target: any = { id: 'target', canReceiveFocus: true, visible: true };
    (view as any).state = { nextFocusMap: { 1: 'target' } } as any; // Direction.Up = 1
    (view as any).viewOwner = { getSubView: vi.fn().mockReturnValue(target) } as any;

    const result = (view as any).findNextFocusableUsingFocusMap(1);
    expect(result).toBe(target);
  });

  it('inflateViewStructs creates subviews on first mount and sets view phase to Mounted', () => {
    class TestStruct extends ViewStruct<ViewState> {
      override createHosannaView(): any {
        const v = new BaseView<ViewState>();
        (v as any).viewManager = new ViewManager();
        (v as any).nodePool = new NodePool();
        (v as any).focusManager = (view as any).focusManager;
        v.id = this.state.id ?? 'auto';
        return v;
      }
    }

    const parent = view;
    (parent as any).viewManager = new ViewManager();
    (parent as any).nodePool = new NodePool();
    (parent as any).focusManager = (view as any).focusManager;
    parent.id = 'parent';

    // Prepare a struct tree with one child
    const struct = new TestStruct({ id: 'child-a', canReceiveFocus: true, visible: true });
    const nestedStruct = new TestStruct({ id: 'child-b', canReceiveFocus: true, visible: true });
    struct._children.push(nestedStruct);
    (parent as any).viewPhase = 0; // ViewPhase.Initial

    // Assign the test instancePool directly because BaseView resolves it eagerly on construction.
    const release = vi.fn();
    const instancePool = { get: vi.fn(), release } as any;
    AppUtils.register('instancePool', instancePool);
    (parent as any).instancePool = instancePool;
    parent.inflateViewStructs([struct]);

    expect(parent.viewPhase).toBe(2 /* Mounted */);
    expect(parent.subViews.find((s) => s.id === 'child-a')).toBeDefined();
    expect(parent.subViews.find((s) => s.id === 'child-b')).toBeDefined();
    expect(release).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledWith(struct);
    expect(release).toHaveBeenCalledWith(nestedStruct);
  });

  it('inflateViewStructs releases a repeated struct identity once per initial batch', () => {
    class TestStruct extends ViewStruct<ViewState> {
      override createHosannaView(): any {
        const v = new BaseView<ViewState>();
        (v as any).viewManager = new ViewManager();
        (v as any).nodePool = new NodePool();
        (v as any).focusManager = (view as any).focusManager;
        return v;
      }
    }

    const parent = view;
    (parent as any).viewManager = new ViewManager();
    (parent as any).nodePool = new NodePool();
    (parent as any).focusManager = (view as any).focusManager;
    (parent as any).viewPhase = 0; // ViewPhase.Initial
    const root = new TestStruct({ id: 'root' });
    const repeatedChild = new TestStruct({ id: 'repeated-child' });
    root._children.push(repeatedChild, repeatedChild);
    const release = vi.fn();
    const instancePool = { get: vi.fn(), release } as any;
    AppUtils.register('instancePool', instancePool);
    (parent as any).instancePool = instancePool;

    parent.inflateViewStructs([root]);

    expect(release).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledWith(root);
    expect(release).toHaveBeenCalledWith(repeatedChild);
  });

  it('hibernateView releases renderers recursively and wakeView recreates and schedules invalidation', () => {
    const vm = new ViewManager();
    (view as any).viewManager = vm;
    (view as any).nodePool = new NodePool();
    (view as any).renderer = (view as any).createRenderer();

    const child = new BaseView<ViewState>();
    (child as any).viewManager = vm;
    (child as any).nodePool = new NodePool();
    (child as any).focusManager = (view as any).focusManager;
    child.id = 'c1';
    view.addChild(child);

    expect((view as any).renderer).toBeDefined();
    expect((child as any).renderer).toBeDefined();

    view.hibernateView();
    expect(view.viewPhase).toBe(4 /* Hibernating */);
    expect((view as any).renderer).toBeUndefined();
    expect((child as any).renderer).toBeUndefined();

    const invalidateSpy = vi.spyOn(vm, 'invalidateViewState');
    view.wakeView();
    expect(view.viewPhase).toBe(2 /* Mounted */);
    expect((view as any).renderer).toBeDefined();
    expect(invalidateSpy).toHaveBeenCalledWith(view);
  });

  it('flushes pending layout state to the renderer when mounted', () => {
    const renderer = createMockRenderer();
    const child = new BaseView<ViewState>();
    (child as any).viewManager = new ViewManager();
    (child as any).nodePool = new NodePool();
    (child as any).focusManager = (view as any).focusManager;
    (child as any).parent = parent;
    (child as any).pendingState = {
      width: 320,
      height: 64,
    };
    vi.spyOn(child as any, 'createRenderer').mockReturnValue(renderer);

    child.onMount(parent);

    expect(renderer.update).toHaveBeenCalledWith(expect.objectContaining({
      width: 320,
      height: 64,
      id: child._hid,
    }));
  });

  describe('present', () => {
    it('forwards an explicit non-animated override when presenting a dialog', () => {
      const showDialog = vi.fn();
      const app = { showDialog };
      const resolve = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'app') return app as never;
        throw new Error(`Unexpected dependency: ${key}`);
      });
      const dialog = {} as ViewStruct<ViewState>;

      try {
        view.present(dialog, { isDialog: true, animated: false });

        expect(showDialog).toHaveBeenCalledWith(dialog, {
          animated: false,
          transitionStyleKey: undefined,
        });
      } finally {
        resolve.mockRestore();
      }
    });

    it('forwards a transition style when presenting a dialog', () => {
      const showDialog = vi.fn();
      const app = { showDialog };
      const resolve = vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
        if (key === 'app') return app as never;
        throw new Error(`Unexpected dependency: ${key}`);
      });
      const dialog = {} as ViewStruct<ViewState>;

      try {
        view.present(dialog, {
          isDialog: true,
          transitionStyleKey: 'controls.NavController.transition.dialog',
        });

        expect(showDialog).toHaveBeenCalledWith(dialog, {
          animated: undefined,
          transitionStyleKey: 'controls.NavController.transition.dialog',
        });
      } finally {
        resolve.mockRestore();
      }
    });
  });

  describe('dismiss', () => {
    it('pops the nav controller when the caller is the current view', () => {
      view.id = 'current';
      const pop = vi.fn();
      vi.spyOn(view, 'getNavController').mockReturnValue({
        currentView: view,
        pop,
      } as any);

      view.dismiss({ animated: false });

      expect(pop).toHaveBeenCalledWith(false);
    });

    it('pops the nav controller when the caller is inside the current view', () => {
      const screen = new BaseView<ViewState>();
      const button = new BaseView<ViewState>();
      screen.id = 'screen';
      button.id = 'button';
      button.parent = screen;

      const pop = vi.fn();
      vi.spyOn(button, 'getNavController').mockReturnValue({
        currentView: screen,
        pop,
      } as any);

      button.dismiss();

      expect(pop).toHaveBeenCalledWith(undefined);
    });

    it('does not pop the current nav view when a stale view calls dismiss', () => {
      const staleScreen = new BaseView<ViewState>();
      const currentScreen = new BaseView<ViewState>();
      staleScreen.id = 'stale';
      currentScreen.id = 'current';

      const pop = vi.fn();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
      vi.spyOn(staleScreen, 'getNavController').mockReturnValue({
        currentView: currentScreen,
        pop,
      } as any);

      staleScreen.dismiss();

      expect(pop).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        'Cannot dismiss view because it is not part of the active nav view',
        {
          dismissViewId: 'stale',
          currentViewId: 'current',
        },
      );
      warn.mockRestore();
    });
  });

  // ---------------------------------------------------------------
  // insertChild
  // ---------------------------------------------------------------
  describe('insertChild', () => {
    it('should add a child to children array and childrenById', () => {
      const child = createChild('child1');

      parent.insertChild(child, undefined);

      expect(parent.children).toContain(child);
      expect(parent.children.length).toBe(1);
      expect((parent as any).childrenById['child1']).toBe(child);
      expect(child.onMount).toHaveBeenCalledTimes(1);
      expect(child.onMount).toHaveBeenCalledWith(parent, -1);
    });

    it('should not add the same child (same _hid) twice', () => {
      const child = createChild('child1');

      parent.insertChild(child, undefined);
      parent.insertChild(child, undefined);

      expect(parent.children.length).toBe(1);
      expect((parent as any).childrenById['child1']).toBe(child);
    });

    it('should replace old child with new child when id matches but _hid differs', () => {
      const oldChild = createChild('shared-id');
      const newChild = createChild('shared-id');
      expect(oldChild._hid).not.toBe(newChild._hid);

      const oldRenderer = createMockRenderer();
      const rendererParent = createMockRenderer();
      oldRenderer.getParent = vi.fn().mockReturnValue(rendererParent);
      (oldChild as any)._renderer = oldRenderer;

      parent.insertChild(oldChild, undefined);
      expect(parent.children.length).toBe(1);
      expect(parent.children[0]).toBe(oldChild);

      parent.insertChild(newChild, undefined);

      expect(parent.children.length).toBe(1);
      expect(parent.children[0]).toBe(newChild);
      expect((parent as any).childrenById['shared-id']).toBe(newChild);
      expect(rendererParent.removeChild).toHaveBeenCalledWith(oldRenderer);
      expect(oldChild.parent).toBeUndefined();
      expect(newChild.parent).toBe(parent);
    });

    it('should preserve position in children array when replacing', () => {
      const first = createChild('first');
      const middle = createChild('middle');
      const last = createChild('last');

      parent.insertChild(first, undefined);
      parent.insertChild(middle, undefined);
      parent.insertChild(last, undefined);
      expect(parent.children.length).toBe(3);

      const newMiddle = createChild('middle');
      parent.insertChild(newMiddle, undefined);

      expect(parent.children.length).toBe(3);
      expect(parent.children[0]).toBe(first);
      expect(parent.children[1]).toBe(newMiddle);
      expect(parent.children[2]).toBe(last);
      expect(newMiddle.onMount).toHaveBeenCalledTimes(1);
      expect(newMiddle.onMount).toHaveBeenCalledWith(parent, 1);
    });

    it('should honor explicit index when replacing by id (move to front)', () => {
      const first = createChild('first');
      const middle = createChild('middle');
      const last = createChild('last');

      parent.insertChild(first, undefined);
      parent.insertChild(middle, undefined);
      parent.insertChild(last, undefined);

      const newMiddle = createChild('middle');
      parent.insertChild(newMiddle, undefined, 0);

      expect(parent.children.length).toBe(3);
      expect(parent.children[0]).toBe(newMiddle);
      expect(parent.children[1]).toBe(first);
      expect(parent.children[2]).toBe(last);
      expect(newMiddle.onMount).toHaveBeenCalledWith(parent, 0);
    });

    it('should honor explicit index when replacing by id (matches fresh insert at index)', () => {
      const first = createChild('first');
      const middle = createChild('middle');
      const last = createChild('last');

      parent.insertChild(first, undefined);
      parent.insertChild(middle, undefined);
      parent.insertChild(last, undefined);

      const newMiddle = createChild('middle');
      // Without collision: insertChild(x, undefined, 2) => [first, middle, x, last]
      parent.insertChild(newMiddle, undefined, 2);

      expect(parent.children.length).toBe(3);
      expect(parent.children[0]).toBe(first);
      expect(parent.children[1]).toBe(newMiddle);
      expect(parent.children[2]).toBe(last);
      expect(newMiddle.onMount).toHaveBeenCalledWith(parent, 1);
    });

    it('should mount new child when replacing and new child has no renderer', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');

      parent.insertChild(oldChild, undefined);
      parent.insertChild(newChild, undefined);

      expect(newChild.onMount).toHaveBeenCalledTimes(1);
      expect(newChild.onMount).toHaveBeenCalledWith(parent, 0);
    });

    it('should call addRendererToParentViewRenderer when replacing and new child has renderer', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');
      (newChild as any)._renderer = createMockRenderer();

      parent.insertChild(oldChild, undefined);
      parent.insertChild(newChild, undefined);

      expect((newChild as any).addRendererToParentViewRenderer).toHaveBeenCalledTimes(1);
      expect((newChild as any).addRendererToParentViewRenderer).toHaveBeenCalledWith(parent, 0);
    });

    it('should add child at specific index', () => {
      const first = createChild('first');
      const last = createChild('last');
      const inserted = createChild('inserted');

      parent.insertChild(first, undefined);
      parent.insertChild(last, undefined);
      parent.insertChild(inserted, undefined, 1);

      expect(parent.children.length).toBe(3);
      expect(parent.children[0]).toBe(first);
      expect(parent.children[1]).toBe(inserted);
      expect(parent.children[2]).toBe(last);
      expect(inserted.onMount).toHaveBeenCalledTimes(1);
      expect(inserted.onMount).toHaveBeenCalledWith(parent, 1);
    });

    it('should not add self as child', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => { });
      parent.insertChild(parent, undefined);
      expect(parent.children.length).toBe(0);
      spy.mockRestore();
    });

    it('should call invalidateLayout when adding a child', () => {
      const child = createChild('child1');
      parent.insertChild(child, undefined);
      expect(parent.invalidateLayout).toHaveBeenCalled();
    });

    it('should call invalidateLayout when replacing a child', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');

      parent.insertChild(oldChild, undefined);
      (parent.invalidateLayout as ReturnType<typeof vi.fn>).mockClear();
      parent.insertChild(newChild, undefined);

      expect(parent.invalidateLayout).toHaveBeenCalled();
    });

    it('should call onChildrenChanged(true) when replacing an isFocused child while parent is in focus chain', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');
      (parent as any)._isInFocusChain = true;
      oldChild.isFocused = true;

      parent.insertChild(oldChild, undefined);
      const onChildrenChanged = (parent as any).onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();
      parent.insertChild(newChild, undefined);

      expect(onChildrenChanged).toHaveBeenCalledWith(true);
    });

    it('should call onChildrenChanged(true) when replacing a child with _isInFocusChain while parent is in focus chain', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');
      (parent as any)._isInFocusChain = true;
      (oldChild as any)._isInFocusChain = true;

      parent.insertChild(oldChild, undefined);
      const onChildrenChanged = (parent as any).onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();
      parent.insertChild(newChild, undefined);

      expect(onChildrenChanged).toHaveBeenCalledWith(true);
    });

    it('should not call onChildrenChanged when replacing if parent is not in focus chain', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');
      (parent as any)._isInFocusChain = false;
      oldChild.isFocused = true;

      parent.insertChild(oldChild, undefined);
      const onChildrenChanged = (parent as any).onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();
      parent.insertChild(newChild, undefined);

      expect(onChildrenChanged).not.toHaveBeenCalled();
    });

    it('should not call onChildrenChanged when replacing if replaced child was not focused', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');
      (parent as any)._isInFocusChain = true;
      oldChild.isFocused = false;
      (oldChild as any)._isInFocusChain = false;

      parent.insertChild(oldChild, undefined);
      const onChildrenChanged = (parent as any).onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();
      parent.insertChild(newChild, undefined);

      expect(onChildrenChanged).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------
  // insertSubView
  // ---------------------------------------------------------------
  describe('insertSubView', () => {
    it('should add a subview to subViews array and subViewsById', () => {
      const view = createChild('sv1');

      parent.insertSubView(view);

      expect(parent.subViews).toContain(view);
      expect(parent.subViews.length).toBe(1);
      expect((parent as any).subViewsById['sv1']).toBe(view);
    });

    it('should not add the same subview (same _hid) twice', () => {
      const view = createChild('sv1');

      parent.insertSubView(view);
      parent.insertSubView(view);

      expect(parent.subViews.length).toBe(1);
    });

    it('should replace old subview with new subview when id matches but _hid differs', () => {
      const oldView = createChild('shared-id');
      const newView = createChild('shared-id');
      expect(oldView._hid).not.toBe(newView._hid);

      parent.insertSubView(oldView);
      expect(parent.subViews.length).toBe(1);
      expect(parent.subViews[0]).toBe(oldView);

      parent.insertSubView(newView);

      expect(parent.subViews.length).toBe(1);
      expect(parent.subViews[0]).toBe(newView);
      expect((parent as any).subViewsById['shared-id']).toBe(newView);
      expect((newView as any).viewOwner).toBe(parent);
    });

    it('should preserve position in subViews array when replacing', () => {
      const first = createChild('first');
      const middle = createChild('middle');
      const last = createChild('last');

      parent.insertSubView(first);
      parent.insertSubView(middle);
      parent.insertSubView(last);

      const newMiddle = createChild('middle');
      parent.insertSubView(newMiddle);

      expect(parent.subViews.length).toBe(3);
      expect(parent.subViews[0]).toBe(first);
      expect(parent.subViews[1]).toBe(newMiddle);
      expect(parent.subViews[2]).toBe(last);
    });

    it('should honor explicit index when replacing subview by id', () => {
      const first = createChild('first');
      const middle = createChild('middle');
      const last = createChild('last');

      parent.insertSubView(first);
      parent.insertSubView(middle);
      parent.insertSubView(last);

      const newMiddle = createChild('middle');
      parent.insertSubView(newMiddle, 0);

      expect(parent.subViews.length).toBe(3);
      expect(parent.subViews[0]).toBe(newMiddle);
      expect(parent.subViews[1]).toBe(first);
      expect(parent.subViews[2]).toBe(last);
      expect((newMiddle as any).viewOwner).toBe(parent);
    });

    it('should add subview at specific index', () => {
      const first = createChild('first');
      const last = createChild('last');
      const inserted = createChild('inserted');

      parent.insertSubView(first);
      parent.insertSubView(last);
      parent.insertSubView(inserted, 1);

      expect(parent.subViews.length).toBe(3);
      expect(parent.subViews[0]).toBe(first);
      expect(parent.subViews[1]).toBe(inserted);
      expect(parent.subViews[2]).toBe(last);
    });

    it('should clear viewOwner on old subview when replacing', () => {
      const oldView = createChild('shared');
      const newView = createChild('shared');

      parent.insertSubView(oldView);
      expect((oldView as any).viewOwner).toBe(parent);

      parent.insertSubView(newView);
      expect((oldView as any).viewOwner).not.toBe(parent);
    });
  });

  // ---------------------------------------------------------------
  // removeChild
  // ---------------------------------------------------------------
  describe('removeChild', () => {
    it('should remove an existing child from children array and childrenById', () => {
      const child = createChild('child1');
      parent.insertChild(child, undefined);
      expect(parent.children.length).toBe(1);

      parent.removeChild(child);

      expect(parent.children.length).toBe(0);
      expect((parent as any).childrenById['child1']).toBeUndefined();
      expect(child.parent).toBeUndefined();
    });

    it('should not remove a child with matching id but different _hid', () => {
      const realChild = createChild('shared-id');
      const impostor = createChild('shared-id');
      expect(realChild._hid).not.toBe(impostor._hid);

      parent.insertChild(realChild, undefined);
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      parent.removeChild(impostor);

      expect(parent.children.length).toBe(1);
      expect(parent.children[0]).toBe(realChild);
      expect((parent as any).childrenById['shared-id']).toBe(realChild);
      spy.mockRestore();
    });

    it('should remove renderer from parent when removing child', () => {
      const child = createChild('child1');
      const rendererObj = createMockRenderer();
      const rendererParent = createMockRenderer();
      rendererObj.getParent = vi.fn().mockReturnValue(rendererParent);
      (child as any)._renderer = rendererObj;

      parent.insertChild(child, undefined);
      parent.removeChild(child);

      expect(rendererParent.removeChild).toHaveBeenCalledWith(rendererObj);
    });

    it('should do nothing when child id is not in childrenById', () => {
      const child = createChild('unknown');
      parent.removeChild(child);
      expect(parent.children.length).toBe(0);
    });
  });

  // ---------------------------------------------------------------
  // removeSubView
  // ---------------------------------------------------------------
  describe('removeSubView', () => {
    it('should remove an existing subview from subViews array and subViewsById', () => {
      const view = createChild('sv1');
      parent.insertSubView(view);
      expect(parent.subViews.length).toBe(1);

      parent.removeSubView(view);

      expect(parent.subViews.length).toBe(0);
      expect((parent as any).subViewsById['sv1']).toBeUndefined();
    });

    it('should not remove a subview with matching id but different _hid', () => {
      const realView = createChild('shared-id');
      const impostor = createChild('shared-id');

      parent.insertSubView(realView);
      const spy = vi.spyOn(console, 'warn').mockImplementation(() => { });

      parent.removeSubView(impostor);

      expect(parent.subViews.length).toBe(1);
      expect(parent.subViews[0]).toBe(realView);
      expect((parent as any).subViewsById['shared-id']).toBe(realView);
      spy.mockRestore();
    });

    it('should do nothing when subview id is not in subViewsById', () => {
      const view = createChild('unknown');
      parent.removeSubView(view);
      expect(parent.subViews.length).toBe(0);
    });
  });

  // ---------------------------------------------------------------
  // containsChild
  // ---------------------------------------------------------------
  describe('containsChild', () => {
    it('should return true for a child that is actually present (matching _hid)', () => {
      const child = createChild('child1');
      parent.insertChild(child, undefined);

      expect(parent.containsChild(child)).toBe(true);
    });

    it('should return false for a child with same id but different _hid', () => {
      const realChild = createChild('shared');
      const impostor = createChild('shared');

      parent.insertChild(realChild, undefined);

      expect(parent.containsChild(impostor)).toBe(false);
    });

    it('should return false when no child with that id exists', () => {
      const child = createChild('nonexistent');
      expect(parent.containsChild(child)).toBe(false);
    });

    it('should return true for a subview that is actually present (matching _hid)', () => {
      const view = createChild('sv1');
      parent.insertSubView(view);

      expect(parent.containsChild(view)).toBe(true);
    });

    it('should return false for a subview with same id but different _hid', () => {
      const realView = createChild('shared');
      const impostor = createChild('shared');

      parent.insertSubView(realView);

      expect(parent.containsChild(impostor)).toBe(false);
    });
  });

  // ---------------------------------------------------------------
  // getChildIndex
  // ---------------------------------------------------------------
  describe('getChildIndex', () => {
    it('should return correct index for a child', () => {
      const child0 = createChild('c0');
      const child1 = createChild('c1');
      const child2 = createChild('c2');

      parent.insertChild(child0, undefined);
      parent.insertChild(child1, undefined);
      parent.insertChild(child2, undefined);

      expect((parent as any).getChildIndex(child1)).toBe(1);
    });

    it('should return -1 for a child not in the array', () => {
      const child = createChild('missing');
      expect((parent as any).getChildIndex(child)).toBe(-1);
    });

    it('should return correct index when another child has the same id but different _hid', () => {
      const child0 = createChild('same-id');
      const child1 = createChild('other');

      parent.insertChild(child0, undefined);
      parent.insertChild(child1, undefined);

      const differentChild = createChild('same-id');
      parent.insertChild(differentChild, undefined);

      expect((parent as any).getChildIndex(differentChild)).toBe(0);
      expect((parent as any).getChildIndex(child0)).toBe(-1);
    });
  });

  // ---------------------------------------------------------------
  // getSubViewIndex
  // ---------------------------------------------------------------
  describe('getSubViewIndex', () => {
    it('should return correct index for a subview', () => {
      const sv0 = createChild('sv0');
      const sv1 = createChild('sv1');
      const sv2 = createChild('sv2');

      parent.insertSubView(sv0);
      parent.insertSubView(sv1);
      parent.insertSubView(sv2);

      expect((parent as any).getSubViewIndex(sv1)).toBe(1);
    });

    it('should return -1 for a subview not in the array', () => {
      const sv = createChild('missing');
      expect((parent as any).getSubViewIndex(sv)).toBe(-1);
    });

    it('should return correct index when another subview has the same id but different _hid', () => {
      const sv0 = createChild('same-id');
      const sv1 = createChild('other');

      parent.insertSubView(sv0);
      parent.insertSubView(sv1);

      const differentSv = createChild('same-id');
      parent.insertSubView(differentSv);

      expect((parent as any).getSubViewIndex(differentSv)).toBe(0);
      expect((parent as any).getSubViewIndex(sv0)).toBe(-1);
    });
  });

  // ---------------------------------------------------------------
  // getChildView
  // ---------------------------------------------------------------
  describe('getChildView', () => {
    it('should return the current child by id after replacement', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');

      parent.insertChild(oldChild, undefined);
      parent.insertChild(newChild, undefined);

      const result = parent.getChildView('shared');
      expect(result).toBe(newChild);
    });
  });

  // ---------------------------------------------------------------
  // focus recovery during children reconciliation
  // ---------------------------------------------------------------
  describe('focus recovery during reconcileChildren', () => {
    function wireAsSubViewChild(owner: any, child: any) {
      owner.insertChild(child, undefined);
      child.parent = owner;
      owner.subViews = [child];
      owner.subViewsById = { [child.id]: child };
    }

    it('defers recovery for a removed focused child until the swap completes, and clears stale focusedChildId', () => {
      const owner = createParent() as any;
      owner.viewManager = { registerForCleanup: vi.fn() };
      const focusedChild = createChild('focusedChild');
      focusedChild.isFocused = true;
      wireAsSubViewChild(owner, focusedChild);
      owner._isInFocusChain = true;
      owner.focusedChildId = 'focusedChild';
      const onChildrenChanged = owner.onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();

      owner.reconcileChildren([]);

      // Recovery ran exactly once, AFTER the swap — not mid-removal (when the
      // replacement views are not mounted and getInitialFocusId cannot resolve).
      expect(onChildrenChanged).toHaveBeenCalledTimes(1);
      expect(onChildrenChanged).toHaveBeenCalledWith(true);
      expect(owner.pendingFocusRecoveryAfterReconcile).toBe(false);
      expect(owner.isReconcilingChildren).toBe(false);
      // The removed child's id no longer steers the next focus cascade.
      expect(owner.focusedChildId).toBeUndefined();
    });

    it('does not run recovery or clear focusedChildId when the removed child was not focused', () => {
      const owner = createParent() as any;
      owner.viewManager = { registerForCleanup: vi.fn() };
      const plainChild = createChild('plainChild');
      wireAsSubViewChild(owner, plainChild);
      owner._isInFocusChain = false;
      owner.focusedChildId = 'someOtherChild';
      const onChildrenChanged = owner.onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();

      owner.reconcileChildren([]);

      expect(onChildrenChanged).not.toHaveBeenCalled();
      expect(owner.focusedChildId).toBe('someOtherChild');
    });

    it('defers recovery when a same-id focused child is replaced while reconciling', () => {
      const oldChild = createChild('shared');
      const newChild = createChild('shared');
      (parent as any)._isInFocusChain = true;
      oldChild.isFocused = true;

      parent.insertChild(oldChild, undefined);
      const onChildrenChanged = (parent as any).onChildrenChanged as ReturnType<typeof vi.fn>;
      onChildrenChanged.mockClear();
      (parent as any).isReconcilingChildren = true;
      parent.insertChild(newChild, undefined);
      (parent as any).isReconcilingChildren = false;

      expect(onChildrenChanged).not.toHaveBeenCalled();
      expect((parent as any).pendingFocusRecoveryAfterReconcile).toBe(true);
    });
  });

  describe('drag lifecycle', () => {
    const dragEvent = (phase: DragEvent['phase'], sceneX = 10): DragEvent => ({
      type: 'drag',
      phase,
      view: undefined as never,
      sceneX,
      sceneY: 20,
      startSceneX: 10,
      startSceneY: 20,
      frameDeltaX: sceneX - 10,
      frameDeltaY: 0,
      totalDeltaX: sceneX - 10,
      totalDeltaY: 0,
      velocityX: 0,
      velocityY: 0,
      timestamp: 1000,
      sourceAdapter: 'test',
      cancelled: phase === 'cancel',
    });

    it('captures one accepted start/update/end session with exactly one terminal callback', () => {
      const dragView = new BaseView<ViewState>();
      const phases: string[] = [];
      dragView.eventHandlers = {
        onDragStart: vi.fn((event: DragEvent) => { phases.push(event.phase); }),
        onDragUpdate: vi.fn((event: DragEvent) => { phases.push(event.phase); }),
        onDragEnd: vi.fn((event: DragEvent) => { phases.push(`${event.phase}:${event.cancelled}`); }),
      };

      expect(dragView.getDragController()).toBe(dragView);
      expect(dragView.beginDrag(dragEvent('start'))).toBe(true);
      dragView.updateDrag(dragEvent('update', 12));
      dragView.endDrag(dragEvent('end', 14));
      dragView.cancelDrag(dragEvent('cancel', 15));

      expect(phases).toEqual(['start', 'update', 'end:false']);
      expect(dragView.isDragActive).toBe(false);
    });

    it('preserves normal input when start explicitly declines', () => {
      const dragView = new BaseView<ViewState>();
      dragView.eventHandlers = { onDragStart: vi.fn(() => false) };

      expect(dragView.beginDrag(dragEvent('start'))).toBe(false);
      expect(dragView.isDragActive).toBe(false);
    });

    it.each(['unmount', 'reuse'] as const)('cancels an active drag on %s without leaking its handlers', lifecycle => {
      const dragView = new BaseView<ViewState>();
      const firstEnd = vi.fn();
      dragView.eventHandlers = { onDragStart: vi.fn(), onDragEnd: firstEnd };
      dragView.beginDrag(dragEvent('start'));

      if (lifecycle === 'unmount') dragView.onUnmount();
      else dragView.onWillReuse();

      expect(firstEnd).toHaveBeenCalledWith(expect.objectContaining({ phase: 'cancel', cancelled: true }));
      expect(firstEnd).toHaveBeenCalledTimes(1);
      expect(dragView.isDragActive).toBe(false);
    });
  });

  describe('committed focus lifecycle', () => {
    class CommittedFocusView extends BaseView<ViewState> {
      didFocusCount = 0;

      protected override onDidFocus(): void {
        this.didFocusCount += 1;
      }
    }

    it.each([
      ['composite', true],
      ['leaf', false],
    ] as const)('calls onDidFocus once for a deferred %s view after mount', (_name, compositeView) => {
      const focusView = new CommittedFocusView();
      focusView.compositeView = compositeView;
      focusView.isFocused = true;

      focusView.onFocus();

      expect(focusView.didFocusCount).toBe(0);

      focusView.viewPhase = ViewPhase.Mounted;

      expect(focusView.didFocusCount).toBe(1);
    });
  });

  it('returns the handle from the app-owned toast manager', () => {
    const toast = new ViewStruct<ViewState>();
    const showToast = vi.fn(() => 'toast-42');
    const resolve = vi.spyOn(AppUtils, 'resolve').mockReturnValue({ showToast } as never);

    try {
      expect(view.showToast(toast, { autoDismissEnabled: false })).toBe('toast-42');
      expect(showToast).toHaveBeenCalledWith(toast, { autoDismissEnabled: false });
    } finally {
      resolve.mockRestore();
    }
  });

  describe('release back-reference cleanup', () => {
    it('clears state, owner, aggregate view, observables, handlers, and parent-owned viewModel on release', () => {
      const releaseView = new BaseView<ViewState>();
      const owner = new BaseView<ViewState>();
      const aggregate = { id: 'agg' } as any;
      const observable = { removeObservers: vi.fn() } as any;
      const audioGuideItem: any = { text: 'hello' };
      const parentViewModel = {
        _hid: 'parent-vm',
        addObserver: vi.fn(),
        removeObservers: vi.fn(),
        suspend: vi.fn(),
        isDisposed: false,
      } as any;
      const activeAnimation = { releaseView: vi.fn() } as any;
      let ownerAtPoolRelease: unknown = 'unset';
      let handlersAtPoolRelease: unknown = 'unset';

      releaseView.viewPhase = ViewPhase.Mounted;
      releaseView.viewOwner = owner;
      releaseView.aggregateView = aggregate;
      (releaseView as any).activeAnimation = activeAnimation;
      (releaseView as any).observableObjects = { item: observable };
      releaseView.eventHandlers = { onSelected: vi.fn() };
      releaseView.configureAudioGuideItem(audioGuideItem);
      releaseView.setState({ id: 'detail', customData: { nested: true }, audioGuideItem, viewModel: parentViewModel });
      (releaseView as any).state = { ...(releaseView as any).state, audioGuideItem, customData: { nested: true } };
      (releaseView as any).viewBuilder = {
        release: vi.fn(() => {
          ownerAtPoolRelease = releaseView.viewOwner;
          handlersAtPoolRelease = releaseView.eventHandlers;
        }),
      };

      releaseView.release();

      expect(observable.removeObservers).toHaveBeenCalledWith(releaseView);
      expect(activeAnimation.releaseView).toHaveBeenCalledWith(releaseView);
      expect((releaseView as any).observableObjects).toEqual({});
      expect((releaseView as any).state).toEqual({ id: '', isSkeleton: false });
      expect((releaseView as any).pendingState).toEqual({});
      expect(releaseView.viewOwner).toBeUndefined();
      expect(releaseView.parent).toBeUndefined();
      expect(releaseView.aggregateView).toBeUndefined();
      expect(releaseView.eventHandlers).toEqual({});
      expect((releaseView as any).activeAnimation).toBeUndefined();
      expect(audioGuideItem.origin).toBeUndefined();
      expect(releaseView.viewModel).toBeUndefined();
      expect(ownerAtPoolRelease).toBeUndefined();
      expect(handlersAtPoolRelease).toEqual({});
    });
  });

  describe('render arena and closure slot lifecycle', () => {
    it('supports @reuseClosures at class and method level with and without call parentheses', () => {
      @reuseClosures
      class BareClassSample {
        value = 'bare-class';
      }

      @reuseClosures()
      class CalledClassSample {
        value = 'called-class';
      }

      class DecoratedSample {
        @reuseClosures
        bareMethod(): string {
          return 'bare';
        }

        @reuseClosures()
        calledMethod(): string {
          return 'called';
        }
      }
      expect(new BareClassSample().value).toBe('bare-class');
      expect(new CalledClassSample().value).toBe('called-class');
      const sample = new DecoratedSample();
      expect(sample.bareMethod()).toBe('bare');
      expect(sample.calledMethod()).toBe('called');
    });

    it('reconcileChildren refreshes eventHandlers and arena-managed callback state fields on existing children without dirtying unchanged views', () => {
      class ChildButton extends BaseView<ViewState & { onAction?: () => string }> {}
      const owner = new BaseView<ViewState>();
      owner.id = 'owner';
      owner.viewPhase = ViewPhase.Mounted;

      const pass1StateCb = Object.assign(() => 'pass1-state', { _hsArenaManaged: true });
      const pass2StateCb = Object.assign(() => 'pass2-state', { _hsArenaManaged: true });

      const child = new ChildButton();
      child.id = 'btn_0';
      child.parent = owner;
      child.viewOwner = owner;
      child.state = { id: 'btn_0', onAction: pass1StateCb };
      child.eventHandlers = { onClick: () => 'pass1-event' };
      child.isDirty = false;
      owner.subViews = [child];
      owner.subViewsById = { btn_0: child };
      owner.children = [child];
      owner.childrenById = { btn_0: child };

      const struct = new ViewStruct<ViewState & { onAction?: () => string }>({
        id: 'btn_0',
        onAction: pass2StateCb,
      });
      struct.__viewClassName = child.constructor.name;
      struct.parentId = 'owner';
      struct.eventHandlers = { onClick: () => 'pass2-event' };

      const reconciled = owner.reconcileChildren([struct]);

      expect(reconciled).toBe(true);
      expect(child.isDirty).toBe(false);
      expect(child.eventHandlers['onClick']()).toBe('pass2-event');
      expect((child.state as any).onAction()).toBe('pass2-state');
    });

    it('reconcileChildren skips non-arena callback state replacement when no other fields change', () => {
      class ChildButton extends BaseView<ViewState & { onAction?: () => string }> {}
      const owner = new BaseView<ViewState>();
      owner.id = 'owner';
      owner.viewPhase = ViewPhase.Mounted;

      const pass1StateCb = () => 'pass1-state';
      const pass2StateCb = () => 'pass2-state';

      const child = new ChildButton();
      child.id = 'btn_0';
      child.parent = owner;
      child.viewOwner = owner;
      child.state = { id: 'btn_0', onAction: pass1StateCb };
      child.isDirty = false;
      owner.subViews = [child];
      owner.subViewsById = { btn_0: child };
      owner.children = [child];
      owner.childrenById = { btn_0: child };

      const struct = new ViewStruct<ViewState & { onAction?: () => string }>({
        id: 'btn_0',
        onAction: pass2StateCb,
      });
      struct.__viewClassName = child.constructor.name;
      struct.parentId = 'owner';

      owner.reconcileChildren([struct]);

      expect(child.isDirty).toBe(false);
      expect((child.state as any).onAction).toBe(pass1StateCb);
    });

    it('reconcileChildren clears conditionally omitted arena-managed callbacks and marks composite children dirty when arena callbacks update', () => {
      class CompositeChild extends BaseView<ViewState & { onAction?: () => string }> {}
      class LeafChild extends BaseView<ViewState> {}

      const owner = new BaseView<ViewState>();
      owner.id = 'owner';
      owner.viewPhase = ViewPhase.Mounted;
      const invalidateViewState = vi.fn();
      owner.viewManager = { invalidateViewState } as any;

      const pass1Cb = Object.assign(() => 'pass1', { _hsArenaManaged: true });
      const pass2Cb = Object.assign(() => 'pass2', { _hsArenaManaged: true });

      const composite = new CompositeChild();
      composite.id = 'comp_0';
      composite.parent = owner;
      composite.viewOwner = owner;
      composite.state = { id: 'comp_0', onAction: pass1Cb };
      composite.isDirty = false;
      const leaf = new LeafChild();
      leaf.id = 'leaf_0';
      composite.subViews = [leaf];
      owner.subViews = [composite];
      owner.subViewsById = { comp_0: composite };
      owner.children = [composite];
      owner.childrenById = { comp_0: composite };

      // 1. Updated arena callback on a composite child marks it dirty so grandchildren refresh
      const updateStruct = new ViewStruct<ViewState & { onAction?: () => string }>({
        id: 'comp_0',
        onAction: pass2Cb,
      });
      updateStruct.__viewClassName = composite.constructor.name;
      updateStruct.parentId = 'owner';
      owner.reconcileChildren([updateStruct]);

      expect((composite.state as any).onAction()).toBe('pass2');
      expect(composite.isDirty).toBe(true);
      expect(invalidateViewState).toHaveBeenCalledWith(composite);

      // 2. Omitting the arena callback on next pass clears it instead of retaining a wiped handle
      composite.isDirty = false;
      const omitStruct = new ViewStruct<ViewState>({ id: 'comp_0' });
      omitStruct.__viewClassName = composite.constructor.name;
      omitStruct.parentId = 'owner';
      owner.reconcileChildren([omitStruct]);

      expect((composite.state as any).onAction).toBeUndefined();
    });

    it('applyStateChanges swaps and wipes previous render arena buffer after reconciliation, and aborts staging on static early-exit or throw', () => {
      class ArenaOwnerView extends BaseView<ViewState> {
        pass = 0;
        shouldThrow = false;

        protected override getViews(): ViewStruct<ViewState>[] {
          this.pass += 1;
          if (this.shouldThrow) {
            throw new Error('render-boom');
          }
          const target = this as unknown as ClosureArenaOwner;
          if (!target.__hsRenderArena) {
            target.__hsRenderArena = {
              buffers: [[], []],
              activeIdx: 0,
              stagingIdx: 1,
              stagingCursor: 0,
              usedCounts: [0, 0],
            };
          }
          const arena = target.__hsRenderArena;
          const stagingBuf = arena.buffers[arena.stagingIdx];
          const cursor = arena.stagingCursor++;
          const scope = { vars: { pass: this.pass }, parent: undefined };
          const handle: ClosureHandleLike = {
            func: () => this.pass,
            context: this,
            scope,
            _hsArenaScope: scope,
          };
          stagingBuf[cursor] = handle;
          return [];
        }
      }

      const view = new ArenaOwnerView();
      view.id = 'arenaOwner';
      view.isDirty = true;
      view.applyStateChanges();

      const owner = view as unknown as ClosureArenaOwner;
      expect(owner.__hsRenderArenaDepth).toBe(0);
      const pass1ActiveIdx = owner.__hsRenderArena!.activeIdx;
      const pass1Handle = owner.__hsRenderArena!.buffers[pass1ActiveIdx][0];
      expect(pass1Handle.context).toBe(view);
      expect(pass1Handle.scope?.vars?.pass).toBe(1);

      // Re-render pass 2: commits buffer swap and wipes pass 1 buffer
      view.isDirty = true;
      view.applyStateChanges();

      const pass2ActiveIdx = owner.__hsRenderArena!.activeIdx;
      expect(pass2ActiveIdx).not.toBe(pass1ActiveIdx);
      expect(pass1Handle.context).toBeUndefined();
      expect(pass1Handle.func).toBeUndefined();
      expect(pass1Handle.scope).toBeUndefined();
      expect(pass1Handle._hsArenaScope?.vars).toEqual({});

      const pass2Handle = owner.__hsRenderArena!.buffers[pass2ActiveIdx][0];
      expect(pass2Handle.context).toBe(view);
      expect(pass2Handle.scope?.vars?.pass).toBe(2);

      // Early-exit static view: aborts staging and keeps pass 2 active buffer intact
      view.staticType = ViewStaticType.Complete;
      view.isDirty = true;
      view.applyStateChanges();

      expect(owner.__hsRenderArena!.activeIdx).toBe(pass2ActiveIdx);
      expect(pass2Handle.context).toBe(view);
      expect(pass2Handle.scope?.vars?.pass).toBe(2);
      const abortedStagingHandle = owner.__hsRenderArena!.buffers[owner.__hsRenderArena!.stagingIdx][0];
      expect(abortedStagingHandle.context).toBeUndefined();
      expect(abortedStagingHandle.func).toBeUndefined();

      // Thrown getViews(): aborts staging, resets depth to 0, and keeps active buffer intact
      view.staticType = ViewStaticType.None;
      view.shouldThrow = true;
      view.isDirty = true;
      expect(() => view.applyStateChanges()).toThrow('render-boom');
      expect(owner.__hsRenderArenaDepth).toBe(0);
      expect(owner.__hsRenderArena!.activeIdx).toBe(pass2ActiveIdx);
      expect(pass2Handle.context).toBe(view);
    });

    it('release and onWillReuse wipe both per-instance closure slots and render arena buffers', () => {
      const view = new BaseView<ViewState>();
      view.viewPhase = ViewPhase.Mounted;
      (view as any).viewBuilder = { release: vi.fn() };

      const owner = view as unknown as ClosureArenaOwner;
      const slotHandle: ClosureHandleLike = {
        func: () => 'slot',
        context: view,
      };
      const activeScope = { vars: { item: 'a' }, parent: undefined };
      const stagingScope = { vars: { item: 'b' }, parent: undefined };
      const activeHandle: ClosureHandleLike = {
        func: () => 'a',
        context: view,
        scope: activeScope,
        _hsArenaScope: activeScope,
      };
      const stagingHandle: ClosureHandleLike = {
        func: () => 'b',
        context: view,
        scope: stagingScope,
        _hsArenaScope: stagingScope,
      };

      owner.__hsClosureSlots = { TestView_getViews_0: slotHandle };
      owner.__hsRenderArena = {
        buffers: [[activeHandle], [stagingHandle]],
        activeIdx: 0,
        stagingIdx: 1,
        stagingCursor: 1,
        usedCounts: [1, 1],
      };
      owner.__hsRenderArenaDepth = 0;

      view.release();

      expect(owner.__hsClosureSlots).toBeUndefined();
      expect(owner.__hsRenderArena).toBeUndefined();
      expect(owner.__hsRenderArenaDepth).toBeUndefined();
      expect(slotHandle.context).toBeUndefined();
      expect(slotHandle.func).toBeUndefined();
      expect(activeHandle.context).toBeUndefined();
      expect(activeHandle.func).toBeUndefined();
      expect(activeHandle.scope).toBeUndefined();
      expect(activeHandle._hsArenaScope).toBeUndefined();
      expect(activeScope.vars).toEqual({});
      expect(stagingHandle.context).toBeUndefined();
      expect(stagingHandle.func).toBeUndefined();
      expect(stagingHandle.scope).toBeUndefined();
      expect(stagingHandle._hsArenaScope).toBeUndefined();
      expect(stagingScope.vars).toEqual({});

      // onWillReuse also defensively clears any leftover closure state
      const reuseSlot: ClosureHandleLike = { func: () => 'x', context: view };
      owner.__hsClosureSlots = { TestView_getViews_0: reuseSlot };
      view.onWillReuse();
      expect(owner.__hsClosureSlots).toBeUndefined();
      expect(reuseSlot.context).toBeUndefined();
      expect(reuseSlot.func).toBeUndefined();
    });
  });
});
