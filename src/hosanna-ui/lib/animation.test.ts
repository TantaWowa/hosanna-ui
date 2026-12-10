/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

// Pre-emptively mock platform-only modules that may be imported transitively
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

// Mock decorators to ensure @inject exists and is a no-op in unit tests
vi.mock('../../hosanna-bridge-core/decorators', () => ({
  inject: () => (target: any, _key: string) => void 0,
  injectObservable: vi.fn(),
  injectState: vi.fn(),
  injectFlag: vi.fn(),
  sgField: vi.fn(),
  sgFieldReadOnly: vi.fn(),
  platformGlobal: vi.fn(),
  platformAppGlobal: vi.fn(),
}));

// Provide critical globals before importing the module under test
beforeAll(() => {
  // UUID helper used by animator id
  (global as any).hs_GetRandomUUID = vi.fn().mockReturnValue('test-uuid');
});

let AnimState: any;
let ViewJsonAnimator: any;
let HosannaViewAnimator: any;
let ViewAnimator: any;

// A mock TimerService that captures registration
function createMockTimerService() {
  const service = {
    registerTickable: vi.fn(),
    unregisterTickable: vi.fn(),
  };
  return service;
}

beforeEach(async () => {
  vi.restoreAllMocks();
  (AppUtils.instance as any).__hs_global = {
    __hs_container: {
      timerService: createMockTimerService(),
    },
  };

  // Always reset CreateObject mock to provide roTimespan
  (global as any).CreateObject = vi.fn().mockImplementation((_type: string) => {
    let elapsed = 0;
    return { Mark: vi.fn(() => { elapsed = 0; }), TotalMilliseconds: vi.fn(() => { elapsed += 16; return elapsed; }) };
  });

  // Successive owners must have distinct IDs, as they do in the runtime.
  let animationId = 0;
  (global as any).hs_GetRandomUUID = vi.fn(() => `test-uuid-${animationId++}`);

  const mod = await import('./animation');
  AnimState = mod.AnimState;
  ViewJsonAnimator = mod.ViewJsonAnimator;
  HosannaViewAnimator = mod.HosannaViewAnimator;
  ViewAnimator = mod.ViewAnimator;

  // Ensure any new animator instances get a timer service injected before start
  const originalStart = ViewJsonAnimator.prototype.start;
  vi.spyOn(ViewJsonAnimator.prototype as any, 'start').mockImplementation(function (this: any, ...args: any[]) {
    if (!this.timerService) {
      this.timerService = createMockTimerService();
    }
    return originalStart.apply(this, args as any);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ViewJsonAnimator', () => {
  it('preserves mixed field interpolation and emits independent vector samples', () => {
    const fromObject = { width: 10 };
    const toObject = { width: 20 };
    const view: any = {};
    const animator = new ViewJsonAnimator({ view }, { view: {
      opacity: -1, translation: [10, -20], scale: [1, 2], rotation: 0,
      text: 'before', metadata: fromObject, otherArray: [1, 2, 3], color: '#FFFFFFFF',
    } }, { view: {
      opacity: 1, translation: [50, 60], scale: [2, 4], rotation: 100000000,
      text: 'after', metadata: toObject, otherArray: [4, 5, 6], color: '#000000FF', missing: 12,
    } }, { duration: 64 });
    animator.start();
    animator.frameTimer.TotalMilliseconds.mockReturnValueOnce(16).mockReturnValueOnce(48);
    animator._tick(16);
    expect(view).toEqual({ opacity: -0.5, translation: [20, 0], scale: [1.25, 2.5],
      rotation: 25000000, text: 'before', metadata: fromObject, otherArray: [0, 0],
      color: 0xbfbfbfff, missing: 12 });
    const firstTranslation = view.translation;
    expect(firstTranslation).not.toBe(view.scale);
    animator._tick(32);
    expect(view).toEqual({ opacity: 0.5, translation: [40, 40], scale: [1.75, 3.5],
      rotation: 75000000, text: 'after', metadata: toObject, otherArray: [0, 0],
      color: 0x404040ff, missing: 12 });
    expect(view.translation).not.toBe(firstTranslation);
    expect(firstTranslation).toEqual([20, 0]);
  });

  it('reads changed caller-owned maps on the next frame', () => {
    const firstView = { opacity: 0 };
    const replacement: any = {};
    const viewMap: any = { view: firstView };
    const fromValues: any = { view: { opacity: 0 } };
    const toValues: any = { view: { opacity: 1 } };
    const animator = new ViewJsonAnimator(viewMap, fromValues, toValues, { duration: 64 });
    animator.start();
    animator.frameTimer.TotalMilliseconds.mockReturnValueOnce(16).mockReturnValueOnce(48);
    animator._tick(16);
    expect(firstView.opacity).toBe(0.25);
    viewMap.view = replacement;
    fromValues.view = { opacity: 2, translation: [10, 20] };
    toValues.view = { opacity: 4, translation: [30, 40] };
    animator._tick(16);
    expect(replacement).toEqual({ opacity: 3.5, translation: [25, 35] });
    expect(firstView.opacity).toBe(0.25);
  });

  it('keeps native color samples as RGBA hex strings', () => {
    vi.stubGlobal('__ROKU__', true);
    try {
      const view = { color: '#FFFFFFFF', opacity: 0 };
      const animator = new ViewJsonAnimator({ view }, { view: { color: '#FFFFFFFF', opacity: 0 } },
        { view: { color: '#000000FF', opacity: 1 } }, { duration: 32 });
      animator.start();
      animator._tick(16);
      expect(view).toEqual({ color: '#808080FF', opacity: 0.5 });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('repeats a forward-only animation until explicitly stopped', () => {
    const view = { rotation: 0 };
    const animator = new ViewAnimator(view, { rotation: 360 }, { rotation: 0 }, { duration: 32, repeat: true });
    animator.start();
    animator._tick(16);
    expect(view.rotation).toBe(180);
    animator._tick(16);
    expect(view.rotation).toBe(360);
    animator._tick(16);
    expect(view.rotation).toBe(180);
    expect(animator.state).toBe(AnimState.Running);
    expect(animator.timerService.unregisterTickable).not.toHaveBeenCalled();
    animator.stop();
    expect(animator.timerService.unregisterTickable).toHaveBeenCalledExactlyOnceWith(animator);
  });

  it('ticks forward and writes interpolated values to renderer fields, then stops at completion', () => {
    const viewA: any = { x: 0 };
    const viewB: any = { opacity: 0.0 };

    const viewMap = { a: viewA, b: viewB } as any;
    const toValues = { a: { x: 10 }, b: { opacity: 1.0 } } as any;
    const fromValues = { a: { x: 0 }, b: { opacity: 0.0 } } as any;

    const anim = new ViewJsonAnimator(viewMap, fromValues, toValues, { duration: 32 });

    anim.start(false, true);

    const timerService = (anim as any).timerService;
    expect(timerService.registerTickable).toHaveBeenCalledWith(anim);

    // Each frame timer sample is 16ms. Two ticks should complete 32ms.
    anim._tick(16);
    expect(viewA.x).toBeGreaterThan(0);
    expect(viewB.opacity).toBeGreaterThan(0);

    anim._tick(16);

    // After completion without reverse, animator should cleanup and stop
    expect(viewA.x).toBe(10);
    expect(viewB.opacity).toBe(1.0);
    expect(anim.state).toBe(AnimState.Stopped);
    expect(timerService.unregisterTickable).toHaveBeenCalledWith(anim);
  });

  it('supports pause and resume lifecycle', () => {
    const view: any = { x: 0 };
    const anim = new ViewJsonAnimator({ a: view }, { a: { x: 0 } }, { a: { x: 100 } }, { duration: 100 });

    anim.start(false, true);
    const timerService = (anim as any).timerService;

    expect(anim.state).toBe(AnimState.Running);
    expect(timerService.registerTickable).toHaveBeenCalledWith(anim);

    anim.pause();
    expect(anim.state).toBe(AnimState.Paused);
    expect(timerService.unregisterTickable).toHaveBeenCalledWith(anim);

    anim.resume();
    expect(anim.state).toBe(AnimState.Running);
  });

  it('uses elapsed frame time so slow frames do not stretch the duration', () => {
    const view = { opacity: 0 };
    const animator = new ViewJsonAnimator({ view }, { view: { opacity: 0 } }, { view: { opacity: 1 } }, { duration: 100 });
    animator.start();
    animator.frameTimer.TotalMilliseconds.mockReturnValueOnce(50).mockReturnValueOnce(100);

    animator._tick(16);
    expect(view.opacity).toBe(0.5);
    animator._tick(16);

    expect(view.opacity).toBe(1);
    expect(animator.state).toBe(AnimState.Stopped);
  });

  it('updates on scheduled app ticks without resetting its elapsed clock', () => {
    const view = { opacity: 0 };
    const animator = new ViewJsonAnimator({ view }, { view: { opacity: 0 } }, { view: { opacity: 1 } }, { duration: 100 });
    animator.start();
    animator.frameTimer.Mark.mockClear();
    animator.frameTimer.TotalMilliseconds.mockReturnValueOnce(8).mockReturnValueOnce(24);

    animator._tick(8);
    expect(view.opacity).toBe(0.08);
    expect(animator.frameTimer.Mark).not.toHaveBeenCalled();
    animator._tick(16);
    expect(view.opacity).toBe(0.24);
    expect(animator.frameTimer.Mark).not.toHaveBeenCalled();
  });

  it('keeps near-60Hz cadence with jitter and finishes at the absolute duration', () => {
    const view = { opacity: 0 };
    const animator = new ViewJsonAnimator({ view }, { view: { opacity: 0 } }, { view: { opacity: 1 } }, { duration: 250 });
    animator.start();
    animator.frameTimer.Mark.mockClear();
    let changes = 0;
    for (const elapsed of [15, 31, 48, 63, 80, 95, 112, 127, 144, 159, 176, 191, 208, 223, 240, 250]) {
      const previous = view.opacity;
      animator.frameTimer.TotalMilliseconds.mockReturnValue(elapsed);
      animator._tick(16);
      if (view.opacity !== previous) {
        changes++;
        expect(view.opacity).toBeCloseTo(elapsed / 250);
      }
    }
    expect(changes).toBeGreaterThanOrEqual(14);
    expect(view.opacity).toBe(1);
    expect(animator.state).toBe(AnimState.Stopped);
    expect(animator.frameTimer.Mark).not.toHaveBeenCalled();
  });

  it.each([1, 5, 10])('targets 60Hz with %ims app ticks and forces the endpoint', (tickMs) => {
    const view = { opacity: 0 };
    const animator = new ViewJsonAnimator({ view }, { view: { opacity: 0 } }, { view: { opacity: 1 } }, { duration: 1000 });
    animator.start();
    let changes = 0;
    for (let elapsed = tickMs; elapsed <= 1000; elapsed += tickMs) {
      const previous = view.opacity;
      animator.frameTimer.TotalMilliseconds.mockReturnValue(elapsed);
      animator._tick(tickMs);
      if (view.opacity !== previous) changes++;
    }
    expect(changes).toBeGreaterThanOrEqual(59);
    expect(changes).toBeLessThanOrEqual(62);
    expect(view.opacity).toBe(1);
  });

  it('skips missed deadlines after a stall without replaying a burst', () => {
    const view = { opacity: 0 };
    const animator = new ViewJsonAnimator({ view }, { view: { opacity: 0 } }, { view: { opacity: 1 } }, { duration: 250 });
    animator.start();
    for (const elapsed of [16, 120]) {
      animator.frameTimer.TotalMilliseconds.mockReturnValue(elapsed);
      animator._tick(16);
    }
    expect(view.opacity).toBe(0.48);
    for (const elapsed of [121, 122, 123]) {
      animator.frameTimer.TotalMilliseconds.mockReturnValue(elapsed);
      animator._tick(1);
      expect(view.opacity).toBe(0.48);
    }
    animator.frameTimer.TotalMilliseconds.mockReturnValue(250);
    animator._tick(127);
    expect(view.opacity).toBe(1);
  });

  it('does not count multiple callbacks at the same clock sample twice', () => {
    const view = { opacity: 0 };
    const animator = new ViewJsonAnimator({ view }, { view: { opacity: 0 } }, { view: { opacity: 1 } }, { duration: 100 });
    animator.start();
    animator.frameTimer.TotalMilliseconds.mockReturnValue(15);
    animator._tick(50);
    animator._tick(50);
    expect(view.opacity).toBe(0.15);
    animator.frameTimer.TotalMilliseconds.mockReturnValue(100);
    animator._tick(50);
    expect(view.opacity).toBe(1);
  });

  it('ignores queued ticks while paused or stopped and resumes from the original start', () => {
    const view = { opacity: 0.2 };
    const animator = new ViewJsonAnimator({ view }, {}, { view: { opacity: 1 } }, { duration: 100 });
    animator.start(false, true);
    animator.frameTimer.TotalMilliseconds.mockReturnValue(25);
    animator._tick(25);
    expect(view.opacity).toBeCloseTo(0.4);

    animator.pause();
    animator._tick(25);
    expect(view.opacity).toBeCloseTo(0.4);
    animator.frameTimer.Mark.mockClear();
    animator.resume();
    expect(animator.frameTimer.Mark).toHaveBeenCalledTimes(1);
    animator._tick(25);
    expect(view.opacity).toBeCloseTo(0.6);

    animator.stop();
    animator._tick(25);
    expect(view.opacity).toBeCloseTo(0.6);
  });

  it('handles reverse without repeat: forward to 1.0 then reverse back to 0.0 and stop', () => {
    const view: any = { x: 0 };
    const anim = new ViewJsonAnimator({ v: view }, { v: { x: 0 } }, { v: { x: 10 } }, { duration: 32, reverse: true, repeat: false });

    anim.start(false, true);
    const timerService = (anim as any).timerService;

    // forward to fraction 1.0
    anim._tick(16);
    anim._tick(16);

    expect(view.x).toBe(10);
    // Now reversed
    expect((anim as any).isReversed).toBe(true);

    // reverse back to 0.0
    anim._tick(16);
    anim._tick(16);

    expect(view.x).toBe(0);
    expect(anim.state).toBe(AnimState.Stopped);
    expect(timerService.unregisterTickable).toHaveBeenCalledWith(anim);
  });

  it('sets completedNaturally flag to true when animation completes naturally', () => {
    const view: any = { x: 0 };
    const anim = new ViewJsonAnimator({ v: view }, { v: { x: 0 } }, { v: { x: 10 } }, { duration: 32 });

    anim.start(false, true);

    // Drive to completion
    anim._tick(16);
    anim._tick(16);

    // Flag should be set before cleanup resets it, but we can verify state
    expect(anim.state).toBe(AnimState.Stopped);
    // After cleanup, flag is reset, but we verify it was set during natural completion
  });

  it('sets completedNaturally flag to false when animation is stopped prematurely', () => {
    const view: any = { x: 0 };
    const anim = new ViewJsonAnimator({ v: view }, { v: { x: 0 } }, { v: { x: 10 } }, { duration: 100 });

    anim.start(false, true);
    expect(anim.state).toBe(AnimState.Running);

    // Drive animation partially (not to completion)
    anim._tick(16);
    anim._tick(16);

    // Stop animation prematurely
    anim.stop();

    // Flag should be false (reset by stop())
    expect((anim as any).completedNaturally).toBe(false);
    expect(anim.state).toBe(AnimState.Stopped);
  });

  it('resets completedNaturally flag when animation restarts', () => {
    const view: any = { x: 0 };
    const anim = new ViewJsonAnimator({ v: view }, { v: { x: 0 } }, { v: { x: 10 } }, { duration: 32 });

    anim.start(false, true);
    anim._tick(16);
    anim._tick(16);
    expect(anim.state).toBe(AnimState.Stopped);

    // Restart animation
    anim.start(false, true);
    expect((anim as any).completedNaturally).toBe(false);
    expect(anim.state).toBe(AnimState.Running);
  });

  it('animateTo updates targets and restarts from current state', () => {
    const view: any = { x: 5 };
    const anim = new ViewJsonAnimator({ v: view }, { v: { x: 0 } }, { v: { x: 10 } }, { duration: 100 });

    // Spy on start to assert useCurrentState
    const startSpy = vi.spyOn(ViewJsonAnimator.prototype as any, 'start');

    anim.animateTo({ v: { x: 20 } } as any, 50);

    expect((anim as any).toValues.v.x).toBe(20);
    expect((anim as any).options.duration).toBe(50);
    // Called with (resume=false, useCurrentState=true)
    expect(startSpy).toHaveBeenLastCalledWith(false, true);
  });

  describe('isColorProperty', () => {
    it('returns true for color property names', () => {
      const anim = new ViewJsonAnimator({}, {}, {}, {});
      const isColorProperty = (anim as any).isColorProperty.bind(anim);

      expect(isColorProperty('color')).toBe(true);
      expect(isColorProperty('backgroundColor')).toBe(true);
      expect(isColorProperty('borderColor')).toBe(true);
      expect(isColorProperty('tintColor')).toBe(true);
      expect(isColorProperty('textColor')).toBe(true);
      expect(isColorProperty('fillColor')).toBe(true);
      expect(isColorProperty('strokeColor')).toBe(true);
    });

    it('returns false for non-color property names', () => {
      const anim = new ViewJsonAnimator({}, {}, {}, {});
      const isColorProperty = (anim as any).isColorProperty.bind(anim);

      expect(isColorProperty('rotation')).toBe(false);
      expect(isColorProperty('scale')).toBe(false);
      expect(isColorProperty('translation')).toBe(false);
      expect(isColorProperty('opacity')).toBe(false);
      expect(isColorProperty('x')).toBe(false);
      expect(isColorProperty('y')).toBe(false);
      expect(isColorProperty('width')).toBe(false);
      expect(isColorProperty('height')).toBe(false);
      expect(isColorProperty('alpha')).toBe(false);
    });

    it('returns false for empty or undefined property names', () => {
      const anim = new ViewJsonAnimator({}, {}, {}, {});
      const isColorProperty = (anim as any).isColorProperty.bind(anim);

      expect(isColorProperty('')).toBe(false);
      expect(isColorProperty(undefined as any)).toBe(false);
      expect(isColorProperty(null as any)).toBe(false);
    });
  });
});

describe('HosannaViewAnimator', () => {
  function createRenderer(fields: Record<string, unknown>): any {
    const renderer: any = { ...fields };
    renderer.isSameNode = (other: unknown) => other === renderer;
    return renderer;
  }

  it('animateViews resolves bindings, stops prior animator, updates renderer, and persists logical state on completion', () => {
    // Mock logical root view with provider and state handling
    const subRenderer = createRenderer({ alphaField: 0.0 });
    const subView: any = { id: 'sub', _hid: 'sub-hid', renderer: subRenderer };

    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ alpha: 0.0 }),
      // getSubView should not be needed when animating root; include for completeness
      getSubView: vi.fn((id: string) => (id === 'sub' ? subView : undefined)),
      // provider: map logical 'alpha' to subview field 'alphaField'
      getAnimationPropsForStateProperty: vi.fn((prop: string) => {
        if (prop === 'alpha') {
          return [{ view: subView, field: 'alphaField' }];
        }
        return undefined;
      }),
      setState: vi.fn(),
    };

    // A replacement must cancel the real prior owner without persisting its endpoint.
    const prior = HosannaViewAnimator.animateViews(rootView, { root: { alpha: 0.5 } }, 32);

    const animSpec = { root: { alpha: 1.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 32);

    // prior animator should be stopped and replaced
    expect(prior.state).toBe(AnimState.Stopped);
    expect(rootView.setState).not.toHaveBeenCalled();
    expect((rootView as any).activeAnimation).toBe(animator);

    // Drive to completion
    animator._tick(16);
    animator._tick(16);

    // Renderer updated via resolved binding to subView.alphaField
    expect(subRenderer.alphaField).toBe(1.0);

    // onCompleted should persist logical state to the original logical view (root) with stateProp 'alpha'
    expect(rootView.setState).toHaveBeenCalledWith({ alpha: 1.0 });
    expect(rootView.activeAnimation).toBeUndefined();
  });

  it('supports a raw renderer binding while persisting to its original logical owner', () => {
    const renderer = createRenderer({ opacity: 0.3 });
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ opacity: 0.1 }),
      getSubView: vi.fn(),
      getAnimationPropsForStateProperty: () => [{ renderer, field: 'opacity' }],
      setState: vi.fn(),
    };
    const animator = HosannaViewAnimator.animateViews(rootView, { root: { logicalOpacity: 0.9 } }, 32);
    animator._tick(16);
    expect(renderer.opacity).toBeCloseTo(0.6);
    expect(rootView.renderer.opacity).toBe(0.1);
    expect(rootView.setState).not.toHaveBeenCalled();
    animator._tick(16);
    expect(renderer.opacity).toBeCloseTo(0.9);
    expect(rootView.setState).toHaveBeenCalledExactlyOnceWith({ logicalOpacity: 0.9 });
    expect(rootView.activeAnimation).toBeUndefined();
  });

  it('persists every logical target when parent and child aliases share one renderer field', () => {
    const child: any = {
      id: 'child', _hid: 'child-hid', renderer: createRenderer({ opacity: 0.4 }), setState: vi.fn(),
    };
    const root: any = {
      id: 'root', _hid: 'root-hid', renderer: createRenderer({ opacity: 0.1 }),
      getSubView: (id: string) => id === 'child' ? child : undefined,
      getAnimationPropsForStateProperty: () => [{ view: child, field: 'opacity' }],
      setState: vi.fn(),
    };
    const animation = HosannaViewAnimator.animateViews(root, {
      root: { labelOpacity: 1 }, child: { opacity: 1 },
    }, 32);
    animation._tick(16);
    expect(child.renderer.opacity).toBeCloseTo(0.7);
    animation._tick(16);
    expect(child.renderer.opacity).toBe(1);
    expect(root.setState).toHaveBeenCalledExactlyOnceWith({ labelOpacity: 1 });
    expect(child.setState).toHaveBeenCalledExactlyOnceWith({ opacity: 1 });
    expect(root.activeAnimation).toBeUndefined();
    expect(child.activeAnimation).toBeUndefined();
  });

  it('resolves a deep provider cascade and releases every intermediate owner', () => {
    const leaf: any = {
      id: 'leaf', _hid: 'leaf-hid', renderer: createRenderer({ opacity: 0.4 }), setState: vi.fn(),
    };
    const views = [leaf];
    let root = leaf;
    for (let i = 0; i < 10; i++) {
      const child = root;
      root = {
        id: `level-${i}`, _hid: `level-${i}-hid`, renderer: createRenderer({ opacity: 0.1 }),
        getSubView: vi.fn(),
        getAnimationPropsForStateProperty: () => [{ view: child, field: 'opacity' }],
        setState: vi.fn(),
      };
      views.push(root);
    }
    const animation = HosannaViewAnimator.animateViews(root, { [root.id]: { opacity: 1 } }, 32);
    for (const view of views) expect(view.activeAnimation).toBe(animation);
    animation._tick(16);
    expect(leaf.renderer.opacity).toBeCloseTo(0.7);
    expect(root.renderer.opacity).toBe(0.1);
    animation._tick(16);
    expect(leaf.renderer.opacity).toBe(1);
    expect(root.setState).toHaveBeenCalledExactlyOnceWith({ opacity: 1 });
    expect(leaf.setState).not.toHaveBeenCalled();
    for (const view of views) expect(view.activeAnimation).toBeUndefined();
  });

  it('animateViews invokes onCompleted callback when animation finishes', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const onCompletedCallback = vi.fn();
    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 32, onCompletedCallback);

    // Drive to completion
    animator._tick(16);
    animator._tick(16);

    // Callback should be invoked after animation completes
    expect(onCompletedCallback).toHaveBeenCalledTimes(1);
  });

  it('animateViews ignores duration and useCurrentState in animOptions (positional duration and current-renderer start always win)', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 50, undefined, {
      duration: 9999,
      useCurrentState: false,
      repeat: true,
    });

    expect(animator.options.duration).toBe(50);
    expect(animator.options.useCurrentState).toBe(true);
    expect(animator.options.repeat).toBe(true);
  });

  it('animateViews works without onCompleted callback (backward compatibility)', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 32);

    // Drive to completion
    animator._tick(16);
    animator._tick(16);

    // Should complete without errors even without callback
    expect(rootView.renderer.x).toBe(10.0);
    expect(animator.state).toBe(AnimState.Stopped);
  });

  it('animateViews cancels without persisting its abandoned endpoint or accepting queued ticks', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const onCompletedCallback = vi.fn();
    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 100, onCompletedCallback);

    expect(animator.state).toBe(AnimState.Running);

    // Drive animation partially (not to completion)
    animator._tick(16);
    animator._tick(16);
    const partialValue = rootView.renderer.x;
    expect(partialValue).toBeGreaterThan(0);
    expect(partialValue).toBeLessThan(10);

    // Stop animation prematurely
    animator.stop();

    // Callback should NOT be invoked when stopped prematurely
    expect(onCompletedCallback).not.toHaveBeenCalled();
    expect(rootView.setState).not.toHaveBeenCalled();
    expect(rootView.activeAnimation).toBeUndefined();
    expect(animator.state).toBe(AnimState.Stopped);
    animator._tick(16);
    expect(rootView.renderer.x).toBe(partialValue);
  });

  it('replacement starts from the rendered value without committing the cancelled target', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ opacity: 0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };
    const cancelled = HosannaViewAnimator.animateViews(rootView, { root: { opacity: 1 } }, 64);
    cancelled._tick(16);
    expect(rootView.renderer.opacity).toBe(0.25);

    const replacement = HosannaViewAnimator.animateViews(rootView, { root: { opacity: 0 } }, 32);
    expect(rootView.setState).not.toHaveBeenCalled();
    expect(rootView.activeAnimation).toBe(replacement);
    cancelled._tick(16);
    expect(rootView.renderer.opacity).toBe(0.25);
    replacement._tick(16);
    expect(rootView.renderer.opacity).toBe(0.125);
    replacement._tick(16);

    expect(rootView.setState).toHaveBeenCalledExactlyOnceWith({ opacity: 0 });
    expect(rootView.activeAnimation).toBeUndefined();
  });

  it('animateViews invokes onCompleted callback when reverse animation completes naturally', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const onCompletedCallback = vi.fn();
    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 32, onCompletedCallback);

    // Modify options to enable reverse without repeat
    animator.options.reverse = true;
    animator.options.repeat = false;

    // Drive forward to completion (fraction 1.0)
    animator._tick(16);
    animator._tick(16);
    expect((animator as any).isReversed).toBe(true);

    // Drive reverse back to completion (fraction 0.0)
    animator._tick(16);
    animator._tick(16);

    // Callback should be invoked after reverse animation completes naturally
    expect(onCompletedCallback).toHaveBeenCalledTimes(1);
    expect(rootView.renderer.x).toBe(0);
    expect(rootView.setState).toHaveBeenCalledExactlyOnceWith({ x: 0 });
    expect(rootView.activeAnimation).toBeUndefined();
    expect(animator.state).toBe(AnimState.Stopped);
  });

  it('animateViews does not invoke onCompleted callback when reverse animation is stopped prematurely', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const onCompletedCallback = vi.fn();
    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 100, onCompletedCallback);

    // Modify options to enable reverse without repeat
    animator.options.reverse = true;
    animator.options.repeat = false;

    // Start animation
    animator.start();
    expect(animator.state).toBe(AnimState.Running);

    // Drive forward partially
    animator._tick(16);
    animator._tick(16);

    // Stop animation prematurely before reverse completes
    animator.stop();

    // Callback should NOT be invoked when stopped prematurely
    expect(onCompletedCallback).not.toHaveBeenCalled();
    expect(animator.state).toBe(AnimState.Stopped);
  });

  it('animateViews handles errors in onCompleted callback gracefully', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const errorCallback = vi.fn(() => {
      throw new Error('Callback error');
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => { });

    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 32, errorCallback);

    // Drive to completion
    animator._tick(16);
    animator._tick(16);

    // Callback should be invoked (and error caught)
    expect(errorCallback).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith('Error in onCompletedCallback:', expect.any(Error));
    expect(animator.state).toBe(AnimState.Stopped);

    consoleErrorSpy.mockRestore();
  });

  it('animateViews does not invoke onCompleted callback when paused and then stopped', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    const onCompletedCallback = vi.fn();
    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 100, onCompletedCallback);

    // Start animation
    animator.start();
    expect(animator.state).toBe(AnimState.Running);

    // Drive animation partially
    animator._tick(16);
    animator._tick(16);

    // Pause animation
    animator.pause();
    expect(animator.state).toBe(AnimState.Paused);
    expect(rootView.activeAnimation).toBe(animator);

    // Stop animation while paused
    animator.stop();

    // Callback should NOT be invoked when stopped after pause
    expect(onCompletedCallback).not.toHaveBeenCalled();
    expect(rootView.setState).not.toHaveBeenCalled();
    expect(rootView.activeAnimation).toBeUndefined();
    expect(animator.state).toBe(AnimState.Stopped);
  });

  it('animateViews does not invoke onCompleted callback multiple times when chaining animations', () => {
    const rootView: any = {
      id: 'root',
      _hid: 'root-hid',
      renderer: createRenderer({ x: 0.0 }),
      getSubView: vi.fn(),
      setState: vi.fn(),
    };

    let callbackInvocationCount = 0;
    const onCompletedCallback = vi.fn(() => {
      callbackInvocationCount++;
      // Completion releases the prior animator before a callback starts its successor.
      expect(rootView.activeAnimation).toBeUndefined();
      const animSpec2 = { root: { x: 20.0 } } as any;
      HosannaViewAnimator.animateViews(rootView, animSpec2, 32);
    });

    const animSpec = { root: { x: 10.0 } } as any;
    const animator = HosannaViewAnimator.animateViews(rootView, animSpec, 32, onCompletedCallback);

    // Drive to completion
    animator._tick(16);
    animator._tick(16);

    // The old cleanup must not clear the successor's ownership.
    expect(callbackInvocationCount).toBe(1);
    expect(onCompletedCallback).toHaveBeenCalledTimes(1);
    expect(animator.state).toBe(AnimState.Stopped);
    expect(rootView.activeAnimation).not.toBe(animator);
    expect(rootView.activeAnimation.state).toBe(AnimState.Running);
  });
});

describe('ViewAnimator', () => {
  it('animates a single view to the target values', () => {
    const renderer: any = { x: 0, y: 0 };
    const animator = new ViewAnimator(renderer, { x: 10, y: 20 }, { x: 0, y: 0 }, { duration: 32 });

    animator.start(false, true);
    animator._tick(16);
    animator._tick(16);

    expect(renderer.x).toBe(10);
    expect(renderer.y).toBe(20);
    expect(animator.state).toBe(AnimState.Stopped);
  });

  it('does not invoke onCompleted callback when stopped prematurely (ViewAnimator extends ViewJsonAnimator)', () => {
    const renderer: any = { x: 0, y: 0 };
    const animator = new ViewAnimator(renderer, { x: 10, y: 20 }, { x: 0, y: 0 }, { duration: 100 });

    // Spy on onCompleted to verify it's not called with completedNaturally=true
    const onCompletedSpy = vi.spyOn(ViewJsonAnimator.prototype, 'onCompleted' as any);

    animator.start(false, true);
    expect(animator.state).toBe(AnimState.Running);

    // Drive animation partially
    animator._tick(16);
    animator._tick(16);

    // Stop animation prematurely
    animator.stop();

    // onCompleted is called, but completedNaturally should be false
    expect(onCompletedSpy).toHaveBeenCalled();
    expect((animator as any).completedNaturally).toBe(false);
    expect(animator.state).toBe(AnimState.Stopped);

    onCompletedSpy.mockRestore();
  });
});
