/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { prepareUITestEnv } from '../hosanna-ui/lib/test-utils';
import { TimerService, ITickable } from './TimerService';

function makeTickable(id: string, hid: string | undefined): ITickable {
  return {
    id,
    _hid: hid,
    _tick: vi.fn(),
  } as unknown as ITickable;
}

describe('TimerService tickable registry', () => {
  let timerService: TimerService;
  let now: number;

  beforeEach(() => {
    now = 0;
    prepareUITestEnv({
      __hs_container: {
        systemService: { now: () => now },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'systemService') return { now: () => now };
          return undefined;
        }),
      },
    });
    timerService = new TimerService();
  });

  function tick(delta: number) {
    now += delta;
    timerService._tick(delta);
  }

  it('ticks a registered tickable', () => {
    const tickable = makeTickable('collectionView', 'hid-1');
    timerService.registerTickable(tickable, tickable.id);

    tick(16);

    expect(tickable._tick).toHaveBeenCalled();
  });

  it('unregisters a tickable by its own instance', () => {
    const tickable = makeTickable('collectionView', 'hid-1');
    timerService.registerTickable(tickable, tickable.id);
    timerService.unregisterTickable(tickable, tickable.id);

    tick(16);

    expect(tickable._tick).not.toHaveBeenCalled();
  });

  // Regression: a re-rendered view with the same id re-registers under the key its stale
  // predecessor still holds. The predecessor's deferred unmount/cleanup must NOT delete the
  // live registration, or the live view's animations never tick again (the "stuck
  // CollectionView eating every key" bug after popping a screen and re-rendering).
  it('ignores a stale unregister from a different instance with the same id', () => {
    const staleInstance = makeTickable('moreLikeThisCollectionView', 'hid-old');
    const liveInstance = makeTickable('moreLikeThisCollectionView', 'hid-new');

    timerService.registerTickable(staleInstance, staleInstance.id);
    // Re-rendered replacement registers under the same id (overwrites the entry).
    timerService.registerTickable(liveInstance, liveInstance.id);
    // Deferred cleanup of the stale predecessor fires last.
    timerService.unregisterTickable(staleInstance, staleInstance.id);

    tick(16);

    expect(liveInstance._tick).toHaveBeenCalled();
  });

  it('still allows the live instance to unregister itself after a stale unregister was ignored', () => {
    const staleInstance = makeTickable('collectionView', 'hid-old');
    const liveInstance = makeTickable('collectionView', 'hid-new');

    timerService.registerTickable(staleInstance, staleInstance.id);
    timerService.registerTickable(liveInstance, liveInstance.id);
    timerService.unregisterTickable(staleInstance, staleInstance.id);
    timerService.unregisterTickable(liveInstance, liveInstance.id);

    tick(16);

    expect(liveInstance._tick).not.toHaveBeenCalled();
  });

  it('falls back to unconditional unregister when instances have no _hid', () => {
    const staleInstance = makeTickable('collectionView', undefined);
    const liveInstance = makeTickable('collectionView', undefined);

    timerService.registerTickable(staleInstance, staleInstance.id);
    timerService.registerTickable(liveInstance, liveInstance.id);
    // Without _hid there is no safe identity check - legacy behavior applies.
    timerService.unregisterTickable(staleInstance, staleInstance.id);

    tick(16);

    expect(liveInstance._tick).not.toHaveBeenCalled();
  });
});
