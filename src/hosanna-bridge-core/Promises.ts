/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGROMessagePort, ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { markClosurePoolOwned, recycleOwnedClosureIfOwned } from './closure-pool';
import { inject } from './decorators';
import { ITickable, TimerService } from './TimerService';

/**
 * Type definitions for Promise settlement results (ES2020 types not available in Roku tsconfig)
 */
export interface PromiseFulfilledResult<T> {
  status: 'fulfilled';
  value: T;
}

export interface PromiseRejectedResult {
  status: 'rejected';
  reason: any;
}

export type PromiseSettledResult<T> = PromiseFulfilledResult<T> | PromiseRejectedResult;

enum PromiseState {
  Pending = 'pending',
  Fulfilled = 'fulfilled',
  Rejected = 'rejected',
}

let promiseId = 0;

function isQueuedPromise(value: unknown): value is Promise<unknown> {
  if (!__ROKU__) {
    return value instanceof Promise;
  }
  return value instanceof HsPromise && (value as { __hsAsyncPromise?: boolean }).__hsAsyncPromise === true;
}

function mixedRaceQueue(values: readonly unknown[]): Promise<void> | undefined {
  const firstIsQueued = isQueuedPromise(values[0]);
  for (let i = 1; i < values.length; i++) {
    if (isQueuedPromise(values[i]) === firstIsQueued) continue;
    if (__ROKU__) {
      hs_native_roku('if hs_isFunction(hs_async_resolved) then return hs_async_resolved(invalid)');
    }
    return Promise.resolve();
  }
  return undefined;
}

function runFinallyCallback(callback: () => unknown): HsPromise<unknown> | undefined {
  let cleanup: unknown;
  try {
    cleanup = callback();
  } finally {
    recycleOwnedClosureIfOwned(callback);
  }
  if (cleanup instanceof HsPromise) {
    return cleanup;
  }
  if (!__ROKU__) {
    if (cleanup instanceof Promise) {
      const nativePromise = cleanup;
      return new HsPromise((resolve, reject) => nativePromise.then(resolve, reject));
    }
  }
  return undefined;
}

/**
 * `HsPromise` is a custom implementation of a promise-like object.
 * It provides methods for handling asynchronous operations, including `then`, `catch`, and `finally`.
 */
export class HsPromise<T> {
  /**
   * The current state of the promise.
   */
  protected state: PromiseState = PromiseState.Pending;

  /**
   * The resolved value of the promise, if fulfilled.
   */
  protected value: T | null = null;

  /**
   * The reason for rejection, if the promise is rejected.
   */
  protected reason: any = null;

  /**
   * Callbacks to execute when the promise is fulfilled.
   */
  protected onFulfilledCallbacks: Array<(value: T) => void> = [];

  /**
   * Callbacks to execute when the promise is rejected.
   */
  protected onRejectedCallbacks: Array<(reason: any) => void> = [];

  /**
   * Creates a new `HsPromise` instance.
   * @param executor - A function that is executed immediately, with `resolve` and `reject` callbacks.
   */
  constructor(
    executor?: (
      resolve: (value?: T) => void,
      reject: (reason?: any) => void
    ) => void
  ) {
    if (executor) {
      try {
        executor(this.resolve.bind(this), this.reject.bind(this));
      } catch (error) {
        this.reject(error);
      }
      recycleOwnedClosureIfOwned(executor);
    }
  }

  /**
   * Resolves the promise with the specified value.
   * @param value - The value to resolve the promise with.
   */
  resolve(value?: T) {
    if (this.state !== PromiseState.Pending) {
      if (__ROKU__) {
        // A repeated bound resolver call also attaches a bridge reference.
        (this as HsPromise<T> & { __hsClosureInstance?: unknown }).__hsClosureInstance = undefined;
      }
      return;
    }
    this.state = PromiseState.Fulfilled;
    this.value = value!;
    const fulfilledCallbacks = this.onFulfilledCallbacks;
    const rejectedCallbacks = this.onRejectedCallbacks;
    this.onFulfilledCallbacks = [];
    this.onRejectedCallbacks = [];
    for (const callback of fulfilledCallbacks) {
      callback(value!);
      recycleOwnedClosureIfOwned(callback);
    }
    for (const callback of rejectedCallbacks) {
      recycleOwnedClosureIfOwned(callback);
    }
    if (__ROKU__) {
      // The bridge stores the active closure on its context. After settlement,
      // release that back-reference so completed promise chains can be freed.
      (this as HsPromise<T> & { __hsClosureInstance?: unknown }).__hsClosureInstance = undefined;
    }
  }

  /**
   * Rejects the promise with the specified reason.
   * @param reason - The reason for rejecting the promise.
   */
  reject(reason?: any) {
    if (this.state !== PromiseState.Pending) {
      if (__ROKU__) {
        // A repeated bound resolver call also attaches a bridge reference.
        (this as HsPromise<T> & { __hsClosureInstance?: unknown }).__hsClosureInstance = undefined;
      }
      return;
    }
    this.state = PromiseState.Rejected;
    this.reason = reason;
    const fulfilledCallbacks = this.onFulfilledCallbacks;
    const rejectedCallbacks = this.onRejectedCallbacks;
    this.onFulfilledCallbacks = [];
    this.onRejectedCallbacks = [];
    for (const callback of rejectedCallbacks) {
      callback(reason);
      recycleOwnedClosureIfOwned(callback);
    }
    for (const callback of fulfilledCallbacks) {
      recycleOwnedClosureIfOwned(callback);
    }
    if (__ROKU__) {
      // The bridge stores the active closure on its context. After settlement,
      // release that back-reference so completed promise chains can be freed.
      (this as HsPromise<T> & { __hsClosureInstance?: unknown }).__hsClosureInstance = undefined;
    }
  }

  /**
   * Attaches callbacks for the fulfillment and rejection of the promise.
   * @param onFulfilled - A callback to execute when the promise is fulfilled.
   * @param onRejected - A callback to execute when the promise is rejected.
   * @returns A new `HsPromise` that resolves or rejects based on the provided callbacks.
   */
  then<TResult>(
    onFulfilled?: (value: T) => TResult | HsPromise<TResult>,
    onRejected?: (reason: any) => TResult | HsPromise<TResult>
  ): HsPromise<TResult> {
    const chained = new HsPromise<TResult>(markClosurePoolOwned((resolve, reject) => {
      const handleFulfilled = markClosurePoolOwned((value: T) => {
        try {
          const result = onFulfilled
            ? onFulfilled(value)
            : (value as unknown as TResult);
          recycleOwnedClosureIfOwned(onFulfilled);
          recycleOwnedClosureIfOwned(onRejected);
          if (result instanceof HsPromise) {
            result.then(resolve, reject);
          } else {
            resolve(result);
          }
        } catch (error) {
          recycleOwnedClosureIfOwned(onFulfilled);
          recycleOwnedClosureIfOwned(onRejected);
          reject(error);
        }
      });

      const handleRejected = markClosurePoolOwned((reason: any) => {
        try {
          if (onRejected) {
            const result = onRejected(reason);
            recycleOwnedClosureIfOwned(onRejected);
            recycleOwnedClosureIfOwned(onFulfilled);
            if (result instanceof HsPromise) {
              result.then(resolve, reject);
            } else {
              resolve(result);
            }
          } else {
            recycleOwnedClosureIfOwned(onFulfilled);
            reject(reason);
          }
        } catch (error) {
          recycleOwnedClosureIfOwned(onRejected);
          recycleOwnedClosureIfOwned(onFulfilled);
          reject(error);
        }
      });

      if (this.state === PromiseState.Fulfilled) {
        handleFulfilled(this.value!);
        recycleOwnedClosureIfOwned(handleFulfilled);
        recycleOwnedClosureIfOwned(handleRejected);
      } else if (this.state === PromiseState.Rejected) {
        handleRejected(this.reason);
        recycleOwnedClosureIfOwned(handleFulfilled);
        recycleOwnedClosureIfOwned(handleRejected);
      } else {
        this.onFulfilledCallbacks.push(handleFulfilled);
        this.onRejectedCallbacks.push(handleRejected);
      }
    }));
    if (__ROKU__) {
      if (this.state !== PromiseState.Pending) {
        // A late handler restores the bridge reference after settlement cleanup.
        (this as HsPromise<T> & { __hsClosureInstance?: unknown }).__hsClosureInstance = undefined;
      }
    }
    return chained;
  }

  /**
   * Attaches a callback for when the promise is rejected.
   * @param onRejected - A callback to execute when the promise is rejected.
   * @returns A new `HsPromise` that resolves or rejects based on the provided callback.
   */
  catch(onRejected?: (reason: any) => T | HsPromise<T>): HsPromise<T> {
    return this.then(undefined, onRejected);
  }

  /**
   * Attaches a callback that is executed when the promise is settled, regardless of its outcome.
   * @param callback - A callback to execute when the promise is settled.
   * @returns A promise that preserves the original outcome after cleanup, or rejects if cleanup fails.
   */
  finally(callback: () => unknown): HsPromise<T> {
    return this.then<T>(
      (value) => {
        const cleanup = runFinallyCallback(callback);
        if (cleanup) return cleanup.then(() => value);
        return value;
      },
      () => {
        const cleanup = runFinallyCallback(callback);
        if (cleanup) return cleanup.then(() => this);
        return this;
      }
    );
  }

  /**
   * Returns a promise that is fulfilled with the given value.
   * If the value is already an HsPromise, it is returned directly.
   * @param value - The value to resolve the promise with, or an existing HsPromise.
   * @returns A promise resolved with the given value.
   */
  static resolve<T>(value?: T | HsPromise<T>): HsPromise<T> {
    if (value instanceof HsPromise) {
      return value;
    }
    return new HsPromise<T>((resolve) => {
      resolve(value as T);
    });
  }

  /**
   * Returns a promise that is rejected with the given reason.
   * @param reason - The reason for rejecting the promise.
   * @returns A promise rejected with the given reason.
   */
  static reject<T = never>(reason?: any): HsPromise<T> {
    return new HsPromise<T>((_, reject) => {
      reject(reason);
    });
  }

  /**
   * Returns a promise that fulfills with an array of results when all input promises fulfill.
   * Rejects if any one rejects.
   * @param values - An iterable (array) of promises or values.
   * @returns A promise that resolves with an array of results, or rejects if any input rejects.
   */
  static all<T extends readonly unknown[]>(
    values: T
  ): HsPromise<{ -readonly [P in keyof T]: Awaited<T[P]> }> {
    return new HsPromise<{ -readonly [P in keyof T]: Awaited<T[P]> }>((resolve, reject) => {
      if (values.length === 0) {
        return resolve([] as { -readonly [P in keyof T]: Awaited<T[P]> });
      }

      const results: any[] = [];
      const completedTaskCounter = { completedTasks: 0 };
      const totalCount = values.length;

      for (let i = 0; i < values.length; i++) {
        const promise = HsPromise.resolve(values[i]);
        promise.then(
          (value) => {
            results[i] = value;
            completedTaskCounter.completedTasks += 1;
            if (completedTaskCounter.completedTasks === totalCount) {
              resolve(results as { -readonly [P in keyof T]: Awaited<T[P]> });
            }
          },
          (reason) => {
            reject(reason);
          }
        );
      }
    });
  }

  /**
   * Returns a promise that settles (fulfills or rejects) as soon as the first input promise settles.
   * @param values - An iterable (array) of promises or values.
   * @returns A promise that settles with the first settled input promise.
   */
  static race<T extends readonly unknown[]>(values: T): HsPromise<Awaited<T[number]>> {
    return new HsPromise<Awaited<T[number]>>((resolve, reject) => {
      if (values.length === 0) {
        // Race with empty array never settles in standard Promise, but we'll reject for consistency
        return reject(new Error('Cannot race empty array of promises'));
      }

      const queue = mixedRaceQueue(values);
      const onValue = (value: unknown) => resolve(value as Awaited<T[number]>);
      for (const value of values) {
        if (isQueuedPromise(value)) {
          value.then(onValue, reject);
        } else if (!queue) {
          HsPromise.resolve(value).then(onValue, reject);
        } else if (value instanceof HsPromise) {
          value.then(
            (val) => { queue.then(() => onValue(val)); },
            (reason) => { queue.then(() => reject(reason)); }
          );
        } else {
          queue.then(() => onValue(value));
        }
      }
    });
  }

  /**
   * Returns a promise that fulfills with an array of objects describing the outcome of each input promise,
   * regardless of whether they fulfilled or rejected.
   * @param values - An iterable (array) of promises or values.
   * @returns A promise that always resolves with an array of settlement results.
   */
  static allSettled<T extends readonly unknown[]>(
    values: T
  ): HsPromise<Array<PromiseSettledResult<Awaited<T[number]>>>> {
    return new HsPromise<Array<PromiseSettledResult<Awaited<T[number]>>>>((resolve) => {
      if (values.length === 0) {
        return resolve([]);
      }

      const results: PromiseSettledResult<Awaited<T[number]>>[] = [];
      const completedTaskCounter = { completedTasks: 0 };
      const totalCount = values.length;

      for (let i = 0; i < values.length; i++) {
        const promise = HsPromise.resolve(values[i]);
        promise.then(
          (value) => {
            results[i] = { status: 'fulfilled', value: value as Awaited<T[number]> };
            completedTaskCounter.completedTasks += 1;
            if (completedTaskCounter.completedTasks === totalCount) {
              resolve(results);
            }
          },
          (reason) => {
            results[i] = { status: 'rejected', reason };
            completedTaskCounter.completedTasks += 1;
            if (completedTaskCounter.completedTasks === totalCount) {
              resolve(results);
            }
          }
        );
      }
    });
  }

  /**
   * Returns a promise that fulfills with the first fulfilled input promise.
   * Rejects with an AggregateError if all promises reject (or if the array is empty).
   * @param values - An iterable (array) of promises or values.
   * @returns A promise that resolves with the first fulfilled value, or rejects if all reject.
   */
  static any<T extends readonly unknown[]>(values: T): HsPromise<Awaited<T[number]>> {
    return new HsPromise<Awaited<T[number]>>((resolve, reject) => {
      if (values.length === 0) {
        return reject(new Error('Cannot call any() on empty array of promises'));
      }

      const errors: unknown[] = [];
      const rejectedTaskCounter = { rejectedTasks: 0 };
      const totalCount = values.length;

      for (let i = 0; i < values.length; i++) {
        const promise = HsPromise.resolve(values[i]);
        promise.then(
          (value) => {
            resolve(value as Awaited<T[number]>);
          },
          (reason) => {
            errors[i] = reason;
            rejectedTaskCounter.rejectedTasks += 1;
            if (rejectedTaskCounter.rejectedTasks === totalCount) {
              // All promises rejected - create AggregateError-like error
              const aggregateError: Error & { errors?: unknown[] } = new Error('All promises were rejected');
              aggregateError.errors = errors;
              reject(aggregateError);
            }
          }
        );
      }
    });
  }

  /**
   * Returns an object with a promise and its resolve/reject functions.
   * This method is not supported in HsPromise.
   * @throws Error indicating that withResolvers is not supported.
   */
  static withResolvers<T>(): {
    promise: HsPromise<T>;
    resolve: (value: T) => void;
    reject: (reason?: any) => void;
  } {
    throw new Error(
      'HsPromise.withResolvers() is not supported. Use new HsPromise((resolve, reject) => {...}) instead.'
    );
  }
}

/**
 * `PortPromise` extends `HsPromise` and integrates with a message port for resolving promises.
 * It implements the `ITickable` interface for periodic updates.
 */
export class PortPromise<T> extends HsPromise<T> implements ITickable {
  /**
   * The message port used for resolving the promise.
   */
  protected port: ISGROMessagePort;

  // The first timer tick can include time spent suspended before this request existed.
  private elapsed = CreateObject<ISGROTimespan>('roTimespan');
  private maxMs: number = 0;

  /**
   * A unique identifier for the promise.
   */
  id = '';

  /**
   * Injected timer service for managing periodic updates.
   */
  @inject({ eager: true }) protected timerService!: TimerService;

  /**
   * Creates a new `PortPromise` instance.
   * @param port - The message port to use for resolving the promise.
   * @param maxMs - The maximum time in milliseconds to wait for a message before rejecting the promise.
   */
  constructor(port: ISGROMessagePort, maxMs: number = 30000) {
    super();
    promiseId++;
    this.maxMs = maxMs;

    this.id = `PortPromise-${promiseId} with maxMs ${maxMs}`;
    this.port = port;
    this.elapsed.Mark();
    this.timerService.registerTickable(this);
  }

  /**
   * Periodic update method for checking the message port.
   * Resolves the promise when a message is received.
   */
  _tick(_delta?: number) {
    const message = this.port.GetMessage();
    if (message) {
      this.timerService.unregisterTickable(this);
      this.resolve(message);
    } else if (this.elapsed.TotalMilliseconds() >= this.maxMs) {
      console.error(`[PortPromise] ${this.id} timed out after ${this.maxMs} ms - no message received`);
      this.timerService.unregisterTickable(this);
      this.reject(new Error(`PortPromise ${this.id} timed out after ${this.maxMs} ms`));
    }
  }
}

/**
 * Helper function for creating a `PortPromise`.
 * @param port - The message port to use for resolving the promise.
 * @returns A new `PortPromise` instance.
 */
export function createPortPromise<T>(port: ISGROMessagePort, maxMs: number = 30000): PortPromise<T> {
  return new PortPromise(port, maxMs);
}

/**
 * Runs an array of tasks in parallel and resolves when all tasks are complete.
 * If any task fails, the entire operation is rejected.
 *
 * @param tasks - An array of functions that return a `HsPromise<any>`.
 * @returns A `HsPromise<any[]>` that resolves when all tasks are complete, or rejects if any task fails.
 */
export function runInParallel(
  tasks: Array<() => HsPromise<any>>
): HsPromise<any[]> {
  return new HsPromise<any[]>((resolve, reject) => {
    if (tasks.length === 0) {
      return resolve([]);
    }
    const completedTaskCounter = { completedTasks: 0 };
    const totalTasks = tasks.length;
    const results: any[] = [];

    for (const [index, task] of tasks.entries()) {
      console.debug('running parallel promises');
      task()
        .then((result) => {
          results[index] = result;
          completedTaskCounter.completedTasks += 1;
          if (completedTaskCounter.completedTasks === totalTasks) {
            resolve(results);
          }
        })
        .catch(reject);
    }
  });
}

/**
 * Runs an array of tasks sequentially, ensuring that each task starts only after the previous one has completed.
 *
 * @param tasks - An array of functions that return a `HsPromise`. Each function represents a task to be executed.
 * @returns A `HsPromise<void>` that resolves when all tasks have been completed sequentially.
 */
export function runSequentially(
  tasks: Array<() => HsPromise<any>>
): HsPromise<void> {
  return tasks.reduce((promiseChain, currentTask) => {
    console.info('Running next sequential task');
    return promiseChain.then(() => currentTask());
  }, new HsPromise<void>((resolve) => resolve()));
}
