/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import jest from 'jest-mock';
import { runSequentially, HsPromise } from './Promises';
import { runInParallel } from './Promises';

describe('HsPromise', () => {
  beforeAll(() => {
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../hosanna-ui/async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  it('should resolve with the correct value', () => {
    const promise = new HsPromise<number>((resolve) => {
      setTimeout(() => resolve(42), 100);
    });

    return promise.then((value) => {
      expect(value).toBe(42);
    });
  });

  it('should reject with the correct reason', async () => {
    const promise = new HsPromise<number>((_, reject) => {
      setTimeout(() => reject('error'), 100);
    });

    // Using async/await to handle the promise directly
    try {
      await promise;
    } catch (reason) {
      expect(reason).toBe('error');
    }
  });

  it('should call onFulfilled callbacks when resolved', () => {
    const promise = new HsPromise<number>((resolve) => {
      setTimeout(() => resolve(42), 100);
    });

    const onFulfilled = jest.fn();

    return promise.then(onFulfilled).then(() => {
      expect(onFulfilled).toHaveBeenCalledWith(42);
    });
  });

  it('should call onRejected callbacks when rejected', async () => {
    const promise = new HsPromise<number>((_, reject) => {
      setTimeout(() => reject('error'), 100);
    });

    const onRejected = jest.fn(
      (reason: any) => reason as number | HsPromise<number>
    );

    try {
      await promise.catch(onRejected);
      expect(onRejected).toHaveBeenCalledWith('error');
    } catch (error) {
      console.error('Error:', error);
    } finally {
      console.debug('Test finished for rejection callback');
    }
  });

  it('should allow chaining of then calls', async () => {
    const promise = new HsPromise<number>((resolve) => {
      setTimeout(() => resolve(42), 100);
    });

    const result = await promise
      .then((value) => {
        expect(value).toBe(42);
        return value + 1;
      })
      .catch((error) => {
        console.error('Error:', error);
        return -1;
      })
      .finally(() => {
        console.debug('Test finished for chaining of then calls');
      })
      .then((value) => {
        expect(value).toBe(43);
        return value + 10;
      })
      .then((value) => {
        expect(value).toBe(53);
        return value;
      });

    expect(result).toBe(53); // Final check to confirm the result is as expected
  });

  describe.each(['resolve', 'reject'] as const)('finally after %s', (settle) => {
    const original = { id: 1 };
    const failure = new Error('cleanup failed');

    it('ignores plain return values and successful cleanup results', () => {
      const source = HsPromise[settle](original);
      const onValue = vi.fn();
      const onError = vi.fn();
      source.finally(() => 7).then(onValue, onError);
      source.finally(() => HsPromise.resolve(7)).then(onValue, onError);
      expect(settle === 'resolve' ? onValue.mock.calls : onError.mock.calls).toEqual([[original], [original]]);
      expect(settle === 'resolve' ? onError : onValue).not.toHaveBeenCalled();
    });

    it('replaces the original outcome with a thrown or rejected cleanup error', async () => {
      const source = HsPromise[settle](original);
      await expect(Promise.resolve(source.finally(() => { throw failure; }))).rejects.toBe(failure);
      await expect(Promise.resolve(source.finally(() => HsPromise.reject(failure)))).rejects.toBe(failure);
    });

    it('waits for native async cleanup in the emulator', async () => {
      const source = HsPromise[settle](original);
      const preserved = Promise.resolve(source.finally(async () => 7));
      if (settle === 'resolve') await expect(preserved).resolves.toBe(original);
      else await expect(preserved).rejects.toBe(original);
      const chain = source.finally(async () => {
        await Promise.resolve();
        throw failure;
      });
      await expect(Promise.resolve(chain)).rejects.toBe(failure);
    });
  });

  describe('runSequentially', () => {
    it('should run tasks sequentially and resolve when all tasks are complete', async () => {
      const task1 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );
      const task2 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );
      const task3 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );

      await runSequentially([task1, task2, task3]);

      expect(task1).toHaveBeenCalled();
      expect(task2).toHaveBeenCalled();
      expect(task3).toHaveBeenCalled();
    });

    it('should reject if any task fails', async () => {
      const task1 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );
      const task2 = jest.fn(
        () =>
          new HsPromise<void>((_, reject) =>
            setTimeout(() => reject('error'), 100)
          )
      );
      const task3 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );

      try {
        await runSequentially([task1, task2, task3]);
      } catch (reason) {
        expect(reason).toBe('error');
      }

      expect(task1).toHaveBeenCalled();
      expect(task2).toHaveBeenCalled();
      expect(task3).not.toHaveBeenCalled();
    });

    it('should handle an empty array of tasks', async () => {
      await runSequentially([]).then(() => {
        expect(true).toBe(true); // Ensure the test completes
      });
    });
  });

  describe('runInParallel', () => {
    it('should run tasks in parallel and resolve when all tasks are complete', async () => {
      const task1 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );
      const task2 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );
      const task3 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );

      await runInParallel([task1, task2, task3]);

      expect(task1).toHaveBeenCalled();
      expect(task2).toHaveBeenCalled();
      expect(task3).toHaveBeenCalled();
    });

    it('should reject if any task fails', async () => {
      const task1 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );
      const task2 = jest.fn(
        () =>
          new HsPromise<void>((_, reject) =>
            setTimeout(() => reject('error'), 100)
          )
      );
      const task3 = jest.fn(
        () => new HsPromise<void>((resolve) => setTimeout(resolve, 100))
      );

      try {
        await runInParallel([task1, task2, task3]);
      } catch (reason) {
        expect(reason).toBe('error');
      }

      expect(task1).toHaveBeenCalled();
      expect(task2).toHaveBeenCalled();
      expect(task3).toHaveBeenCalled();
    });

    it('should handle an empty array of tasks', async () => {
      await runInParallel([]).then(() => {
        expect(true).toBe(true); // Ensure the test completes
      });
    });

    it('should resolve with results in the correct order', async () => {
      const task1 = jest.fn(
        () =>
          new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100))
      );
      const task2 = jest.fn(
        () =>
          new HsPromise<number>((resolve) => setTimeout(() => resolve(2), 50))
      );
      const task3 = jest.fn(
        () =>
          new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150))
      );

      let results: number[] = [];

      await runInParallel([task1, task2, task3]).then((response) => {
        results = response;
      });

      expect(results).toEqual([1, 2, 3]);
    });
  });

  describe('HsPromise.resolve()', () => {
    it('should resolve with a value', async () => {
      const promise = HsPromise.resolve(42);
      const result = await promise;
      expect(result).toBe(42);
    });

    it('should resolve with undefined', async () => {
      const promise = HsPromise.resolve(undefined);
      const result = await promise;
      expect(result).toBeUndefined();
    });

    it('should resolve with a string', async () => {
      const promise = HsPromise.resolve('hello');
      const result = await promise;
      expect(result).toBe('hello');
    });

    it('should resolve with an object', async () => {
      const obj = { foo: 'bar' };
      const promise = HsPromise.resolve(obj);
      const result = await promise;
      expect(result).toEqual(obj);
    });

    it('should return the same promise if value is already an HsPromise', async () => {
      const originalPromise = new HsPromise<number>((resolve) => {
        setTimeout(() => resolve(100), 50);
      });
      const resolvedPromise = HsPromise.resolve(originalPromise);
      expect(resolvedPromise).toBe(originalPromise);
      const result = await resolvedPromise;
      expect(result).toBe(100);
    });

    it('should resolve with an array', async () => {
      const arr = [1, 2, 3];
      const promise = HsPromise.resolve(arr);
      const result = await promise;
      expect(result).toEqual(arr);
    });
  });

  describe('HsPromise.reject()', () => {
    it('should reject with a reason', async () => {
      const promise = HsPromise.reject('error');
      try {
        await promise;
        expect.fail('Should have rejected');
      } catch (reason) {
        expect(reason).toBe('error');
      }
    });

    it('should reject with an Error object', async () => {
      const error = new Error('test error');
      const promise = HsPromise.reject(error);
      try {
        await promise;
        expect.fail('Should have rejected');
      } catch (reason) {
        expect(reason).toBe(error);
      }
    });

    it('should reject with undefined', async () => {
      const promise = HsPromise.reject(undefined);
      try {
        await promise;
        expect.fail('Should have rejected');
      } catch (reason) {
        expect(reason).toBeUndefined();
      }
    });
  });

  describe('HsPromise.all()', () => {
    it('should resolve with array of results when all promises resolve', async () => {
      const p1 = HsPromise.resolve(1);
      const p2 = HsPromise.resolve(2);
      const p3 = HsPromise.resolve(3);
      const result = await HsPromise.all([p1, p2, p3]);
      expect(result).toEqual([1, 2, 3]);
    });

    it('should resolve with array when mixing promises and values', async () => {
      const p1 = HsPromise.resolve(1);
      const p2 = 2;
      const p3 = HsPromise.resolve(3);
      const result = await HsPromise.all([p1, p2, p3]);
      expect(result).toEqual([1, 2, 3]);
    });

    it('should reject if any promise rejects', async () => {
      const p1 = HsPromise.resolve(1);
      const p2 = HsPromise.reject('error');
      const p3 = HsPromise.resolve(3);
      try {
        await HsPromise.all([p1, p2, p3]);
        expect.fail('Should have rejected');
      } catch (reason) {
        expect(reason).toBe('error');
      }
    });

    it('should handle empty array', async () => {
      const result = await HsPromise.all([]);
      expect(result).toEqual([]);
    });

    it('should preserve order of results', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = new HsPromise<number>((resolve) => setTimeout(() => resolve(2), 50));
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      const result = await HsPromise.all([p1, p2, p3]);
      expect(result).toEqual([1, 2, 3]);
    });
  });

  describe('HsPromise.race()', () => {
    it('uses input order for ready async results, legacy promises and plain values', async () => {
      const load = async () => 1;
      const legacy = HsPromise.resolve(2);
      for (const other of [legacy, 2]) {
        const first = vi.fn();
        const second = vi.fn();
        HsPromise.race([load(), other]).then(first);
        HsPromise.race([other, load()]).then(second);
        await Promise.resolve();
        expect(first).toHaveBeenCalledExactlyOnceWith(1);
        expect(second).toHaveBeenCalledExactlyOnceWith(2);
      }
    });

    it('picks the first plain value over a still pending async result', async () => {
      const pending = new Promise<number>(() => undefined);
      const data = { __hsAsyncPromise: true };
      const result = await HsPromise.race([pending, data, 2]);
      expect(result).toBe(data);
    });

    it('treats a sparse entry as a plain undefined value in its original position', async () => {
      const inputs = new Array<Promise<number> | undefined>(2);
      inputs[0] = Promise.resolve(1);
      expect(await HsPromise.race(inputs)).toBe(1);
    });

    it('forwards the first ready rejection and observes losing rejections', async () => {
      const error = new Error('load failed');
      const legacy = HsPromise.resolve(2);
      const rejected = HsPromise.race([Promise.reject(error), legacy]);
      const fulfilled = HsPromise.race([legacy, Promise.reject(error)]);
      await expect(Promise.resolve(rejected)).rejects.toBe(error);
      expect(await fulfilled).toBe(2);
    });

    it.each([true, false])('preserves later settlement order with async first = %s', async (asyncFirst) => {
      let finish!: (value: number) => void;
      const pending = new Promise<number>((resolve) => { finish = resolve; });
      const legacy = new HsPromise<number>();
      const onValue = vi.fn();
      const onError = vi.fn();
      HsPromise.race([pending, legacy]).then(onValue, onError);
      expect(onValue).not.toHaveBeenCalled();
      if (asyncFirst) finish(1);
      legacy.reject('failed');
      if (!asyncFirst) finish(1);
      await Promise.resolve();
      expect(onValue.mock.calls).toEqual(asyncFirst ? [[1]] : []);
      expect(onError.mock.calls).toEqual(asyncFirst ? [] : [['failed']]);
    });

    it('keeps legacy-only race callbacks synchronous', () => {
      const onValue = vi.fn();
      HsPromise.race([new HsPromise<number>(), 3]).then(onValue);
      expect(onValue).toHaveBeenCalledExactlyOnceWith(3);
    });

    it('should resolve with first resolved promise', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = new HsPromise<number>((resolve) => setTimeout(() => resolve(2), 50));
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      const result = await HsPromise.race([p1, p2, p3]);
      expect(result).toBe(2);
    });

    it('should reject with first rejected promise', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = new HsPromise<number>((_, reject) => setTimeout(() => reject('error'), 50));
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      try {
        await HsPromise.race([p1, p2, p3]);
        expect.fail('Should have rejected');
      } catch (reason) {
        expect(reason).toBe('error');
      }
    });

    it('should work with mixed promises and values', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = 2; // immediate value
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      const result = await HsPromise.race([p1, p2, p3]);
      expect(result).toBe(2);
    });

    it('should reject on empty array', async () => {
      try {
        await HsPromise.race([]);
        expect.fail('Should have rejected');
      } catch (error: any) {
        expect(error.message).toContain('empty array');
      }
    });
  });

  describe('HsPromise.allSettled()', () => {
    it('should resolve with all outcomes when all resolve', async () => {
      const p1 = HsPromise.resolve(1);
      const p2 = HsPromise.resolve(2);
      const p3 = HsPromise.resolve(3);
      const result = await HsPromise.allSettled([p1, p2, p3]);
      expect(result).toEqual([
        { status: 'fulfilled', value: 1 },
        { status: 'fulfilled', value: 2 },
        { status: 'fulfilled', value: 3 },
      ]);
    });

    it('should resolve with all outcomes when some reject', async () => {
      const p1 = HsPromise.resolve(1);
      const p2 = HsPromise.reject('error');
      const p3 = HsPromise.resolve(3);
      const result = await HsPromise.allSettled([p1, p2, p3]);
      expect(result).toEqual([
        { status: 'fulfilled', value: 1 },
        { status: 'rejected', reason: 'error' },
        { status: 'fulfilled', value: 3 },
      ]);
    });

    it('should resolve with all outcomes when all reject', async () => {
      const p1 = HsPromise.reject('error1');
      const p2 = HsPromise.reject('error2');
      const p3 = HsPromise.reject('error3');
      const result = await HsPromise.allSettled([p1, p2, p3]);
      expect(result).toEqual([
        { status: 'rejected', reason: 'error1' },
        { status: 'rejected', reason: 'error2' },
        { status: 'rejected', reason: 'error3' },
      ]);
    });

    it('should handle empty array', async () => {
      const result = await HsPromise.allSettled([]);
      expect(result).toEqual([]);
    });

    it('should preserve order of results', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = new HsPromise<number>((_, reject) => setTimeout(() => reject('error'), 50));
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      const result = await HsPromise.allSettled([p1, p2, p3]);
      expect(result).toEqual([
        { status: 'fulfilled', value: 1 },
        { status: 'rejected', reason: 'error' },
        { status: 'fulfilled', value: 3 },
      ]);
    });
  });

  describe('HsPromise.any()', () => {
    it('should resolve with first fulfilled promise', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = new HsPromise<number>((resolve) => setTimeout(() => resolve(2), 50));
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      const result = await HsPromise.any([p1, p2, p3]);
      expect(result).toBe(2);
    });

    it('should resolve with first fulfilled even if others reject', async () => {
      const p1 = new HsPromise<number>((_, reject) => setTimeout(() => reject('error1'), 50));
      const p2 = new HsPromise<number>((resolve) => setTimeout(() => resolve(2), 100));
      const p3 = new HsPromise<number>((_, reject) => setTimeout(() => reject('error3'), 150));
      const result = await HsPromise.any([p1, p2, p3]);
      expect(result).toBe(2);
    });

    it('should reject if all promises reject', async () => {
      const p1 = HsPromise.reject('error1');
      const p2 = HsPromise.reject('error2');
      const p3 = HsPromise.reject('error3');
      try {
        await HsPromise.any([p1, p2, p3]);
        expect.fail('Should have rejected');
      } catch (error: any) {
        expect(error.message).toContain('All promises were rejected');
        expect(error.errors).toEqual(['error1', 'error2', 'error3']);
      }
    });

    it('should reject on empty array', async () => {
      try {
        await HsPromise.any([]);
        expect.fail('Should have rejected');
      } catch (error: any) {
        expect(error.message).toContain('empty array');
      }
    });

    it('should work with mixed promises and values', async () => {
      const p1 = new HsPromise<number>((resolve) => setTimeout(() => resolve(1), 100));
      const p2 = 2; // immediate value
      const p3 = new HsPromise<number>((resolve) => setTimeout(() => resolve(3), 150));
      const result = await HsPromise.any([p1, p2, p3]);
      expect(result).toBe(2);
    });
  });

  describe('HsPromise.withResolvers()', () => {
    it('should throw error indicating not supported', () => {
      expect(() => {
        HsPromise.withResolvers();
      }).toThrow('HsPromise.withResolvers() is not supported');
    });

    it('should include suggestion in error message', () => {
      try {
        HsPromise.withResolvers();
        expect.fail('Should have thrown');
      } catch (error: any) {
        expect(error.message).toContain('new HsPromise');
      }
    });
  });
});
