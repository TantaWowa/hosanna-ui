import { describe, expect, it, vi } from 'vitest';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { KeyState } from './input-api';
import type { HsInputEvent } from './input-api';
import { NativeKeyInputSequencer, getDirectionFromKey, normalizeNativeKey } from './NativeKeyInputSequencer';

describe('NativeKeyInputSequencer', () => {
  it('normalizes native remote keys', () => {
    expect(normalizeNativeKey('up')).toBe(Key.Up);
    expect(normalizeNativeKey('OK')).toBe(Key.Ok);
    expect(normalizeNativeKey('Backspace')).toBe(Key.Back);
    expect(normalizeNativeKey('Escape')).toBe(Key.Back);
    expect(normalizeNativeKey(' ')).toBe(Key.Play);
    expect(normalizeNativeKey('MediaPlay')).toBe(Key.Play);
    expect(normalizeNativeKey('MediaPause')).toBe(Key.Play);
    expect(normalizeNativeKey('MediaPlayPause')).toBe(Key.Play);
    expect(normalizeNativeKey('media_play')).toBe(Key.Play);
    expect(normalizeNativeKey('media_pause')).toBe(Key.Play);
    expect(normalizeNativeKey('media_play_pause')).toBe(Key.Play);
    expect(normalizeNativeKey('missing')).toBe(Key.None);
    expect(getDirectionFromKey(Key.Right)).toBe(Direction.Right);
    expect(getDirectionFromKey(Key.Ok)).toBe(Direction.None);
  });

  it('dispatches short press and release together when released before long press threshold', () => {
    const events: HsInputEvent[] = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    expect(sequencer.onKeyEvent('right', true)).toBe(true);
    expect(events.map((event) => [event.keyState, event.phase])).toEqual([[KeyState.None, 'start']]);

    expect(sequencer.onKeyEvent('right', false)).toBe(true);
    expect(events.map((event) => event.keyState)).toEqual([KeyState.None, KeyState.Press, KeyState.Release]);
    expect(events.map((event) => event.phase)).toEqual(['start', undefined, 'finish']);
    expect(events.map((event) => event.key)).toEqual([Key.Right, Key.Right, Key.Right]);
    expect(events.map((event) => event.direction)).toEqual([Direction.Right, Direction.Right, Direction.Right]);
  });

  it('dispatches long press and long press end for held keys', () => {
    const events: HsInputEvent[] = [];
    const timerCallbacks: Array<() => void> = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: (callback) => {
        timerCallbacks.push(callback);
        return timerCallbacks.length;
      },
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('OK', true);
    timerCallbacks[0]?.();
    sequencer.onKeyEvent('OK', false);

    expect(events.map((event) => event.keyState)).toEqual([KeyState.None, KeyState.LongPress, KeyState.LongPressEnd]);
    expect(events.map((event) => event.phase)).toEqual(['start', 'repeat', 'finish']);
    expect(events.map((event) => event.key)).toEqual([Key.Ok, Key.Ok, Key.Ok]);
  });

  it('dispatches long press updates until release', () => {
    const events: HsInputEvent[] = [];
    const timerCallbacks: Array<() => void> = [];
    let now = 1000;
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event, longPress: event.longPress ? { ...event.longPress } : undefined }),
      setTimeout: (callback) => {
        timerCallbacks.push(callback);
        return timerCallbacks.length;
      },
      clearTimeout: vi.fn(),
      now: () => now,
      longPressDuration: 500,
      longPressUpdateInterval: 100,
    });

    sequencer.onKeyEvent('OK', true);
    now = 1500;
    timerCallbacks[0]?.();
    now = 1600;
    timerCallbacks[1]?.();
    now = 1710;
    timerCallbacks[2]?.();
    sequencer.onKeyEvent('OK', false);

    expect(events.map((event) => event.keyState)).toEqual([
      KeyState.None,
      KeyState.LongPress,
      KeyState.LongPressUpdate,
      KeyState.LongPressUpdate,
      KeyState.LongPressEnd,
    ]);
    expect(events.map((event) => event.phase)).toEqual(['start', 'repeat', 'repeat', 'repeat', 'finish']);
    expect(events[2].longPress).toEqual(expect.objectContaining({
      thresholdMs: 500,
      elapsedMs: 600,
      progress: 1,
      completed: false,
    }));
    expect(events[4].longPress?.completed).toBe(true);
  });

  it('emits a cancelled long press end and ignores the eventual release when cancelled', () => {
    const events: HsInputEvent[] = [];
    const timerCallbacks: Array<() => void> = [];
    let now = 1000;
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => {
        if (event.keyState === KeyState.LongPressUpdate) {
          event.isInputCancelled = true;
          event.preventDefault = true;
        }
        events.push({ ...event, longPress: event.longPress ? { ...event.longPress } : undefined });
      },
      setTimeout: (callback) => {
        timerCallbacks.push(callback);
        return timerCallbacks.length;
      },
      clearTimeout: vi.fn(),
      now: () => now,
      longPressDuration: 500,
      longPressUpdateInterval: 100,
    });

    sequencer.onKeyEvent('OK', true);
    now = 1500;
    timerCallbacks[0]?.();
    now = 1600;
    timerCallbacks[1]?.();
    now = 1800;
    timerCallbacks[2]?.();
    sequencer.onKeyEvent('OK', false);

    expect(events.map((event) => event.keyState)).toEqual([
      KeyState.None,
      KeyState.LongPress,
      KeyState.LongPressUpdate,
      KeyState.LongPressEnd,
    ]);
    expect(events.map((event) => event.phase)).toEqual(['start', 'repeat', 'repeat', 'cancel']);
    expect(events[2].isInputCancelled).toBe(true);
    expect(events[3].longPress).toEqual(expect.objectContaining({
      completed: false,
      isCancelled: true,
      cancelReason: 'manual',
    }));
  });

  it('ignores duplicate press events while a key is pending', () => {
    const events: HsInputEvent[] = [];
    const timerCallbacks: Array<() => void> = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: (callback) => {
        timerCallbacks.push(callback);
        return timerCallbacks.length;
      },
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('left', true);
    sequencer.onKeyEvent('left', true);
    timerCallbacks[0]?.();
    sequencer.onKeyEvent('left', false);

    expect(events.map((event) => event.keyState)).toEqual([KeyState.None, KeyState.LongPress, KeyState.LongPressEnd]);
  });

  it('accepts a fresh same-key press after disabled-input cancellation', () => {
    const events: HsInputEvent[] = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('right', true);
    sequencer.cancelActiveInput('adapterDisabled');
    sequencer.onKeyEvent('right', false);
    sequencer.onKeyEvent('right', true);
    sequencer.onKeyEvent('right', false);

    expect(events.map((event) => [event.keyState, event.phase])).toEqual([
      [KeyState.None, 'start'],
      [KeyState.LongPressEnd, 'cancel'],
      [KeyState.None, 'start'],
      [KeyState.Press, undefined],
      [KeyState.Release, 'finish'],
    ]);
  });

  it('does not cancel a newer pending key when an overlapping old key is cancelled', () => {
    const events: HsInputEvent[] = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('up', true);
    sequencer.onKeyEvent('down', true);

    expect(sequencer.cancelKeyInput('up', 'manual')).toBe(false);
    sequencer.onKeyEvent('down', false);

    expect(events.map((event) => [event.key, event.keyState, event.phase])).toEqual([
      [Key.Up, KeyState.None, 'start'],
      [Key.Up, KeyState.Release, 'finish'],
      [Key.Down, KeyState.None, 'start'],
      [Key.Down, KeyState.Press, undefined],
      [Key.Down, KeyState.Release, 'finish'],
    ]);
  });

  it('cancels a matching pending key through a normalized native alias', () => {
    const events: HsInputEvent[] = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event, longPress: event.longPress ? { ...event.longPress } : undefined }),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('right', true);

    expect(sequencer.cancelKeyInput('ArrowRight', 'manual')).toBe(true);
    sequencer.onKeyEvent('right', false);

    expect(events.map((event) => [event.key, event.keyState, event.phase])).toEqual([
      [Key.Right, KeyState.None, 'start'],
      [Key.Right, KeyState.LongPressEnd, 'cancel'],
    ]);
    expect(events[1].longPress).toEqual(expect.objectContaining({
      isCancelled: true,
      cancelReason: 'manual',
    }));
  });

  it('releases a pending key when a different key is pressed', () => {
    const events: HsInputEvent[] = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: vi.fn(),
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('up', true);
    sequencer.onKeyEvent('down', true);
    sequencer.onKeyEvent('up', false);
    sequencer.onKeyEvent('down', false);

    expect(events.map((event) => [event.key, event.keyState])).toEqual([
      [Key.Up, KeyState.None],
      [Key.Up, KeyState.Release],
      [Key.Down, KeyState.None],
      [Key.Down, KeyState.Press],
      [Key.Down, KeyState.Release],
    ]);
  });

  it('ends a long press when replacing a held key', () => {
    const events: HsInputEvent[] = [];
    const timerCallbacks: Array<() => void> = [];
    const sequencer = new NativeKeyInputSequencer({
      sourceAdapter: 'testNative',
      dispatch: (event) => events.push({ ...event }),
      setTimeout: (callback) => {
        timerCallbacks.push(callback);
        return timerCallbacks.length;
      },
      clearTimeout: vi.fn(),
      now: () => 1,
    });

    sequencer.onKeyEvent('up', true);
    timerCallbacks[0]?.();
    sequencer.onKeyEvent('down', true);
    sequencer.onKeyEvent('up', false);
    sequencer.onKeyEvent('down', false);

    expect(events.map((event) => [event.key, event.keyState])).toEqual([
      [Key.Up, KeyState.None],
      [Key.Up, KeyState.LongPress],
      [Key.Up, KeyState.LongPressEnd],
      [Key.Down, KeyState.None],
      [Key.Down, KeyState.Press],
      [Key.Down, KeyState.Release],
    ]);
  });
});
