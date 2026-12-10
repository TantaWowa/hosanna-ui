# CV Debugging Scenarios — Step-by-Step Runbook

Each scenario has: detection trigger, MCP tool sequence, what to check in output, source code to read, and common root causes.

---

## Scenario 1: Row Vanished (cells disappeared while in viewport)

**Detection:** `row-vanished` diagnostic, or user reports row disappearing during navigation.

**Step 1 — Verify the issue:**
```
get_state()
→ Check: Is the row still in the CV's row list? What's its index?
```

**Step 2 — Trace row lifecycle:**
```
trace_cv_rows({ keys: ["<key that caused it>"], row_indices: [<rowIndex>] })
→ Look for: Did onExitScreen fire unexpectedly?
→ Look for: Did onEnterScreen fire after that?
→ For CustomViewRow: Did hibernateView/wakeView fire?
```

**Step 3 — Check row state:**
```
diff_state({ keys: ["<key>"], watch_cv_rows: [<rowIndex>], timeline: true })
→ Check: isOnScreen transition (true → false?)
→ Check: height (did it become 0?)
→ Check: renderedCellCount before/after
→ Check: translation — did row jump off-viewport?
```

**Step 4 — Read source code:**
- If regular row: `BaseCollectionViewRow.ts` → `onExitScreen()` — is it releasing cells prematurely?
- If CustomViewRow: `CustomViewRow.ts` → `onEnterScreen()` — is `wakeCustomViewIfHibernating()` called? Is `reattachCustomViewIfNeeded()` called?
- Check `CollectionView.ts` → `updateRowVisibility()` — is `firstVisibleRow/lastVisibleRow` calculation wrong?

**Common root causes:**
- Sticky row reconciliation removes row from wrong container
- `updateRowVisibility()` miscalculates visible range after sticky change
- CustomViewRow: renderer detached in `onExitScreen()` but not reattached in `onEnterScreen()`
- Row height becomes 0 (hidden flag set, or layout not recalculated)

---

## Scenario 2: Cell Shows Wrong/Stale Data After Scrolling

**Detection:** User scrolls down then back up, cells show data from a different row.

**Step 1 — Inspect the cell:**
```
get_collection_view_slice({ row_index: <row>, cell_index: <cell>, scope: "cell" })
→ Check: cellContentId — does it match expected item?
→ Check: cellTitle — correct text?
→ Check: item fields — inspect the actual bound data
```

**Step 2 — Validate bindings:**
```
validate_data({ cv_hid: "<cvHid>", row_index: <row>, cell_index: <cell> })
→ Check: configBindings vs itemFields — any mismatches?
→ Check: Are bindings using ${data.title} but item has "name" instead?
```

**Step 3 — Check recycling with diff:**
```
diff_state({ keys: ["Down", "Down", "Down", "Up", "Up", "Up"], timeline: true, watch_cv_rows: [<row>] })
→ Check: Does cellContentId change correctly when scrolling back?
→ Check: renderedCellCount — did cells get released and recreated?
```

**Step 4 — Read source code:**
- `BaseCell.ts` → `setContent()` — is `isSameRowItem()` causing skipped updates? If item.id didn't change but content did, update is skipped.
- `DynamicCell.ts` → `changeRowHidden()` — is `isSameContainer()` preventing fragment swap?
- `DynamicCell.ts` → `applyDataMap()` call — is it reached after setContent?

**Common root causes:**
- `isSameRowItem()` returns true (same ID) but item content changed → update skipped
- Fragment not released during `recycle()` → old data persists
- Container ID changed (CV re-initialized) but `isSameContainer()` not detecting it
- `applyDataMap()` fails silently because field path doesn't exist in new item

---

## Scenario 3: Row at Wrong Position / Overlapping Rows

**Detection:** Visual gap between rows, or rows rendering on top of each other.

**Step 1 — Get row positions:**
```
diff_state({ keys: ["Down"], watch_cv_rows: [<row-1>, <row>, <row+1>], timeline: true })
→ Check: For each row: translation[1] + height should ≈ nextRow.translation[1]
→ Check: Δy between consecutive rows — should be consistent
→ Check: height — is any row height 0 or unexpectedly large?
```

**Step 2 — Full CV snapshot:**
```
get_collection_view()
→ Check: totalRowCount — any missing rows?
→ Check: Row ordering — are indices sequential?
→ Check: Row heights — consistent with layout type?
```

**Step 3 — Take screenshot to confirm visual:**
```
take_web_screenshot({ outputPath: "/tmp/cv-position-bug.png" })
→ Compare visual vs reported positions
```

**Step 4 — Read source code:**
- `CollectionView.ts` → `invalidateRowLayout()` — is it called after height changes?
- `BaseCollectionViewRow.ts` → `getHeight()` — does it return correct value?
- Check `peekAheadHeight` calculation — does it account for all row types?
- For GridRow: `numCols * (cellHeight + spacing)` — correct values?

**Common root causes:**
- `invalidateRowLayout()` not called after AddItemsToRow or ChangeRowHidden
- Row height returns 0 for hidden rows but row still rendered
- `peekAheadHeight` miscalculated for CustomViewRow
- Row index out of sync after splice (AddRow/RemoveRow)

---

## Scenario 4: Focus Jumped to Wrong Row

**Detection:** `focus-jumped` diagnostic, or user reports focus skipping rows.

**Step 1 — Verify focus state:**
```
get_state()
→ Check: focusedRowIndex, focusedItemIndex — where is focus now?
```

**Step 2 — Timeline the jump:**
```
diff_state({ keys: ["Down"], timeline: true })
→ Check: Per-key focus changes — which key caused the jump?
→ Check: focusedRowBefore/After — how many rows skipped?
```

**Step 3 — Check intermediate rows:**
```
get_collection_view()
→ For each skipped row: is it hidden (isHidden)?
→ For each skipped row: can it receive focus?
→ Check: row.focusStrategy — FocusOnPreviousItem vs FocusOnFirstItem
```

**Step 4 — Read source code:**
- `CollectionView.ts` → `getNextFocusableRowIndex()` — what rows does it skip?
- Check row's `canReceiveFocus` / `isHidden` / `isEnabled` flags
- Check if `focusedIndices` clamped correctly after data change

**Common root causes:**
- Intermediate rows are `isHidden=true` or `isEnabled=false`
- `getNextFocusableRowIndex()` skips rows with 0 items
- Focus index not adjusted after AddRow/RemoveRow in the middle
- focusStrategy causes unexpected initial item index

---

## Scenario 5: Animation Stuck (UI Frozen)

**Detection:** `animation-stuck` diagnostic, or user reports unresponsive navigation.

**Step 1 — Distinguish horizontal vs vertical stuck:**
```
get_state()
→ Check: Is focusedItemIndex changing? (horizontal animation = normal)
→ Check: Is focusedRowIndex stuck? (vertical = potentially stuck)
→ Check: virtualY == targetVirtualY but isAnimating=true? → stuck
```

**Step 2 — If vertically stuck, trace animation:**
```
diff_state({ keys: ["Down"], animation_frames: true })
→ Check: Is virtualY changing between frames?
→ Check: frame count — if only 1-2 frames, animation completed instantly (jump)
→ Check: Is isAnimating toggling back to false?
```

**Step 3 — Check blockKeyEvents:**
```
inspect_lifecycle({ _hid: "<cvHid>" })
→ Check: Is the CV in a valid viewPhase?
```

**Step 4 — Read source code:**
- `CollectionView.ts` → `_tick()` → `animateBetweenIndices()` — is `percentToNextRow` reaching 1.0?
- Check: `timeToNextRow` — is it 0? (would cause division by zero)
- Check: `timerService.registerTickable()` — was tick registered?
- Check: `onInteractionComplete()` — is `blockKeyEvents` being reset to false?
- Check: `hasCalledOnInteractionComplete` flag — is it preventing completion?

**Common root causes:**
- `timeToNextRow = 0` → percentToNextRow immediately 1.0 but completion guard not met
- `timerService.registerTickable()` not called after data source change
- `blockKeyEvents` stuck true because animation never called `onInteractionComplete()`
- Row height changed during animation → `targetVirtualY` became unreachable

---

## Scenario 6: CustomViewRow Blank After Scroll Back

**Detection:** Custom row visible but empty after scrolling away and back.

**Step 1 — Check lifecycle:**
```
trace_cv_rows({ keys: ["Down", "Down", "Down", "Up", "Up", "Up"], row_indices: [<rowIndex>] })
→ Check: Did onExitScreen fire when scrolling away?
→ Check: Did onEnterScreen fire when scrolling back?
→ Check: Did wakeView fire? Did rendererAttached change?
```

**Step 2 — Inspect view phase:**
```
inspect_lifecycle({ _hid: "<customViewRowHid>" })
→ Check: viewPhase (should be 2=mounted)
→ Check: rendererAttached (should be true)
→ CRITICAL: viewPhase=2 + rendererAttached=false = hibernation restoration bug
```

**Step 3 — Check SG tree:**
```
get_view_details({ _hid: "<customViewRowHid>", isFullObject: true })
→ Check: Does the view have children/renderer?
→ Check: Is it visible?
```

**Step 4 — Read source code:**
- `CustomViewRow.ts` → `onEnterScreen()`:
  - Is `mountHosannaView()` called?
  - Is `wakeCustomViewIfHibernating()` called?
  - Is `reattachCustomViewIfNeeded()` called? Does it check `isSameNode()`?
- `CustomViewRow.ts` → `onExitScreen()`:
  - Is `removeChild()` inside try-catch? Is the container still valid?

**Common root causes:**
- `onEnterScreen()` missing `wakeCustomViewIfHibernating()` call (fixed in commit 8bdfae07)
- Renderer detached but not reattached — `reattachCustomViewIfNeeded()` not called or `isSameNode()` prevents insertion
- Container reference null after CV re-initialization
- `customView._viewPhase` stuck at 0 (init) — mount never completed

---

## Scenario 7: Empty Cell / Missing Data in Cell

**Detection:** Cell renders but shows blank text, missing image, or placeholder.

**Step 1 — Validate data bindings:**
```
validate_data({ cv_hid: "<cvHid>", row_index: <row>, cell_index: <cell> })
→ Check: mismatches — template uses ${data.title} but item has "name"?
→ Check: unusedFields — item has data not used by template
```

**Step 2 — Inspect cell data:**
```
get_collection_view_slice({ row_index: <row>, cell_index: <cell>, scope: "cell" })
→ Check: cellTitle, cellContentId — empty or correct?
→ Check: item fields — is the data actually there?
```

**Step 3 — Check if loading state:**
```
get_collection_view_slice({ row_index: <row>, scope: "row" })
→ Check: Is row using loadingCellStyleKey? (data still loading)
→ Check: dataSourceState.itemState — Pending/Loaded/Error?
```

**Step 4 — Read source code:**
- Check app.config.json → cell style key → `_dataMap` section → binding paths
- `ViewFragmentProvider.ts` → `applyDataMap()` — is the field path resolving?
- `DynamicCell.ts` → `changeRowHidden()` — is `applyDataMap()` being called?
- Check if `OnContentReady` callback properly updates items

**Common root causes:**
- Config binding uses `${data.title}` but item has `name` field → shows undefined
- Fragment style key wrong → cell renders with wrong template
- `applyDataMap()` not called because `setContent()` skipped (same item ID)
- Loading cell style used permanently because `OnContentReady` never fires

---

## Scenario 8: Infinite Drain Loop (Data Source Freeze)

**Detection:** UI freezes during data loading. Console shows drain loop error.

**Step 1 — Check logs:**
```
logs({ action: "errors" })
→ Look for: "MAX_DRAIN_ITERATIONS exceeded" or similar
→ Look for: Which change type is causing re-queue
```

**Step 2 — Check app structure:**
```
get_app_structure()
→ Check: Which screen/rig is active?
→ Check: Is there a data loading indicator?
```

**Step 3 — Read source code:**
- Find the `OnContentReady` handler for the affected data source
- Check: Does it call `appendRows()` or `addItemsToRow()` unconditionally?
- Check: Is there a guard (e.g., `if (rows.length === 0)`) before adding?
- `CollectionView.ts` → drain loop at line ~687 — `MAX_DRAIN_ITERATIONS = 100`

**Common root causes:**
- `OnContentReady` handler calls `dataSource.appendRows()` every time → triggers another OnContentReady
- Fix: Add guard `if (!rowExists)` before appending
- Fix: Use `applyNow: false` to batch changes

---

## Scenario 9: Row Exits Screen During Horizontal Navigation

**Detection:** `unexpected-row-exit` diagnostic — row disappeared on Left/Right key.

**Step 1 — Trace the exit:**
```
trace_cv_rows({ keys: ["Right"], row_indices: [<exitedRowIndex>] })
→ Check: Did onExitScreen fire on Right key?
→ Check: Did virtualY change? (shouldn't on horizontal nav)
```

**Step 2 — Check scroll state:**
```
diff_state({ keys: ["Right"], watch_cv_rows: [<exitedRow>, <focusedRow>], timeline: true })
→ Check: virtualYDelta — should be 0 or very small for Right key
→ Check: Did focusedRowIndex change? (might have jumped to different row)
```

**Step 3 — Read source code:**
- Check if Right key handler triggers `scrollToRow()` instead of `animateToItemIndex()`
- Check if row's `findNextFocusable()` returns a different row
- Check if sticky row logic is affecting visibility

**Common root causes:**
- Focus moves to a row in a different vertical position → CV scrolls → previous row exits
- Sticky row reconciliation removes rows unexpectedly
- Row's nextFocusMap sends focus to a different section

---

## Scenario 10: Cell Pool Exhaustion (Cells Don't Render)

**Detection:** Row shows on screen but cells are missing. Console warns "cannot render - ran out of cells".

**Step 1 — Check cell counts:**
```
get_collection_view()
→ Check: renderedCellCount vs numberOfItems for each row
→ Look for: Rows with 0 cells but >0 items (while in viewport)
```

**Step 2 — Check pool state:**
```
diff_state({ keys: ["Down", "Down", "Up", "Up"], timeline: true, watch_cv_rows: [0,1,2,3] })
→ Check: Do cell counts recover after scrolling back?
→ If not: Pool is exhausted or cells not being released
```

**Step 3 — Read source code:**
- `BaseCollectionViewLayout.ts` → `getCell()` — what styleKey is being used?
- `InstancePool.ts` → check pool size for that styleKey
- Are cells being properly `release()`d in `onExitScreen()`?
- Check `calculateVisibleCells()` — is the buffer (±2) correct?

**Common root causes:**
- Style key mismatch → cells pooled under wrong key, never reused
- `onExitScreen()` not releasing cells (cells leak)
- Too many rows visible simultaneously for available pool size

---

## Scenario 11: Focus Index Out of Bounds After Data Change

**Detection:** Focus on non-existent cell after row data updates.

**Step 1 — Check current state:**
```
get_state()
→ Check: focusedItemIndex >= row's numberOfItems?
→ Check: focusedRowIndex >= totalRowCount?
```

**Step 2 — Check data change:**
```
get_collection_view()
→ For focused row: numberOfItems, renderedCellCount
→ Was data recently removed or cleared?
```

**Step 3 — Read source code:**
- `CollectionView.ts` → `processDataSourceChanges()` → RemoveItemsFromRow handler
- Check: Is focusedIndex clamped to `Math.min(focusedIndex, numberOfItems - 1)`?
- Check: After RemoveRow, is `focusedIndices[0]` adjusted?

**Common root causes:**
- Items removed from row but `focusedIndices[1]` not clamped
- Row removed but `focusedIndices[0]` not decremented
- `replaceAllRows()` doesn't preserve valid focus position

---

## Scenario 12: Scroll Position Drift (virtualY != targetVirtualY)

**Detection:** Scroll position doesn't match where it should be. Content appears shifted.

**Step 1 — Check scroll state:**
```
get_state({ format: "json" })
→ Check: virtualY vs targetVirtualY — how big is the drift?
→ Check: isAnimating — should it still be animating?
```

**Step 2 — Timeline the drift:**
```
diff_state({ keys: ["Down", "Up"], timeline: true })
→ Check: Does virtualY return to same position after Down+Up?
→ Check: Does targetVirtualY match expected row position?
```

**Step 3 — Read source code:**
- `CollectionView.ts` → `renderForIndices()` — is `virtualY` set correctly?
- Check: `getVerticalCorrectedPositionForItemIndex()` — does it return correct Y?
- Check: Is rounding or floating-point accumulation causing drift?

**Common root causes:**
- Floating-point accumulation during animation → virtualY drifts from target
- `targetVirtualY` calculated with stale row heights
- Sticky row target: `targetVirtualY = currentVirtualY` but virtualY already wrong

---

## Quick Reference: Issue → First Tool

| Issue | First Tool | What to Check |
|-------|-----------|---------------|
| Row disappeared | `trace_cv_rows` | onExitScreen/onEnterScreen events |
| Wrong cell data | `validate_data` | Binding mismatches |
| Gap between rows | `diff_state` + watch_cv_rows | translation + height math |
| Focus skipped rows | `diff_state` + timeline | Per-key focusedRow changes |
| UI frozen | `logs({ action: "errors" })` | Drain loop or blockKeyEvents |
| Custom row blank | `inspect_lifecycle` | viewPhase + rendererAttached |
| Empty cells | `validate_data` | Template vs item fields |
| Scroll wrong | `get_state` | virtualY vs targetVirtualY |
| Cells missing | `get_collection_view` | renderedCellCount vs numberOfItems |
