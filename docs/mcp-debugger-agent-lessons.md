# MCP Debugger Agent Lessons Learned

**Date:** 2026-04-01
**Purpose:** Document tool usage patterns for improving agent workflows

---

## Tool Loading Pattern

### ToolSearch is Required First
Before using any MCP tool, must load it via `ToolSearch`:

```
# Good: Search then use
ToolSearch({ query: "+hosanna-debugger state" })
→ Loads get_state, diff_state, etc.
→ Then call mcp__hosanna-debugger__get_state()

# Bad: Direct call without loading
mcp__hosanna-debugger__get_state()  # FAILS - tool not loaded
```

**Lesson:** Always use `ToolSearch` with `+service_name` prefix to filter to specific MCP server.

---

## High-Level vs Low-Level Tools

### Prefer High-Level Tools (Fewer Calls)

| Instead of... | Use... |
|---------------|--------|
| `get_focused_view` + `get_debug_context` + `get_collection_view` | `get_state()` (ONE call) |
| Multiple key presses + manual state checks | `diff_state({ keys: [...] })` |
| `get_view_hierarchy` (huge payload) | `get_state()` or `find_views()` |

**Lesson:** `get_state()` should be the FIRST call - gives focus + context + CV in one shot.

---

## diff_state Patterns

### Basic Navigation Check
```
diff_state({ keys: ["Down"] })
```
- Shows before/after focus and CV position
- Good for: Simple navigation verification

### Timeline Mode (Per-Key Changes)
```
diff_state({ keys: ["Down", "Down", "Down"], timeline: true, format: "table" })
```
- Shows state after EACH key press
- Good for: Multi-step navigation, finding where things break
- Output includes timing (+428ms, +857ms, etc.)

### Watch Specific Views
```
diff_state({ keys: ["Down"], watch_hids: ["506"], properties: ["translation", "visible"] })
```
- Track specific view properties
- Good for: Animation bugs, scroll position issues

### Watch Cells (Horizontal Scrolling)
```
diff_state({ keys: ["Right"], watch_cells: true })
```
- Tracks cells in focused row
- Good for: Horizontal navigation in CollectionView

---

## Format Options

| Format | Use When |
|--------|----------|
| `table` | Terminal output, ANSI colors, best readability |
| `markdown` | Chat UI, documentation |
| `both` | Need both human-readable AND machine-parseable |

**Lesson:** Default to `format: "table"` for visual debugging sessions.

---

## Tool Call Efficiency

### Parallel Calls When Independent
```
# Good: Independent operations in parallel
[ToolSearch for tool A] + [Read file B]  → Both in same message

# Bad: Sequential when could be parallel
[ToolSearch] → wait → [Read file]
```

### Sequential When Dependent
```
# Must be sequential: need tool loaded before calling it
[ToolSearch] → [mcp tool call]
```

---

## Session Workflow

### Recommended Start Sequence
1. `health()` - Verify proxy + connected apps
2. `get_state()` - Understand current position
3. `diff_state()` or `drive()` - Navigate and verify
4. `check()` - Assert expected state


### After Terminal/App Restart
1. Re-run `health()` to verify connection
2. Re-run `get_state()` to see current position (may have reset)
3. Resume from known state

---

## Observations During Testing

### Test 3: Basic diff_state
- **Tool:** `diff_state({ keys: ["Down"] })`
- **Why:** Single key press, simple before/after comparison
- **Learned:** Clean output shows row index change clearly

### Test 4: Timeline Mode
- **Tool:** `diff_state({ keys: ["Down", "Down", "Down"], timeline: true })`
- **Why:** Need to see EACH step, not just start/end
- **Learned:**
  - Timeline shows timing between keys (~400ms spacing)
  - Row visibility tracked (ON/off) as items scroll
  - New rows appear with full metadata when they come into view

### Test 5: Watch Cells
- **Tool:** `diff_state({ keys: ["Right"], watch_cells: true })`
- **Why:** Track horizontal cell navigation
- **Learned:** [PENDING - results to follow]

---

## Anti-Patterns to Avoid

1. **Don't call get_view_hierarchy first** - Too large, use get_state
2. **Don't send 10+ keys blind** - Use short bursts (3-5), verify between
3. **Don't assume position after Back** - Re-check state
4. **Don't skip ToolSearch** - MCP tools must be loaded first

---

## Test Results Log

| Test | Tool Used | Parameters | Result |
|------|-----------|------------|--------|
| 1 | health() | - | PASS |
| 2 | get_state() | - | PASS |
| 3 | diff_state | keys: ["Down"] | PASS |
| 4 | diff_state | keys: ["Down"x3], timeline: true | PASS |
| 5 | diff_state | keys: ["Right"], watch_cells: true | PASS |
| 6 | diff_state | watch_cv_rows: [3,4,5] | PASS |
| 7 | diff_state | animation_frames: true | PASS |
| 8 | diff_state | keys: ["Left"] (to side menu) | PASS |
| 9 | diff_state | Down x2 in side menu | PASS |
| 10 | diff_state | Select (already on tab) | PASS (no change expected) |
| 11 | trace_handlers | watch_hids on leaf button | PASS (no handlers on leaf) |
| 13 | trace_render | keys: ["Down"] | PASS (0 mutations) |
| 14 | diff_state | Right+Select (push screen) | PASS (stack 1→2) |
| 15 | diff_state | Down x3 (focus trapped) | PASS (no change) |
| 16 | diff_state | Back (pop screen) | PASS (stack 2→1) |
| 17 | diff_state | Left+Up x3+Select (search) | PASS |
| 18 | diff_state | Right x2+Down (keyboard) | PASS (a→b→c→i) |
| 19 | diff_state | properties filter | PASS (Props: 4) |
| 20 | diff_state | 5 keys at 200ms | PASS (no drops) |

**Final Score: 19/20 PASS (1 skipped)**

---

## Key Insights from Testing

### 1. animation_frames Detects Smooth vs Jump
```
Frame 0 (6ms):   y=-139 (start)
Frame 1 (41ms):  y=-281 (moving)
Frame 2 (75ms):  y=-341 (moving)
Frame 3 (110ms): y=-350 (final)
→ ✓ Smooth animation (~100ms transition)
```

If it were an immediate jump, we'd see:
- Frame 0: y=-139
- Frame 1: y=-350 (immediate final position)
- `isImmediateJump: true` in output

### 2. watch_cv_rows Shows Precise Movement
- Tracks row AND cell translations
- Shows Δy (delta) for scroll amount
- Useful for debugging scroll offset bugs

### 3. Side Menu Has Focus-Follows-Selection
- Navigating Down in side menu ALSO changes the active tab
- `selectedTabId` changes as focus moves between menu items
- Select on already-focused item has no effect

### 4. Timeline Mode Shows Timing
- Timestamps show delay between keys (+413ms, +827ms)
- Useful for detecting if navigation is keeping up with input
- Default ~400ms between keys at 300ms delay setting

### 5. CV Position Preserved on Focus Change
- Moving focus to side menu doesn't reset CV position
- Row 6, cell 0 maintained when focus moved to menu

---

## Tool Selection Decision Tree

```
Need current state?
  → get_state() (ONE call for focus + context + CV)

Need to navigate and see changes?
  → diff_state({ keys: [...] })

Need per-key breakdown?
  → diff_state({ ..., timeline: true })

Need to track specific views?
  → diff_state({ ..., watch_hids: ["..."] })

Need to debug scroll animations?
  → diff_state({ ..., watch_cv_rows: [0,1,2], animation_frames: true })

Need horizontal cell tracking?
  → diff_state({ ..., watch_cells: true })

Need to assert expected state?
  → check({ assertions: [...] })
```

---

## Final Session Statistics (Combined Phase 1 + Phase 2)

### Tool Usage Summary
| Tool | Times Used | Success Rate |
|------|------------|--------------|
| diff_state | 35 | 100% |
| get_state | 5 | 100% |
| get_view_details | 2 | 100% |
| get_focus_graph | 1 | 100% (large payload) |
| trace_handlers | 1 | 100% (no handlers expected) |
| trace_render | 1 | 100% |
| ToolSearch | 4 | 100% |

### Key Takeaways

1. **`diff_state` is the workhorse** - Used for 90%+ of tests
2. **`get_state` first, always** - Establishes baseline before navigation
3. **Timeline mode is essential** - Makes multi-key sequences debuggable
4. **"No changes" is valid** - Doesn't mean failure (focus trapped, already at destination)
5. **200ms delay works** - Fast input doesn't drop keys
6. **Leaf views have no handlers** - Use trace_handlers on parent/composite views
7. **Position preservation** - CV indices survive push/pop cycles
8. **Boundary detection** - Works correctly at edges (row 0/13, cell 0/17)

### Efficiency Metrics
- **Total Tests: 50** (Phase 1: 20, Phase 2: 20, Phase 3: 10)
- **Total MCP calls: 56**
- **Average: 1.12 calls per test**
- **ToolSearch calls: 5** (loaded tools persist across session)

### Phase Comparison
| Phase | Tests | Tools | Avg/Test |
|-------|-------|-------|----------|
| Phase 1 | 20 | 25 | 1.25 |
| Phase 2 | 20 | 21 | 1.05 |
| Phase 3 | 10 | 10 | 1.00 |
| **Total** | **50** | **56** | **1.12** |

### Recommended Agent Pattern
```
ToolSearch → get_state → diff_state (repeat) → update docs
```

### Optimization Insights

1. **diff_state replaces 3+ separate calls** - No need for get_focused_view + get_debug_context + get_collection_view
2. **Timeline mode avoids multiple calls** - Single call captures all intermediate states
3. **watch_cv_rows efficient** - Tracks row translations without full hierarchy dump
4. **animation_frames for visual bugs** - Detects smooth vs immediate transitions
5. **trace_render for @state bugs** - Shows 0 mutations for focus changes (expected)

---

## Phase 3: Animation & Trace Insights

### Animation Frame Patterns

**Detecting Smooth vs Jump Animation:**
```
diff_state({ keys: ["Down"], animation_frames: true, watch_cv_rows: [0, 1, 2] })
```

| Pattern | Meaning |
|---------|---------|
| Multiple frames with gradual Δy | ✓ Smooth animation |
| 1-2 frames with large Δy | ✗ Immediate jump (bug) |
| `isAnimating: true` → `false` | Animation completed |

**Sample Frame Capture:**
```
Frame 0 (4ms):   y=-161 (start)
Frame 1 (38ms):  y=-317 (moving)
Frame 2 (72ms):  y=-381 (moving)
Frame 3 (106ms): y=-390 (final)
→ ✓ Smooth animation (~100ms transition)
```

### Row Visibility & Virtualization

**Tracking Row Recycling:**
```
diff_state({ keys: ["Down" x10], timeline: true, window_size: 3 })
```

| State Change | Meaning |
|--------------|---------|
| `isOnScreen: ON → off` | Row scrolled out of view |
| `isOnScreen: off → -` | Row returned to pool |
| `isOnScreen: - → ON` | Row recycled from pool |
| `row.translation: [0,0]` | Row was in pool (reset position) |

**Visible Window:** ~7 rows on screen at any time for standard CV

### Cell Tracking in Rows

**Horizontal Scroll Debugging:**
```
diff_state({ keys: ["Right" x5], watch_cells: true, timeline: true })
```

| Property | Meaning |
|----------|---------|
| `focusedIndex` | Currently focused cell |
| `virtualPosition` | Scroll offset in pixels |
| `timeToNextItem` | Animation time between cells (200ms default) |
| `numberOfItems` | Total cells in row |

### trace_render Usage

**When to use:** Debugging unexpected view rebuilds

```
trace_render({ keys: ["Down", "Down"] })
```

| Result | Meaning |
|--------|---------|
| 0 mutations, 0 rebuilds | Normal for focus changes |
| N mutations, N rebuilds | View has @state bug |

**Expected:** Focus navigation should NOT trigger rebuilds

### trace_handlers Usage

**When to use:** Debugging handler execution

```
trace_handlers({ keys: ["Right"], watch_hids: ["1245"], handlers: ["onKeyEvent"] })
```

| Handler | Use Case |
|---------|----------|
| `onKeyEvent` | Key handling, preventDefault |
| `onFocusedChildChange` | Focus indicator bugs |
| `onFocus` / `onBlur` | View state on focus change |

**Key Insight:** CollectionView handles focus internally - no onFocusedChildChange handlers fire for row/cell navigation

### Combined Debugging Pattern

For comprehensive CV debugging, use all options together:
```
diff_state({
  keys: ["Down", "Right", "Down"],
  timeline: true,
  animation_frames: true,
  watch_cv_rows: [focusedRow - 2, focusedRow - 1, focusedRow, focusedRow + 1],
  watch_cells: true,
  delay_ms: 300
})
```

This single call captures:
- Per-key state changes (timeline)
- Animation smoothness (animation_frames)
- Row translations (watch_cv_rows)
- Cell positions (watch_cells)
4. **Large payloads auto-saved** - get_focus_graph, get_collection_view saved to file when too large
5. **No redundant tool calls needed** - Current tooling is well-optimized
