/* eslint-disable @typescript-eslint/no-explicit-any */
import { mockPlatformModules } from '../test-utils';
mockPlatformModules();

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { KeyboardInsetsService, UnsupportedKeyboardInsetsPlatformAdapter } from './KeyboardInsetsService';
import { HOSANNA_KEYBOARD_INSETS_DID_CHANGE_NOTIFICATION } from './keyboard-insets-api';

describe('KeyboardInsetsService', () => {
  let service: KeyboardInsetsService;
  let dispatched: { name: string; data: any }[];
  let viewManager: { forceInvalidateViewState: ReturnType<typeof vi.fn>; invalidateViewLayout: ReturnType<typeof vi.fn> };
  let currentView: any;
  let rootView: any;

  beforeEach(() => {
    addWebGlobals();
    dispatched = [];
    viewManager = {
      forceInvalidateViewState: vi.fn(),
      invalidateViewLayout: vi.fn(),
    };
    currentView = { id: 'visible-screen' };
    rootView = {
      id: 'root',
      getNavController: () => ({ currentView }),
    };
    const aa = GetGlobalAA() as any;
    aa.__hs_container = {
      notificationCenter: {
        dispatch: (notification: any) => dispatched.push({ name: notification.name, data: notification.data }),
      },
      viewManager,
      rootView: { rootView },
    };
    service = new KeyboardInsetsService();
  });

  it('starts hidden with zero insets', () => {
    expect(service.state.visible).toBe(false);
    expect(service.state.height).toBe(0);
    expect(service.state.insets.bottom).toBe(0);
  });

  it('dispatches a change notification and invalidates root + visible root on show', () => {
    service.setKeyboardState(260, true, 250);

    expect(service.state).toEqual({ visible: true, height: 260, insets: { bottom: 260 } });
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].name).toBe(HOSANNA_KEYBOARD_INSETS_DID_CHANGE_NOTIFICATION);
    expect(dispatched[0].data.previous.visible).toBe(false);
    expect(dispatched[0].data.current.height).toBe(260);
    expect(dispatched[0].data.animationDurationMs).toBe(250);
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(rootView);
    expect(viewManager.forceInvalidateViewState).toHaveBeenCalledWith(currentView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(rootView);
    expect(viewManager.invalidateViewLayout).toHaveBeenCalledWith(currentView);
  });

  it('reports -1 animation duration when unknown', () => {
    service.setKeyboardState(200, true);
    expect(dispatched[0].data.animationDurationMs).toBe(-1);
  });

  it('is a no-op when state is unchanged', () => {
    service.setKeyboardState(260, true);
    dispatched.length = 0;
    viewManager.forceInvalidateViewState.mockClear();

    service.setKeyboardState(260, true);

    expect(dispatched).toHaveLength(0);
    expect(viewManager.forceInvalidateViewState).not.toHaveBeenCalled();
  });

  it('normalizes hidden state to zero height regardless of reported height', () => {
    service.setKeyboardState(260, true);
    service.setKeyboardState(260, false);

    expect(service.state).toEqual({ visible: false, height: 0, insets: { bottom: 0 } });
    expect(dispatched).toHaveLength(2);
  });

  it('treats zero height as hidden even when reported visible', () => {
    service.setKeyboardState(0, true);
    expect(service.state.visible).toBe(false);
    expect(dispatched).toHaveLength(0);
  });

  it('tracks height changes while visible (e.g. emoji keyboard)', () => {
    service.setKeyboardState(260, true);
    service.setKeyboardState(320, true);

    expect(service.state.height).toBe(320);
    expect(dispatched[1].data.previous.height).toBe(260);
    expect(dispatched[1].data.current.height).toBe(320);
  });

  it('stores and clears the active text input registration', () => {
    const input = { getBoundsInApp: () => ({ x: 0, y: 0, width: 10, height: 10 }) };
    service.setActiveTextInput(input);
    expect(service.getActiveTextInput()).toBe(input);
    service.setActiveTextInput(undefined);
    expect(service.getActiveTextInput()).toBeUndefined();
  });

  it('starts the resolved platform adapter exactly once', () => {
    const adapter = { start: vi.fn() };
    (GetGlobalAA() as any).__hs_container.keyboardInsetsPlatformAdapter = adapter;

    service.start();
    service.start();

    expect(adapter.start).toHaveBeenCalledTimes(1);
    expect(adapter.start).toHaveBeenCalledWith(service);
  });

  it('falls back to the unsupported adapter without a registered one', () => {
    expect(() => service.start()).not.toThrow();
  });

  it('survives setKeyboardState without an app container', () => {
    (GetGlobalAA() as any).__hs_container = {};
    expect(() => service.setKeyboardState(100, true)).not.toThrow();
    expect(service.state.height).toBe(100);
  });
});

describe('KeyboardInsetsService avoidance', () => {
  let service: KeyboardInsetsService;
  let screen: any;
  let input: any;
  let rootView: any;

  beforeEach(() => {
    addWebGlobals();
    screen = {
      id: 'screen',
      translation: [0, 0],
      keyboardAvoidance: 'auto',
      animateViews: vi.fn((anims: any) => {
        screen.translation = anims.screen.translation;
      }),
    };
    rootView = {
      id: 'root',
      translation: [0, 0],
      getNavController: () => ({ currentView: screen, currentTransition: undefined }),
    };
    // input at y 700, height 50 on a 852-tall design surface
    input = {
      keyboardAvoidance: 'auto',
      getBoundsInApp: () => ({ x: 20, y: 700, width: 300, height: 50 }),
    };
    (GetGlobalAA() as any).__hs_container = {
      notificationCenter: { dispatch: vi.fn() },
      viewManager: { forceInvalidateViewState: vi.fn(), invalidateViewLayout: vi.fn() },
      rootView: { rootView },
      hosannaDevice: { resolutionInfo: { width: 393, height: 852 } },
      focusManager: { focusedView: undefined },
    };
    service = new KeyboardInsetsService();
    service.setActiveTextInput(input);
  });

  it('translates the visible screen up when the keyboard covers the input', () => {
    service.setKeyboardState(260, true, 250);
    // visibleBottom = 852-260 = 592; needed = 700+50+24-592 = 182
    expect(screen.animateViews).toHaveBeenCalledWith({ screen: { translation: [0, -182] } }, 250);
    expect(screen.translation).toEqual([0, -182]);
  });

  it('restores the original translation when the keyboard hides', () => {
    service.setKeyboardState(260, true);
    service.setKeyboardState(0, false);
    expect(screen.translation).toEqual([0, 0]);
  });

  it('recomputes against the original translation on a height change while visible', () => {
    service.setKeyboardState(260, true);
    // input bounds shift with the screen translation — simulate that
    input.getBoundsInApp = () => ({ x: 20, y: 700 + screen.translation[1], width: 300, height: 50 });
    service.setKeyboardState(320, true);
    // needed from base: 700+50+24-(852-320) = 242
    expect(screen.translation).toEqual([0, -242]);
  });

  it('does nothing when the input is already fully visible', () => {
    input.getBoundsInApp = () => ({ x: 20, y: 100, width: 300, height: 50 });
    service.setKeyboardState(260, true);
    expect(screen.animateViews).not.toHaveBeenCalled();
  });

  it('clamps the shift to the keyboard height', () => {
    input.getBoundsInApp = () => ({ x: 20, y: 1500, width: 300, height: 50 });
    service.setKeyboardState(260, true);
    expect(screen.translation).toEqual([0, -260]);
  });

  it('respects keyboardAvoidance opt-out on the input and the screen', () => {
    input.keyboardAvoidance = 'none';
    service.setKeyboardState(260, true);
    expect(screen.animateViews).not.toHaveBeenCalled();

    input.keyboardAvoidance = 'auto';
    screen.keyboardAvoidance = 'none';
    service.setKeyboardState(320, true);
    expect(screen.animateViews).not.toHaveBeenCalled();
  });

  it('skips avoidance while a screen transition is running', () => {
    rootView.getNavController = () => ({ currentView: screen, currentTransition: {} });
    service.setKeyboardState(260, true);
    expect(screen.animateViews).not.toHaveBeenCalled();
  });

  it('falls back to focusManager.focusedView when no input is registered', () => {
    service.setActiveTextInput(undefined);
    (GetGlobalAA() as any).__hs_container.focusManager.focusedView = input;
    service.setKeyboardState(260, true);
    expect(screen.translation).toEqual([0, -182]);
  });

  it('restores when the active input clears while the keyboard is still visible', () => {
    service.setKeyboardState(260, true);
    expect(screen.translation).toEqual([0, -182]);
    service.setActiveTextInput(undefined);
    expect(screen.translation).toEqual([0, 0]);
  });

  it('restores when the input cannot report bounds while the keyboard is visible', () => {
    service.setKeyboardState(260, true);
    expect(screen.translation).toEqual([0, -182]);
    input.getBoundsInApp = () => undefined;
    service.setKeyboardState(320, true);
    expect(screen.translation).toEqual([0, 0]);
  });

  it('re-evaluates when the active input changes while the keyboard is up', () => {
    service.setKeyboardState(260, true);
    expect(screen.translation).toEqual([0, -182]);
    const topInput = {
      getBoundsInApp: () => ({ x: 20, y: 100 + screen.translation[1], width: 300, height: 50 }),
    };
    service.setActiveTextInput(topInput);
    expect(screen.translation).toEqual([0, 0]);
  });
});

describe('UnsupportedKeyboardInsetsPlatformAdapter', () => {
  it('does nothing on start', () => {
    const service = new KeyboardInsetsService();
    expect(() => new UnsupportedKeyboardInsetsPlatformAdapter().start(service)).not.toThrow();
    expect(service.state.visible).toBe(false);
  });
});
