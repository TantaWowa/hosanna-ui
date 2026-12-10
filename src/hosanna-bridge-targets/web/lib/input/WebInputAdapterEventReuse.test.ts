import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsAnyInputEvent, HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { WebKeyboardInputAdapter } from './WebKeyboardInputAdapter';
import { WebMouseInputAdapter } from './WebMouseInputAdapter';
import { TouchInputAdapter } from './TouchInputAdapter';

type KeyboardAdapterUnderTest = {
  manager: ReturnType<typeof createManagerMock>['manager'];
  dispatchWebKeyboardInput(event: KeyboardEvent, pressed: boolean): void;
};

type MouseAdapterUnderTest = {
  manager: ReturnType<typeof createManagerMock>['manager'];
  dispatchClickEvent(x: number, y: number, targetView: undefined): void;
  dispatchPointerEvent(type: HsInputEventType.PointerDown | HsInputEventType.PointerUp, phase: 'start' | 'finish', x: number, y: number, nativeEvent: MouseEvent): void;
  dispatchPointerDragEvent(
    active: { startX: number; startY: number },
    x: number,
    y: number,
    frameDeltaX: number,
    frameDeltaY: number,
    nativeEvent: MouseEvent,
  ): void;
};

type TouchAdapterUnderTest = {
  attach(manager: ReturnType<typeof createManagerMock>['manager']): void;
  handleNativeTouchEvent(event: {
    phase: 'start' | 'end' | 'cancel';
    sceneX: number;
    sceneY: number;
    pointerId?: number;
    pointerType?: string;
  }): void;
};

function createManagerMock() {
  const snapshots: HsAnyInputEvent[] = [];
  const dispatchInputEvent = vi.fn((event: HsAnyInputEvent) => {
    snapshots.push({ ...event } as HsAnyInputEvent);
  });
  return {
    manager: {
      dispatchInputEvent,
      registerAdapter: vi.fn(),
      unregisterAdapter: vi.fn(),
      getAdapter: vi.fn(),
      setAdapterEnabled: vi.fn(),
      _tick: vi.fn(),
    },
    dispatchInputEvent,
    snapshots,
  };
}

describe('web input adapter event reuse', () => {
  const attachedKeyboardAdapters: WebKeyboardInputAdapter[] = [];

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  afterEach(() => {
    for (const adapter of attachedKeyboardAdapters.splice(0)) adapter.detach();
    document.body.textContent = '';
  });

  it('reuses one HsInputEvent for browser keyboard input', () => {
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new WebKeyboardInputAdapter() as unknown as KeyboardAdapterUnderTest;
    adapter.manager = manager;

    adapter.dispatchWebKeyboardInput({ key: 'ArrowRight' } as KeyboardEvent, true);
    expect(dispatchInputEvent).toHaveBeenCalledTimes(1);
    adapter.dispatchWebKeyboardInput({ key: 'ArrowRight' } as KeyboardEvent, false);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(3);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
    expect(dispatchInputEvent.mock.calls[1][0]).toBe(dispatchInputEvent.mock.calls[2][0]);
    expect(snapshots.map(event => (event as HsInputEvent).key)).toEqual([Key.Right, Key.Right, Key.Right]);
    expect(snapshots.map(event => (event as HsInputEvent).keyState)).toEqual([KeyState.None, KeyState.Press, KeyState.Release]);
    expect(snapshots.map(event => (event as HsInputEvent).phase)).toEqual(['start', undefined, 'finish']);
    expect(snapshots.map(event => (event as HsInputEvent).rawKey)).toEqual(['ArrowRight', 'ArrowRight', 'ArrowRight']);
  });

  it('does not dispatch unmapped browser keyboard input as Key.None', () => {
    const { manager, dispatchInputEvent } = createManagerMock();
    const adapter = new WebKeyboardInputAdapter() as unknown as KeyboardAdapterUnderTest;
    adapter.manager = manager;

    adapter.dispatchWebKeyboardInput({ key: 'a' } as KeyboardEvent, true);

    expect(dispatchInputEvent).not.toHaveBeenCalled();
  });

  it('ignores repeated browser keydown events', () => {
    const { manager, dispatchInputEvent } = createManagerMock();
    let keydownHandler: ((event: KeyboardEvent) => void) | undefined;
    vi.spyOn(document, 'addEventListener').mockImplementation((type: string, handler: EventListenerOrEventListenerObject) => {
      if (type === 'keydown') {
        keydownHandler = handler as (event: KeyboardEvent) => void;
      }
    });
    vi.spyOn(document, 'removeEventListener').mockImplementation(() => undefined);
    const adapter = new WebKeyboardInputAdapter();
    adapter.attach(manager);
    attachedKeyboardAdapters.push(adapter);

    keydownHandler?.({ key: 'ArrowRight', repeat: false, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keydownHandler?.({ key: 'ArrowRight', repeat: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);
    keydownHandler?.({ key: 'ArrowRight', repeat: true, preventDefault: vi.fn() } as unknown as KeyboardEvent);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(1);
    expect((dispatchInputEvent.mock.calls[0][0] as HsInputEvent).phase).toBe('start');
  });

  it('accepts Space and media Play/Pause keys as semantic Play input', () => {
    const { manager, snapshots } = createManagerMock();
    let keydownHandler: ((event: KeyboardEvent) => void) | undefined;
    let keyupHandler: ((event: KeyboardEvent) => void) | undefined;
    vi.spyOn(document, 'addEventListener').mockImplementation((type: string, handler: EventListenerOrEventListenerObject) => {
      if (type === 'keydown') keydownHandler = handler as (event: KeyboardEvent) => void;
      if (type === 'keyup') keyupHandler = handler as (event: KeyboardEvent) => void;
    });
    vi.spyOn(document, 'removeEventListener').mockImplementation(() => undefined);
    const adapter = new WebKeyboardInputAdapter();
    adapter.attach(manager);
    attachedKeyboardAdapters.push(adapter);

    const input = document.createElement('input');
    const button = document.createElement('button');
    const browserKeys = [
      { key: ' ', code: 'Space' },
      { key: 'MediaPlay', code: 'MediaPlay' },
      { key: 'MediaPause', code: 'MediaPause' },
      { key: 'MediaPlayPause', code: 'MediaPlayPause' },
      { key: 'Unidentified', code: 'Space' },
      { key: 'Unidentified', code: 'MediaPlayPause' },
      { key: 'Unidentified', code: 'MediaPlayPause', keydownTarget: input, keyupTarget: button },
    ];
    for (const { key, code, keydownTarget, keyupTarget } of browserKeys) {
      const preventDefault = vi.fn();
      keydownHandler?.({ key, code, target: keydownTarget, preventDefault } as unknown as KeyboardEvent);
      keyupHandler?.({ key, code, target: keyupTarget, preventDefault } as unknown as KeyboardEvent);
      expect(preventDefault).toHaveBeenCalledTimes(2);
    }

    const excludedSpace = { key: ' ', code: 'Space', target: input, preventDefault: vi.fn() };
    keydownHandler?.(excludedSpace as unknown as KeyboardEvent);
    keyupHandler?.(excludedSpace as unknown as KeyboardEvent);
    expect(excludedSpace.preventDefault).not.toHaveBeenCalled();

    expect(snapshots).toHaveLength(browserKeys.length * 3);
    expect(snapshots.every(event => (event as HsInputEvent).key === Key.Play)).toBe(true);
    expect(snapshots.map(event => (event as HsInputEvent).keyState)).toEqual(
      Array.from({ length: browserKeys.length }, () => [KeyState.None, KeyState.Press, KeyState.Release]).flat()
    );
  });

  it('captures physical media keys before editable targets can stop propagation without capturing Space', () => {
    const { manager, snapshots } = createManagerMock();
    const adapter = new WebKeyboardInputAdapter();
    adapter.attach(manager);
    attachedKeyboardAdapters.push(adapter);

    const input = document.createElement('input');
    const button = document.createElement('button');
    const select = document.createElement('select');
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { configurable: true, value: true });
    document.body.append(input, button, select, editable);
    input.addEventListener('keydown', event => event.stopPropagation());
    button.addEventListener('keyup', event => event.stopPropagation());

    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Unidentified', code: 'MediaPlayPause', bubbles: true, cancelable: true,
    }));
    button.dispatchEvent(new KeyboardEvent('keyup', {
      key: 'Unidentified', code: 'MediaPlayPause', bubbles: true, cancelable: true, ctrlKey: true,
    }));

    for (const target of [select, editable]) {
      target.dispatchEvent(new KeyboardEvent('keydown', {
        key: ' ', code: 'Space', bubbles: true, cancelable: true,
      }));
      target.dispatchEvent(new KeyboardEvent('keyup', {
        key: ' ', code: 'Space', bubbles: true, cancelable: true,
      }));
    }

    expect(snapshots.map(event => (event as HsInputEvent).keyState)).toEqual([
      KeyState.None, KeyState.Press, KeyState.Release,
    ]);
    expect(snapshots.every(event => (event as HsInputEvent).key === Key.Play)).toBe(true);
  });

  it('captures remote navigation before editable targets only while system capture is active', () => {
    const { manager, snapshots } = createManagerMock();
    let systemCaptureActive = true;
    (manager as typeof manager & { isSystemKeyCaptureActive: () => boolean }).isSystemKeyCaptureActive =
      () => systemCaptureActive;
    const adapter = new WebKeyboardInputAdapter();
    adapter.attach(manager);
    attachedKeyboardAdapters.push(adapter);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.addEventListener('keydown', event => event.stopPropagation());
    input.addEventListener('keyup', event => event.stopPropagation());

    for (const [key, code] of [
      ['ArrowRight', 'ArrowRight'],
      ['Enter', 'Enter'],
      ['Escape', 'Escape'],
      [' ', 'Space'],
    ]) {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }));
      input.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true }));
    }

    expect(snapshots.map(event => (event as HsInputEvent).key)).toEqual(
      [Key.Right, Key.Ok, Key.Back, Key.Play].flatMap(key => [key, key, key]),
    );
    expect(snapshots.map(event => (event as HsInputEvent).keyState)).toEqual(
      Array.from({ length: 4 }, () => [KeyState.None, KeyState.Press, KeyState.Release]).flat(),
    );

    systemCaptureActive = false;
    const eventCount = snapshots.length;
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: ' ', code: 'Space', bubbles: true, cancelable: true,
    }));
    input.dispatchEvent(new KeyboardEvent('keyup', {
      key: ' ', code: 'Space', bubbles: true, cancelable: true,
    }));
    expect(snapshots).toHaveLength(eventCount);
  });

  it('cancels a captured media hold on blur before its keyup and clears pending timers', () => {
    vi.useFakeTimers();
    const { manager, snapshots } = createManagerMock();
    const adapter = new WebKeyboardInputAdapter();
    adapter.attach(manager);
    attachedKeyboardAdapters.push(adapter);

    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'MediaPlayPause', code: 'MediaPlayPause', bubbles: true, cancelable: true,
    }));
    vi.advanceTimersByTime(500);
    window.dispatchEvent(new Event('blur'));
    document.body.dispatchEvent(new KeyboardEvent('keyup', {
      key: 'MediaPlayPause', code: 'MediaPlayPause', bubbles: true, cancelable: true,
    }));
    vi.advanceTimersByTime(5_000);

    expect(snapshots.map(event => (event as HsInputEvent).keyState)).toEqual([
      KeyState.None, KeyState.LongPress, KeyState.LongPressEnd,
    ]);
    expect(snapshots[snapshots.length - 1]).toMatchObject({
      phase: 'cancel',
      isInputCancelled: true,
      longPress: { isCancelled: true, cancelReason: 'blur' },
    });
  });

  it('cancels a captured media hold when the document becomes hidden', () => {
    const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    const { manager, snapshots } = createManagerMock();
    const adapter = new WebKeyboardInputAdapter();
    adapter.attach(manager);
    attachedKeyboardAdapters.push(adapter);

    try {
      document.body.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'MediaPlay', code: 'MediaPlay', bubbles: true, cancelable: true,
      }));
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
      document.body.dispatchEvent(new KeyboardEvent('keyup', {
        key: 'MediaPlay', code: 'MediaPlay', bubbles: true, cancelable: true,
      }));

      expect(snapshots).toHaveLength(2);
      expect(snapshots[snapshots.length - 1]).toMatchObject({
        key: Key.Play,
        keyState: KeyState.LongPressEnd,
        phase: 'cancel',
        isInputCancelled: true,
      });
    } finally {
      if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden);
      else Reflect.deleteProperty(document, 'hidden');
    }
  });

  it('emits long press states for held browser keyboard input', () => {
    vi.useFakeTimers();
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new WebKeyboardInputAdapter() as unknown as KeyboardAdapterUnderTest;
    adapter.manager = manager;

    adapter.dispatchWebKeyboardInput({ key: 'ArrowDown' } as KeyboardEvent, true);
    vi.advanceTimersByTime(500);
    vi.advanceTimersByTime(100);
    adapter.dispatchWebKeyboardInput({ key: 'ArrowDown' } as KeyboardEvent, false);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(4);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
    expect(dispatchInputEvent.mock.calls[1][0]).toBe(dispatchInputEvent.mock.calls[2][0]);
    expect(dispatchInputEvent.mock.calls[2][0]).toBe(dispatchInputEvent.mock.calls[3][0]);
    expect(snapshots.map(event => (event as HsInputEvent).keyState)).toEqual([
      KeyState.None,
      KeyState.LongPress,
      KeyState.LongPressUpdate,
      KeyState.LongPressEnd,
    ]);
    expect(snapshots.map(event => (event as HsInputEvent).phase)).toEqual(['start', 'repeat', 'repeat', 'finish']);
    expect(snapshots.map(event => (event as HsInputEvent).key)).toEqual([Key.Down, Key.Down, Key.Down, Key.Down]);
    expect((snapshots[3] as HsInputEvent).longPress).toMatchObject({
      completed: true,
      isCancelled: false,
    });
  });

  it('reuses one click event for mouse clicks', () => {
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new WebMouseInputAdapter({ getRootView: () => undefined }) as unknown as MouseAdapterUnderTest;
    adapter.manager = manager;

    adapter.dispatchClickEvent(10, 20, undefined);
    adapter.dispatchClickEvent(30, 40, undefined);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(2);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
    expect(snapshots.map(event => [event.sceneX, event.sceneY])).toEqual([[10, 20], [30, 40]]);
    expect(snapshots.map(event => event.phase)).toEqual(['finish', 'finish']);
  });

  it('reuses one pointer event for mouse down and up lifecycle input', () => {
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new WebMouseInputAdapter({ getRootView: () => undefined }) as unknown as MouseAdapterUnderTest;
    adapter.manager = manager;

    adapter.dispatchPointerEvent(HsInputEventType.PointerDown, 'start', 10, 20, { type: 'mousedown' } as MouseEvent);
    adapter.dispatchPointerEvent(HsInputEventType.PointerUp, 'finish', 30, 40, { type: 'mouseup' } as MouseEvent);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(2);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
    expect(snapshots.map(event => event.type)).toEqual([HsInputEventType.PointerDown, HsInputEventType.PointerUp]);
    expect(snapshots.map(event => event.phase)).toEqual(['start', 'finish']);
    expect(snapshots.map(event => [event.sceneX, event.sceneY])).toEqual([[10, 20], [30, 40]]);
  });

  it('reuses one pointer-drag event for mouse drag updates', () => {
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new WebMouseInputAdapter({ getRootView: () => undefined }) as unknown as MouseAdapterUnderTest;
    adapter.manager = manager;
    const active = { startX: 10, startY: 20 };

    adapter.dispatchPointerDragEvent(active, 20, 25, 10, 5, { type: 'mousemove' } as MouseEvent);
    adapter.dispatchPointerDragEvent(active, 30, 35, 10, 10, { type: 'mousemove' } as MouseEvent);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(2);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
    expect(snapshots).toEqual([
      expect.objectContaining({ type: HsInputEventType.PointerDrag, totalDeltaX: 10, totalDeltaY: 5 }),
      expect.objectContaining({ type: HsInputEventType.PointerDrag, totalDeltaX: 20, totalDeltaY: 15 }),
    ]);
  });

  it('reuses one pointer-up event for touch input', () => {
    const { manager, dispatchInputEvent, snapshots } = createManagerMock();
    const adapter = new TouchInputAdapter({ getRootView: () => undefined }) as unknown as TouchAdapterUnderTest;
    adapter.attach(manager);

    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 50, sceneY: 60, pointerId: 1, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'cancel', sceneX: 70, sceneY: 80, pointerId: 1, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'start', sceneX: 50, sceneY: 60, pointerId: 1, pointerType: 'touch' });
    adapter.handleNativeTouchEvent({ phase: 'end', sceneX: 50, sceneY: 60, pointerId: 1, pointerType: 'touch' });

    expect(dispatchInputEvent).toHaveBeenCalledTimes(4);
    expect(dispatchInputEvent.mock.calls[1][0]).toBe(dispatchInputEvent.mock.calls[3][0]);
    expect([snapshots[1], snapshots[3]].map(event => [event.sceneX, event.sceneY])).toEqual([[70, 80], [50, 60]]);
    expect([snapshots[1], snapshots[3]].map(event => event.phase)).toEqual(['cancel', 'finish']);
    expect([snapshots[1], snapshots[3]].map(event => event.isInputCancelled)).toEqual([true, false]);
  });
});
