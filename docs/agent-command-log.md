# Agent command log

Running log of commands executed when you ask the agent to run something: **what** ran, **why**, and **what happened**.

The agent **appends** a new dated subsection under [Log](#log) each time you request command runs (MCP tools, terminal, etc.).

---

## How to use

1. Ask: “Run …” / “Use hosanna-debugger to …” / “get state” / etc.
2. The agent records MCP tool names (and key arguments), shell commands when used, and a one-line outcome.
3. Optional: paste raw JSON or point to a file if the output was huge.

---

## Log

### 2026-04-01 — Command log file + `diff_state` frame samples

**User ask:** Create a new markdown file to track commands and why they run; provide frame samples (including translation-related fields where available).

**Commands run**

| Step | Command / tool | Why |
|------|------------------|-----|
| 1 | `get_connected_apps` | Confirm a Hosanna app is connected before sending `diff_state` (target `example`). |
| 2 | `diff_state` (hosanna-debugger MCP) | Capture **animation frame samples** for CV row views **467** (Live TV, row index 0) and **466** (Featured, row index 1) after one **Down** key, with explicit `properties` so frames include layout fields if exposed by `GetHsViewByHid`. |

**`diff_state` arguments (tool #2)**

- `appId`: `example`
- `keys`: `["Down"]`
- `watch_hids`: `["467", "466"]`
- `properties`: `["translation", "_renderedTranslationValue", "isAnimating", "height", "visible", "width"]`
- `animation_frames`: `true`
- `frame_interval_ms`: `40`
- `animation_timeout_ms`: `900`
- `timeline`: `false`
- `format`: `json`

**Outcome**

- `cv.collectionView.focusedRowIndex`: **0 → 1**
- **`animation_captures`**: two series (one per `_hid`), **20 frames each**, ~**900 ms** total sampling window.
- Per-frame **`properties`** in the capture: only **`isAnimating`** and **`height`** appeared for these views (`translation` / `_renderedTranslationValue` / `visible` / `width` were not present on the top-level `GetHsViewByHid` payload, so they do not show in frame samples). Row **translation** is still visible via **`watch_cv_rows`** in `diff_state` or **`get_collection_view`**, which walk row layout differently than the animation-frame poller.

**Frame samples (abbreviated)**

`_hid` **467** (Live TV): `height` **350** every frame; `isAnimating` **false** every frame.

| frameIndex | timestamp_ms | isAnimating | height |
|------------|--------------|-------------|--------|
| 0 | 3 | false | 350 |
| 1 | 50 | false | 350 |
| 2 | 100 | false | 350 |
| … | … | … | … |
| 19 | 861 | false | 350 |

`_hid` **466** (Featured): `height` **548** every frame; `isAnimating` **false** every frame.

| frameIndex | timestamp_ms | isAnimating | height |
|------------|--------------|-------------|--------|
| 0 | 5 | false | 548 |
| 1 | 50 | false | 548 |
| … | … | … | … |
| 19 | 863 | false | 548 |

**Note for next runs:** To log **translation** over time, prefer **`diff_state`** with **`watch_cv_rows: [0, 1]`** and **`timeline: true`**, or watch **`watch_hids`** on a parent (e.g. collection view **`452`**) if `GetHsViewByHid` exposes `translation` there.

### 2026-04-01 — Show animation frame tables

**User ask:** Show the table for animation frames.

**Commands run**

| Step | Command / tool | Why |
|------|----------------|-----|
| 1 | `diff_state` `format: "table"` | Reproduce the MCP **Animation Frame Capture** ASCII table (truncates after ~10 rows with “… more frames”). |
| 2 | `diff_state` `format: "json"` | Full **`animation_captures.frames`** for markdown tables (no truncation). |

**Outcome (latest run):** one **`Down`**; **`focusedRowIndex` 2 → 3**. Full frame tables ( **`properties`**: `isAnimating`, `height` only in samples):

**`_hid` 467** — 21 frames, ~934 ms total.

| Frame | Time (ms) | isAnimating | height |
|-------|-----------|-------------|--------|
| 0–20 | 2 … 892 | all false | 350 |

**`_hid` 466** — 20 frames, ~901 ms total.

| Frame | Time (ms) | isAnimating | height |
|-------|-----------|-------------|--------|
| 0–19 | 2 … 860 | all false | 548 |
