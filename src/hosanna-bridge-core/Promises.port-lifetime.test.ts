import { WebRoTimespan } from '../hosanna-bridge-targets/web/brs/WebRoTimespan';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from './AppUtils';
import { PortPromise } from './Promises';
import { WebRoMessagePort } from '../hosanna-bridge-targets/web/brs/WebRoMessagePort';

class InspectedPortPromise<T> extends PortPromise<T> {
  get callbackCounts() {
    return [this.onFulfilledCallbacks.length, this.onRejectedCallbacks.length];
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.stubGlobal('CreateObject', (name: string) => {
    if (name !== 'roTimespan') throw new Error(name);
    return new WebRoTimespan();
  });
});

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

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
    vi.advanceTimersByTime(50);
    promise._tick(50);
    if (outcome === 'response') await expect(result).resolves.toBe(response);
    else await expect(result).rejects.toThrow('timed out');
    expect(timer.unregisterTickable).toHaveBeenCalledExactlyOnceWith(promise);
    expect(promise.callbackCounts).toEqual([0, 0]);
    expect(promise.__hsClosureInstance).toBeUndefined();
  });
});

describe('PortPromise timeout accounting', () => {
  it('excludes idle time before registration and accepts the next message', async () => {
    const timer = { registerTickable: vi.fn(), unregisterTickable: vi.fn() };
    vi.spyOn(AppUtils, 'resolve').mockReturnValue(timer);
    const port = new WebRoMessagePort();
    vi.advanceTimersByTime(33522);
    const promise = new PortPromise<object>(port);
    const result = Promise.resolve(promise);
    await Promise.resolve();
    vi.advanceTimersByTime(6);
    promise._tick(33528);
    const pending = timer.unregisterTickable.mock.calls.length === 0;
    const response = { status: 200 };
    port.pushMessage(response);
    promise._tick(1);
    await expect(result).resolves.toBe(response);
    expect(pending).toBe(true);
    expect(timer.unregisterTickable).toHaveBeenCalledOnce();
  });

  it('expires a request that was already waiting before a long pause', async () => {
    const timer = { registerTickable: vi.fn(), unregisterTickable: vi.fn() };
    vi.spyOn(AppUtils, 'resolve').mockReturnValue(timer);
    const promise = new PortPromise(new WebRoMessagePort());
    const result = Promise.resolve(promise);
    await Promise.resolve();
    vi.advanceTimersByTime(33528);
    promise._tick(33528);
    await expect(result).rejects.toThrow('timed out');
    expect(timer.unregisterTickable).toHaveBeenCalledOnce();
  });
});
