import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { prepareUITestEnv } from '../test-utils';
import { InputAdapterManager } from './InputAdapterManager';
import { HsClickEvent, HsInputEvent, HsInputEventType, KeyState } from './input-api';

describe('InputAdapterManager', () => {
  const focusManager = {
    handleInputEvent: vi.fn(),
  };

  beforeEach(() => {
    focusManager.handleInputEvent.mockClear();
    prepareUITestEnv({
      __hs_container: {
        focusManager,
      },
    });
  });

  it('routes key events through the focus manager', () => {
    const manager = new InputAdapterManager();
    const event: HsInputEvent = {
      type: HsInputEventType.Key,
      key: Key.Ok,
      rawKey: 'OK',
      keyState: KeyState.Press,
      direction: Direction.None,
      isKeyPress: true,
      isKeyRelease: false,
      preventDefault: false,
      timestamp: 1,
      consumed: false,
      view: undefined as never,
    };

    manager.dispatchInputEvent(event);

    expect(focusManager.handleInputEvent).toHaveBeenCalledWith(event);
  });

  it('lets the system key handler consume input before FocusManager without clearing cancellation', () => {
    const manager = new InputAdapterManager();
    const event: HsInputEvent = {
      type: HsInputEventType.Key,
      key: Key.Play,
      rawKey: 'play',
      keyState: KeyState.LongPressUpdate,
      direction: Direction.None,
      isKeyPress: false,
      isKeyRelease: false,
      preventDefault: false,
      isInputCancelled: false,
      timestamp: 5_000,
      consumed: false,
      view: undefined as never,
    };
    const handler = vi.fn((handledEvent: HsInputEvent) => {
      handledEvent.isInputCancelled = true;
      return true;
    });
    manager.setSystemKeyHandler(handler);

    manager.dispatchInputEvent(event);

    expect(handler).toHaveBeenCalledWith(event);
    expect(event).toMatchObject({
      preventDefault: true,
      consumed: true,
      isInputCancelled: true,
    });
    expect(focusManager.handleInputEvent).not.toHaveBeenCalled();
  });

  it('replaces the system key handler and removes it only by current registration id', () => {
    const manager = new InputAdapterManager();
    const firstHandler = vi.fn(() => true);
    const replacementHandler = vi.fn(() => true);
    const createEvent = (): HsInputEvent => ({
      type: HsInputEventType.Key,
      key: Key.Play,
      keyState: KeyState.LongPress,
      direction: Direction.None,
      preventDefault: false,
      timestamp: 500,
      consumed: false,
      view: undefined as never,
    });
    const firstRegistrationId = manager.setSystemKeyHandler(firstHandler)!;
    const replacementRegistrationId = manager.setSystemKeyHandler(replacementHandler)!;
    expect(replacementRegistrationId).not.toBe(firstRegistrationId);

    manager.removeSystemKeyHandler(firstRegistrationId);
    manager.dispatchInputEvent(createEvent());

    expect(firstHandler).not.toHaveBeenCalled();
    expect(replacementHandler).toHaveBeenCalledTimes(1);
    expect(focusManager.handleInputEvent).not.toHaveBeenCalled();

    manager.removeSystemKeyHandler(replacementRegistrationId);
    const passThroughEvent = createEvent();
    manager.dispatchInputEvent(passThroughEvent);

    expect(replacementHandler).toHaveBeenCalledTimes(1);
    expect(focusManager.handleInputEvent).toHaveBeenCalledWith(passThroughEvent);
  });

  it('clears the system key handler when it is explicitly replaced with undefined', () => {
    const manager = new InputAdapterManager();
    const handler = vi.fn(() => true);
    const event: HsInputEvent = {
      type: HsInputEventType.Key,
      key: Key.Ok,
      keyState: KeyState.Press,
      direction: Direction.None,
      preventDefault: false,
      timestamp: 1,
      consumed: false,
      view: undefined as never,
    };
    manager.setSystemKeyHandler(handler);
    manager.setSystemKeyHandler(undefined);

    manager.dispatchInputEvent(event);

    expect(handler).not.toHaveBeenCalled();
    expect(focusManager.handleInputEvent).toHaveBeenCalledWith(event);
  });

  it('exposes system capture only while a system key handler owns it', () => {
    const manager = new InputAdapterManager();

    manager.setSystemKeyCaptureActive(true);
    expect(manager.isSystemKeyCaptureActive()).toBe(false);

    const registrationId = manager.setSystemKeyHandler(() => true)!;
    manager.setSystemKeyCaptureActive(true);
    expect(manager.isSystemKeyCaptureActive()).toBe(true);

    manager.removeSystemKeyHandler(registrationId);
    expect(manager.isSystemKeyCaptureActive()).toBe(false);
  });

  it('routes click events to their target view', () => {
    const manager = new InputAdapterManager();
    const targetView = {
      onInputEvent: vi.fn(),
    };
    const event: HsClickEvent = {
      type: HsInputEventType.Click,
      timestamp: 1,
      consumed: false,
      targetView: targetView as never,
    };

    manager.dispatchInputEvent(event);

    expect(targetView.onInputEvent).toHaveBeenCalledWith(event);
    expect(focusManager.handleInputEvent).not.toHaveBeenCalled();
  });

  it('lets an adapter cancel active input before it is disabled', () => {
    const manager = new InputAdapterManager();
    const onEnabledChanged = vi.fn();
    const adapter = {
      name: 'test',
      enabled: true,
      attach: vi.fn(),
      detach: vi.fn(),
      onEnabledChanged,
    };
    manager.registerAdapter(adapter);

    manager.setAdapterEnabled('test', false);

    expect(onEnabledChanged).toHaveBeenCalledWith(false);
    expect(adapter.enabled).toBe(false);
  });
});
