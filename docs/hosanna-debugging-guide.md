# Hosanna OTT Agentic Debugging Guide

Practical recipes for debugging Hosanna UI apps using MCP tools. Each section covers a debugging domain with real commands you can run against a connected app.

> **Prerequisites:** Debug proxy running (`hst run:debugger`), app running with `remoteDebug.isEnabled: true` and `mcp.isEnabled: true`, MCP server connected. Verify with `health()`.

---

## 1. Navigation

### Where am I?

```
get_state()
```
Returns current focus, navigation context (active tab, screen ID, nav stack depth), and all CollectionViews. This is always your first call.

### What screen is active?

```
get_state()
→ context.navigation.activeTabNavCurrentScreenId: "homeScreen"
→ context.navigation.selectedTabId: "home"
→ context.navigation.activeTabNavStackDepth: 1
```
Stack depth tells you how deep you are: 1 = root screen, 2 = pushed details, 3 = pushed from details (e.g., Episode Details).

### Navigate to a specific screen

```
navigate_to_target({ button: "Movies" })
```
Auto-navigates from current position. Or manually:
```
send_key_sequence({ keys: ["Left"] })       # Focus side menu
send_key_sequence({ keys: ["Down", "Down"] }) # Move to Movies
send_key_sequence({ keys: ["Select"] })      # Enter Movies tab
```

### Watch a screen transition happen

```
diff_state({ keys: ["Select"], delay_ms: 500 })
→ navigation.activeTabNavStackDepth: 1 → 2
→ navigation.activeTabNavCurrentScreenId: "homeScreen" → "detailsScreen"
→ focus: "collectionView" → "trailerBtn"
```
Shows every state change in one call — focus, navigation, CollectionView indices.

### Verify Back navigation restores state

```
get_state()   # Note: focusedRowIndex, focusedItemIndex, screen
send_key_sequence({ keys: ["Select"] })   # Push to details
send_key_sequence({ keys: ["Back"] })     # Pop back
get_state()   # Compare: same row/item index? Same screen?
```

### Discover all navigation targets

```
get_app_structure()
```
Returns every section, button, and tab the app exposes — no code reading needed.

---

## 2. Focus

### What has focus?

```
get_focused_view()
→ { id: "collectionView", _hid: "452", name: "HosannaChannelCollectionViewView" }
```
Returns the stable `id` (survives rebuilds) and runtime `_hid`.

### Show the full focus tree

```
get_focus_graph()
```
Runtime snapshot of every focusable view: layout types (hgroup, vgroup, gridgroup), grid columns, nextFocusMap overrides, parent/child structure.

### Focus stuck — diagnose

```
diff_state({ keys: ["Up"] })
→ changes_count: 0
```
If zero changes, focus is trapped. Check:
```
get_focused_view()   # What view has focus?
# Read source: does it have nextFocusMap({ up: '...' })?
# Is the target ID resolvable by the parent?
```

### Watch focus move between views

```
diff_state({ keys: ["Left"] })
→ focus: "collectionView" → "sideMenu"
```
One call: sends the key, captures before/after, shows exactly what changed.

### Focus lands on wrong view after push

```
# After navigating to a new screen:
get_focused_view()
→ { id: "bgRectangle" }   # Focus on background — wrong!
```
The screen probably doesn't override `getInitialFocusId()`, so focus defaults to `children[0]` (often a background Rectangle). Fix: add `getInitialFocusId()` returning the correct control ID.

### Find a specific view

```
find_views({ query: "sideMenu" })
→ Searches the entire view tree by id, text, or class name
```

### Plan the shortest key path to a view

```
plan_key_path({ targetText: "Animation" })
→ { found: true, keys: ["Down", "Down", "Right"], visitedCount: 12 }
```
BFS planner that simulates Hosanna's focus resolution rules.

---

## 3. CollectionView

### What data is in my grid?

```
get_collection_view()
```
Returns every row's label, every rendered cell's `cellTitle`, `cellContentId`, `cacheKey` (cell type), and `dataMap` (data bindings).

### Which rows are virtualized?

```
get_collection_view()
→ Row 0 "Live TV": cells: [{...}, {...}, ...] (6 cells)
→ Row 1 "Featured": cells: [{...}, {...}, ...] (5 cells)
→ ...
→ Row 6 "Drama": cells: []    ← off-screen, not rendered
→ Row 7 "Sci-Fi": cells: []   ← off-screen, not rendered
```

**How it works under the hood:** The app serializes each row by reading `getLayoutRenderedCells()`. If a row has no rendered cells (scrolled out of the viewport), the serializer never populates the `cells` array — you get `cells: []`. This is normal CollectionView behavior, not a bug.

**Don't confuse with payload truncation.** The response may also contain:

| Signal | Meaning |
|---|---|
| `cells: []` | Row is **off-screen / virtualized** — no layout cells exist to inspect |
| `rowsTruncatedInPayload` / `__truncated__` | Too many rows for one debug payload — data exists but was cut for transport |
| `__truncated_cells__` | Too many cells in one row for the per-row cap — cells exist but were omitted |

Only `cells: []` means "this row has nothing rendered right now." The truncation flags mean the data is there but the debug payload was size-limited.

### Watch virtualization in action

```
# Scroll down past the currently rendered rows
send_key_sequence({ keys: ["Down", "Down", "Down", "Down", "Down"] })
get_collection_view()
# Compare: rows that were empty now have cells; earlier rows may have lost theirs
```
As you scroll, the CollectionView recycles cells: previously off-screen rows get rendered (`cells` populated), and rows that scroll out lose their cells (`cells: []` again).

### Are any images or titles missing?

```
get_collection_view()
→ Check each cell's cellTitle — any empty strings?
→ Check each cell's dataMap: poster.uri → "imageUrl"
→ If cellTitle is populated but image is missing:
   the imageUrl in the data source may be a broken URL
```
This is how we found the broken picsum HMAC — cell had a title but no image.

### What cell type does each row use?

```
get_collection_view()
→ Row 0: cacheKey "cells.hosannaChannelLiveTv"      (live TV layout with badges)
→ Row 1: cacheKey "cells.hosannaChannelFeatured"     (featured layout with "New" badge)
→ Row 2: cacheKey "cells.hosannaChannelPortrait"     (portrait poster tiles)
→ Row 3: cacheKey "cells.hosannaChannelGeneral"      (standard landscape tiles)
```
Different `cacheKey` = different cell template with different data bindings.

### Check data bindings per cell type

```
get_collection_view()
→ LiveTv cells dataMap: poster, titleLabel, descriptionLabel, onNowBadge, priceBadge, liveTVLabel
→ Portrait cells dataMap: poster, titleLabel, descriptionLabel (no badges)
→ Featured cells dataMap: poster, titleLabel, descriptionLabel, onNowBadge, newBadge
```
A missing field in `dataMap` means that UI element won't receive data from the item.

### Verify scrolling changes the right things

```
diff_state({ keys: ["Down"] })
→ cv.collectionView.focusedRowIndex: 0 → 1
```
Horizontal:
```
diff_state({ keys: ["Right"] })
→ cv.collectionView.focusedItemIndex: 0 → 1 (row stays the same)
```

### How many CollectionViews are active?

```
get_collection_view()
```
On Episode Details, returns 4 CVs:
- `collectionView` (home grid — behind the push)
- `relatedContent` (details screen — behind Episode Details push)
- `episodeTab0Cv` (Episodes tab content)
- `episodeTab1Cv` (Extras tab content)

Only one should have focus at a time.

### Which CollectionView has focus?

```
get_state()
→ focus._hid: "629"
→ collectionViews: [{ id: "episodeTab0Cv", _hid: "629" }, ...]
```
Match `focus._hid` to find which CV currently owns focus.

### Row constructor types

```
get_collection_view()
→ Row 0: constructor "HosannaChannelRow"
→ Row 2: constructor "HorizontalRow"    ← different class, portrait tiles
```
If a row renders differently than expected, check its `constructor` first.

### Does the grid survive a screen push/pop?

```
get_collection_view()   # Note focusedRowIndex: 3, focusedItemIndex: 2
send_key_sequence({ keys: ["Select"] })   # Push details
send_key_sequence({ keys: ["Back"] })     # Pop back
get_collection_view()   # Still row 3, item 2? Or reset to 0,0?
```

---

## 4. State Diffing

### Basic: what changes on a keypress?

```
diff_state({ keys: ["Down"] })
→ { changes_count: 1, changes: { "cv.collectionView.focusedRowIndex": { before: 0, after: 1 } } }
```

### Screen transition diff

```
diff_state({ keys: ["Select"], delay_ms: 500 })
→ Shows focus change, navigation stack depth increase, new screen ID
```
Use `delay_ms` for transitions with animations — gives the app time to settle.

### Menu expansion

```
diff_state({ keys: ["Left"] })
→ Focus moves from collectionView to sideMenu
→ Navigation context shows menu status change
```

### Tab switch

```
diff_state({ keys: ["Right", "Select"] })
→ Shows selectedTabIndex change, focus on new tab button
```

### No changes? Focus is stuck

```
diff_state({ keys: ["Up"] })
→ { changes_count: 0, changes: {} }
```
Zero changes means the key had no effect — focus is trapped or already at boundary.

### Animation debugging with frame capture

When debugging visual bugs like "UI jumps instead of animating", use `animation_frames` to capture multiple snapshots during the animation:

```
diff_state({ keys: ["Right"], animation_frames: true })
→ {
    "animation_capture": {
      "viewHid": "506",
      "frames": [
        { "frameIndex": 0, "timestamp_ms": 0, "isAnimating": true, "properties": { "translation.x": 184 } },
        { "frameIndex": 1, "timestamp_ms": 30, "isAnimating": true, "properties": { "translation.x": 125 } },
        { "frameIndex": 2, "timestamp_ms": 60, "isAnimating": true, "properties": { "translation.x": 66 } },
        { "frameIndex": 3, "timestamp_ms": 90, "isAnimating": false, "properties": { "translation.x": 0 } }
      ],
      "isSmoothAnimation": true,
      "isImmediateJump": false
    }
  }
```

**Smooth animation:** Multiple frames with gradual property changes and `isAnimating: true`.

**Immediate jump (bug):** Only 1-2 frames, large property change, `isAnimating: false`:
```
diff_state({ keys: ["Right"], animation_frames: true })
→ {
    "frames": [
      { "frameIndex": 0, "timestamp_ms": 0, "isAnimating": false, "properties": { "translation.x": 184 }, "notes": "No animation!" },
      { "frameIndex": 1, "timestamp_ms": 30, "isAnimating": false, "properties": { "translation.x": 0 }, "notes": "IMMEDIATE JUMP" }
    ],
    "isSmoothAnimation": false,
    "isImmediateJump": true
  }
```

Customize frame capture with `frame_interval_ms` (default: 30ms) and `animation_timeout_ms` (default: 500ms).

---

## 5. Diagnostics & Health

### Auto-detect issues

```
diagnose({ scope: "all" })
```
Checks for: empty cells (virtualization vs bug), data binding mismatches, view phase stuck, render errors. "Empty cells" on off-screen rows is expected virtualization.

### Check console errors

```
logs({ action: "errors" })
```
Returns only errors and warnings from the app's console.

### AI-powered log analysis

```
logs({ action: "analyze" })
```
Summarizes error patterns, identifies sources, suggests fixes.

### Search logs for specific issues

```
logs({ action: "search", pattern: "CollectionView" })
```

---

## 6. Test Recording & Replay

### Record a user flow

```
start_test_recording({ name: "home-to-episode-details" })
record_step({ action_type: "keys", keys: ["Down", "Select"] })          # Open details
record_step({ action_type: "keys", keys: ["Down", "Down", "Down"] })    # Scroll to related
record_step({ action_type: "keys", keys: ["Select"] })                  # Open episode details
record_step({ action_type: "keys", keys: ["Right"] })                   # Move to Extras tab
record_step({ action_type: "keys", keys: ["Select"] })                  # Activate Extras
record_step({ action_type: "keys", keys: ["Back", "Back"] })            # Return home
stop_test_recording()
```

**IMPORTANT:** Always call `record_step` one at a time — never in parallel. Parallel calls send keys in unpredictable order and produce recordings that fail on replay.

### Replay after code changes

```
replay_test_recording({ recording_id: "rec_..." })
```
Replay compares by stable view `id` (not runtime `_hid`), so recordings survive app rebuilds and hot reloads. Only real behavior changes cause failures.

### Replay with more settling time

```
replay_test_recording({ recording_id: "rec_...", step_delay_ms: 300 })
```
Useful when animations or transitions need more time to complete.

### List and manage recordings

```
list_test_recordings()
get_test_recording({ recording_id: "rec_..." })
delete_test_recording({ recording_id: "rec_..." })
```

---

## 7. Roku Device Debugging

### Take a screenshot

MCP registers **device** and **web** tools separately (there is no generic `screenshot()` name):

```
take_screenshot()
→ Roku device screen (requires configure_roku_device first)

take_web_screenshot()
→ Web app scene (PNG path or base64)
```

### Fetch device logs

Roku telnet log tools require **`connect_roku_logs`** first. Without it, `logs` actions may return a “not connected” hint.

```
logs({ action: "get", limit: 100 })
```

### Common Roku-specific issues

- **Image not loading:** Roku Poster nodes can't follow HTTP 302 redirects — use final CDN URLs with correct HMAC
- **Font not resolving:** `fontKey: '~theme.fonts.xxx'` isn't always resolved — use `appConfig.get()` for direct path
- **9-patch vs SVG:** Roku may not scale SVGs for native components — use 9-patch PNG instead

---

## Quick Reference

| I want to... | Command |
|---|---|
| Check connection | `health()` |
| See full app state | `get_state()` |
| See what's focused | `get_focused_view()` |
| See what a keypress changes | `diff_state({ keys: ["Down"] })` |
| Debug animation bugs | `diff_state({ keys: ["Right"], animation_frames: true })` |
| See handler execution chain | `trace_handlers({ keys: ["Down"], format: "table" })` |
| View property change history | `get_view_details({ _hid: "123", include_history: true })` |
| Inspect grid data | `get_collection_view()` |
| Find a view by name | `find_views({ query: "settings" })` |
| Auto-detect bugs | `diagnose()` |
| Check for errors | `logs({ action: "errors" })` |
| Navigate to a screen | `navigate_to_target({ button: "Movies" })` — use a `button` / `target` / `tab` that exists in `get_app_structure()` for your session (embedded apps may not list sidebar tabs like springboard-only examples). |
| Record a test flow | `start_test_recording({ name: "..." })` |
| Replay a test | `replay_test_recording({ recording_id: "..." })` |
| Plan shortest key path | `plan_key_path({ targetText: "..." })` |
| See focus tree | `get_focus_graph()` |
| Discover nav targets | `get_app_structure()` |

---

## See also

- [`README.md`](README.md) — doc map for this folder and sample MCP tool arguments.
- **hosanna-tools** (package `@tantawowa/hosanna-tools`): `src/support-tools/mcp-server/README.md` — full MCP tool list, **commands by use case**, examples, and CLI test commands.
