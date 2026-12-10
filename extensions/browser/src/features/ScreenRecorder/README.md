# Screen Recorder

Record and analyze everything that happens in your Hosanna app as you navigate -- focus changes, navigation (tab/screen/stack), CollectionView state, handler execution, @state mutations, and view/SG node property changes.

## Quick Start

1. Open the **Screen Recorder** tab in the Hosanna DevTools panel
2. Click **Start New Recording**
3. Choose a preset or configure manually
4. Click **Start Recording**
5. Navigate the app (press keys on the web app or Roku remote)
6. Click **Stop Recording**
7. Browse the timeline to see what changed at each step

## Presets

| Preset | What it captures | Best for |
|--------|-----------------|----------|
| **Focus Only** | Focus + navigation context | Quick check: "where does focus go?" |
| **CV Debug** | Focus + nav + CollectionView rows/cells | Scroll bugs, row positioning, cell recycling |
| **Full Debug** | Everything: handlers, render trace, @state fields | Deep debugging: "why did this rebuild?" |
| **Custom** | You pick exactly what to watch | Targeted investigation |

## What Gets Captured

### Always On (every preset)

- **Focus**: which view has focus (_hid, id, name) -- detected via `GetFocusedView`
- **Navigation**: selected tab, active screen, stack depth, dialog state -- via `GetDebugContext`

### CollectionView (Auto / Off / Always)

- Row translations (Y positions), cell translations
- `virtualY`, `firstVisibleRow..lastVisibleRow`, `viewportHeight`
- `renderedCellCount` / `numberOfItems` per row
- Detected via `GetRowsSlice`

**Auto** mode captures CV data only when a CollectionView has focus. **Always** captures it every snapshot regardless.

### Handler Tracing (opt-in)

When enabled, records which handlers ran for each key press:
- `onKeyEvent` -- which view handled the key, was it consumed?
- `onFocus` / `onBlur` -- focus gained/lost
- `onFocusedChildChange` -- parent notified of child focus change
- Property writes made inside handlers

Uses `SetHandlerTracing` / `GetHandlerTrace` -- same protocol as MCP `trace_handlers`.

### Render Tracing (opt-in)

Detects `@state` mutations and view rebuilds:
- How many `setState()` calls happened per step
- How many `getViews()` rebuilds were triggered
- Which view and which fields were mutated

A `[RENDER]` warning badge appears if mutations happen during focus navigation (they usually shouldn't).

Uses `SetRenderTracing` / `GetRenderTrace`.

### @state Field Diffing (opt-in)

When "Include @state fields" is checked, each watched view's full state object is captured. The diff engine shows exactly which state fields changed:

```
View 506: state.selectedIndex: 2 → 3
View 506: state.text: "hello" → "world"
```

### Watch Specific Views

Enter _hid values to track specific views. Choose which properties to watch:
- `translation`, `visible`, `opacity`, `text`, `viewStatus`, `width`, `height`

### Watch SG Nodes

Enter SG node IDs (e.g., `_sg_1234`) to track SceneGraph node properties directly. Useful when the Hosanna view looks correct but the underlying renderer node has wrong values.

## Timeline Features

### Badges

Each step shows color-coded badges for what changed:

| Badge | Color | Meaning |
|-------|-------|---------|
| `FOCUS` | Blue | Focus view changed |
| `NAV` | Purple | Tab, screen, or stack changed |
| `CV` | Green | CollectionView row/cell/scroll changed |
| `HANDLER` | Red | Event handlers fired |
| `RENDER` | Yellow | @state mutations detected (warning) |
| `VIEW` | Orange | Watched view properties changed |
| `SG` | Cyan | Watched SG node properties changed |

### Transitions

Push/pop screen transitions are detected automatically from stack depth changes:

```
[5] Select  +2100ms  [FOCUS] [NAV]  PUSH
  Stack: 1 → 2
  Screen: homeScreen → detailsScreen
  Focus: collectionView → trailerBtn
```

### Search & Filter

- **Search box**: filter steps by key name or view ID
- **Badge toggles**: click badge buttons to show only steps with specific change types
- **"Only changes"**: hide steps where nothing changed (useful in polling mode)

### Summary Dashboard

After stopping, a summary card shows:
- Duration, step count, focus changes, tab switches
- CV scrolls, push/pops, handler events, mutation count
- Focus path (the chain of views that had focus)
- Screens visited
- Warnings (e.g., unexpected mutations)

### Focus Chain Bar

A horizontal bar showing the focus path across all steps:
```
collectionView → sideMenu.home → sideMenu.movies → collectionView → trailerBtn → collectionView
```

### Color-Coded Borders

Each step card has a colored left border indicating the most significant change:
- Red = unexpected rebuild
- Purple = navigation change
- Blue = focus change
- Green = CV scroll only

### Export

- **JSON**: full recording data (snapshots + diffs + summary) -- can be imported later
- **HTML**: standalone report page with styled timeline -- share with teammates
- **Copy step**: copy any step as text for bug reports
- **Import**: load a previous JSON recording to review

## Examples

### Debug "focus goes to wrong view after Down"

1. Preset: **Full Debug**
2. Add the side menu _hid and collectionView _hid to "Watch views"
3. Start recording, press Down a few times
4. Stop, look at `[FOCUS]` badges to see exactly where focus went
5. Expand steps to see handler chain: did `onFocusedChildChange` redirect focus?

### Debug "row disappears when scrolling"

1. Preset: **CV Debug**
2. Start recording, scroll through the CollectionView
3. Stop, filter to `[CV]` badge only
4. Look for rows with `renderedCellCount: 0` or `isOnScreen` changes
5. Click "Diagnose" in the CV tab recorder for automated checks

### Debug "pressing Down causes keyboard to flash"

1. Preset: **Full Debug**, enable "Render tracing"
2. Start recording, press Down on the keyboard screen
3. Stop, look for `[RENDER]` yellow badges
4. Expand to see which view mutated @state and how many rebuilds happened
5. The mutation fields show exactly which `@state` property was written inside the handler

### Debug "tab switch loses scroll position"

1. Preset: **Focus Only**
2. Start recording
3. Scroll to row 8 in Home, switch to Movies tab, switch back to Home
4. Stop, look at `[NAV]` badge steps
5. Compare the CV snapshots before and after the tab round-trip
6. Check if `focusedRowIndex` and `virtualY` are preserved

## Architecture

```
User presses keys on the app
    ↓ SendKeyEvent (WebSocket push from app)
Screen Recorder receives key event
    ↓ waits settle time (300ms default)
Sends commands in sequence:
    1. GetFocusedView → focus snapshot
    2. GetDebugContext → navigation snapshot
    3. GetRowsSlice → CV snapshot (if enabled)
    4. GetHsViewByHid × N → watched view snapshots
    5. GetSGViewById × N → watched SG node snapshots
    6. GetHandlerTrace → handler events (if enabled)
    7. GetRenderTrace → mutation/rebuild counts (if enabled)
    ↓
All responses assembled into one ScreenSnapshot
    ↓
On stop: diff engine compares consecutive snapshots
    ↓
Timeline renders with badges, filters, and details
```

## Files

| File | Purpose |
|------|---------|
| `ScreenRecorder.ts` | Recording service: WS subscriber, snapshot capture, start/stop lifecycle |
| `ScreenDiffEngine.ts` | Diff logic: focus/nav/CV/handler/render/view/SG change detection + summary |
| `ScreenRecorderConfig.tsx` | Config UI: presets, tracing toggles, watched views, timing |
| `ScreenRecorderTimeline.tsx` | Timeline: badges, search/filter, detail panels, summary, export |
| `ScreenRecorderPage.tsx` | Tab page: idle/config/recording/stopped states |
| `screen-recorder-store.ts` | Zustand store: state machine, config, snapshots, diffs, summary |

## No App Changes Required

The Screen Recorder uses only existing debug protocol commands. The Hosanna app already handles all of them via `MCPRemoteDebugClient` / `RemoteDebugClient`. The debug proxy routes messages unchanged. Zero modifications to app code, proxy, or MCP server.
