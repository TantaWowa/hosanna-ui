---
sidebar_position: 3
id: performance-optimizing-memory
title: Optimizing Memory
description: Find retained views, renderers, images, listeners, tasks, and over-sized pools.
---

# Optimizing Memory

Treat memory as ownership over time. A useful test repeatedly enters and leaves the same journey, then checks whether live views, pooled objects, images, tasks, and native resources reach a stable plateau.

## Common Retention Sources

- intervals, timeouts, and animation callbacks that survive a view;
- application-event, registry, network, or SceneGraph field subscriptions;
- async callbacks that retain a screen after its result is no longer relevant;
- navigation stacks and tab trees that intentionally retain logical views;
- unbounded image/data caches;
- pooled objects that are never released or are preloaded too aggressively;
- video, audio, Roku purchase, and dialog sessions whose owners never close them.

## Release View-Owned Work

Use `onUnmount()` for work whose lifetime is the mounted view, and call `super.onUnmount()`:

```typescript
private refreshTimer?: ReturnType<typeof setInterval>;
private unsubscribe?: () => void;

override onUnmount(): void {
  if (this.refreshTimer !== undefined) {
    clearInterval(this.refreshTimer);
    this.refreshTimer = undefined;
  }

  this.unsubscribe?.();
  this.unsubscribe = undefined;

  super.onUnmount();
}
```

Also cancel application-owned requests or guard their completion so a late result cannot update a reused or unmounted view. Do not rely on garbage collection to unregister native listeners.

Pooled classes have a second lifetime boundary. `onWillRelease()` should stop external work and drop references; `onWillReuse()` should restore the state required for the next owner. The framework restores its declared state defaults, but it cannot infer ownership of vendor objects, timers, or callbacks.

## Understand Hibernation

`hibernateView()` releases a view’s renderer tree while retaining its logical view and state; `wakeView()` recreates renderers and invalidates state for rendering. This can reduce renderer memory in deep navigation, but it is not equivalent to unmounting:

- view objects and app state remain alive;
- view-owned subscriptions remain the owner’s responsibility;
- wake-up has a recreation cost;
- state that assumes a continuously live renderer must be tested.

Prefer the measured AppConfig `aggregateViewHibernationPolicy` for supported navigation transitions over ad hoc calls throughout application code.

## Size Pools With Evidence

`NodePool` and `InstancePool` trade retained memory for fewer allocations. Check:

- whether free and total counts stabilize after repeated navigation;
- whether a class remains in use after its screen is gone;
- whether preloaded counts exceed the peak concurrent requirement;
- whether reused cells/views reset external and visual state correctly.

Hosanna DevTools’ Instance Pool diagnostics show pooled and in-use objects. Reduce preloads before disabling reuse; a lifecycle leak is usually made worse, not solved, by growing a pool.

## Images and Data

- Match decoded image dimensions to the rendered surface.
- Bound caches by entries or bytes and define an eviction owner.
- Release obsolete detail payloads, search results, and temporary downloads when navigation no longer needs them.
- Avoid keeping duplicate normalized, filtered, and presentation copies of large catalogs.
- Stream or page large data sets where the application contract permits it.

Compressed file size is not decoded memory. Compare memory while the same images are visible, after they leave the viewport, and after the owning screen is released.

## Diagnose a Suspected Leak

1. Use a production-like build and fixed data.
2. Record memory and pool counts before the journey.
3. Repeat enter/use/exit at least several times.
4. Allow normal asynchronous cleanup to settle.
5. Compare live views, in-use pool rows, image/cache entries, timers, and native sessions.
6. Remove one owner or cache at a time and repeat.
7. Verify on real low-memory hardware.

Browser heap snapshots can identify JavaScript retainers, but they do not prove SceneGraph or native renderer memory. Use the platform profiler or device memory tools for the renderer under test.

## Low-Memory Behavior

Roku runtime code subscribes to `roAppMemoryMonitor` events through `HosannaMemoryPressureManager` and forwards them to `MemoryPressureResponder`. On warning or critical pressure, the framework trims or clears idle entries in `InstancePool`, `NodePool`, `ViewFragmentProvider`, `FontManager`, `AppConfig`, `MeasurementUtils`, and `FragmentConstraintLayoutCache`, evicts unused fragment textures, hibernates off-screen aggregate views, drains the closure shell pool, and triggers a throttled garbage collection pass.

Application code should still define its own degradation policy: evict recreatable app caches, avoid starting optional background work, preserve the current user action, and recover without a relaunch where possible. Test low-memory handling together with navigation, images, and playback. Do not make a low-memory callback perform a large synchronous cleanup that creates a frame stall.

## Roku Reference-Counting Contract and Guardrails

BrightScript frees objects by reference count rather than tracing garbage collection, so reference cycles stay resident until explicit cycle collection runs. Follow these rules in Roku-targeted code:

- **Avoid `WeakMap` and `WeakSet`.** BrightScript has no weak references; `hsc` lowers `WeakMap` to a strong `Map` (`HS-1128`), keeping keys alive until explicitly deleted. Use `Map` or `Set` with cleanup in `onUnmount()` or `release()`.
- **Avoid self-capturing closures.** Never assign a closure onto an object property when it captures that same object, and avoid instance class-field arrow functions that capture `this` unless teardown clears the field to `undefined`. Prefer regular class methods and `@reuseClosures` on hot view builders such as `getViews()`.
- **Pair SceneGraph field observers.** Every `observeField`, `observeFieldScoped`, or `observeFieldScopedEx` call needs a matching `unobserveField` or `unobserveFieldScoped` in `onReleaseRenderer()`, `onUnmount()`, `release()`, or its one-shot callback.

`@tantawowa/hosanna-eslint-plugin` enforces these patterns in its `recommended` config through `weakmap-converted-to-map`, `no-self-capturing-closure-property`, `no-self-capturing-class-field-arrow`, `require-sg-observer-cleanup`, `subscription-cleanup`, and `no-fresh-callback-in-unsubscribe`.

## Running the Roku Soak Regression Gate

To verify zero orphaned BrightScript objects (`ORPHANED === 0`) and flat SceneGraph node and texture counts after warmup on physical hardware, run the repository soak script against a built Roku channel:

```bash
npm run bench:roku:memory -- \
  --app /path/to/your-roku-app \
  --source-root platforms/roku/src \
  --host "$ROKU_IP" \
  --password "$ROKU_DEVPASSWORD" \
  --warmup-cycles 1 \
  --iterations 3 \
  --output /tmp/roku-soak-report.json
```

The script collects post-warmup RAM, `sgnodes roots`, `sgnodes all`, `loaded_textures` (with `r2d2_bitmaps` fallback), and per-thread debugger `gc` and `bscs` snapshots, then exits non-zero if `ORPHANED > 0` or node/texture counts grow past configured thresholds. Pass `--scenario path/to/scenario.json` to drive custom navigation journeys and `--bsprof` on dev builds to capture `.bsprof` allocation data.
