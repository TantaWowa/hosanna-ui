# Focus System Internals — Debugging Reference

## Focus Resolution Algorithm (End-to-End)

**Trigger**: User presses directional key (Up/Down/Left/Right)

```
Step 1: FocusManager.onKeyEvent(key, pressed)
  → _tick() detects Press/LongPress
  → reportKeyEvent()
  → focusOnNextControlInDirection(direction)

Step 2: Walk up view tree to find next focusable
  currentView = focusedView
  
  while (currentView) {
    currentView.onKeyEvent(keyEvent)
    if (keyEvent.preventDefault) return         ← view handled it, stop
    
    nextFocusable = currentView.findNextFocusable(event)
    
    if (nextFocusable === Maintain) return       ← keep current focus
    if (nextFocusable === Exit/None) {
      currentView = parent; continue             ← bubble up
    }
    if (nextFocusable is IFocusable) {
      setFocus(nextFocusable); return            ← found it!
    }
    if (nextFocusable === undefined) {
      currentView = parent                       ← try parent
    }
  }

Step 3: setFocus(newFocus)
  → Blur old: onBlur() on old view + ancestors not in new chain
  → Focus new: onFocus() on new view
  → For composite: cascade to child via getInitialFocusId()
  → Notify: FocusChildChangeEvent bubbles up to root
```

## FocusManager State

| State | Type | Meaning |
|-------|------|---------|
| `focusedView` | IFocusable | Currently focused view |
| `lastFocusedView` | IFocusable | Previous focused view |
| `isFocusLocked` | boolean | Focus restricted to subtree |
| `focusLockedView` | IFocusable | Root of locked subtree |

## BaseView Focus Properties

| Property | Default | Purpose |
|----------|---------|---------|
| `canReceiveFocus` | true | Must be true + visible for view to be focusable |
| `visible` | true | Hidden views can't receive focus |
| `isFocused` | false | Set by FocusManager when this view has focus |
| `_isInFocusChain` | false | True for all ancestors of focused view |
| `focusedChildId` | undefined | Cached last focused child ID (for restoration) |
| `initialFocusId` | undefined | Set by `.isInitialFocus()` — which child gets focus first |

## How Each Group Handles Focus

### HGroup (horizontal layout)
- **Left/Right**: Scans children in direction. Returns first focusable.
- **Up/Down**: Falls through to `nextFocusMap`. If no map, returns undefined → bubbles up.
- **Edge reached**: Falls through to `nextFocusMap` to exit the group.

### VGroup (vertical layout)
- **Up/Down**: Scans children in direction. Returns first focusable.
- **Left/Right**: Falls through to `nextFocusMap`.
- **Edge reached**: Falls through to `nextFocusMap`.

### GridGroup (2D grid)
- **Left/Right**: Scans within current row only. Doesn't exit on edge.
- **Up/Down**: Maps to target row, prefers same column, scans row for closest.
- **CRITICAL**: `nextFocusMap` on GridGroup is **dead code** for directional keys — GridGroup always handles them internally. Put directional maps on parent HGroup/VGroup instead.
- **CRITICAL**: Only direct children should be focusable. If a grandchild (e.g., Label inside a wrapper) has `canReceiveFocus=true`, `getChildIndex()` returns -1 and all navigation breaks.

## nextFocusMap Resolution

```typescript
nextFocusMap: {
  'up': 'targetViewId',      // ID of a subView of the viewOwner
  'down': NextViewFocus.None, // Block this direction
  'left': NextViewFocus.Exit, // Bubble to parent
  'default': 'fallbackId',   // Used if direction not in map
}
```

**Resolution scope**: `findNextFocusableUsingFocusMap()` calls `this.viewOwner?.getSubView(targetId)`. The target must be a **direct subView** of the viewOwner. If unresolvable, returns undefined → bubbles up.

## Focus Events

### FocusChildChangeEvent
```
{
  view: IHosannaView,       ← changes as event bubbles (current parent)
  focusTarget: IHosannaView, ← constant (the actual focused view)
  isOwner: boolean,          ← true for viewOwner notification
}
```

**CRITICAL distinction**:
- `event.view` = the parent detecting the change (NOT the focused view)
- `event.focusTarget` = the actual view that now has focus

**Bubble order**: child.parent → grandparent → ... → root → viewOwner

### Common Handler Mistakes

**Wrong property check**:
```typescript
// BAD — event.view is the parent, not the focused view
.onFocusedChildChange((event) => {
  if (BUTTON_IDS[event.view.id]) { ... }  // Always false!
})

// GOOD — event.focusTarget is the actual focused view  
.onFocusedChildChange((event) => {
  if (BUTTON_IDS[event.focusTarget.id]) { ... }
})
```

**Parent overrides child**:
```
Timeline:
1. Child handler: sets focusIndicator.visible = false  ✓
2. Parent handler: sets focusIndicator.visible = true   ✗ OVERRIDE
```
Fix: Add guard in parent: `if (!isHandledByChild) { ... }`

## Focus Cascade (onFocus for composite views)

When a composite view receives focus:
1. Determine `nextFocusId`:
   - If `focusedChildId` set → use it (restore last focused child)
   - Else → `getInitialFocusId()` (first child or `initialFocusId` override)
2. Call `onFocus` handler (app can override `nextFocusId`)
3. Call `restoreFocus(nextFocusId)` → `setFocus(child)` → recursive cascade

### getInitialFocusId() Pitfall
Default returns `children[0].id`. If first child is a **background Rectangle** or non-interactive view, focus goes there instead of the intended interactive child.

**Fix**: Override `getInitialFocusId()` to return the correct child:
```typescript
protected override getInitialFocusId(): string { return 'myTabSelector'; }
```

## onBlur Behavior

- `onBlur()` receives **no arguments** (unlike `onFocus(event)`)
- Called only when focus moves **outside** the view's subtree
- NOT called when focus moves to a child (that's still "in focus chain")
- Use `this.getSubView(id, true)` to find views to update in onBlur

## Key Event Flow

```
User presses key
  → FocusManager.onKeyEvent(key, pressed=true)
  → _tick() accumulates time
  → After release OR after 500ms hold:
    → reportKeyEvent(KeyState.Press or LongPress)
    → For directional: focusOnNextControlInDirection()
    → For non-directional: bubble onKeyEvent() up from focused view
```

**preventDefault**: Any view in the chain can set `keyEvent.preventDefault = true` to stop propagation. Used by dialogs, modals, or views that handle keys themselves.

## Focus Lock

```typescript
focusManager._setFocusLocked(dialogView)  // Lock focus to dialog subtree
focusManager._setFocusUnlocked()           // Release lock
```
While locked, `setFocus()` rejects any target not inside the locked subtree.

## Common Focus Failure Modes

| Problem | Root Cause | MCP Tool |
|---------|-----------|----------|
| Focus won't move | `nextFocusMap` has `None` for direction | `get_focus_graph` |
| Focus goes to background view | `getInitialFocusId()` returns first child (Rectangle) | `get_focus_graph` |
| GridGroup nav broken | Grandchild has `canReceiveFocus` → getChildIndex returns -1 | `get_focus_graph` |
| Focus indicator wrong | Handler uses `event.view` instead of `event.focusTarget` | `trace_handlers` |
| Parent overrides child handler | Events bubble up, parent undoes child's work | `trace_handlers` with table format |
| Focus loop | Two views point at each other in nextFocusMap | `diff_state` with timeline |
| Focus lost after Back | `getInitialFocusId()` doesn't restore to correct child | `get_state` after Back |
| Keys unresponsive | `blockKeyEvents=true` in CV or `preventDefault` too aggressive | `get_state` |
| Focus deferred | `viewPhase < Mounted` when setFocus called → `isFocusPending=true` | `inspect_lifecycle` |

## Key Source Files

| File | Responsibility |
|------|---------------|
| `src/hosanna-bridge-lib/FocusManager.ts` | setFocus, key events, focus lock, resolution walk |
| `src/hosanna-ui/views/lib/BaseView.ts` | onFocus, onBlur, findNextFocusable, nextFocusMap, getInitialFocusId |
| `src/hosanna-ui/views/groups/HGroup.ts` | Horizontal focus: Left/Right scan, Up/Down delegate |
| `src/hosanna-ui/views/groups/VGroup.ts` | Vertical focus: Up/Down scan, Left/Right delegate |
| `src/hosanna-ui/views/groups/GridGroup.ts` | 2D grid: row/column mapping, column preference |
| `src/hosanna-list/CollectionViewFocusManager.ts` | CV-specific: floating focus, cell status |
