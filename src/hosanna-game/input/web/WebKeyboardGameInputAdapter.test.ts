import { describe, expect, it, vi } from 'vitest';
import { GameInputAdapterManager } from '../GameInputAdapterManager';
import { WebKeyboardGameInputAdapter } from './WebKeyboardGameInputAdapter';

describe('WebKeyboardGameInputAdapter', () => {
  it('maps browser keydown, repeat, and keyup into game inputs', () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    let now = 10;
    const window = {
      addEventListener: vi.fn((type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener;
      }),
      removeEventListener: vi.fn(),
    };
    const manager = new GameInputAdapterManager({ window, now: () => now });
    manager.registerAdapter(new WebKeyboardGameInputAdapter());

    const preventDefault = vi.fn();
    listeners.keydown({ key: 'ArrowRight', repeat: false, preventDefault });
    now = 40;
    listeners.keydown({ key: 'ArrowRight', repeat: true, preventDefault });
    now = 70;
    listeners.keyup({ key: 'ArrowRight', preventDefault });

    expect(preventDefault).toHaveBeenCalledTimes(3);
    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'right', press: true, deviceType: 'keyboard', sourceAdapter: 'webKeyboardGameInput' }),
      expect.objectContaining({ button: 'right', held: true, heldTimeMs: 30, deviceType: 'keyboard' }),
      expect.objectContaining({ button: 'right', release: true, heldTimeMs: 60, deviceType: 'keyboard' }),
    ]);
  });

  it('maps page, transport, and Roku remote aliases into game inputs', () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const window = {
      addEventListener: vi.fn((type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener;
      }),
      removeEventListener: vi.fn(),
    };
    const manager = new GameInputAdapterManager({ window, now: () => 10 });
    manager.registerAdapter(new WebKeyboardGameInputAdapter());

    for (const key of ['PageUp', 'PageDown', 'Home', 'End', 'Rev', 'Fwd', 'r', 'f', 'R', 'F', ',', '.', '<', '>', 'InstantReplay', 'Select', '*', 'Options', 'Play']) {
      listeners.keydown({ key, repeat: false, preventDefault: vi.fn() });
      listeners.keyup({ key, preventDefault: vi.fn() });
    }

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'rewind', press: true }),
      expect.objectContaining({ button: 'rewind', release: true }),
      expect.objectContaining({ button: 'fastForward', press: true }),
      expect.objectContaining({ button: 'fastForward', release: true }),
      expect.objectContaining({ button: 'replay', press: true }),
      expect.objectContaining({ button: 'replay', release: true }),
      expect.objectContaining({ button: 'ok', press: true }),
      expect.objectContaining({ button: 'ok', release: true }),
      expect.objectContaining({ button: 'options', press: true }),
      expect.objectContaining({ button: 'options', release: true }),
      expect.objectContaining({ button: 'options', press: true }),
      expect.objectContaining({ button: 'options', release: true }),
      expect.objectContaining({ button: 'play', press: true }),
      expect.objectContaining({ button: 'play', release: true }),
    ]);
  });

  it('pairs shifted Digit8 keydown with unshifted keyup for options', () => {
    const listeners: Record<string, (event: unknown) => void> = {};
    const window = {
      addEventListener: vi.fn((type: string, listener: (event: unknown) => void) => {
        listeners[type] = listener;
      }),
      removeEventListener: vi.fn(),
    };
    const manager = new GameInputAdapterManager({ window, now: () => 10 });
    manager.registerAdapter(new WebKeyboardGameInputAdapter());

    listeners.keydown({ key: '*', code: 'Digit8', shiftKey: true, repeat: false, preventDefault: vi.fn() });
    listeners.keyup({ key: '8', code: 'Digit8', shiftKey: false, preventDefault: vi.fn() });
    listeners.keydown({ key: '*', code: 'Digit8', shiftKey: true, repeat: false, preventDefault: vi.fn() });

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'options', press: true }),
      expect.objectContaining({ button: 'options', release: true }),
      expect.objectContaining({ button: 'options', press: true }),
    ]);
  });
});
