# Focus Issue Scenarios — Step-by-Step Runbook

Covers focus navigation bugs: stuck focus, wrong focus target, focus loops, focus indicator issues.
Each scenario has MCP tool sequence + source code pointers.

---

## Scenario F1: Focus Stuck (Won't Move)

**Symptoms:** Pressing keys does nothing, focus stays on same view.

**Step 1 — Verify current focus:**
```
get_state()
→ Note: focused view _hid, id, type
→ Check: Is it in a CollectionView? (cv_row, cv_cell shown)
```

**Step 2 — Try moving and check what happens:**
```
diff_state({ keys: ["Down"] })
→ Check: Did focus_changed = false? → Focus truly stuck
→ Check: Did focus change but to same view? → Focus loop
```

**Step 3 — Get focus graph:**
```
get_focus_graph()
→ Check: Does the focused view have focusable children below?
→ Check: nextFocusMap — is Down mapped to NextViewFocus.None (blocks direction)?
→ Check: Are child views canReceiveFocus=true and visible=true?
```

**Step 4 — Trace handlers:**
```
trace_handlers({ watch_hids: ["<focusedViewHid>"], keys: ["Down"], handlers: ["onKeyEvent", "onFocusedChildChange"] })
→ Check: Is onKeyEvent consuming the event (preventDefault)?
→ Check: Is a parent handler intercepting before child gets it?
```

**Step 5 — Read source code:**
- Check the focused view's `findNextFocusable()` — does it return undefined for that direction?
- Check parent's `nextFocusMap` — is the direction blocked?
- For CV: Check `blockKeyEvents` — is animation stuck preventing input?
- Check if `canReceiveFocus` is false on the target views

**Common root causes:**
- `nextFocusMap` has `NextViewFocus.None` for that direction — intentional block
- `blockKeyEvents=true` in CV — animation never completed
- `findNextFocusable()` returns undefined — no focusable child in that direction
- `onKeyEvent` handler calls `preventDefault` — swallows the key
- All children have `canReceiveFocus=false` or `visible=false`

---

## Scenario F2: Focus Goes to Wrong View

**Symptoms:** Pressing Down goes to an unexpected view instead of the expected one.

**Step 1 — Capture the movement:**
```
diff_state({ keys: ["Down"] })
→ Note: focus before and after — what did it land on?
```

**Step 2 — Check focus graph:**
```
get_focus_graph()
→ Check: What's the layout structure? (hgroup, vgroup, gridgroup)
→ Check: nextFocusMap on the current view and its parents
→ Check: isInitialFocus — which child gets focus first in the target group?
```

**Step 3 — Trace focus resolution:**
```
trace_handlers({ watch_hids: ["<parentHid>"], keys: ["Down"], handlers: ["onFocusedChildChange"] })
→ Check: Which handler fired? Did a parent redirect focus?
→ Check: event.focusTarget vs event.view — correct target?
```

**Step 4 — Read source code:**
- Check `nextFocusMap` placement — is it on the right view level?
  - `nextFocusMap` resolves targets via `viewOwner.getSubView(targetId)` — target must be a direct subView
  - On GridGroup: directional nextFocusMap is dead code — put it on parent HGroup/VGroup instead
- Check `isInitialFocus()` — which child gets focus when entering a group?
- Check focus bubble-up: parent's `findNextFocusable` may override child's result

**Common root causes:**
- `nextFocusMap` on GridGroup — has no effect (GridGroup handles directions internally)
- `nextFocusMap` target ID not resolvable from `viewOwner.getSubView()` → returns undefined → bubbles up
- `isInitialFocus` set on wrong child → focus enters group at unexpected position
- Parent handler overrides child's focus target in `onFocusedChildChange`
- First child in `getViews()` is a background Rectangle → default focus goes there

---

## Scenario F3: Focus Indicator Wrong (Position/Visibility)

**Symptoms:** Focus highlight shows on wrong view, wrong size, or doesn't show at all.

**Step 1 — Check focus indicator view:**
```
find_views({ query: "focusIndicator" })
→ Get _hid of focus indicator group/view
```

**Step 2 — Watch indicator during navigation:**
```
diff_state({ keys: ["Down"], watch_hids: ["<focusIndicatorHid>"] })
→ Check: visible — did it toggle correctly?
→ Check: translation — did it move to the right position?
→ Check: width, height — correct size for target cell?
```

**Step 3 — Trace handler chain:**
```
trace_handlers({ watch_hids: ["<parentHid>", "<childHid>"], keys: ["Down"], handlers: ["onFocusedChildChange"], format: "table" })
→ Check: OVERRIDE detection — did parent handler undo child's work?
→ Check: Did child set visible=false, then parent set visible=true?
```

**Step 4 — Read source code:**
- Check `onFocusedChildChange` handlers — use `event.focusTarget` not `event.view`
  - `event.view` = parent that detected change (NOT the focused view)
  - `event.focusTarget` = actual focused view
- Check for parent handlers overriding child handlers (events bubble up)
- For CV: Check `CollectionViewFocusManager` → `updateFocusIndicatorPosterAppearance()`
- Check `ViewStatus.FocusSelected` config key — `'focusSelected'` not `'focusedSelected'`

**Common root causes:**
- `event.view` used instead of `event.focusTarget` → condition never matches
- Parent `onFocusedChildChange` unconditionally shows indicator, undoing child's hide
- Focus indicator `visible` set in `onFocus` but overwritten by `super.onFocus()` setting `ViewStatus.Focused`
- Config key `focusedSelected` doesn't exist (should be `focusSelected`) → silently ignored

---

## Scenario F4: Focus Loop (Ping-Pong Between Views)

**Symptoms:** Focus bounces between two views rapidly, or cycles through a set of views.

**Step 1 — Capture the loop:**
```
diff_state({ keys: ["Down", "Down", "Down", "Down"], timeline: true })
→ Check: Does focus alternate between same 2 views?
→ Check: Does focus cycle through N views and return to start?
```

**Step 2 — Get focus graph for both views:**
```
get_focus_graph()
→ Check: Do both views point at each other in nextFocusMap?
→ Check: Is there a circular reference in the focus tree?
```

**Step 3 — Trace handlers:**
```
trace_handlers({ watch_hids: ["<viewA>", "<viewB>"], keys: ["Down"], handlers: ["onFocus", "onFocusedChildChange"] })
→ Check: Does onFocus on view A redirect to view B?
→ Check: Does onFocus on view B redirect to view A?
```

**Step 4 — Read source code:**
- Check `onFocus()` handlers — do they call `focusManager.setFocus(otherView)`?
- Check `nextFocusMap` — circular references between views
- Never call `setState()` or `focusManager.setFocus()` inside `onFindNextFocusable()` — triggers re-render during focus resolution

**Common root causes:**
- Two views each have `nextFocusMap` pointing at each other for same direction
- `onFocus` handler redirects to another view, which redirects back
- `setState()` inside `onFindNextFocusable()` → re-render → focus resolution restarts
- Side menu: `onFocus` sets `ViewStatus.FocusSelected` which triggers parent re-render

---

## Scenario F5: Focus Lost After Screen Push/Pop

**Symptoms:** After navigating to a detail screen and pressing Back, focus doesn't return to expected view.

**Step 1 — Check state after Back:**
```
drive({ keys: ["Back"], delay_ms: 500 })
get_state()
→ Check: Where did focus land? Expected vs actual?
→ Check: Is the previous screen's CV still showing correct focusedIndices?
```

**Step 2 — Check focus restoration:**
```
diff_state({ keys: ["Back"] })
→ Check: focus before (on pushed screen) and after (where did it go?)
→ Check: cv_row, cv_cell — did CV restore position?
```

**Step 3 — Read source code:**
- Check: `AggregateViewTransition.finish()` auto-sets focus — is it targeting the right view?
- Check: `getInitialFocusId()` — does it return the right child for focus restoration?
- Check: Is the popped screen calling `dismiss()` correctly?
- For side menu: Check if `onFocus` override redirects to `selectedBtn` before `super.onFocus()`

**Common root causes:**
- `getInitialFocusId()` returns first child (background Rectangle) instead of interactive view
- `AggregateViewTransition.finish()` sets focus on wrong target
- CV doesn't preserve `focusedIndices` across push/pop (it should — verify)
- Side menu `onFocus` doesn't call `focusManager.setFocus(selectedBtn)` before `super.onFocus()`

---

## Scenario F6: Focus Unresponsive After Rapid Key Presses

**Symptoms:** Pressing keys quickly causes focus to stop responding temporarily.

**Step 1 — Check if keys are blocked:**
```
get_state()
→ Check: Is focus on a CV? → blockKeyEvents may be true
```

**Step 2 — Try slow navigation:**
```
drive({ keys: ["Down"], delay_ms: 1000 })
→ Check: Does focus move with longer delay?
→ If yes: keys were arriving during animation block
```

**Step 3 — Check animation state:**
```
diff_state({ keys: ["Down"], watch_hids: ["<cvHid>"], properties: ["isAnimating", "blockKeyEvents"] })
→ Check: Is isAnimating stuck true?
→ Check: Is blockKeyEvents stuck true?
```

**Step 4 — Read source code:**
- `CollectionView.ts` → `blockKeyEvents` flag — set during `scrollToRow()`, cleared in `onInteractionComplete()`
- Check: `hasCalledOnInteractionComplete` guard — preventing duplicate completion
- Check: `timeToNextRow` — if 0, animation may complete instantly but flag not cleared
- For non-CV: Check if `onKeyEvent` has `preventDefault` that's too aggressive

**Common root causes:**
- CV `blockKeyEvents=true` during animation — keys during animation are dropped
- `onInteractionComplete()` not called because animation never reaches 100%
- `hasCalledOnInteractionComplete` flag not reset for new animation
- Key handler calls expensive `setState()` → rebuild blocks next key

---

## Scenario F7: GridGroup Navigation Broken

**Symptoms:** Arrow keys don't navigate correctly within a grid of buttons/items.

**Step 1 — Check grid structure:**
```
get_focus_graph()
→ Check: Is the group type "gridgroup"?
→ Check: gridColumns value — matches expected column count?
→ Check: focusableChildHids — are all children listed?
```

**Step 2 — Test navigation:**
```
diff_state({ keys: ["Right", "Down"], timeline: true })
→ Check: Does Right move horizontally within row?
→ Check: Does Down move to next row?
```

**Step 3 — Read source code:**
- GridGroup uses `getChildIndex(event.previousView)` to locate focused child
- If focus drills into a grandchild (Label inside wrapper), `getChildIndex` returns -1 → all navigation breaks
- Fix: Only direct children of GridGroup should be focusable, not grandchildren
- `nextFocusMap` on GridGroup is dead code for directional keys — put it on parent group instead

**Common root causes:**
- Grandchild has `canReceiveFocus=true` → focus drills in → GridGroup loses track
- `nextFocusMap` placed on GridGroup → has no effect (GridGroup handles directions internally)
- `gridColumns` wrong → layout calculation off → Down key goes to wrong position

---

## Quick Reference: Focus Issue → First Tool

| Issue | First Tool | What to Check |
|-------|-----------|---------------|
| Focus won't move | `get_focus_graph` | nextFocusMap, canReceiveFocus, visible |
| Focus goes to wrong view | `get_focus_graph` | nextFocusMap placement, isInitialFocus |
| Focus indicator wrong | `trace_handlers` + onFocusedChildChange | event.focusTarget vs event.view, override detection |
| Focus loops | `diff_state` + timeline | Alternating focus pattern |
| Focus lost after Back | `get_state` after Back | focusedView, getInitialFocusId |
| Focus unresponsive | `diff_state` + isAnimating | blockKeyEvents stuck |
| Grid nav broken | `get_focus_graph` | gridColumns, focusableChildHids |
