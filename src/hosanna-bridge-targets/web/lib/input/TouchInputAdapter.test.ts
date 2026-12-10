import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import type { HsAnyInputEvent, HsDragEvent, HsInputEvent, HsPointerEvent, IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { ScrollController } from './scroll-utils';

const findElementAtCoordinatesMock = vi.hoisted(() => vi.fn());
const findCollectionViewForPointerMock = vi.hoisted(() => vi.fn());
const findScrollControllerMock = vi.hoisted(() => vi.fn());

vi.mock('@hs-src/hosanna-ui/lib/debugger/remote-debug-api', () => ({
  findElementAtCoordinates: findElementAtCoordinatesMock,
}));

vi.mock('./scroll-utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./scroll-utils')>();
  return {
    ...actual,
    findCollectionViewForPointer: findCollectionViewForPointerMock,
    findScrollController: findScrollControllerMock,
  };
});

import { TouchInputAdapter } from './TouchInputAdapter';

function createManagerMock() {
  const snapshots: HsAnyInputEvent[] = [];
  const dispatchInputEvent = vi.fn((event: HsAnyInputEvent) => {
    snapshots.push({ ...event } as HsAnyInputEvent);
  });
  const manager: IInputAdapterManager = {
    dispatchInputEvent,
    registerAdapter: vi.fn(),
    unregisterAdapter: vi.fn(),
    getAdapter: vi.fn(),
    setAdapterEnabled: vi.fn(),
    _tick: vi.fn(),
  };
  return { manager, dispatchInputEvent, snapshots };
}

function createScrollControllerMock(overrides: Partial<ScrollController> = {}): ScrollController {
  return {
    isActive: false,
    beginScroll: vi.fn(() => true),
    updateScroll: vi.fn(() => true),
    endScroll: vi.fn(),
    cancelScroll: vi.fn(),
    beginPointerDrag: vi.fn(),
    updatePointerDrag: vi.fn(),
    endPointerDrag: vi.fn(),
    cancelPointerDrag: vi.fn(),
    tick: vi.fn(),
    ...overrides,
  };
}

function createCollectionViewMock() {
  return {
    focusItemAtPoint: vi.fn(() => true),
    beginPointerInteractionAtPoint: vi.fn(() => true),
    endPointerInteraction: vi.fn(),
    suppressPointerFocusIndicator: vi.fn(),
  };
}

describe('TouchInputAdapter', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    findElementAtCoordinatesMock.mockReset();
    findCollectionViewForPointerMock.mockReset();
    findScrollControllerMock.mockReset();
  });

  it('synchronizes TalkBack focus without activating the control', () => {
    const control = { _hid: 'continue', canReceiveFocus: true };
    findElementAtCoordinatesMock.mockReturnValue(control);
    findCollectionViewForPointerMock.mockReturnValue(undefined);
    const setFocus = vi.fn();
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({ focusedView: undefined, setFocus } as never);
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    expect(adapter.handleNativeAccessibilityAction('focus', 320, 180)).toBe(true);
    expect(setFocus).toHaveBeenCalledWith(control, false, 'pointerTap');
    expect(snapshots).toHaveLength(0);
  });

  it('focuses a recycled collection cell for TalkBack without dispatching OK', () => {
    const collectionView = createCollectionViewMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'cell' });
    findCollectionViewForPointerMock.mockReturnValue(collectionView);
    const setFocus = vi.fn();
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({ focusedView: undefined, setFocus } as never);
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    expect(adapter.handleNativeAccessibilityAction('focus', 420, 260)).toBe(true);

    expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith(
      { x: 420, y: 260 },
      { mode: 'press', commit: true },
    );
    expect(setFocus).toHaveBeenCalledWith(collectionView, false, 'pointerTap');
    expect(snapshots).toHaveLength(0);
  });

  it('activates a TalkBack-focused recycled collection cell through the normal OK path', () => {
    vi.useFakeTimers();
    try {
      const collectionView = createCollectionViewMock();
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'cell' });
      findCollectionViewForPointerMock.mockReturnValue(collectionView);
      const setFocus = vi.fn();
      vi.spyOn(AppUtils, 'resolve').mockReturnValue({ focusedView: undefined, setFocus } as never);
      const { manager, snapshots } = createManagerMock();
      const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
      adapter.attach(manager);

      expect(adapter.handleNativeAccessibilityAction('click', 420, 260)).toBe(true);
      vi.runOnlyPendingTimers();

      expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith(
        { x: 420, y: 260 },
        { mode: 'press', commit: true },
      );
      expect(setFocus).toHaveBeenCalledWith(collectionView, false, 'pointerTap');
      expect(snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key))
        .toEqual([
          expect.objectContaining({ key: Key.Ok, isKeyPress: true }),
          expect.objectContaining({ key: Key.Ok, isKeyRelease: true }),
        ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('converts native touch drag lifecycle into pointer hsinput and scroll controller calls', () => {
    const collectionView = createCollectionViewMock();
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(collectionView);
    findScrollControllerMock.mockReturnValue(scrollController);
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({
      getRootView: () => ({ _hid: 'root' }) as never,
      sourceAdapterName: 'webTouch',
    });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 4, pointerType: 'touch', timestamp: 1000 });
    adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 35, sceneY: 25, pointerId: 4, pointerType: 'touch', timestamp: 1016 });
    adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 40, sceneY: 30, pointerId: 4, pointerType: 'touch', timestamp: 1032 });

    expect(dispatchInputEvent).toHaveBeenCalledTimes(3);
    expect(scrollController.beginScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 10,
      y: 20,
      phase: 'start',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      timestamp: 1000,
    }));
    expect(scrollController.updateScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 35,
      y: 25,
      phase: 'update',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      deltaX: 25,
      deltaY: 5,
      totalDeltaX: 25,
      totalDeltaY: 5,
      timestamp: 1016,
    }));
    expect(scrollController.endScroll).toHaveBeenCalledWith(expect.objectContaining({
      x: 40,
      y: 30,
      phase: 'end',
      source: 'pointer',
      scrollType: 'pixel-perfect',
      direction: 'horizontal',
      timestamp: 1032,
    }));
    expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith({ x: 10, y: 20 }, { mode: 'press', commit: false });
    expect(collectionView.beginPointerInteractionAtPoint).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(collectionView.endPointerInteraction).toHaveBeenCalledTimes(1);
    expect(collectionView.suppressPointerFocusIndicator).toHaveBeenCalledTimes(2);
    expect(snapshots.map(event => event.type)).toEqual([
      HsInputEventType.PointerDown,
      HsInputEventType.PointerDrag,
      HsInputEventType.PointerUp,
    ]);
    expect(snapshots.map(event => event.sourceAdapter)).toEqual(['webTouch', 'webTouch', 'webTouch']);
    expect((snapshots[0] as HsPointerEvent).pointerId).toBe(4);
    expect((snapshots[1] as HsDragEvent).frameDeltaX).toBe(25);
  });

  it('lets an accepted drag control claim immediately and receive sub-threshold updates without scrolling', () => {
    const phases: string[] = [];
    let active = false;
    const dragController = {
      get isDragActive() { return active; },
      beginDrag: vi.fn((event) => { active = true; phases.push(event.phase); return true; }),
      updateDrag: vi.fn((event) => phases.push(`${event.phase}:${event.totalDeltaX}`)),
      endDrag: vi.fn((event) => { active = false; phases.push(`${event.phase}:${event.cancelled}`); }),
      cancelDrag: vi.fn(),
    };
    const hitView = { _hid: 'scrubber', getDragController: () => dragController };
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue(hitView);
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 4, pointerType: 'touch', timestamp: 1000 });
    adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 12, sceneY: 20, pointerId: 4, pointerType: 'touch', timestamp: 1016 });
    adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 13, sceneY: 20, pointerId: 4, pointerType: 'touch', timestamp: 1032 });

    expect(phases).toEqual(['start', 'update:2', 'end:false']);
    expect(scrollController.beginScroll).not.toHaveBeenCalled();
    expect(scrollController.updateScroll).not.toHaveBeenCalled();
    expect(findCollectionViewForPointerMock).not.toHaveBeenCalled();
    expect(snapshots.map(event => event.type)).toEqual([
      HsInputEventType.PointerDown,
      HsInputEventType.PointerDrag,
      HsInputEventType.PointerUp,
    ]);
  });

  it('cancels an accepted drag exactly once when detached', () => {
    const cancelDrag = vi.fn();
    const dragController = {
      get isDragActive() { return true; },
      beginDrag: vi.fn(() => true),
      updateDrag: vi.fn(),
      endDrag: vi.fn(),
      cancelDrag,
    };
    findElementAtCoordinatesMock.mockReturnValue({ getDragController: () => dragController });
    const { manager } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 4, pointerType: 'touch' });
    adapter.detach();
    adapter.detach();

    expect(cancelDrag).toHaveBeenCalledTimes(1);
    expect(cancelDrag).toHaveBeenCalledWith(expect.objectContaining({ phase: 'cancel', cancelled: true }));
  });

  it('retains the active pointer identity on pointer-up when the end event omits it', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 4, pointerType: 'touch' });
    // The end event omits pointerId/pointerType (some native sources do). The dispatched PointerUp
    // must fall back to the active pointer's identity instead of losing it during cleanup.
    adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 12, sceneY: 22 });

    const pointerUp = snapshots.find(event => event.type === HsInputEventType.PointerUp) as HsPointerEvent;
    expect(pointerUp).toBeDefined();
    expect(pointerUp.pointerId).toBe(4);
    expect(pointerUp.pointerType).toBe('touch');
  });

  it('dispatches tap activation through the input manager with the tap end coordinates', () => {
    vi.useFakeTimers();
    try {
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'button' });
      findCollectionViewForPointerMock.mockReturnValue(undefined);
      const { manager, snapshots } = createManagerMock();
      const adapter = new TouchInputAdapter({
        getRootView: () => ({ _hid: 'root' }) as never,
        sourceAdapterName: 'touch',
      });
      adapter.attach(manager);

      adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 4, pointerType: 'touch', timestamp: 1000 });
      adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 14, sceneY: 23, pointerId: 4, pointerType: 'touch', timestamp: 1100 });
      vi.runOnlyPendingTimers();

      const keyEvents = snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key);
      expect(keyEvents).toHaveLength(2);
      expect(keyEvents[0]).toMatchObject({
        key: Key.Ok,
        rawKey: 'OK',
        keyState: KeyState.Press,
        phase: 'start',
        isKeyPress: true,
        sourceAdapter: 'touch',
        sceneX: 14,
        sceneY: 23,
      });
      expect(keyEvents[1]).toMatchObject({
        key: Key.Ok,
        rawKey: 'OK',
        keyState: KeyState.Release,
        phase: 'finish',
        isKeyRelease: true,
        sourceAdapter: 'touch',
        sceneX: 14,
        sceneY: 23,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('dispatches Back and cancels the forwarded pointer stream for a left-edge swipe', () => {
    vi.useFakeTimers();
    try {
      const scrollController = createScrollControllerMock();
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'content' });
      findCollectionViewForPointerMock.mockReturnValue(undefined);
      findScrollControllerMock.mockReturnValue(scrollController);
      const { manager, snapshots } = createManagerMock();
      const adapter = new TouchInputAdapter({
        getRootView: () => ({
          _hid: 'root',
          getBounds: () => ({ x: 0, y: 0, width: 393, height: 852 }),
        }) as never,
        sourceAdapterName: 'touch',
      });
      adapter.attach(manager);

      adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 12, sceneY: 420, pointerId: 7, pointerType: 'touch', timestamp: 1000 });
      adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 45, sceneY: 424, pointerId: 7, pointerType: 'touch', timestamp: 1016 });
      adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 130, sceneY: 428, pointerId: 7, pointerType: 'touch', timestamp: 1032 });
      adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 160, sceneY: 430, pointerId: 7, pointerType: 'touch', timestamp: 1048 });
      vi.runOnlyPendingTimers();

      expect(scrollController.cancelScroll).toHaveBeenCalledTimes(1);
      expect(snapshots.map(event => event.type)).toEqual([
        HsInputEventType.PointerDown,
        HsInputEventType.PointerDrag,
        HsInputEventType.PointerUp,
        HsInputEventType.Key,
        HsInputEventType.Key,
      ]);
      expect(snapshots[2]).toMatchObject({
        type: HsInputEventType.PointerUp,
        phase: 'cancel',
        isInputCancelled: true,
      });
      expect(snapshots.slice(3)).toEqual([
        expect.objectContaining({
          key: Key.Back,
          rawKey: 'Back',
          keyState: KeyState.Press,
          phase: 'start',
          isKeyPress: true,
          sourceAdapter: 'touch',
        }),
        expect.objectContaining({
          key: Key.Back,
          rawKey: 'Back',
          keyState: KeyState.Release,
          phase: 'finish',
          isKeyRelease: true,
          sourceAdapter: 'touch',
        }),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not dispatch Back for a horizontal swipe that starts away from the left edge', () => {
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'content' });
    findCollectionViewForPointerMock.mockReturnValue(undefined);
    findScrollControllerMock.mockReturnValue(createScrollControllerMock());
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({
      getRootView: () => ({
        _hid: 'root',
        getBounds: () => ({ x: 0, y: 0, width: 393, height: 852 }),
      }) as never,
    });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 90, sceneY: 420, pointerId: 7, pointerType: 'touch', timestamp: 1000 });
    adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 220, sceneY: 428, pointerId: 7, pointerType: 'touch', timestamp: 1016 });
    adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 250, sceneY: 430, pointerId: 7, pointerType: 'touch', timestamp: 1032 });

    expect(snapshots.filter((event): event is HsInputEvent => (
      event.type === HsInputEventType.Key && event.key === Key.Back
    ))).toHaveLength(0);
    expect(snapshots.at(-1)).toMatchObject({
      type: HsInputEventType.PointerUp,
      phase: 'finish',
      isInputCancelled: false,
    });
  });

  it('uses the DOM paint-order hit for floating controls above full-screen content', () => {
    vi.useFakeTimers();
    try {
      const rootElement = document.createElement('div');
      const navItemElement = document.createElement('div');
      const navIconElement = document.createElement('span');
      rootElement.appendChild(navItemElement);
      navItemElement.appendChild(navIconElement);

      const root = { _hid: 'root', _renderer: { div: rootElement }, subViews: [] } as never;
      const navItem = {
        _hid: 'bottom-nav-shorts',
        canReceiveFocus: true,
        parent: root,
        _renderer: { div: navItemElement },
        subViews: [],
      } as never;
      const navIcon = {
        _hid: 'bottom-nav-shorts-icon',
        canReceiveFocus: false,
        parent: navItem,
        _renderer: { div: navIconElement },
      } as never;
      (root as { subViews: unknown[] }).subViews = [navItem];
      (navItem as { subViews: unknown[] }).subViews = [navIcon];

      const coordinateHit = { _hid: 'content-behind-nav' };
      findElementAtCoordinatesMock.mockReturnValue(coordinateHit);
      findCollectionViewForPointerMock.mockReturnValue(undefined);
      findScrollControllerMock.mockReturnValue(undefined);
      const setFocus = vi.fn();
      vi.spyOn(AppUtils, 'resolve').mockReturnValue({ focusedView: undefined, setFocus } as never);
      const { manager, snapshots } = createManagerMock();
      const adapter = new TouchInputAdapter({ getRootView: () => root });
      adapter.attach(manager);

      adapter.handleNativeTouchEvent({
        phase: 'start',
        sceneX: 120,
        sceneY: 800,
        pointerId: 4,
        pointerType: 'mouse',
        timestamp: 1000,
        nativeEvent: { target: navIconElement },
      });
      adapter.handleNativeTouchEvent({
        phase: 'end',
        sceneX: 120,
        sceneY: 800,
        pointerId: 4,
        pointerType: 'mouse',
        timestamp: 1080,
        // Pointer capture can retarget the end event to the scene. The adapter
        // must retain the original paint-order hit from pointer-down.
        nativeEvent: { target: rootElement },
      });
      vi.runOnlyPendingTimers();

      expect(findCollectionViewForPointerMock).toHaveBeenCalledTimes(2);
      expect(findCollectionViewForPointerMock.mock.calls.map(call => call[3]))
        .toEqual([navIcon, navIcon]);
      expect(setFocus).toHaveBeenCalledWith(navItem, false, 'pointerTap');
      expect(snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key))
        .toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('hit-tests a tap only against the active modal input root', () => {
    vi.useFakeTimers();
    try {
      const dialogRoot = { _hid: 'dialog-root' } as never;
      const getInputRootView = vi.fn(() => dialogRoot);
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'dialog-button' });
      findCollectionViewForPointerMock.mockReturnValue(undefined);
      findScrollControllerMock.mockReturnValue(undefined);
      const { manager } = createManagerMock();
      const adapter = new TouchInputAdapter({ getRootView: getInputRootView });
      adapter.attach(manager);

      adapter.handleNativeTouchEvent({
        phase: 'start',
        sceneX: 24,
        sceneY: 32,
        pointerId: 1,
        pointerType: 'touch',
        timestamp: 1000,
      });
      adapter.handleNativeTouchEvent({
        phase: 'end',
        sceneX: 24,
        sceneY: 32,
        pointerId: 1,
        pointerType: 'touch',
        timestamp: 1080,
      });
      vi.runOnlyPendingTimers();

      // The swipe recognizer also reads the active root to scale its edge and
      // distance thresholds for each event in the gesture.
      expect(getInputRootView).toHaveBeenCalledTimes(4);
      expect(findElementAtCoordinatesMock).toHaveBeenCalledWith(24, 32, dialogRoot);
      expect(findElementAtCoordinatesMock).toHaveBeenCalledWith(24, 32, dialogRoot, true);
      expect(findElementAtCoordinatesMock.mock.calls.map((call) => call[2]))
        .toEqual([dialogRoot, dialogRoot]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps small browser touch jitter as a tap so taps select after focusing', () => {
    vi.useFakeTimers();
    try {
      const collectionView = createCollectionViewMock();
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'cell' });
      findCollectionViewForPointerMock.mockReturnValue(collectionView);
      findScrollControllerMock.mockReturnValue(undefined);
      const { manager, snapshots } = createManagerMock();
      const adapter = new TouchInputAdapter({
        getRootView: () => ({ _hid: 'root' }) as never,
        sourceAdapterName: 'touch',
      });
      adapter.attach(manager);

      adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 100, sceneY: 200, pointerId: 9, pointerType: 'touch', timestamp: 1000 });
      adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 112, sceneY: 209, pointerId: 9, pointerType: 'touch', timestamp: 1040 });
      adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 113, sceneY: 209, pointerId: 9, pointerType: 'touch', timestamp: 1120 });
      vi.runOnlyPendingTimers();

      expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith({ x: 100, y: 200 }, { mode: 'press', commit: false });
      expect(collectionView.focusItemAtPoint).toHaveBeenCalledWith({ x: 113, y: 209 }, { mode: 'press', commit: true });
      expect(collectionView.beginPointerInteractionAtPoint).toHaveBeenCalledWith({ x: 100, y: 200 });
      expect(collectionView.endPointerInteraction).toHaveBeenCalledTimes(1);
      expect(collectionView.suppressPointerFocusIndicator).toHaveBeenCalledTimes(3);
      expect(snapshots.filter((event): event is HsDragEvent => event.type === HsInputEventType.PointerDrag)).toHaveLength(0);
      const keyEvents = snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key);
      expect(keyEvents.map(event => event.keyState)).toEqual([KeyState.Press, KeyState.Release]);
      expect(keyEvents.map(event => event.sceneX)).toEqual([113, 113]);
      expect(keyEvents.map(event => event.sceneY)).toEqual([209, 209]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not dispatch OK when a CollectionView rejects a passive supplementary tap', () => {
    vi.useFakeTimers();
    try {
      const collectionView = createCollectionViewMock();
      collectionView.focusItemAtPoint.mockReturnValue(false);
      findElementAtCoordinatesMock.mockReturnValue({ _hid: 'passive-header' });
      findCollectionViewForPointerMock.mockReturnValue(collectionView);
      findScrollControllerMock.mockReturnValue(undefined);
      const { manager, snapshots } = createManagerMock();
      const adapter = new TouchInputAdapter({
        getRootView: () => ({ _hid: 'root' }) as never,
        sourceAdapterName: 'touch',
      });
      adapter.attach(manager);

      adapter.handleNativeTouchEvent({
        phase: 'start',
        sceneX: 100,
        sceneY: 200,
        pointerId: 10,
        pointerType: 'touch',
        timestamp: 1000,
      });
      adapter.handleNativeTouchEvent({
        phase: 'end',
        sceneX: 100,
        sceneY: 200,
        pointerId: 10,
        pointerType: 'touch',
        timestamp: 1080,
      });
      vi.runOnlyPendingTimers();

      expect(collectionView.focusItemAtPoint).toHaveBeenLastCalledWith(
        { x: 100, y: 200 },
        { mode: 'press', commit: true },
      );
      expect(snapshots.filter((event): event is HsInputEvent => event.type === HsInputEventType.Key))
        .toHaveLength(0);
      expect(collectionView.suppressPointerFocusIndicator).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the active drag and emits a cancelled pointer-up event from native cancel', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 2, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 10, sceneY: 50, pointerId: 2, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'cancel', sceneX: 10, sceneY: 50, pointerId: 2, pointerType: 'touch' });

    expect(scrollController.cancelScroll).toHaveBeenCalledTimes(1);
    expect(snapshots[2]).toMatchObject({
      type: HsInputEventType.PointerUp,
      phase: 'cancel',
      sceneX: 10,
      sceneY: 50,
      isInputCancelled: true,
    });
  });

  it('balances the pointer stream when capability disable cancels active input', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { manager, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 7, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 12, sceneY: 55, pointerId: 7, pointerType: 'touch' });
    adapter.cancelActiveInput();

    expect(snapshots[snapshots.length - 1]).toMatchObject({
      type: HsInputEventType.PointerUp,
      phase: 'cancel',
      sceneX: 12,
      sceneY: 55,
      pointerId: 7,
      pointerType: 'touch',
      isInputCancelled: true,
    });
    expect(scrollController.cancelScroll).toHaveBeenCalledOnce();
  });

  it('ignores native cancel when no pointer is active', () => {
    const { manager, dispatchInputEvent } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'cancel', sceneX: 10, sceneY: 50, pointerId: 2, pointerType: 'touch' });

    expect(dispatchInputEvent).not.toHaveBeenCalled();
  });

  it('ignores move and end events for a different active pointer id', () => {
    const scrollController = createScrollControllerMock();
    findElementAtCoordinatesMock.mockReturnValue({ _hid: 'hit' });
    findCollectionViewForPointerMock.mockReturnValue(createCollectionViewMock());
    findScrollControllerMock.mockReturnValue(scrollController);
    const { manager, dispatchInputEvent } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => ({ _hid: 'root' }) as never });
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 10, sceneY: 20, pointerId: 2, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'move', sceneX: 10, sceneY: 50, pointerId: 99, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 10, sceneY: 50, pointerId: 99, pointerType: 'touch' });

    expect(dispatchInputEvent).toHaveBeenCalledTimes(1);
    expect(scrollController.beginScroll).not.toHaveBeenCalled();
    expect(scrollController.endScroll).not.toHaveBeenCalled();
  });
});
