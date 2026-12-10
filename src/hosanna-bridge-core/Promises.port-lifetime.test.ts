import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from './AppUtils';
import { PortPromise } from './Promises';
import { WebRoMessagePort } from '../hosanna-bridge-targets/web/brs/WebRoMessagePort';

class InspectedPortPromise<T> extends PortPromise<T> {
  get callbackCounts() {
    return [this.onFulfilledCallbacks.length, this.onRejectedCallbacks.length];
  }
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('PortPromise settlement lifetime', () => {
  it.each(['response', 'timeout'] as const)('unregisters and releases callbacks after %s', async outcome => {
    const timer = { registerTickable: vi.fn(), unregisterTickable: vi.fn() };
    vi.spyOn(AppUtils, 'resolve').mockReturnValue(timer);
    vi.stubGlobal('__ROKU__', true);
    const port = new WebRoMessagePort();
    const promise = Object.assign(new InspectedPortPromise<object>(port, 50), {
      __hsClosureInstance: {} as unknown,
    });
    promise.__hsClosureInstance = { context: promise };
    const result = Promise.resolve(promise);
    // Native Promise assimilation registers handlers in a microtask.
    await Promise.resolve();
    expect(timer.registerTickable).toHaveBeenCalledExactlyOnceWith(promise);
    expect(promise.callbackCounts).toEqual([1, 1]);
    const response = { status: 200 };
    if (outcome === 'response') port.pushMessage(response);
    promise._tick(50);
    if (outcome === 'response') await expect(result).resolves.toBe(response);
    else await expect(result).rejects.toThrow('timed out');
    expect(timer.unregisterTickable).toHaveBeenCalledExactlyOnceWith(promise);
    expect(promise.callbackCounts).toEqual([0, 0]);
    expect(promise.__hsClosureInstance).toBeUndefined();
  });
});
