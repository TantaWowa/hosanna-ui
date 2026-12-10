import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HsInputEvent, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { HS_ROKU_GLOBAL_INPUT_MANAGER, RokuRemoteInputAdapter } from './RokuRemoteInputAdapter';

describe('RokuRemoteInputAdapter', () => {
  let now = 0;
  let adapter: RokuRemoteInputAdapter;
  let dispatchInputEvent: ReturnType<typeof vi.fn>;
  let emittedEvents: HsInputEvent[];

  beforeEach(() => {
    now = 1000;
    prepareUITestEnv({
      __hs_container: {
        systemService: { now: () => now, _tick: vi.fn() },
      },
    });
    emittedEvents = [];
    dispatchInputEvent = vi.fn((event: HsInputEvent) => {
      emittedEvents.push({ ...event });
    });
    adapter = new RokuRemoteInputAdapter();
    adapter.attach({
      dispatchInputEvent,
      registerAdapter: vi.fn(),
      unregisterAdapter: vi.fn(),
      getAdapter: vi.fn(),
      setAdapterEnabled: vi.fn(),
      _tick: vi.fn(),
    });
  });

  it('registers itself on global AA', () => {
    expect(GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER]).toBe(adapter);
  });

  it('emits press then release for a short key press', () => {
    adapter.onKeyEvent('Right', true);
    expect(emittedEvents.map(event => [event.keyState, event.phase])).toEqual([[KeyState.None, 'start']]);

    now = 1010;
    adapter.onKeyEvent('Right', false);
    adapter._tick(0);

    expect(emittedEvents.map(event => event.keyState)).toEqual([KeyState.None, KeyState.Press, KeyState.Release]);
    expect(emittedEvents.map(event => event.phase)).toEqual(['start', undefined, 'finish']);
    expect(emittedEvents[0].key).toBe(Key.Right);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
    expect(dispatchInputEvent.mock.calls[1][0]).toBe(dispatchInputEvent.mock.calls[2][0]);
  });

  it('cancels a held key when the adapter is disabled and does not resume it', () => {
    adapter.onKeyEvent('Right', true);
    adapter.onEnabledChanged(false);

    expect(emittedEvents.map(event => event.phase)).toEqual(['start', 'cancel']);
    expect(emittedEvents[1]).toMatchObject({
      isInputCancelled: true,
      longPress: { cancelReason: 'adapterDisabled' },
    });

    adapter.onEnabledChanged(true);
    adapter.onKeyEvent('Right', false);
    adapter._tick(0);
    expect(emittedEvents).toHaveLength(2);

    adapter.onKeyEvent('Right', true);
    now = 1010;
    adapter.onKeyEvent('Right', false);
    adapter._tick(0);
    expect(emittedEvents.map(event => event.keyState)).toEqual([
      KeyState.None,
      KeyState.LongPressEnd,
      KeyState.None,
      KeyState.Press,
      KeyState.Release,
    ]);
  });

  it('maps browser remote aliases to key hsinput through the Roku adapter', () => {
    const pressAndRelease = (rawKey: string): HsInputEvent[] => {
      emittedEvents = [];
      adapter.onKeyEvent(rawKey, true);
      now += 10;
      adapter.onKeyEvent(rawKey, false);
      adapter._tick(0);
      return emittedEvents;
    };

    expect(pressAndRelease('ArrowUp').map(event => event.key)).toEqual([Key.Up, Key.Up, Key.Up]);
    expect(pressAndRelease('Enter').map(event => event.key)).toEqual([Key.Ok, Key.Ok, Key.Ok]);
    expect(pressAndRelease('Backspace').map(event => event.key)).toEqual([Key.Back, Key.Back, Key.Back]);
    expect(pressAndRelease('p').map(event => event.key)).toEqual([Key.Play, Key.Play, Key.Play]);
    for (const rawPlayKey of ['play', 'Play', 'Space', ' ', 'MediaPlay', 'MediaPause', 'MediaPlayPause']) {
      expect(pressAndRelease(rawPlayKey).map(event => event.key)).toEqual([Key.Play, Key.Play, Key.Play]);
    }
  });

  it('emits long press then long press end when held past threshold', () => {
    adapter.onKeyEvent('Back', true);
    now = 1600;
    adapter._tick(0);
    adapter.onKeyEvent('Back', false);
    adapter._tick(0);

    expect(emittedEvents.map(event => event.keyState)).toEqual([KeyState.None, KeyState.LongPress, KeyState.LongPressEnd]);
    expect(emittedEvents.map(event => event.phase)).toEqual(['start', 'repeat', 'finish']);
    expect(emittedEvents[0].key).toBe(Key.Back);
    expect(dispatchInputEvent.mock.calls[0][0]).toBe(dispatchInputEvent.mock.calls[1][0]);
  });

  it('emits long press updates while the key remains held', () => {
    adapter.onKeyEvent('OK', true);
    now = 1500;
    adapter._tick(0);
    now = 1590;
    adapter._tick(0);
    now = 1600;
    adapter._tick(0);
    now = 1710;
    adapter._tick(0);
    adapter.onKeyEvent('OK', false);
    adapter._tick(0);

    expect(emittedEvents.map(event => event.keyState)).toEqual([
      KeyState.None,
      KeyState.LongPress,
      KeyState.LongPressUpdate,
      KeyState.LongPressUpdate,
      KeyState.LongPressEnd,
    ]);
    expect(emittedEvents.map(event => event.phase)).toEqual(['start', 'repeat', 'repeat', 'repeat', 'finish']);
    expect(emittedEvents[2].longPress).toEqual(expect.objectContaining({
      thresholdMs: 500,
      elapsedMs: 600,
      progress: 1,
      completed: false,
    }));
    expect(emittedEvents[4].longPress?.completed).toBe(true);
  });

  it('emits a cancelled long press end and ignores release after cancellation', () => {
    dispatchInputEvent.mockImplementation((event: HsInputEvent) => {
      if (event.keyState === KeyState.LongPressUpdate) {
        event.isInputCancelled = true;
        event.preventDefault = true;
      }
      emittedEvents.push({ ...event, longPress: event.longPress ? { ...event.longPress } : undefined });
    });

    adapter.onKeyEvent('OK', true);
    now = 1500;
    adapter._tick(0);
    now = 1600;
    adapter._tick(0);
    now = 1800;
    adapter._tick(0);
    adapter.onKeyEvent('OK', false);
    adapter._tick(0);

    expect(emittedEvents.map(event => event.keyState)).toEqual([
      KeyState.None,
      KeyState.LongPress,
      KeyState.LongPressUpdate,
      KeyState.LongPressEnd,
    ]);
    expect(emittedEvents.map(event => event.phase)).toEqual(['start', 'repeat', 'repeat', 'cancel']);
    expect(emittedEvents[2].isInputCancelled).toBe(true);
    expect(emittedEvents[3].longPress).toEqual(expect.objectContaining({
      completed: false,
      isCancelled: true,
      cancelReason: 'manual',
    }));
  });

  it('ignores duplicate same-state key events', () => {
    adapter.onKeyEvent('Right', true);
    adapter.onKeyEvent('Right', true);
    adapter._tick(0);
    now = 1010;
    adapter.onKeyEvent('Right', false);
    adapter._tick(0);

    expect(dispatchInputEvent).toHaveBeenCalledTimes(3);
  });

  it('cancels a pending short key and starts the new key when direction changes before release', () => {
    adapter.onKeyEvent('Right', true);
    adapter.onKeyEvent('Left', true);
    now = 1010;
    adapter.onKeyEvent('Left', false);
    adapter._tick(0);

    expect(emittedEvents.map(event => [event.key, event.keyState])).toEqual([
      [Key.Right, KeyState.None],
      [Key.Left, KeyState.None],
      [Key.Left, KeyState.Press],
      [Key.Left, KeyState.Release],
    ]);
  });
});
