# Roku long-lived memory contract

Hosanna UI apps run as long-lived channels on Roku hardware where RAM and texture memory are tight and certification checks long-session stability. BrightScript manages heap memory with reference counting rather than a tracing garbage collector, so any reference cycle, unpaired SceneGraph observer, or unbounded cache stays resident until the channel exits or an explicit cycle collection runs.

This document defines the memory rules for framework and application code, the static and unit-test guardrails that enforce them, and how to run the Roku soak regression gate on hardware.

## Why Roku leaks differently from browsers

On V8 or SpiderMonkey, unreachable object cycles are collected automatically and `WeakMap` entries disappear when their keys are collected. On Roku:

- BrightScript objects (`roAssociativeArray`, `roArray`, closures lowered by `hsc`) are freed immediately when their reference count drops to zero.
- Reference cycles keep counts above zero. They appear as `ORPHANED` objects in BrightScript debugger `gc` output and accumulate across screen transitions until `RunGarbageCollector()` runs.
- `WeakMap` and `WeakSet` have no weak-reference equivalent in BrightScript. The compiler converts `new WeakMap()` into a strong `Map` (`HS-1128`), so keys remain retained until explicitly deleted or cleared.
- SceneGraph nodes (`roSGNode`) and decoded textures live outside the BrightScript heap. An unobserved detached tree or a `Poster` whose `uri` was never cleared keeps native memory and texture bytes pinned even after the TypeScript view object is gone.

## Release teardown and back-reference breaking

Every transient view, row, cell, controller, and view model must leave an acyclic, detached object graph when released.

### Framework guarantees

- `BaseView.release()` unsubscribes `@onNotification` handlers, calls `onUnmount()`, recursively releases attached `subViews`, clears `subViews` and `children` maps, calls `unobserveObservableObjects()`, runs `clearReleasedReferences()`, and returns the view to `InstancePool`.
- `clearReleasedReferences()` drops `parent`, `viewOwner`, `aggregateView`, `state`, `pendingState`, `eventHandlers`, `activeAnimation`, `audioGuideItem.origin`, `activeStyle*`, parent-owned `viewModel` references, error registrations, and view-owned closure slots and render arenas (`releaseViewClosures()`).
- `NavControllerView.release()` also releases off-screen views in `viewStack` that `hideView()` detached from `subViews`.
- `TabControllerView.release()` also releases off-screen `NavControllerView` instances held in `activeViews`.
- `CollectionViewView.release()` cleans up rows, detaches from `CollectionViewDataSource` (including clearing `dataSource._collectionView`), unregisters from `TimerService`, and breaks back-references on `verticalFocusAnimationStrategy`, `eventDispatcher`, and `collectionViewFocusManager` (and its transition strategies). `CollectionViewView.onWillReuse()` reattaches those helpers when an instance is reused from `InstancePool`.

### Application rules

- Stop timers, intervals, and custom subscriptions in `onUnmount()` and call `super.onUnmount()`.
- Drop custom back-references and external handles in `onWillRelease()` for pooled rows, cells, and views, and restore initial state in `onWillReuse()`.
- Clear `this.viewModel` or rely on `adoptViewModel(vm, true)` so owned view models are disposed on unmount.

## Closures, `@reuseClosures`, and bounded closure pooling

The Hosanna compiler lowers TypeScript closures to BrightScript associative arrays carrying a `context` and captured `scope`.

- Do not assign a closure onto an object property when that closure captures the same object (`obj.fn = () => obj.x`). That creates an immediate `obj -> closure -> obj` cycle.
- Do not use instance class-field arrow functions that capture `this` (`private onSelect = () => { this.open(); }`) unless the class explicitly clears `this.onSelect = undefined` in `release()`, `onUnmount()`, or `dispose()`. Prefer regular class methods.
- Keep `getViews()` declarative. Start delayed work when the view mounts or from an event. Keep a single handle per operation, cancel the previous handle on restart and clear timers and intervals on teardown.
- For a control that belongs to the declaration, call a prototype method from the handler, for example `.onClick(() => this.refresh())`. Passing `this.refresh` directly loses its JavaScript receiver when the control calls it as a detached function.
- Register named fragment functions at app startup. A pooled fragment can retain the original function even after its provider entry is replaced. Read the current owner from the callback host each time or use fragment data directly.
- Annotate hot view methods such as `getViews()` with `@reuseClosures` when supported so the compiler reuses per-view closure slots (`__hsClosureSlots`) and double-buffered render arenas (`__hsRenderArena`) across re-renders instead of allocating fresh closure shells on every update.
- `BaseView.release()` and `onWillReuse()` wipe captured scope variables and contexts via `releaseViewClosures()`, and `MemoryPressureResponder` drains the runtime closure shell pool via `drainClosurePool()` on memory pressure.

## SceneGraph observer and texture hygiene

- Pair every `observeField`, `observeFieldScoped`, and `observeFieldScopedEx` call with `unobserveField` or `unobserveFieldScoped` in `onReleaseRenderer()`, `onUnmount()`, `release()`, or inside the one-shot callback itself.
- Keep `sgnodes roots` flat across navigation cycles. Do not leave detached SceneGraph nodes floating without a parent; return reusable nodes to `NodePool` or clear their children and references cleanly.
- Clear image URIs (`poster.uri = ''`) before releasing or parking unused textures so Roku can reclaim texture memory.

## Bounded pools and `roAppMemoryMonitor` pressure eviction

Framework pools and caches have finite idle limits and expose `setBounds()`, `trim()`, and `clear()`:

- `InstancePool` (per-class and total idle view/row caps)
- `NodePool` (per-node-type and total idle SceneGraph node caps)
- `ViewFragmentProvider` (per-style-key idle fragment caps plus `evictUnusedTextures()`)
- `FontManager`, `AppConfig` style cache, `MeasurementUtils` label cache, and `FragmentConstraintLayoutCache`

On Roku, `HosannaMemoryPressureManager` listens to `roAppMemoryMonitor` memory-level events and forwards them to `MemoryPressureResponder`. On warning or critical pressure, `MemoryPressureResponder`:

1. Trims or clears idle entries in `InstancePool`, `NodePool`, `ViewFragmentProvider`, `FontManager`, `AppConfig`, `MeasurementUtils`, and `FragmentConstraintLayoutCache`.
2. Evicts unused fragment textures.
3. Hibernates off-screen views in registered `NavControllerView` and `TabControllerView` instances.
4. Drains the closure shell pool via `drainClosurePool()`.
5. Triggers a throttled garbage collection pass via `ThrottledGarbageCollector`.

## Automated guardrails

### ESLint and compiler diagnostics

All rules below are enabled in `@tantawowa/hosanna-eslint-plugin`'s `recommended` config:

| Rule | Severity | What it catches |
| ---- | -------- | --------------- |
| `@hosanna-eslint/weakmap-converted-to-map` (`HS-1128`) | `warn` | `WeakMap` and `WeakSet` usage on Roku, which compiles to strong collections |
| `@hosanna-eslint/no-self-capturing-closure-property` | `error` | Assigning a closure to `obj.prop` or an object literal when the closure captures `obj` |
| `@hosanna-eslint/no-self-capturing-class-field-arrow` | `error` | Instance class-field arrow functions capturing `this` without teardown clearing |
| `@hosanna-eslint/no-view-capture-in-fragment-callback` | `error` | Named handlers that retain a view through the fragment provider |
| `@hosanna-eslint/require-sg-observer-cleanup` | `warn` | `observeField` / `observeFieldScoped` / `observeFieldScopedEx` without matching `unobserveField*` in the same class or module |
| `@hosanna-eslint/subscription-cleanup` | `warn` | `NotificationCenter` and `CollectionViewDataSource` subscriptions without reachable lifecycle cleanup |
| `@hosanna-eslint/no-fresh-callback-in-unsubscribe` | `error` | Creating a fresh arrow or `.bind()` inside `unsubscribe()` or `removeOnDataSourceChanged()` |

Run framework lint locally after bootstrapping the local toolchain:

```bash
npm run monorepo:bootstrap
npm run lint
```

### Vitest graph-cycle and global-retention helper

`test/memory/memoryGraphAssert.ts` provides reusable Vitest assertions for checking released objects without a Roku device:

- `findReferenceCycles(root, options)` and `assertNoReferenceCycles(root, options)` walk own data properties, arrays, `Map`s, and `Set`s to detect any remaining reference cycle and print the exact cycle path.
- `findRetainedGlobalReferences(targets, globals, options)` and `assertNoRetainedGlobalReferences(targets, globals, options)` run BFS from global registries (`NotificationCenter`, `TimerService`, `ViewManager`, `InstancePool`, observables, data sources) and report the shortest retention path to any released target.
- `collectGlobalContainerSingletons()` gathers IoC singletons from `GetGlobalAA().__hs_container` so cycle checks ignore shared framework services.

Run the release-graph regression suite:

```bash
npx vitest --run test/memory/release-graph.test.ts
```

## Running the Roku memory benchmark and soak gate

`scripts/roku-memory-soak.mjs` (exposed as `npm run bench:roku:memory`) drives a sideloaded Roku app over ECP (`:8060`), collects SceneGraph node and texture counts from the console (`:8080`), runs BrightScript debugger `gc` and `bscs` across every thread (`:8085`), and asserts post-warmup memory stability.

### Prerequisites

- A physical Roku device with Developer Mode enabled (reserve shared lab hardware through Device Deck before deploying).
- `ROKU_IP` and `ROKU_DEVPASSWORD` set in the environment or passed via `--host` and `--password`.
- A built Roku staging folder (defaults to `rigs/platforms/roku/src`).

### Example commands

Run against the built-in `rigs/` app:

```bash
npm --prefix rigs run build:roku
npm run bench:roku:memory -- \
  --host "$ROKU_IP" \
  --password "$ROKU_DEVPASSWORD" \
  --warmup-cycles 1 \
  --iterations 3 \
  --output /tmp/roku-soak-report.json
```

Run against an external consumer Roku app with a custom build command and navigation scenario:

```bash
npm run bench:roku:memory -- \
  --app /path/to/your-roku-app \
  --source-root platforms/roku/src \
  --build-cmd "npm run build:roku" \
  --scenario /path/to/soak-scenario.json \
  --host "$ROKU_IP" \
  --password "$ROKU_DEVPASSWORD" \
  --warmup-cycles 1 \
  --iterations 3 \
  --output /tmp/roku-soak-report.json
```

Run against an already-sideloaded dev channel without rebuilding or redeploying:

```bash
npm run bench:roku:memory -- \
  --skip-build \
  --skip-deploy \
  --host "$ROKU_IP" \
  --warmup-cycles 1 \
  --iterations 3
```

### Custom scenario JSON format

Pass `--scenario path/to/scenario.json` to drive app-specific screens:

```json
{
  "name": "browse-and-details-soak",
  "launchWaitSeconds": 12,
  "startupSteps": [
    { "key": "Select", "waitMs": 1500 }
  ],
  "cycleSteps": [
    { "key": "Down", "repeat": 2, "waitMs": 400 },
    { "key": "Select", "waitMs": 2000 },
    { "key": "Back", "waitMs": 1500 },
    { "key": "Up", "repeat": 2, "waitMs": 400 }
  ]
}
```

Each step supports either `{ "key": "<RokuEcpKey>", "repeat": 1, "waitMs": 400 }` or `{ "sleepMs": 2000 }`.

### Default soak gate thresholds

After warmup completes, the script captures a `post-warmup` baseline snapshot and one snapshot per measured iteration. By default it exits non-zero if any check fails:

| Check | Default limit | CLI override |
| ----- | ------------- | ------------ |
| `gc.orphaned` (max across all threads and snapshots) | `0` | `--max-orphaned <n>` |
| `sgnodes.roots.delta` (final minus post-warmup) | `<= 0` | `--max-sg-roots-delta <n>` |
| `sgnodes.all.delta` (final minus post-warmup) | `<= 25` | `--max-sg-all-delta <n>` |
| `loaded_textures.count.delta` (final minus post-warmup) | `<= 5` | `--max-texture-count-delta <n>` |
| `loaded_textures.bytes.delta` (final minus post-warmup) | `<= 2 MiB` | `--max-texture-bytes-delta-mib <n>` |
| `ram.delta_mib` (optional) | disabled | `--max-ram-delta-mib <n>` |

Pass `--no-assert` to collect and print metrics without failing the exit code. Pass `--bsprof` on dev builds to inject temporary BrightScript profiler manifest flags during sideloading, download the resulting `.bsprof` archive on exit, and summarize top memory allocators with `bsprof-cli`.

Keep JSON reports and `.bsprof` files outside Git (for example under `/tmp/` or `artifacts/`, which is gitignored).
