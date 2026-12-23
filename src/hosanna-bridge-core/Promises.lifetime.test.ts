import { afterEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from './Promises';

class InspectedPromise<T> extends HsPromise<T> {
  get callbackCounts() {
    return [this.onFulfilledCallbacks.length, this.onRejectedCallbacks.length];
  }
}

afterEach(() => vi.unstubAllGlobals());

describe('HsPromise settlement lifetime', () => {
  it.each(['resolve', 'reject'] as const)('releases both callback lists after %s', (method) => {
    const promise = new InspectedPromise<number>();
    const onValue = vi.fn();
    const onError = vi.fn();
    promise.then(onValue, onError);
    expect(promise.callbackCounts).toEqual([1, 1]);
    promise[method](42);
    expect(promise.callbackCounts).toEqual([0, 0]);
    expect(method === 'resolve' ? onValue : onError).toHaveBeenCalledExactlyOnceWith(42);
    expect(method === 'resolve' ? onError : onValue).not.toHaveBeenCalled();
  });

  it.each(['resolve', 'reject'] as const)('releases the Roku closure context after %s', (method) => {
    vi.stubGlobal('__ROKU__', true);
    const promise = Object.assign(new InspectedPromise<number>(), {
      __hsClosureInstance: {} as unknown,
      __hsFunc: () => 1,
    });
    const closure = { context: promise, scope: { retained: {} } };
    promise.__hsClosureInstance = closure;
    const duringDispatch = vi.fn(() => expect(promise.__hsClosureInstance).toBe(closure));
    promise.then(duringDispatch, duringDispatch);
    promise[method](42);
    expect(duringDispatch).toHaveBeenCalledOnce();
    expect(promise.__hsClosureInstance).toBeUndefined();
    expect(promise.__hsFunc()).toBe(1);
  });

  it.each(['resolve', 'reject'] as const)('releases a closure attached by a late handler after %s', (method) => {
    vi.stubGlobal('__ROKU__', true);
    const promise = Object.assign(new InspectedPromise<number>(), { __hsClosureInstance: undefined as unknown });
    promise[method](42);
    const onSettled = vi.fn(value => {
      // Model the bridge attaching the handler closure to its promise context.
      promise.__hsClosureInstance = { context: promise, scope: { retained: {} } };
      return value + 1;
    });
    const child = promise.then(onSettled, onSettled);
    expect(onSettled).toHaveBeenCalledExactlyOnceWith(42);
    expect(promise.__hsClosureInstance).toBeUndefined();
    child.then(value => expect(value).toBe(43));
    expect(promise.callbackCounts).toEqual([0, 0]);
  });

  it.each(['resolve', 'reject'] as const)('releases a bound callback reference on a repeated %s', (method) => {
    vi.stubGlobal('__ROKU__', true);
    const promise = Object.assign(new InspectedPromise<number>(), { __hsClosureInstance: undefined as unknown });
    promise[method](42);
    // The Roku bridge attaches the bound resolver before entering resolve/reject.
    promise.__hsClosureInstance = { context: promise, scope: {} };
    promise[method](99);
    expect(promise.__hsClosureInstance).toBeUndefined();
    const observed = vi.fn();
    promise.then(observed, observed);
    expect(observed).toHaveBeenCalledExactlyOnceWith(42);
    expect(promise.callbackCounts).toEqual([0, 0]);
  });

  it('does not modify unrelated context fields on non-Roku targets', () => {
    vi.stubGlobal('__ROKU__', false);
    const closure = {};
    const promise = Object.assign(new HsPromise<number>(), { __hsClosureInstance: closure });
    promise.resolve(42);
    expect(promise.__hsClosureInstance).toBe(closure);
  });

  it('preserves ordered dispatch, reentrant late handlers, and single settlement', () => {
    const promise = new InspectedPromise<number>();
    const calls: string[] = [];
    promise.then(value => {
      calls.push(`first:${value}`);
      promise.then(late => calls.push(`late:${late}`));
      promise.reject('ignored');
    });
    promise.then(value => calls.push(`second:${value}`));
    promise.resolve(42);
    promise.resolve(99);
    expect(calls).toEqual(['first:42', 'late:42', 'second:42']);
    expect(promise.callbackCounts).toEqual([0, 0]);
    promise.then(value => expect(value).toBe(42));
  });

  it('keeps sibling callbacks running when a handler throws', async () => {
    const promise = new InspectedPromise<number>();
    const error = new Error('handler failure');
    const failure = promise.then(() => { throw error; });
    const sibling = promise.then(value => value + 1);
    promise.resolve(41);
    await expect(Promise.resolve(failure)).rejects.toBe(error);
    await expect(Promise.resolve(sibling)).resolves.toBe(42);
    expect(promise.callbackCounts).toEqual([0, 0]);
  });

  it('preserves pending adoption and late rejection recovery', async () => {
    const parent = new InspectedPromise<number>();
    const adopted = new InspectedPromise<number>();
    const child = parent.then(() => adopted);
    parent.resolve(1);
    expect(parent.callbackCounts).toEqual([0, 0]);
    const error = new Error('adopted failure');
    adopted.reject(error);
    await expect(Promise.resolve(child.catch(reason => { expect(reason).toBe(error); return 7; }))).resolves.toBe(7);
    expect(adopted.callbackCounts).toEqual([0, 0]);
  });

  it('preserves finally results and errors after references are released', async () => {
    const success = new InspectedPromise<number>();
    const failure = new InspectedPromise<number>();
    const onFinally = vi.fn();
    const successChild = success.finally(onFinally);
    const failureChild = failure.finally(onFinally);
    const reason = new Error('expected');
    success.resolve(42);
    failure.reject(reason);
    await expect(Promise.resolve(successChild)).resolves.toBe(42);
    await expect(Promise.resolve(failureChild)).rejects.toBe(reason);
    expect(onFinally).toHaveBeenCalledTimes(2);
    expect(success.callbackCounts).toEqual([0, 0]);
    expect(failure.callbackCounts).toEqual([0, 0]);
  });

  it.each([
    ['resolve', 'resolve'],
    ['resolve', 'reject'],
    ['reject', 'resolve'],
    ['reject', 'reject'],
  ] as const)('waits for finally cleanup after %s until cleanup calls %s', (settle, finish) => {
    const source = new InspectedPromise<number>();
    const cleanup = new InspectedPromise<number>();
    const callback = vi.fn(() => cleanup);
    const onValue = vi.fn();
    const onError = vi.fn();
    const sibling = vi.fn();
    source.finally(callback).then(onValue, onError);
    source.then(sibling, sibling);
    expect(callback).not.toHaveBeenCalled();

    source[settle](42);
    source.reject('ignored');
    expect(callback).toHaveBeenCalledExactlyOnceWith();
    expect(sibling).toHaveBeenCalledExactlyOnceWith(42);
    expect(onValue).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(source.callbackCounts).toEqual([0, 0]);

    cleanup[finish](17);
    cleanup.reject('ignored');
    const success = settle === 'resolve' && finish === 'resolve';
    expect(success ? onValue : onError).toHaveBeenCalledExactlyOnceWith(finish === 'reject' ? 17 : 42);
    expect(success ? onError : onValue).not.toHaveBeenCalled();
    expect(cleanup.callbackCounts).toEqual([0, 0]);
  });
});
