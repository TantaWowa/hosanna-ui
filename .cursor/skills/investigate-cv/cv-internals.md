# CollectionView Internals — Debugging Reference

## Core State Machine (CollectionView.ts)

| State | Type | Meaning |
|-------|------|---------|
| `virtualY` | number | Current vertical scroll position |
| `targetVirtualY` | number | Target scroll position (animation destination) |
| `focusedIndices` | [row, item] | Currently focused row and cell |
| `isAnimating` | boolean | Vertical animation between rows in progress |
| `firstVisibleRow` / `lastVisibleRow` | number | Viewport row bounds |
| `blockKeyEvents` | boolean | True during animation, prevents input |

### Navigation: Jump vs Scroll
- **`jumpToRow()`**: Instant — sets `isAnimating=false`, renders immediately
- **`scrollToRow()`**: Animated — sets `isAnimating=true`, interpolates `virtualY` each tick
- **Row-level animation**: Horizontal movement within a row (floating focus). CV reports `isAnimating=true` but `virtualY` doesn't change — this is normal, not stuck.

### Animation Loop (tick → animateBetweenIndices)
```
percentToNextRow = clamp(currentTimeToNextRow / timeToNextRow, 0, 1)
easing: percentToNextRow = 1 - (1 - percent)^2.5  (single-row)
virtualY = cachedStart + (cachedTarget - cachedStart) * percentToNextRow
Completion: when percentToNextRow >= 1 AND virtualY === targetY
```

### Viewport Calculation
```
firstVisibleRow = findFirstVisibleRow(virtualY) - 1  (buffer)
lastVisibleRow = accumulate row heights until >= viewportHeight
Row visible if: row.bottom > virtualY AND row.top < virtualY + viewportHeight
```

---

## Row Types

### HorizontalRow
- Horizontal carousel. Supports `isVariableWidth` (custom cell widths via callback).
- Horizontal focus animation is configured via `focusSettings.horizAnimSettings` (`RowFocusAnimationStrategy`: `fixed`, `floating`, `hybrid`) and implemented by `IHorizontalFocusAnimationStrategy` on the row (`BaseCollectionViewRow.focusAnimationStrategy`).
- **Fixed**: row scrolls so the focused cell moves horizontally.
- **Floating**: indicator moves over cells; row scrolls only when the next cell would leave `floatingFocusAreaWidth`.
- **Hybrid**: fixed-style scroll until the last item can sit in the floating focus area, then floating-style behavior at the end.

### GridRow
- Multi-column grid. Uses floating focus animation strategy for focus-indicator translation; horizontal cell layout is computed in `GridRow.getFocusInfo` (CollectionView handles vertical scroll).
- Height: `headerHeight + ceil(items/numCols) * (cellHeight + spacing) - spacing`
- CV handles vertical scroll; row only animates focus indicator.

### CustomViewRow
- Container for a custom Hosanna view (not cells).
- **Lifecycle**: mount → onEnterScreen (wake from hibernation + reattach renderer) → onExitScreen (detach renderer)
- **Common bug**: View doesn't reattach after scroll-away-and-back. Check `rendererAttached` and `viewPhase`.

### ListRow
- Vertical single-item list. Rarely used.

### Sticky Rows
- Rendered in separate `stickyRowsContainer`, not scrolled with main content.
- `virtualY` unchanged when targeting sticky row.
- Header chain reconciliation manages which rows stick/unstick.
- **Bug pattern**: Sticky row content disappears when focus moves — clipping rect or container mismatch.

---

## Cell Lifecycle

### Creation → Content → Recycling
```
instancePool.get(styleKey, DynamicCell)
  → cell.setContent(row, item)
    → if isSameRowItem(old, new) && isSameContainer(row): SKIP (no update)
    → else: changeRowHidden(item)
      → fragment swap if style changed
      → applyDataMap(fragment, item)  — binds data to visual fields
      → applyViewStatus()
  → cell.renderAt(x, y)

On exit:
  instancePool.release(cell) → recycle() → releaseFragment() → pool
```

### Key Skip Condition (stale data root cause)
`setContent()` skips update when `item.id === oldItem.id && fragment parent === row.container`. If item content changed but ID didn't, cell shows old data.

### recycle() vs reset()
- **reset()**: Clears item/row/index, sets status to Normal. Keeps fragment.
- **recycle()**: Calls reset() + releases fragment to pool. Called on `instancePool.release()`.

---

## View Fragment Provider

### Fragment Lifecycle
```
getViewFragmentByStyleKey(styleKey)
  → check pool by styleKey → pop if available
  → else: create from app.config.json style definition
  → registerFragmentInUse()

releaseFragment(fragment)
  → unregisterFragmentInUse()
  → push to pool by styleKey

markFragmentForRemoval(fragment) → add to removal queue
synchronizeRemovedViews() → removeChild() from SG tree
```

### Data Binding (applyDataMap)
- Maps `${data.fieldName}` in config to `item.fieldName`
- Uses `fragment.dataMapViewsById` to find target SG nodes
- Function mappings via `fragment.specificViewCallbacks`
- **Failure modes**: Missing view in dataMapViewsById (silent skip), path doesn't resolve (undefined)

---

## Data Source (CollectionViewDataSource)

### Change Processing
```
onDataSourceChanged(changes)
  → _isProcessingChanges = true
  → processDataSourceChanges(changes)
  → drain loop: while _pendingChanges.length > 0 (max 50 iterations)
  → _isProcessingChanges = false
```

### Key Change Types
| Change | What Happens |
|--------|-------------|
| SetInitialData | Full initialization, focus reset |
| AddRow | Mount new row, adjust indices |
| AddItemsToRow | Update row items, recalc layout |
| OnContentReady | Remote data loaded, replace loading placeholders |
| RemoveItemsFromRow | Clamp focusedIndex if needed |
| Clear | Remove all rows, reset state |

---

## Pooling

### InstancePool (cells)
- Keyed by `styleKey` (e.g., "cells.regular")
- `get()` → pop from pool or create new → `onWillReuse()` hook
- `release()` → `onWillRelease()` hook → push to pool
- **Exhaustion**: logs "cannot render - ran out of cells"

### NodePool (SG nodes)
- Keyed by `node.subtype()` (e.g., "Label", "Rectangle")
- On get: reset to `pristineDefaults` then apply initialState
- On release: removeChild from parent, appendChild to off-screen holder

---

## MCP Tool → Diagnosis Guide

### For each issue type, use this investigation flow:

#### Row Vanished (cells disappeared while in viewport)
```
1. trace_cv_rows({ keys: ["<key>"], row_indices: [<rowIndex>] })
   → Check: did onExitScreen fire? Was onEnterScreen called on return?
   
2. inspect_lifecycle({ _hid: "<rowHid>" })
   → Check: viewPhase (should be 2=mounted), rendererAttached (should be true)

3. diff_state({ keys: ["<key>"], watch_cv_rows: [<rowIndex>], timeline: true })
   → Check: isOnScreen transition, height changes, translation jumps

4. Read source: Check row's onExitScreen() — does it release cells prematurely?
   For CustomViewRow: Check hibernation/wake in onEnterScreen()
```

#### Cell Shows Wrong/Stale Data
```
1. validate_data({ cv_hid: "<cvHid>", row_index: <row>, cell_index: <cell> })
   → Check: configBindings vs itemFields — any mismatches?
   
2. get_collection_view_slice({ row_index: <row>, cell_index: <cell>, scope: "cell" })
   → Check: cellContentId, cellTitle, item fields — does data match expectations?

3. Read source: Check if isSameRowItem() is causing skipped updates
   Check DynamicCell.changeRowHidden() — is fragment being swapped correctly?
```

#### Row at Wrong Position / Gap / Overlap
```
1. diff_state({ keys: ["Down"], watch_cv_rows: [<row-1>, <row>, <row+1>], timeline: true })
   → Check: Δy between consecutive rows, height values
   → Compare: row.translation[1] + row.height should ≈ nextRow.translation[1]

2. get_collection_view()
   → Check: row heights, totalRowCount, any missing rows

3. Read source: Check invalidateRowLayout() — is it called after height changes?
   Check row.getHeight() — does it return correct value?
```

#### Focus Jumped Unexpectedly
```
1. get_state()
   → Check: current focusedRowIndex/focusedItemIndex vs expected

2. diff_state({ keys: ["Down"], timeline: true })
   → Check: per-key focus changes — which key caused the jump?

3. get_collection_view()
   → Check: are intermediate rows hidden/disabled (isHidden, canReceiveFocus)?

4. Read source: Check row.focusStrategy — FocusOnPreviousItem vs FocusOnFirstItem
```

#### Animation Stuck (isAnimating=true, virtualY stable)
```
1. First distinguish: is it horizontal row animation or vertical CV stuck?
   → If focusedItemIndex is changing but focusedRowIndex isn't: HORIZONTAL (normal)
   → If neither changes: STUCK

2. trace_cv_rows({ keys: ["Down"] })
   → Check: row lifecycle events — is tick registered?

3. diff_state({ keys: ["Down"], animation_frames: true })
   → Check: is virtualY changing between frames? Or stuck at same value?

4. Read source: Check CollectionView._tick() → animateBetweenIndices()
   Check: is timerService.registerTickable() called?
   Check: is completion condition reachable (percentToNextRow >= 1)?
```

#### CustomViewRow Not Rendering After Scroll Back
```
1. trace_cv_rows({ keys: ["Back"], handlers: ["hibernateView", "wakeView"] })
   → Check: did wakeView fire? Did rendererAttached change to true?

2. inspect_lifecycle({ _hid: "<customViewRowHid>" })
   → Check: viewPhase should be 2, rendererAttached should be true
   → CRITICAL: viewPhase=2 + rendererAttached=false = hibernation bug

3. Read source: CustomViewRow.onEnterScreen()
   → Check: wakeCustomViewIfHibernating() called?
   → Check: reattachCustomViewIfNeeded() called?
```

#### Empty Cell / Missing Data
```
1. validate_data({ cv_hid: "<cvHid>", row_index: <row>, cell_index: <cell> })
   → Check: mismatches between template bindings and item fields

2. get_collection_view_slice({ row_index: <row>, scope: "row" })
   → Check: renderedCellCount vs numberOfItems
   → Check: cell.cellTitle, cell.cellContentId — empty or wrong?

3. Read source: Check fragment style in app.config.json
   → Does ${data.title} exist in the item? Or is the field named differently?
```

---

## Key Source Files

| File | What to Check |
|------|--------------|
| `src/hosanna-list/CollectionView.ts` | State machine, animation loop, viewport culling, data source drain |
| `src/hosanna-list/BaseCollectionViewRow.ts` | Row base: item animation, focus strategies, onEnterScreen/onExitScreen |
| `src/hosanna-list/focusStrategies/Horizontal*FocusAnimationStrategy.ts` | Fixed / floating / hybrid horizontal scroll and focus translation |
| `src/hosanna-list/HorizontalRow.ts` | Horizontal layout, variable width, `horizAnimSettings` |
| `src/hosanna-list/GridRow.ts` | Grid layout, multi-column |
| `src/hosanna-list/CustomViewRow.ts` | Custom view container, hibernation/wake lifecycle |
| `src/hosanna-list/BaseCollectionViewLayout.ts` | Cell layout, calculateVisibleCells, cell pooling |
| `src/hosanna-list/BaseCell.ts` | Cell base: setContent, recycle, reset |
| `src/hosanna-list/DynamicCell.ts` | Fragment management, changeRowHidden, data binding |
| `src/hosanna-list/CollectionViewFocusManager.ts` | Focus indicator animation, cell focus state |
| `src/hosanna-list/CollectionViewDataSource.ts` | Data entry, change batching, OnContentReady |
| `src/hosanna-ui/views/lib/ViewFragmentProvider.ts` | Fragment create/release/swap, data binding |
| `src/hosanna-ui/lib/InstancePool.ts` | Cell pooling (get/release) |
| `src/hosanna-ui/lib/NodePool.ts` | SG node pooling (get/release/pristineDefaults) |
