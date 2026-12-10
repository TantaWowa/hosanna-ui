# CV Panel Recorder

Record CollectionView navigation to see exactly what changes as you scroll through rows and cells.

## Quick Start

1. Open the **CollectionView** tab in Hosanna DevTools
2. Click the **Rec** button in the toolbar
3. Configure: auto rows (focused +/-2) or manual indices, cell tracking, settle time
4. Click **Start Recording**
5. Navigate the app (Down/Up/Right/Left keys)
6. Click **Stop** in the toolbar
7. The right panel switches to a timeline view showing diffs per key press

## What It Records

| Data | How |
|------|-----|
| Row Y translations | `GetRowsSlice` per snapshot |
| Cell X/Y translations | `GetRowsSlice` cells |
| Focus row/item index | `focusedRowIndex`, `focusedItemIndex` |
| Scroll position | `virtualY`, `targetVirtualY` |
| Visible window | `firstVisibleRow..lastVisibleRow` |
| Row enter/exit screen | `isOnScreen` change |
| Cell render count | `renderedCellCount` / `numberOfItems` |
| Animation frames (v2) | Polled at ~30ms during settle window |
| Animation verdict (v2) | smooth / jump / overshoot / no_change |

## v2 Features

### Animation Frame Capture

During the settle window after each key event, the recorder polls `GetRowsSlice` at ~30ms intervals to capture the animation easing curve. Each snapshot includes:
- `animFrames[]` -- row Y positions at each sampled timestamp
- `animVerdict` -- smooth, jump, overshoot, or no_change

Expand a step in the timeline to see frame data.

### Diagnostics

Click **Diagnose** after stopping to run 6 automated health checks on every snapshot:
- **focus-in-window** -- is the focused row within the visible window?
- **row-position-audit** -- are on-screen rows actually within the viewport?
- **gap-detection** -- any large gaps between rows?
- **empty-row** -- on-screen rows with items but 0 rendered cells?
- **animation-stuck** -- CV still animating at capture time?
- **stale-position** -- virtualY doesn't match target but not animating?

Results show inline with fail/warn counts.

### Export / Import

- **Export**: download the recording as JSON (config + snapshots + diffs + diagnostics)
- **Import**: load a previous recording for review

## Example

```
[Step 1] Down  +412ms  [smooth]
  Focus: row 0 → row 1
  virtualY: 0 → 350
  Row 0 (Live TV): Y 100 → -350 (Δ-450)
  Row 1 (Featured): Y 550 → 100 (Δ-450)  [focused]
  5 anim frames (166ms): R0:-143→-283→-341→-350 R1:306→166→108→100

[Step 2] Right  +825ms
  Focus: cell 0 → cell 1
  Row translations: no change
```

## How It Works

1. On Start: sends `GetRowsSlice({ row_indices: [...] })` for initial snapshot
2. On each `SendKeyEvent` (pushed by the app on every key press): starts polling for animation frames, then captures final snapshot after settle time
3. On Stop: computes diffs between consecutive snapshots, optionally runs diagnostics

## Files

| File | Purpose |
|------|---------|
| `CVRecorder.ts` | Recording service: WS subscriber, animation frame polling, snapshot capture |
| `CVDiffEngine.ts` | Diff logic: row/cell translation deltas, focus changes, screen enter/exit |
| `CVDiagnostics.ts` | 6 CV health checks (port from MCP diagnose_cv) |
| `CVRecorderConfig.tsx` | Config panel: row mode, cell tracking, settle time |
| `CVRecorderTimeline.tsx` | Timeline view: step cards, animation verdicts, diagnostics, export/import |
| `cv-recorder-store.ts` | Zustand store: state machine, config, snapshots, diffs, diagnostics |

## No App Changes Required

Uses `GetRowsSlice` and `SendKeyEvent` -- both already handled by the app.
