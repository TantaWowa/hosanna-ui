let testClosurePoolDrainHandler: (() => number) | undefined;

/**
 * Registers a non-Roku drain hook for unit tests verifying memory-pressure integration.
 */
export function setClosurePoolDrainHandlerForTests(handler: (() => number) | undefined): void {
  testClosurePoolDrainHandler = handler;
}

/**
 * Drains the thread-local BrightScript closure and scope pools on Roku.
 * Returns the number of drained shells (0 on non-Roku unless a test hook is registered).
 */
export function drainClosurePool(): number {
  if (__ROKU__) {
    hs_native_roku('if hs_isFunction(hs_closure_pool_drain) then return hs_closure_pool_drain()');
    hs_native_roku('return 0');
  }
  if (!__ROKU__) {
    if (testClosurePoolDrainHandler) {
      return testClosurePoolDrainHandler();
    }
    return 0;
  }
  return 0;
}

/**
 * Marks a framework-owned closure whose full lifetime is bounded and never escapes to callers
 * so explicit unsubscribe or one-shot completion can return its shell to the global pool.
 */
export function markClosurePoolOwned<T>(closure: T): T {
  if (closure === undefined) {
    return closure;
  }
  if (__ROKU__) {
    hs_native_roku('if hs_isFunction(hs_closure_mark_owned) then hs_closure_mark_owned(closure)');
  }
  return closure;
}

/**
 * Unconditionally recycles a closure exclusively owned by the caller (for example a freshly
 * bound notification handler stored only in internal tables). Never pass arbitrary user callbacks.
 */
export function recycleOwnedClosure(closure: unknown): void {
  if (closure === undefined) {
    return;
  }
  if (__ROKU__) {
    hs_native_roku('if hs_isFunction(hs_closure_recycle) then hs_closure_recycle(closure)');
  }
}

/**
 * Recycles a closure only if it was marked as owned for bounded-lifetime pooling
 * (`_hsSyncOwned`, `_hsOneShotOwned`, or `_hsPoolOwned`). Safe to call on mixed user/internal slots.
 */
export function recycleOwnedClosureIfOwned(closure: unknown): void {
  if (closure === undefined) {
    return;
  }
  if (__ROKU__) {
    hs_native_roku('if hs_isFunction(hs_closure_recycle_if_owned) then hs_closure_recycle_if_owned(closure)');
  }
}
