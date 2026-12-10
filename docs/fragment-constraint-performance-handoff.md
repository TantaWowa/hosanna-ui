# Fragment Constraint Performance Handoff

## Context

The CollectionView fragment constraint comparison rigs exposed a large gap between:

- `CV Device Constraints`: fragment children laid out by constraint rules.
- `CV Device Constants`: equivalent fragment children laid out with fixed dimensions/translations.

The constrained path was slow enough on current iPhone hardware that it is not viable as-is for repeated CollectionView cells.

## Findings

1. `DynamicCell` reapplied computed values and constraints more often than needed.
   - Item bind path did data map, computed, constraints/content-height, computed again, then constraints again.
   - If the fragment status also changed, the status path then repeated computed and constraints.
   - Focused cells could therefore do layout for normal state and immediately redo layout for focused state.

2. Constraint results were not cached across fragment instances.
   - `AppConfig` caches resolved styles.
   - `ViewFragmentProvider` pools fragment instances.
   - Constraint write results were still recalculated for each fragment instance.

3. The current constraint evaluator is still expensive in a hot path.
   - It resolves string refs and edge names per rule.
   - It allocates write objects and update objects per rule.
   - It falls back through measurement paths when explicit fields are unavailable.
   - Some earlier work already improved explicit-size bounds by avoiding measurement when width and height are set.

4. Data binding and constraint bookkeeping are coupled.
   - `ViewFragmentProvider` puts constraint-participating nodes into `dataMapViewsById`.
   - `applyDataMap()` walks only views with non-empty `data`/`fn` maps (`getDataMapBindingViewIds` in `FragmentUtils.ts`); constraint refs remain in `dataMapViewsById` for layout.
   - Cell bind skips iterating constraint-only children that have no data/fn bindings.

5. `CV Device Constants` can still trigger web forced reflow while scrolling.
   - This rig has no fragment constraints, so those warnings are not caused by constraint measurement.
   - CollectionView scroll updates fragment root `translation` every frame.
   - On web, normal `WebSGGroup` translation is rendered as `left/top`, which is layout-affecting when many cells move.
   - A global `translate3d(...)` replacement was tried and reverted because other measurement/layout paths depend on normal group `left/top` semantics.

## Tackled

1. Removed duplicate `DynamicCell` constraint passes for the common bind path.
   - `changeRowHidden()` now applies data, then runs constraints once for the final status when possible.
   - If status differs, it delegates to `applyViewStatus()` so status style and constraint layout happen together.
   - The unconditional second computed/constraint pass was removed.

2. Added an opt-in shared constraint layout cache.
   - New style flag: `cacheFragmentConstraintLayout`.
   - New helper: `applyFragmentConstraintsWithLayoutCache(...)`.
   - Cache key is generated in `DynamicCell` / `FragmentView` from **`AppConfig.getStyleLayoutRevision()`** (invalidates on `setConfig` / `set` / `resetCache`), style key, cell size, status when needed, and computed values.
   - Cache hit applies captured node writes directly to the current fragment instance.
   - Cache is not used for `contentHeightAnchorViewId` styles yet.
   - Fixed a bug where non-content-height fragments still ran one uncached constraint pass before checking the cache. Cache-enabled fixed-size fragments now go straight to the layout cache.

3. Enabled the cache on `CollectionViewDeviceFragmentConstraintsRig`.
   - The rig’s layout depends on style key, cell width/height, and status.
   - It does not need per-item measured text geometry for its constraint rules.

4. Added a regression test for cached constraint layout reuse.

5. Avoided redundant CollectionView fragment translation writes.
   - `DynamicCell.renderAt()` skips assigning `translation` when the coordinates did not change.
   - A broader `WebSGGroup` transform-based movement change was reverted because it broke measurement/layout compatibility.

6. Sized the CV perf rig image URLs to the fragment dimensions.
   - The constants and constraints rigs no longer request every poster at 720x1280.
   - `loadWidth`/`loadHeight` still matter for layout/background sizing, but on web they do not rewrite remote URLs or downsample the browser fetch by themselves.

7. `applyDataMap` structural bind cost: iterates only views with non-empty `data`/`fn` maps (`getDataMapBindingViewIds`); constraint-only `dataMapViewsById` entries are skipped on cell bind.

8. Process-local layout replay store lives in `FragmentConstraintLayoutCache.ts` (decoupled from `FragmentConstraints.ts` so `AppConfig.resetCache()` can clear it without importing the full evaluator).

9. Constraint anchor refs are compiled once when the fragment is created (`compileConstraintPlan` in `FragmentConstraintPlan.ts`, attached on `IViewFragment.compiledConstraintPlan` by `ViewFragmentProvider`) so `applyFragmentConstraints` does not re-split dotted refs every pass.

## Roadmap checklist vs current implementation

This section maps an earlier performance roadmap to what the codebase actually does today.

### 1. “Measure constraints once, per cell key” (often assumed: cell size is the key)

**Partially true; cell size alone is not the cache key.**

- Shared layout replay: `applyFragmentConstraintsWithLayoutCache` (`FragmentConstraints.ts`) — first miss runs full constraints and captures writes into `FragmentConstraintLayoutCache`; hits replay `node.update` without re-running rules.
- Opt-in: `cacheFragmentConstraintLayout` on the fragment style. Key construction: `DynamicCell.getConstraintLayoutCacheKey` and `FragmentView.applyFragmentConstraintsAfterComputed`.
- **Key parts:** **`AppConfig.getStyleLayoutRevision()`** (first element; bumps on `setConfig` / `set` / `resetCache`), style key, `cellWidth` / `cellHeight`, optional `viewStatus` when the data map references focus (`fragmentDataMapReferencesFocus`), and **`stableComputedSignature(computed)`** (`FragmentComputed.ts`), which serializes all computed entries.
- Many cells at the same pixel size **do not** share one entry unless computed maps (and focus slice when applicable) match — intentional for correctness.
- Layout cache is **not** used when `contentHeightAnchorViewId` is set on the style.

### 2. “Apply constraints once to a fragment — never again”

**Partially true for the cached path.**

- On cache hit, the evaluator is skipped and cached geometry is replayed onto the **current pooled** fragment (`applyCachedConstraintLayout`).
- Call sites still invoke `applyFragmentConstraintsWithLayoutCache` each bind/status cycle; “never again” means full solve + measurement are skipped on hit, not that the helper is never called.
- Without the cache flag or on every miss, `applyFragmentConstraints` runs fully.

### 3. “Long-lived context + clearContext; memoize getBounds across lookups”

**Only within one constraint pass.**

- `IFragmentConstraintContext.boundsCacheByNodeId` memoizes `getNodeBounds` **during a single** `applyFragmentConstraints` call; it is reset at the start of each invocation.
- No reusable cross-invocation context API with `clearContext`.

### 4. “Split static constraints from dynamic constraints”

**Not a first-class split.**

- Single `dataMap.constraints` array; no separate static vs dynamic rule sets or “static once / dynamic every setData” pipeline.
- Approximation: replay cache behaves like static geometry for a stable key; key changes (computed, dimensions, etc.) force a miss and full re-apply.

### 5. “Optimize layout calculations — avoid map/forEach in hot paths”

**Partial in the evaluator.**

- Constraint application uses indexed `for` loops; compiled refs (`FragmentConstraintPlan.ts`) reduce per-pass parsing.
- Not a guarantee for all bind/callback paths.

### Summary

| Roadmap bullet | Implementation status |
|----------------|-------------------------|
| Measure once per key (size-only mental model) | **Done (tiered keys):** `geometry` vs `full` key mode; content-height final pass cached; opt-in via `cacheFragmentConstraintLayout`. |
| Apply once, never full solve again | **Done:** `lastAppliedLayoutCacheKey` skips replay; cache hit skips full solve. |
| Long-lived bounds context + clearContext | **Done:** `FragmentConstraintSession` reused per bind across static/dynamic passes. |
| Static vs dynamic constraint lists | **Done:** inferred split at style resolve; `applyStaticAndDynamicFragmentConstraints`. |
| Micro-style optimizations | **Done:** compiled edges + reusable update buffer in constraint hot path. |

## Benchmark and A/B (CI)

Commands:

```bash
npm run test:perf              # unit perf + A/B tests (not-ci, excluded from npm test)
npm run test:perf:export       # run benchmarks, write .tmp/fragment-constraint-benchmark-output.json
npm run test:perf:baseline     # record perf-baselines/fragment-constraints.json
npm run test:perf:ci           # run benchmarks + compare to baseline (fails on regression)
```

- Harness: `FragmentConstraintBenchmark.ts`, `FragmentConstraints.benchmark.export.test.ts`, `FragmentConstraints.ab.test.ts`, `scripts/run-fragment-constraint-benchmark.mjs`.
- CI compares **call counts strictly** (`getNodeBoundsCalls`, `applyFragmentConstraintsPasses`); **medianMs** allows **35%** tolerance (override with `FRAGMENT_CONSTRAINT_PERF_TOLERANCE_PERCENT`) because jsdom timing is noisy.
- Runtime A/B: `{ "fragmentPerf": { "instrumentation": true, "abMode": "cacheOnly" } }` — `abMode`: `off` | `cacheOnly` | `fullPipeline` (forces uncached path for device scroll comparison).

## Roadmap items 1–5 (implemented on branch)

| Item | Status | Key APIs |
|------|--------|----------|
| 1 Single measurement per key | Done | `cacheFragmentConstraintLayout`, `buildGeometryLayoutCacheKey` / `buildFullLayoutCacheKey`, content-height final pass cache |
| 2 Apply once per fragment | Done | `IViewFragment.lastAppliedLayoutCacheKey` — skip replay when key unchanged |
| 3 Long-lived context | Done | `FragmentConstraintSession` on `IFragmentConstraintContext.session` |
| 4 Static vs dynamic split | Done | `staticConstraints` / `dynamicConstraints`, `applyStaticAndDynamicFragmentConstraints` |
| 5 Hot-path ops | Done | Compiled edges on `ICompiledConstraintOps`, reusable `reusableConstraintUpdate` buffer |

## Remaining Work

1. Extend profiling use / dashboards as needed (baseline exists behind debug flags).
   - Implemented: `FragmentPerfInstrumentation.ts` + wiring from `BaseApp.loadDebugFlags` — enable `{ "fragmentPerf": { "instrumentation": true } }` in debug flags JSON.
   - Counters include `applyDataMap` / `applyFragmentComputed` / `applyFragmentConstraints` time and counts, cache hits/misses, rule count, `getNodeBounds`, measured bounds, `node.update`.

2. Split data-bound nodes from constraint-bound nodes.
   - Keep data map iteration limited to actual data/fn/view mappings.
   - Store constraint nodes separately for constraint lookup.
   - This should reduce bind overhead even without layout caching.

3. Deeper compiled constraint plans (optional).
   - **Done for anchors:** `FragmentConstraintPlan` resolves dotted refs once at fragment creation.
   - **Future:** tighter ops (e.g. enum-like edge/function dispatch), fewer allocations per rule if profiling warrants it.

4. Make cache invalidation explicit.
   - Current cache is process-local and key-based.
   - **`AppConfig.resetCache()`**, **`setConfig`**, and **`set`** advance **`getStyleLayoutRevision()`** (and clear the fragment constraint layout cache) so replay keys stay aligned after hot reload or partial style patches.
   - Constraint layout cache JSON keys include that revision as the first tuple element (`DynamicCell`, `FragmentView`).

5. Validate on devices.
   Test matrix:
   - `CV Device Constraints`, Images Off
   - `CV Device Constraints`, Images On
   - `CV Device Constants`, Images Off
   - `CV Device Constants`, Images On

   For each device:
   - Open rig fresh.
   - Scroll vertically through several rows.
   - Scroll horizontally across a row.
   - Capture logs with `logLevel=debug` once profiling logs exist.

6. Confirm pointer/touch focus update policy on target devices.
   - Web pointer scroll currently suppresses pointer focus feedback during wheel/touch movement and restores/commits after the scroll transaction settles.
   - Roku/TV key navigation should keep immediate focus indicator and cell status updates.
   - Mobile/touch should keep using deferred visual focus updates during drag/momentum; any future regressions should be fixed in the pointer scroll controller/transaction boundary, not in constraint layout.

7. Consider a scoped transform-based movement path for CollectionView cells only.
   - Do not globally change `WebSGGroup` translation away from `left/top`; existing measurement/layout code depends on that behavior.
   - A safer future direction is an explicit compositor-only wrapper or renderer flag for pooled CollectionView cell roots.
   - Validate against text measurement overlays, focus rings, rotation, scale centers, clipping, nine-patch backgrounds, and flex layout behavior.

8. Reduce debug log volume in render/list hot paths.
   - Several render and pooling paths still emit very chatty debug logs.
   - Device/browser profiling should compare debug logging on and off so logging overhead is not mistaken for renderer cost.

9. Continue auditing web SceneGraph renderers as production mobile targets.
   - `WebSGLabel` is the highest-risk renderer: wrapping/multiline/truncation still uses hidden DOM measurement and layout reads.
   - A trial change moved single-line label overflow/ellipsis to canvas measurement, but it broke measurement behavior and was reverted.
   - Possible future `WebSGLabel` optimization: introduce a measurement cache keyed by text/font/width/wrap/ellipsis settings, while preserving the DOM measurement contract.
   - `WebSGGroup` now guards repeated style writes so unchanged render fields do not keep touching CSSOM.
   - Possible future `WebSGPoster` optimization: avoid duplicate loading placeholder application and guard mechanical style writes.
   - `WebSGPoster` already avoids most content reloads, but nine-patch and loading/failed placeholder paths should be profiled separately.

## Notes

The layout cache is intentionally opt-in. It is safe for fixed-geometry cell styles like the CV device constraint rig. It should not be enabled blindly for styles whose constraints depend on measured text/content geometry or data-dependent child sizes.
