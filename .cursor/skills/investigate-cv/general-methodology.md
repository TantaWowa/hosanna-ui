# General Debugging Methodology — MCP Tools

This guide works for ANY bug, not just known scenarios. Follow this methodology when no predefined scenario matches.

---

## Step 0: Classify the Symptom

Before touching any tool, classify what the user is describing:

| Symptom Category | Examples | Start With |
|-----------------|----------|------------|
| **Something disappeared** | Row gone, cell empty, view invisible, image missing | `get_state` → `inspect_lifecycle` |
| **Something is in the wrong place** | Row overlapping, view offset, scroll position wrong | `get_state` → `diff_state` with watch_hids |
| **Something shows wrong content** | Wrong text, wrong image, stale data after scroll | `validate_data` → `get_collection_view_slice` |
| **Something doesn't respond** | Focus stuck, keys ignored, UI frozen | `get_state` → `get_focus_graph` |
| **Something looks wrong visually** | Flicker, wrong color, wrong size, indicator misplaced | `render_frequency` → `get_view_details` |
| **Something moves wrong** | Animation jumps, stutters, doesn't animate | `diff_state` with animation_frames |
| **Something happens sometimes** | Intermittent, hard to reproduce | `trace_cv_rows` with rounds > 1 |

---

## Step 1: Establish Baseline

Always start here. Never skip this.

```
health()          → Is the proxy connected? Is the app running?
get_state()       → Where is focus? What screen? What CV position?
```

If investigating a specific view:
```
get_view_details({ _hid: "<hid>", isFullObject: true })
→ Read: visible, opacity, translation, width, height, viewStatus, _viewPhase
```

If investigating a CV:
```
get_collection_view()
→ Read: totalRowCount, focusedRowIndex, focusedItemIndex, row list
```

**Write down the baseline.** You'll compare against it after each step.

---

## Step 2: Reproduce and Capture

Now reproduce the bug with instrumentation:

### For navigation/interaction bugs:
```
diff_state({ 
  keys: ["<the keys that trigger the bug>"],
  timeline: true,        ← see state after each key
  watch_hids: ["<suspected view>"],
  format: "markdown"
})
```

### For CV-specific bugs:
```
diff_state({
  keys: ["<keys>"],
  timeline: true,
  watch_cv_rows: [<affected rows>],
  watch_cells: true       ← if cell-level issue
})
```

### For visual/rendering bugs:
```
render_frequency({ duration_ms: 2000, keys: ["<key>"] })
```

### For lifecycle bugs:
```
trace_cv_rows({ keys: ["<keys>"], row_indices: [<rows>] })
```
or
```
trace_handlers({ watch_hids: ["<hid>"], keys: ["<keys>"], handlers: ["onFocus", "onBlur", "onKeyEvent"] })
```

### For intermittent bugs:
```
trace_cv_rows({ keys: ["<keys>"], rounds: 5 })
→ Run 5 rounds, see which round first shows the issue
```

**After capture:** Compare against baseline. What changed? What didn't change that should have?

---

## Step 3: Narrow Down

Based on what Step 2 revealed, dig deeper:

### "A property changed unexpectedly"
```
get_view_details({ _hid: "<hid>", include_history: true })
→ Who changed it? (blame trace shows handler name + timestamp)
```

### "A property didn't change when it should have"
```
trace_handlers({ watch_hids: ["<hid>"], keys: ["<key>"], handlers: ["onFocus", "onBlur", "onMount", "onKeyEvent"] })
→ Did the expected handler fire? If not, why?
→ Did it fire but property not set? (handler missing cleanup code)
```

### "Focus went somewhere unexpected"
```
get_focus_graph()
→ Check: nextFocusMap, canReceiveFocus, visible, layoutType for all views in the path
→ Check: Is the target view a valid focus destination?
```

### "Data looks wrong in a cell"
```
validate_data({ cv_hid: "<cvHid>", row_index: <row>, cell_index: <cell> })
→ Check: configBindings vs itemFields — mismatch?
```

### "View exists but is invisible"
```
inspect_lifecycle({ _hid: "<hid>" })
→ Check: viewPhase (2=mounted?), rendererAttached (true?)
→ Walk parent chain: is any ancestor hidden?
```

### "Timing/animation issue"
```
diff_state({ keys: ["<key>"], animation_frames: true })
→ Check: frame count, smooth vs jump verdict
→ Check: are values interpolating or jumping?
```

---

## Step 4: Read Source Code

MCP tools show WHAT happened. Source code shows WHY.

### How to find the right file:
1. From `get_state()` / `get_view_details()` — note the view's **type name** (e.g., `ButtonView`, `CollectionViewView`, `CustomViewRow`)
2. Search for that class: `Glob: **/<TypeName>.ts`
3. Read the relevant handler: `onFocus`, `onKeyEvent`, `onMount`, `getViews()`, `onStateChanged()`

### What to look for:
- **`@state` in high-frequency handlers** → triggers rebuild, causes flicker/performance
- **`setState()` inside `onFindNextFocusable()`** → breaks focus resolution
- **Properties set only in `onMount()`** → won't update on re-render
- **`private` on `@state` field** → no reactivity, view never updates
- **Missing `super.onFocus()`** → parent focus handling skipped
- **`nextFocusMap` on GridGroup** → dead code, put on parent group

### For CV issues specifically:
| View Type | File |
|-----------|------|
| CollectionView state | `src/hosanna-list/CollectionView.ts` |
| Row behavior | `src/hosanna-list/BaseCollectionViewRow.ts` |
| HorizontalRow | `src/hosanna-list/HorizontalRow.ts` |
| GridRow | `src/hosanna-list/GridRow.ts` |
| CustomViewRow | `src/hosanna-list/CustomViewRow.ts` |
| Cell recycling | `src/hosanna-list/BaseCell.ts`, `DynamicCell.ts` |
| Cell layout | `src/hosanna-list/BaseCollectionViewLayout.ts` |
| Focus indicator | `src/hosanna-list/CollectionViewFocusManager.ts` |
| Data source | `src/hosanna-list/CollectionViewDataSource.ts` |
| Fragment binding | `src/hosanna-ui/views/lib/ViewFragmentProvider.ts` |

---

## Step 5: Verify Fix

After making a code change:

1. **Reproduce the same steps** from Step 2 with the same tools
2. **Compare output** against the bugged capture — the issue should be gone
3. **Check for regressions** — did the fix break something else?

```
# Same diff_state as before — should now show correct behavior
diff_state({ keys: ["<same keys>"], timeline: true, watch_hids: ["<same views>"] })
```

For visual bugs:
```
take_web_screenshot({ outputPath: "/tmp/after-fix.png" })
→ Compare against pre-fix screenshot
```

---

## Tool Selection Cheat Sheet

| I need to know... | Use this tool |
|-------------------|---------------|
| Where is focus right now? | `get_state()` |
| What's the full CV layout? | `get_collection_view()` |
| What changed after a key press? | `diff_state({ keys })` |
| What changed per-key in a sequence? | `diff_state({ keys, timeline: true })` |
| Is a specific view visible/mounted? | `inspect_lifecycle({ _hid })` |
| What data does this cell have? | `get_collection_view_slice({ row_index, cell_index, scope: "cell" })` |
| Do cell bindings match the data? | `validate_data({ cv_hid, row_index, cell_index })` |
| What's the focus tree structure? | `get_focus_graph()` |
| Which handlers fired? | `trace_handlers({ watch_hids, keys })` |
| Did a row enter/exit screen? | `trace_cv_rows({ keys, row_indices })` |
| Is something rendering too often? | `render_frequency({ duration_ms })` |
| Is animation smooth or jumping? | `diff_state({ keys, animation_frames: true })` |
| What are the full properties of a view? | `get_view_details({ _hid, isFullObject: true })` |
| What views match a text/id? | `find_views({ query })` |
| Any errors in logs? | `logs({ action: "errors" })` |
| Take a screenshot for comparison? | `take_web_screenshot({ outputPath })` |

---

## Anti-Patterns (What NOT to Do)

- **Don't run 10+ keys blind** — send 3-5, verify, then continue
- **Don't call get_view_hierarchy** as first tool — it's heavy. Use `get_state` or `find_views`
- **Don't run diff_state twice with same keys** — keys mutate app state. Second run starts from different position
- **Don't assume position after Back** — always re-check with `get_state`
- **Don't skip reading source code** — MCP shows WHAT, code shows WHY
- **Don't guess view hids** — find them with `get_state`, `find_views`, or `get_collection_view`
- **Max 2-3 tool calls before forming a hypothesis** — don't explore randomly
