# Hosanna UI Debugger MCP Server

An MCP (Model Context Protocol) server for controlling and debugging Hosanna UI
applications on native Roku and in its browser emulator. Roku is the only
application platform.

## Features

- **Navigation Control** - Send remote control keys, navigate through UI
- **View Inspection** - Get view hierarchy, focused view, view details
- **State Modification** - Set view properties, registry values
- **Console Logging** - Capture BrightScript console output via telnet
- **Video Debugging** - Monitor media player state, detect playback issues
- **Screenshots** - Capture device screen
- **Performance Monitoring** - Memory levels, device metrics
- **Accessibility Checking** - TTS status, focus order analysis

## Architecture

- **HTTP** (`http://host:59150`): `get_connected_apps`, `/keypress`, etc. — unchanged.
- **WebSocket `executeCommand`** (e.g. `get_focused_view`, `get_view_hierarchy`): MCP opens **one** connection to the **debugger extension port** (default **59153**, same as the VS Code Hosanna extension). Each message includes **`appId`**; the proxy routes **extension → app** exactly like the extension. App replies are **broadcast** to **all** extension clients, so **MCP and the VS Code extension can run at the same time**.

Environment variables: **`HOSANNA_MANAGEMENT_PORT`** (default 59150), **`HOSANNA_MANAGEMENT_HOST`**, **`HOSANNA_EXTENSION_PORT`** (default 59153 — must match `hst debugger:start`).

**Connected app runtime (`web` vs `device`):** The debug proxy registers each Hosanna app with an `appType` that matches **RemoteDebugClient** / **BaseApp** (Roku browser emulator vs native Roku). The **`health`** tool returns **`connected_apps_detail`** (per-app `appType` and `port`) and **`primary_runtime`** (`web`, `device`, `none`, or `multiple`). **`get_connected_apps`** returns the full list including `appType` (e.g. **`take_screenshot`** is device-only; **`take_web_screenshot`** validates **`appId`** as web when provided).

**Roku ECP / screenshots (optional auto-config at MCP startup):** If set, the server calls the same logic as the `configure_roku_device` tool before tools run:

- **`HOSANNA_ROKU_DEVICE_IP`** or **`ROKU_DEVICE_IP`** — Roku LAN IP (e.g. `192.0.2.50`). When present, ECP-based tools work without manually calling `configure_roku_device`.
- **`HOSANNA_ROKU_DEV_PASSWORD`** or **`ROKU_DEV_PASSWORD`** — Developer mode password (e.g. for **`take_screenshot`**). Omit if you only need `get_roku_device_info` / `get_performance_metrics` without screenshots.

**Web Playwright (same tool name):** **`take_web_screenshot`** always uses **Playwright** (Chromium) — not in-app remote-debug capture. For a **live** tab, omit **`cdpUrl`** and the server tries CDP in order: **`http://127.0.0.1:9223`** (matches VS Code **`[WEB] Edge + CDP`** in `hosanna-ui/.vscode/launch.json`), then **`http://127.0.0.1:9222`** (typical Chrome). Override with **`cdpUrl`** or env **`HOSANNA_PLAYWRIGHT_CDP`**. Use **`url`** for headless cold load (no CDP). Optional **`appId`** must be a **`web`** app if set (validation only). That path is **not** for Roku. Run once: **`npx playwright install chromium`**.

Restart the MCP process after changing these (e.g. in Cursor **`.cursor/mcp.json`** → `env`, or your shell profile for `hst mcp:start`).

**Debugging MCP ↔ proxy traffic (stderr, safe for stdio MCP):**

- Set **`HOSANNA_MCP_DEBUG=1`** (or `true`) to log extension WebSocket connect, each `executeCommand` / `executeCommandNoWait`, matched responses, and unmatched `id` values (with pending request ids — useful when diagnosing timeouts).
- **`HOSANNA_VERBOSE=1`** also enables the same debug lines (same as `hst --verbose`).
- **Command timeouts** are always logged to stderr with `requestId`, `appId`, `command`, and pending request count.

Restart the MCP process after changing env (e.g. in Cursor MCP server config, add `"env": { "HOSANNA_MCP_DEBUG": "1" }` if your client supports it).

```
┌─────────────────────┐      ┌─────────────────────┐      ┌──────────────────────────────┐
│   AI Agent          │      │  MCP Server         │      │  Debug Proxy                 │
│   (Claude, etc.)    │◄────►│  (hosanna-mcp)      │◄────►│  HTTP :59150 · Ext WS :59153 │
└─────────────────────┘      └─────────┬───────────┘      └──────────────┬───────────────┘
                                       │                                 │
                             ┌─────────┴───────────┐                       │
                        ┌────▼────┐        ┌─────▼─────┐           ┌─────▼─────┐
                        │ Telnet  │        │ Roku ECP  │           │ Hosanna   │
                        │ :8085   │        │ :8060     │           │ App (WS)  │
                        └─────────┘        └───────────┘           └───────────┘
```

## Installation

The MCP server is included in `@tantawowa/hosanna-tools`. No separate installation needed.

## Usage

### Start the MCP Server

```bash
# Via CLI command
hst mcp:start

# Or directly
hosanna-mcp

# With custom ports (must match hst debugger:start)
hst mcp:start --managementPort 59150 --managementHost localhost --extensionPort 59153
```

### Single instance

A second `hst mcp:start` while one is already running (same `--managementPort`, default 59150) exits immediately with a message naming the other process PID and the lock file path. The lock lives at `~/.hosanna-tools/mcp-server-<port>.lock`. If the server died without cleaning up (e.g. `kill -9`), delete that file or wait—the next start will treat a stale lock as removable when the PID is no longer running.

### Stop the MCP server

```bash
hst mcp:stop
# Same management port as the running instance (defaults env HOSANNA_MANAGEMENT_PORT or 59150)
hst mcp:stop --managementPort 59150
# If SIGTERM is not enough:
hst mcp:stop --force
```

### Cursor: project MCP + optional disable

This repo can include **`.cursor/mcp.json`** with the `hosanna-debugger` server so everyone shares the same command (`hosanna-mcp`). Cursor merges that with global MCP settings.

**Cursor Settings → Add Custom MCP (UI):** Use **Type: Command**. **Command** `hosanna-mcp` with empty **Arguments** when the binary is on `PATH`, or **Command** `npx` with **Arguments** `-y --package=@tantawowa/hosanna-tools` `hosanna-mcp` (same as the JSON `args` array below). **Environment:** optional `HOSANNA_MANAGEMENT_PORT`, `HOSANNA_MANAGEMENT_HOST`, `HOSANNA_EXTENSION_PORT` if they differ from defaults (must match `hst debugger:start`). See the main repo **README** section *Cursor Settings → MCP (Hosanna debugger)* for a field-by-field table.

**When you don’t need Hosanna MCP:** Prefer **disabling** the `hosanna-debugger` server in **Cursor Settings → MCP** (per-server toggle, if your Cursor version shows it) instead of deleting the JSON—your config stays, and you can turn it back on for debugging sessions.

**If you remove Hosanna from MCP entirely:** Cursor won’t spawn `hosanna-mcp`. Running `hst mcp:start` in a terminal only attaches stdio to that shell; it does **not** connect Cursor unless Cursor is configured to run that command as an MCP server.

### Configure for Claude Code

Add to your `.mcp.json` or Claude Code MCP settings:

```json
{
  "mcpServers": {
    "hosanna-debugger": {
      "command": "hosanna-mcp",
      "args": []
    }
  }
}
```

### Configure for Other MCP Agents

The server uses stdio transport and follows the MCP specification. Configure your agent to spawn the `hosanna-mcp` process.

## Prerequisites

Before using the MCP server:

1. **Start the Debug Proxy**
   ```bash
   hst debugger:start
   ```

2. **Run your Hosanna App** with remote debugging enabled in `debug-flags.dev.json`:
   ```json
   {
     "remoteDebug": {
       "isEnabled": true,
       "host": "YOUR_MACHINE_IP",
       "webAppServerPort": 59151,
       "deviceAppServerPort": 59152
     }
   }
   ```

3. **For Roku device features** (screenshots, media player, etc.):
   - Device must be in developer mode
   - Know your device IP address
   - Know your developer password (for screenshots)

## Tools Reference

### Connection Tools

| Tool | Description |
|------|-------------|
| `health` | Quick health check - verify debugger is working (use first!) |
| `get_connected_apps` | List all Hosanna apps connected to the debug proxy |
| `get_app_status` | Get status of a specific app by ID |

### Navigation Tools

| Tool | Description |
|------|-------------|
| `send_key` | Send a remote control key press (down + up) |
| `send_key_sequence` | Send multiple keys in sequence with fixed delay (default 250ms) |
| `send_key_and_wait` | **Recommended** - Send key and wait for focus to stabilize |
| `send_keys_and_wait` | **Recommended** - Send multiple keys, waiting for focus after each |
| `navigate_to_view` | Set focus to a specific view by _hid or id |
| `deep_link` | Jump directly to a view by _hid, id, or content ID |
| `touch` | Tap, long-press, swipe, or repetitively scroll in scene coordinates on the Roku browser emulator |

**Supported Keys:** `Left`, `Right`, `Up`, `Down`, `Select`, `Back`, `Play`, `Rev`, `Fwd`, `InstantReplay`, `Info`, `Search`, `Options`

Touch gestures send one timed sequence to the app, avoiding one debugger round-trip per move. Use either a duration or a point-to-point speed for moving gestures:

```javascript
touch({ gesture: "tap", x: 960, y: 540 })
touch({ gesture: "long_press", x: 960, y: 540, hold_ms: 750 })
touch({
  gesture: "swipe",
  from_x: 960, from_y: 850,
  to_x: 960, to_y: 250,
  speed_px_per_second: 1200
})
touch({
  gesture: "scroll",
  from_x: 960, from_y: 850,
  to_x: 960, to_y: 250,
  duration_ms: 300,
  repeat: 4,
  interval_ms: 150
})
```

Coordinates are Hosanna scene coordinates, not host-window pixels. Use remote-key tools for Roku.

#### Navigation Timing

Roku's focus resolution takes ~75ms plus rendering time. The default 250ms delay in `send_key_sequence` handles most cases. For more reliable navigation:

```javascript
// Best: Wait for focus to actually stabilize
send_keys_and_wait({ keys: ["Down", "Down", "Select"], stabilizeMs: 100 })

// Returns:
{
  "keysPressed": 3,
  "results": [
    { "key": "Down", "focusChanged": true, "stabilizedAfterMs": 85 },
    { "key": "Down", "focusChanged": true, "stabilizedAfterMs": 92 },
    { "key": "Select", "focusChanged": true, "stabilizedAfterMs": 120 }
  ]
}
```

#### Waiting for CollectionView Loading

When navigating to a screen with async data (CollectionView, API calls), use `waitForViewLoaded`:

```javascript
// Navigate and wait for CollectionView to finish loading
send_keys_and_wait({
  keys: ["Select"],
  waitForViewLoaded: "detailsCollectionView",  // _hid of the view to wait for
  loadTimeoutMs: 10000
})

// Returns:
{
  "keysPressed": 1,
  "results": [...],
  "viewLoad": {
    "loaded": true,
    "isSkeleton": false,
    "dataState": "loaded",
    "loadedAfterMs": 1250
  }
}
```

The tool polls the view state and waits until:
- `isSkeleton` becomes `false` (placeholder content is replaced)
- `dataState` is no longer `"loading"`

### Text Input Tools

| Tool | Description |
|------|-------------|
| `type_text` | Set text on a text input view directly |
| `type_literal_keys` | Type characters using Roku ECP Lit_ keys |

### View Inspection Tools

| Tool | Description |
|------|-------------|
| `get_view_hierarchy` | Get the full Hosanna view tree |
| `get_sg_hierarchy` | Get the SceneGraph node tree |
| `get_focused_view` | Get the currently focused view |
| `get_view_details` | Get detailed info about a view by _hid |
| `get_sg_node_details` | Get detailed info about a SceneGraph node |
| `find_views_by_type` | Search for views by class/component name |
| `get_screen_state` | Get complete current screen state |

### View Modification Tools

| Tool | Description |
|------|-------------|
| `set_view_property` | Set a property on a Hosanna view |
| `set_sg_property` | Set a property on a SceneGraph node |

### CollectionView Tools

| Tool | Description |
|------|-------------|
| `get_collection_view` | Get CollectionView metadata and rows. Each CV in the parsed `message` may include **`mcpSerializedRowCount`** (data rows in this payload) and **`mcpRowsTruncatedInPayload`** (serialization hit the row cap — see app `remote-debug-cv`). Added by **hosanna-mcp** without changing the app. |
| `get_collection_view_slice` | One `GetCollectionView` round-trip, return only a **row**, a single **cell**, or **multiple cells** (`scope` + `row_index`; `cell_index` or `cell_indices`). Same rich cell shape as full CV payload. Pass `collection_view_hid` when several CVs exist. |
| `get_collection_view_details` | Get details for a specific row or cell |

### State Management Tools

| Tool | Description |
|------|-------------|
| `get_registry` | Get app registry/config values |
| `update_registry` | Update a registry value |
| `get_ioc_container` | Get IoC container tree |
| `get_ioc_details` | Get details for a specific IoC service |

### Highlighting Tools

| Tool | Description |
|------|-------------|
| `highlight_view` | Highlight a view for visual debugging |
| `start_highlighting` | Enable interactive highlight mode |
| `stop_highlighting` | Disable highlight mode |

### Text-to-Speech Tools

| Tool | Description |
|------|-------------|
| `get_text_to_speech` | Get TTS status and settings |
| `toggle_text_to_speech` | Toggle TTS on or off |

### Error and Debug Tools

| Tool | Description |
|------|-------------|
| `get_errors` | Get all errors from view hierarchy |
| `debug_flow` | Execute a sequence of debug steps |
| `wait_for_view` | Wait for a view to appear (polling) |
| `get_view_load_state` | Get loading/data state of a view |
| `measure_navigation` | Measure time to navigate and load |
| `trace_navigation` | Navigate and record focus changes, timing, errors |
| `app_health_check` | Comprehensive health check |
| `accessibility_check` | Check TTS, focus order, accessibility |

### diff_state (before/after)

| Tool | Description |
|------|-------------|
| `diff_state` | Send keys and show what changed — focus, navigation, CV state, row/cell translations, animation frames, diagnostics |

**Parameters:**

| Parameter | Default | Description |
|-----------|---------|-------------|
| `keys` | (required) | Keys to send (e.g. `["Down", "Right", "Select"]`) |
| `timeline` | `false` | Capture state after EACH key press (max 15 keys) |
| `watch_cv_rows` | auto | Row indices to watch for translation changes |
| `watch_cells` | `false` | Track cells in focused row for horizontal scrolling |
| `watch_hids` | auto | Specific view _hids to monitor |
| `animation_frames` | `false` | Capture frames DURING animation (smooth vs immediate) |
| `per_key_animation` | `false` | Animation verdict per key (max 12 keys). Includes raw `frames[]` per key with row Y + cell Y. Verdicts: `smooth`, `jump`, `overshoot`, `stall`, `jank`, `no_change` |
| `watch_renderer` | `true` | Also watch renderer-level fields alongside view fields. During `animateViews`, opacity/visible/color change on the renderer per-tick while the view value only persists at the end. Adds `_renderer.X` for scalar fields (opacity, visible, rotation, width, height, color). |
| `diagnose_cv` | `false` | Run 6 automated CV health checks after navigation |
| `format` | `"table"` | `"table"` (ANSI), `"markdown"`, or `"both"` (markdown + JSON) |
| `delay_ms` | `300` | Delay between keys |
| `auto_watch_cv` | `true` | Auto-detect CV context |
| `window_size` | `5` | Rows before/after focused row to include |
| `appId` | (first) | Target app ID |

**`diagnose_cv` checks:**

1. **focus-in-window** — focused row is within CV's visible window (`firstVisibleRow..lastVisibleRow`)
2. **row-position-audit** — on-screen rows have valid positions within viewport
3. **gap-detection** — no unexpected gaps between consecutive visible rows
4. **empty-row** — visible rows with items have rendered cells (`renderedCellCount > 0`)
5. **animation-stuck** — `cvIsAnimating` is false after delay
6. **stale-position** — `virtualY == targetVirtualY` (scroll settled at correct position)

**`cv_state` in JSON output:**

When CV data is available, the JSON payload includes:
```json
{
  "cv_state": {
    "virtualY": 1598,
    "targetVirtualY": 1598,
    "cvIsAnimating": false,
    "firstVisibleRow": 2,
    "lastVisibleRow": 8,
    "viewportHeight": 1080
  }
}
```

**Per-row enrichment (`GetRowsSlice`):**

Each row in `GetRowsSlice` now includes `renderedCellCount` (cells currently rendered) and `numberOfItems` (total items in data source). Visible in `diff_state` output as `cells N/M rendered`.

### Hibernation & Lifecycle Debugging Tools

| Tool | Description |
|------|-------------|
| `trace_cv_rows` | Trace CollectionView row lifecycle events (enterScreen/exitScreen, hibernation). Supports multiple rounds for intermittent bugs. |
| `trace_handlers` | Trace event handlers including `hibernateView` and `wakeView` for renderer attachment debugging |
| `inspect_lifecycle` | Get view lifecycle state (viewPhase, rendererAttached, customViewInfo for CustomViewRow) |

### Roku Console Tools (Telnet)

| Tool | Description |
|------|-------------|
| `connect_roku_logs` | Connect to Roku telnet console (port 8085) |
| `get_roku_logs` | Get buffered console logs |
| `get_roku_errors` | Get only errors and warnings |
| `search_roku_logs` | Search logs by pattern |
| `clear_roku_logs` | Clear log buffer |
| `roku_log_status` | Get connection status |
| `send_debugger_command` | Send BrightScript debugger command (bt, var, etc.) |

### Web browser screenshots (not device)

| Tool | Description |
|------|-------------|
| `take_web_screenshot` | **Web-only.** Playwright/Chromium: optional `cdpUrl` (default tries CDP **9223** then **9222**), `url` (headless), `pageUrlIncludes`, `fullPage`, optional `appId` (web validation). Env: `HOSANNA_PLAYWRIGHT_CDP`. |

### Roku Device Tools (ECP)

| Tool | Description |
|------|-------------|
| `configure_roku_device` | Configure device IP and dev password |
| `get_roku_device_info` | Get device model, software version, etc. |
| `get_performance_metrics` | Get memory level, power mode, uptime |
| `get_media_player_state` | Get video player position, duration, buffering |
| `monitor_video_playback` | Monitor playback over time, detect issues |
| `take_screenshot` | Capture device screen |
| `get_active_channel` | Get currently running channel |
| `get_installed_channels` | List all installed channels |
| `launch_channel` | Launch a channel with optional deep link params |
| `send_ecp_key` | Send key directly via ECP |
| `roku_build` | Build Roku app (`npm run roku:build`) without deploying |
| `deploy_roku` | Build and deploy Roku app to configured device |

### Video Capture Tools

Video capture is independent of test recording and can wrap an agent-driven,
manual, or Vitest scenario. A capture stops automatically after 180 seconds by
default; pass `timeoutSeconds` to override it.

| Tool | Description |
|------|-------------|
| `start_video_capture` | Start Roku capture-card or browser screen/window recording |
| `get_video_capture_status` | List active/recent captures or inspect one session |
| `add_video_marker` | Add a named timestamp and optional structured details to the manifest |
| `stop_video_capture` | Stop and finalize the video and sidecar manifest |

Example Roku agent flow:

```text
start_video_capture({
  platform: "roku",
  videoDevice: "USB Video",
  audioDevice: "USB Digital Audio",
  timeoutSeconds: 300
})
drive({ keys: ["Right", "Right", "Select"] })
add_video_marker({ name: "details-ready" })
stop_video_capture()
```

Use `platform: "roku"` for the assigned capture card, or `platform: "web"`
for browser emulator screen recording. Use `source: "macos-window"`, `application: "QuickTime Player"`, and optionally
`windowTitle` to record a QuickTime capture window. See
[`docs/video-capture.md`](../../../docs/video-capture.md) for permissions,
capture sources, and CLI/API examples.

### CV Capture & Diagnostics Tools

Record CollectionView navigation sessions and analyze for common issues using a **diff-based** diagnostic engine that compares consecutive snapshots to detect unexpected changes.

**Two ways to analyze CV recordings:**

1. **From the browser extension (recommended):** Record → click **Investigate** → MCP engine analyzes via proxy → results shown in extension + prompt copied for agent investigation. The agent can then replay the exact key sequence with live MCP tools.

2. **From MCP (for AI agents):** Call `get_cv_diagnostic_report()` to get the cached report (includes diagnostic issues + replay key sequence), then follow the `/investigate-cv` skill.

| Tool | Description |
|------|-------------|
| `get_cv_diagnostic_report` | Get cached diagnostic report from proxy (issues + replay keys + affected rows). Use after developer clicks Investigate in extension. |
| `start_cv_listener` | Begin listening for CV capture batches from the extension (creates a session) |
| `stop_cv_listener` | End session (preserves data for analysis) |
| `get_cv_recording` | Get session data in `summary`, `timeline`, or `full` format |
| `analyze_cv_recording` | Run diagnostic engine on recorded session |
| `get_cv_recording_stats` | Monitor all sessions (batch/snapshot counts, active status) |
| `pull_cv_batch` | Manually pull a specific batch by ID |

**HTTP endpoints:**

```
POST http://localhost:59150/tools/analyze_cv_recording
Body: { "snapshots": [...], "diffs": [...] }
Response: { "engineVersion": 2, "snapshotsAnalyzed": N, "summary": {...}, "issues": [...] }

GET http://localhost:59150/tools/cv_diagnostic_report
Response: { "timestamp": N, "engineVersion": 2, "summary": {...}, "issues": [...],
            "context": { "affectedRows": [...], "keySnapshots": [...] },
            "replay": { "keys": ["Down","Down","Right"], "keySequence": [...], "issueSteps": [...], "affectedRowIndices": [...] } }
```

**Diagnostic checks (5 diff-based):**

| Check | Confidence | Detects |
|-------|-----------|---------|
| `row-vanished` | definite | Row had cells, now has 0 — while still in viewport |
| `unexpected-row-exit` | likely | Row exited screen during horizontal navigation (Left/Right) |
| `cell-count-dropped` | likely | >50% cell loss without row exiting screen |
| `focus-jumped` | likely | Focus moved >2 rows in a single Up/Down press |
| `scroll-jumped` | likely | virtualY changed >2x viewport in one key press |

All checks include `confidence` (definite/likely/possible), `suggestedFix` with MCP tool references, and are deduplicated across snapshots.

### Session Capture Tools

Record debugging sessions so AI agents can learn from experience. Sessions capture tool calls, results, observations, and outcomes.

| Tool | Description |
|------|-------------|
| `start_debug_session` | Start capture a new debug session |
| `end_debug_session` | End session with outcome, summary, and learnings |
| `add_observation` | Add a note or observation to the current session |
| `record_resolution` | Record that a fix or resolution was found |
| `get_session_status` | Check if a session is active |
| `list_sessions` | List all saved sessions |
| `get_session` | Get full details of a saved session |
| `search_sessions` | Search sessions by name or tags |
| `find_similar_sessions` | Find sessions with similar issues (by tags) |
| `get_learnings` | Get learnings from resolved sessions |
| `export_session` | Export a session as markdown documentation |

**Session Outcomes:**
- `resolved` - Issue was fixed
- `unresolved` - Issue remains unfixed
- `partial` - Some progress made
- `abandoned` - Session stopped without resolution

## Commands by use case

This section is the **quick path** to the right tool. The **Tools Reference** tables above list every registered tool; use those for exact parameter names.

### Startup (CLI)

```bash
hst debugger:start   # Debug proxy for an interactive MCP session
hst mcp:start        # MCP server (stdio)
hst mcp:stop       # Stop MCP
```

### Quick reference: high-traffic tools

| Goal | Tool | Example |
|------|------|---------|
| Verify proxy + apps | `health` | `{}` |
| Focus + CV + context in one call | `get_state` | `{ "appId": "example" }` |
| Send keys with before/after capture | `drive` | `{ "keys": ["Down", "Select"], "delay_ms": 300 }` |
| What changed after keys | `diff_state` | `{ "keys": ["Right"], "watch_hids": ["506"] }` |
| All CollectionViews / rows / cells | `get_collection_view` | `{ "appId": "example" }` |
| Deep view inspection | `get_view_details` | `{ "_hid": "123", "isFullObject": true }` |
| Focusable tree + layout | `get_focus_graph` | `{}` |
| Search views by text / id | `find_views` | `{ "query": "play" }` |
| Key sequence without navigating | `plan_key_path` | `{ "targetText": "Settings" }` |
| Auto-navigate to button/label | `navigate_to_target` | `{ "button": "Movies" }` |
| Timeline of state after each key | `diff_state` | `{ "keys": ["Down","Down"], "timeline": true, "format": "markdown" }` |
| Handler traces | `trace_handlers` | `{ "watch_hids": ["1234"], "keys": ["Down"] }` |
| Hibernation traces | `trace_handlers` | `{ "watch_hids": ["506"], "keys": ["Back"], "handlers": ["hibernateView", "wakeView"] }` |
| CV row lifecycle | `trace_cv_rows` | `{ "row_indices": [0], "keys": ["Back"] }` |
| Intermittent bug (multiple rounds) | `trace_cv_rows` | `{ "row_indices": [0], "rounds": 5, "keys": ["Back"] }` |
| View lifecycle state | `inspect_lifecycle` | `{ "_hid": "506" }` |
| Render / state mutation trace | `trace_render` | `{ "keys": ["Down"], "delay_ms": 300 }` |
| Roku telnet logs | `connect_roku_logs` then `get_roku_logs` | see **Roku Console Tools** |
| Build Roku app | `roku_build` | `{}` (auto-detects project) |
| Build + deploy to device | `deploy_roku` | `{}` (requires `configure_roku_device`) |
| Deploy without rebuilding | `deploy_roku` | `{ "build": false }` |
| CV diagnostics (extension) | Diagnose button | Record → Diagnose (no MCP needed) |
| CV diagnostics (MCP agent) | `analyze_cv_recording` | `{}` (after `start_cv_listener`) |
| CV capture stats | `get_cv_recording_stats` | `{}` |

### Use case: first connection

1. `health()` — confirm proxy and `connected_apps` / `connected_apps_detail`.
2. `get_state({ "appId": "<id>" })` — focus, collection views, and debug context in one round-trip.

If `connected_apps` is empty: ensure `remoteDebug.isEnabled: true` in app debug flags and that `hst debugger:start` is running.

### Use case: inspect CollectionView

- `get_collection_view()` — returns **every** CV; each entry has `_hid`, `focusedRowIndex`, `focusedItemIndex`, `rows`, truncation flags.
- Cross-check with `get_state()` to see which CV aligns with `focus._hid` when multiple exist.

### Use case: CV capture & diagnostics

**Extension flow (recommended):**

1. Open the **CollectionView** panel in the browser extension
2. Click **Start Capture**
3. Navigate the CV (Down/Up/Left/Right keys)
4. Click **Stop Capture**
5. Click **Investigate** — MCP engine analyzes (5 diff-based checks) + copies agent prompt to clipboard
6. Paste prompt into Cursor/Claude Code chat → agent runs `/investigate-cv` skill

**Agent investigation flow (after Investigate clicked):**

```text
1. get_cv_diagnostic_report()              → cached report with issues + replay keys
2. Triage: focus on "definite" confidence issues first
3. drive({ keys: replay.keys.slice(0, issueStep) })  → replay to issue point
4. diff_state/trace_cv_rows at issue step  → live instrumented reproduction
5. Read source code for root cause
6. Fix code → replay same keys → verify issue gone
```

### Use case: navigation — what changed?

**Single action (before/after):**

```json
{ "keys": ["Right"], "watch_hids": ["cv001"], "appId": "example" }
```

**Timeline (after each key)** — scroll debugging, animation timing:

```json
{
  "keys": ["Down", "Down", "Down"],
  "timeline": true,
  "format": "markdown",
  "watch_hids": ["2187"],
  "delay_ms": 300,
  "appId": "example"
}
```

**Watch specific properties** (scroll jumps, focus indices):

```json
{
  "keys": ["Down"],
  "watch_hids": ["506"],
  "properties": ["currentScrollPosition", "translation", "focusedIndices", "isAnimating"],
  "appId": "example"
}
```

**Animation sampling** (smooth vs jump):

```json
{
  "keys": ["Down"],
  "animation_frames": true,
  "watch_hids": ["2187"],
  "frame_interval_ms": 30,
  "animation_timeout_ms": 800,
  "appId": "example"
}
```

**Horizontal row / cell focus:**

```json
{ "keys": ["Right", "Right"], "timeline": true, "watch_cells": true, "appId": "example" }
```

**CV diagnostics (health check):**

```json
{ "keys": ["Down"], "diagnose_cv": true, "format": "both", "appId": "example" }
```

**Per-key animation with raw frames:**

```json
{ "keys": ["Down", "Down", "Down"], "per_key_animation": true, "format": "both", "appId": "example" }
```

### Use case: handler vs render investigation

- **`trace_handlers`** — which handlers ran (`onFocusedChildChange`, `onKeyEvent`, `hibernateView`, `wakeView`, …), `event.view` vs `event.focusTarget`, property writes, `getSubView` calls. **Requires `watch_hids`** (at least one view `_hid`).
- **`trace_render`** — `@state` mutations and rebuild cascade; enables render tracing for focused view + CollectionViews automatically.

### Use case: hibernation/restoration debugging

When views disappear after Back navigation or don't render after returning to a screen, use hibernation debugging tools.

**Available handlers for `trace_handlers`:**
- Focus: `onFocusedChildChange`, `onKeyEvent`, `onFocus`, `onBlur`
- Lifecycle: `onMount`, `onUnmount`, `onAppear`, `onDisappear`
- Hibernation: `hibernateView`, `wakeView` (captures renderer attachment state!)

**Check current view lifecycle state:**

```json
{ "_hid": "506", "isFullObject": true }
```

Use **`inspect_lifecycle`** — returns `viewPhase`, `rendererAttached`, `rendererParentHid`, and for CustomViewRow: `customViewInfo` with inner view state.

**Trace hibernation on a specific view:**

```json
{
  "watch_hids": ["506"],
  "keys": ["Back"],
  "handlers": ["hibernateView", "wakeView"]
}
```

Use **`trace_handlers`** — shows viewPhase and renderer attachment before/after each call. Warns if renderer not attached after `wakeView()`.

**Trace CollectionView row lifecycle (single round):**

```json
{
  "row_indices": [0],
  "keys": ["Back"],
  "delay_ms": 500
}
```

Use **`trace_cv_rows`** — captures `enterScreen`/`exitScreen` events for watched rows. For CustomViewRow, also captures inner view's hibernation state.

**Trace intermittent bugs (multiple rounds):**

When a bug only appears after multiple navigation cycles:

```json
{
  "row_indices": [0],
  "rounds": 5,
  "keys": ["Back"],
  "delay_between_rounds_ms": 1000
}
```

Use **`trace_cv_rows`** with `rounds` — repeats the key sequence N times, captures events per round, and identifies which round the bug first appeared.

**Navigation cycle (Back → return, repeated):**

```json
{
  "row_indices": [0],
  "rounds": 4,
  "round_keys": [
    ["Back"],
    ["Down", "Select"],
    ["Back"],
    ["Down", "Select"]
  ]
}
```

Use **`trace_cv_rows`** with `round_keys` — different keys per round for complex navigation patterns.

**Sample `trace_cv_rows` output:**

```
## trace_cv_rows: 5 sequences × 5 rounds

| Round | Keys | Events | Detachment Bug | Missing EnterScreen |
|-------|------|--------|----------------|---------------------|
| ✓ 1   | Back | 2      | -              | -                   |
| ✓ 2   | Down→Select | 2 | -           | -                   |
| ⚠️ 3  | Back | 1      | ⚠️ YES         | -                   |

### ⚠️ Bug First Appeared: Round 3

The bug is **intermittent** - it only appeared after 2 successful cycle(s).
This suggests state accumulation or incomplete cleanup between cycles.

### Round 3 ⚠️
Keys: Back

| Time | Row | Event | Type | CustomView State |
|------|-----|-------|------|------------------|
| +0ms | Row 0 | enterScreen | CustomView | Mounted, renderer=✗ ⚠️ |

**⚠️ Renderer Detachment Bug:** CustomView is Mounted but renderer is DETACHED.
```

**Bug signatures detected:**

| Signature | Meaning |
|-----------|---------|
| `Mounted, renderer=✗` | View is awake but renderer not reattached — content won't render |
| `exitScreen` without `enterScreen` | Row left screen but never came back — visibility bug |
| Bug appears on round N > 1 | Intermittent — state accumulation or incomplete cleanup |

### Use case: Roku device

```json
{ "deviceIp": "192.0.2.50", "devPassword": "rokudev" }
```

Use **`configure_roku_device`** (or env `HOSANNA_ROKU_DEVICE_IP` / `HOSANNA_ROKU_DEV_PASSWORD` as documented above). Then **`connect_roku_logs`**, **`get_roku_logs`**, **`search_roku_logs`**, **`take_screenshot`** as needed. Errors often appear only on device telnet (port 8085).

### Use case: build & deploy to Roku (debug-fix-deploy loop)

Deploy code changes to a Roku device without leaving the MCP session. Requires `configure_roku_device` first (or env vars `HOSANNA_ROKU_DEVICE_IP` + `HOSANNA_ROKU_DEV_PASSWORD`).

**Full rebuild + deploy:**

```json
deploy_roku({})
```

Runs `npm run roku:build` (transpile TS → BrightScript), then deploys `platforms/roku/src` to the device. Returns step timings and success/failure with actionable error messages.

**Deploy existing build (skip build step):**

```json
deploy_roku({ "build": false })
```

**Build only (verify compilation):**

```json
roku_build({})
```

**Custom source root:**

```json
deploy_roku({ "sourceRoot": "platforms/roku/src" })
```

**Project path:** Auto-detected via `HOSANNA_PROJECT_PATH` env or by walking up from cwd to find a `hosanna-ui` `package.json`. Override with `projectPath` parameter if needed.

**Typical workflow:**

1. `configure_roku_device({ "deviceIp": "192.0.2.50", "devPassword": "rokudev" })`
2. Debug on device — `get_state`, `drive`, `diff_state`, `get_roku_logs`
3. Find bug, fix code
4. `deploy_roku()` — rebuilds and deploys in one step
5. `launch_channel({ "channelId": "dev" })` — relaunch sideloaded app if needed
6. Continue debugging

### Use case: focus graph and navigation

- **`get_focus_graph`** — layout types (`hgroup`, `vgroup`, `gridgroup`), `nextFocusMap`, `focusableChildHids`.
- **`find_views`** — locate targets by `query` before **`plan_key_path`** or **`navigate_to_target`**.
- **`diff_state`** — verify focus actually moved (`focusedIndices`, focus row tables).

**Focus vs committed state** (e.g. tab selector): moving focus may not change the active section until **Select**. Compare `get_app_structure()` / `get_state()` for focus vs selected indices.

### Use case: author a deterministic UI test

Use MCP to inspect and drive the live app while writing the equivalent regular TypeScript test in the application's `integration/` folder. The application fixture imports `@tantawowa/hosanna-tools/testing/vitest/fixture`, and the committed test talks directly to the debug command plane. MCP does not record, replay, or execute the finished test.

### Recommended interactive demo flow

1. Build/start tools: `npm run build` in hosanna-tools if developing; **`hst debugger:start`**.
2. Run the Hosanna app with remote debugging enabled (`remoteDebug.isEnabled: true`).
3. Optional: `curl http://localhost:59150/connected-apps` — app should appear.
4. In MCP: **`health`** → **`get_state`** → **`drive`** / **`diff_state`** / **`get_collection_view`** as needed.
5. On Roku: **`configure_roku_device`** → **`connect_roku_logs`** → reproduce → **`get_roku_errors`** or **`search_roku_logs`**.
6. Fix code → **`deploy_roku`** (rebuild + deploy) → continue debugging on device.

### Key delay guidelines

| Situation | Suggested `delay_ms` |
|-----------|-------------------|
| Default between keys | 300 |
| After `Select` / `Back` (screen transition) | 500+ |
| `diff_state` / `drive` | match app; increase if focus races |

### Plain English → tool (digest)

| User intent | Tool |
|-------------|------|
| "Is the app connected?" | `health` |
| "Where is focus?" / "What row?" | `get_state`, `get_collection_view` |
| "Press Down and OK" | `drive` |
| "What changed when I pressed Right?" | `diff_state` |
| "Is this CV healthy?" | `diff_state` with `diagnose_cv: true` |
| "How many cells are rendered per row?" | `diff_state` with `diagnose_cv: true` |
| "Is the scroll animation smooth or janky?" | `diff_state` with `per_key_animation: true` |
| "Show me virtualY / scroll position" | `diff_state` with `format: "both"` → `cv_state` |
| "Inspect this view" | `get_view_details` |
| "Show focus structure" | `get_focus_graph` |
| "Find the play button" | `find_views` |
| "How do I get to Settings?" | `plan_key_path` |
| "Go to Movies" | `navigate_to_target` / `go_to` |
| "View disappears after Back" | `trace_cv_rows` with `row_indices` |
| "Bug only happens on 3rd try" | `trace_cv_rows` with `rounds: 5` |
| "Is renderer attached?" | `inspect_lifecycle` |
| "When does view hibernate/wake?" | `trace_handlers` with `hibernateView`, `wakeView` |
| "Errors on device?" | `get_roku_errors`, `logs` |

### Environment variables (quick)

| Variable | Role |
|----------|------|
| `HOSANNA_MANAGEMENT_PORT` | Debug proxy HTTP (default 59150) |
| `HOSANNA_EXTENSION_PORT` | Extension WebSocket (default 59153) |
| `HOSANNA_ROKU_DEVICE_IP` | Roku IP for ECP / screenshots |
| `HOSANNA_ROKU_DEV_PASSWORD` | Roku dev password |
| `HOSANNA_MCP_DEBUG` | Verbose MCP ↔ proxy logging |

## Example Workflows

### Start Any Debug Session (Recommended Pattern)

```javascript
// 1. Quick health check
health()

// 2. Verify you're on the correct screen FIRST
verify_on_screen({ expectedScreen: "HomeScreen" })

// 3. If wrong screen, navigate there
navigate_to_target({ button: "Home", expectedScreen: "HomeScreen" })

// 4. NOW start debugging work
get_state()
```

### Basic Navigation and Inspection

```javascript
// 1. Check connected apps
get_connected_apps()

// 2. Get complete state in ONE call (replaces 3 separate calls)
get_state()

// 3. Navigate and automatically capture state changes
drive({ keys: ["Down", "Select"] })

// 4. Get full hierarchy
get_view_hierarchy()
```

### Navigate to a Specific Screen (With Session Capture)

```javascript
// 1. Start tracking (so you can replay after app restart)
start_navigation_session({ targetScreen: "DetailsScreen" })

// 2. Navigate with auto-verification
navigate_to_target({
  button: "Movie Title",
  expectedScreen: "DetailsScreen"
})

// 3. Stop and save the path
stop_navigation_session()

// Later, after app restart:
replay_navigation({ targetScreen: "DetailsScreen" })
```

### Debug a User Flow

```javascript
// Navigate through a flow and check for errors at each step
debug_flow({
  steps: [
    { action: "get_focused" },
    { action: "key", key: "Select" },
    { action: "wait", viewHid: "detailsScreen" },
    { action: "check_errors" },
    { action: "key", key: "Down" },
    { action: "key", key: "Select" },
    { action: "check_errors" },
    { action: "get_state", viewHid: "detailsScreen" }
  ]
})
```

### Capture Console Logs

```javascript
// 1. Connect to Roku device
connect_roku_logs({ deviceIp: "192.0.2.100" })

// 2. Clear existing logs
clear_roku_logs()

// 3. Do some navigation
send_key_sequence({ keys: ["Down", "Down", "Select"] })

// 4. Check for errors
get_roku_errors()

// 5. Search for specific issues
search_roku_logs({ pattern: "CollectionView" })
```

### Debug Video Playback

```javascript
// 1. Configure device
configure_roku_device({ deviceIp: "192.0.2.100" })

// 2. Check current playback state
get_media_player_state()

// 3. Monitor for issues over 10 seconds
monitor_video_playback({ durationMs: 10000 })

// 4. If issues found, take screenshot
take_screenshot({ outputPath: "/tmp/playback-issue.png" })
```

### Performance Investigation

```javascript
// 1. Get device metrics
get_performance_metrics()
// Returns memory level: "normal", "low", or "critical"

// 2. Get full device info
get_roku_device_info()

// 3. Check app health
app_health_check()
```

### Accessibility Audit

```javascript
// Check TTS and focusable elements
accessibility_check()
// Returns:
// - TTS status
// - List of focusable views
// - Views missing TTS hints
// - Accessibility issues
```

### Capture a Debug Session

```javascript
// 1. Start a session
start_debug_session({
  name: "Focus bug on details screen",
  description: "Focus gets lost when pressing back from video player",
  tags: ["focus", "navigation", "video"]
})

// 2. Debug the issue (all tool calls are recorded automatically)
get_focused_view()
send_key({ key: "Select" })
wait_for_view({ viewHid: "videoPlayer", timeoutMs: 5000 })
send_key({ key: "Back" })
get_focused_view()
get_roku_errors()

// 3. Add observations as you debug
add_observation({
  note: "Focus returns to wrong view after video exit",
  tags: ["focus-restoration"]
})

// 4. When you find the fix
record_resolution({
  description: "Need to save focus state before entering video player"
})

// 5. End the session with learnings
end_debug_session({
  outcome: "resolved",
  summary: "Focus restoration bug in video player exit flow",
  learnings: [
    "VideoPlayer should save previous focus before taking focus",
    "Use onWillRemoveFromAggregateView to restore focus state"
  ]
})

// 6. Later, find similar issues
find_similar_sessions({ tags: ["focus", "navigation"] })

// 7. Get learnings from resolved sessions
get_learnings({ tags: ["focus"] })
```

## Memory Levels

Roku reports memory levels via ECP. The MCP server interprets these:

| Level | Status | Meaning |
|-------|--------|---------|
| `normal` | ✓ OK | Sufficient memory available |
| `low` | ⚠️ Warning | Memory pressure, may affect performance |
| `critical` | ❌ Critical | App may crash, reduce memory usage |

## BrightScript Debugger Commands

When connected via `connect_roku_logs`, you can send debugger commands:

| Command | Description |
|---------|-------------|
| `bt` | Print backtrace (stack trace) |
| `var` | Print local variables |
| `cont` | Continue execution |
| `step` | Step to next line |
| `over` | Step over function call |
| `out` | Step out of function |
| `threads` | List threads |
| `thread <n>` | Switch to thread n |

## Deterministic application UI tests

Hosanna UI regressions are application-owned Vitest TypeScript tests. Import `@tantawowa/hosanna-tools/testing/vitest` for global setup, `@tantawowa/hosanna-tools/testing/vitest/fixture` inside test workers for fixtures/matchers/failure artifacts, and `@tantawowa/hosanna-tools/testing` for shared lifecycle, types, and helpers. Vitest does not permit its worker API inside global setup.

```ts
const runtime = await launchHosannaTestApp(config);
// runtime.descriptor is serializable and contains no credentials
await runtime.relaunch();
await runtime.stop();
```

The launch handshake owns its debugger/runtime, uses a unique test run ID, rejects stale or ambiguous app connections, verifies a command round trip, and waits for framework root layout readiness. Tests use stable `id`/`testId` locators, state-based waits, direct typed debug commands, and explicit screenshots. Vitest remains the only runner and reporter.

Set `video: true` in the application test config to record an owned browser,
or Roku device run. Native/device capture uses the
same capture manager as the CLI and MCP and defaults to a 180-second timeout;
use `video: { timeoutSeconds: 300, ... }` to override it.

Applications normally expose:

```json
{
  "test:ui": "vitest run --config vitest.integration.config.ts",
  "test:ui:watch": "vitest --config vitest.integration.config.ts"
}
```

There is no `hst test:ui`, `hst test:record`, JSON replay format, or MCP test recorder.

Phone/browser tests share the same canonical touch timelines used by MCP:

```ts
await hs.touch.tapAt({ x: 960, y: 540 });
await hs.touch.longPress(hs.control.byId('programmeTile'), { holdMs: 750 });
await hs.touch.swipe({
  from: { x: 960, y: 850 },
  to: { x: 960, y: 250 },
  speedPxPerSecond: 1200,
});
await hs.touch.scroll({
  from: { x: 960, y: 850 },
  to: { x: 960, y: 250 },
  durationMs: 300,
  repeat: 4,
});
await hs.touch.scrollUntil(hs.control.byTestId('language-es'), {
  from: { x: 960, y: 850 },
  to: { x: 960, y: 250 },
  speedPxPerSecond: 1200,
  maxScrolls: 10,
});
```

Touch is available in the browser emulator. Roku devices use remote keys.
## Troubleshooting

### "No connected apps found"

- Ensure the debug proxy is running (`hst debugger:start`)
- Ensure your app has `remoteDebug.isEnabled: true`
- Check the IP address in your app's `debug-flags.dev.json`

### Capture saves with 0 steps

- Ensure the Roku app was built with `buildFlags.REMOTE_DEBUG_SCREEN_RECORDING: true`
- Rebuild/redeploy the app after changing the flag; already-installed packages keep the old compiled value
- Confirm you are capture a dev build, not a prod build where screen capture is usually disabled

### "Device not configured"

- Call `configure_roku_device` with your Roku's IP address
- For screenshots, include the developer password

### "Connection timeout" for telnet logs

- Ensure the Roku device is reachable on the network
- Verify port 8085 is not blocked by firewall
- Device must be in developer mode

### Screenshots fail with "Authentication failed"

- Double-check your developer password
- Ensure developer mode is enabled on the Roku

### View hierarchy is empty

- Wait for the app to finish initializing
- Use `wait_for_view` to poll for specific views

## API Reference

### McpServerOptions

```typescript
interface McpServerOptions {
  managementPort?: number;  // Debug proxy port (default: 59150)
  managementHost?: string;  // Debug proxy host (default: 'localhost')
}
```

### Programmatic Usage

```typescript
import { startMcpServer } from '@tantawowa/hosanna-tools/dist/support-tools/mcp-server/index.js';

await startMcpServer({
  managementPort: 59150,
  managementHost: 'localhost',
});
```

## RASP Script Generation & Validation

Convert a RASP-owned input capture into a Roku Automation Scripting Platform (RASP) YAML script for Roku certification testing, and validate the output before submitting. RASP capture is not an application regression-test facility.

### CLI

**Capture and write a RASP script in one step:**

```bash
hst rasp:capture <name> [options]

# Records an interactive session, writes rasp-scripts/<name>.rasp, then removes
# the temporary rasp-captures/<captureId>.json and screenshot artifact folder.
# Use --keep-capture when you need the intermediate certification capture for debugging.

# Examples:
hst rasp:capture login --channel-name "Client2"
hst rasp:capture login --channel-name "Client2" --login-text user@example.com --password-text MyPass1!
hst rasp:capture login --channel-name "Client2" --no-useWithRfi --keep-capture
```

**Export a capture to RASP:**

```bash
hst rasp:export <captureId> <name> [options]

# <name>   Script name used as the filename, e.g. "login", "logout", "purchase"
#          Output goes to rasp-scripts/<name>.rasp in the current project workspace

# Options:
#   --out, -o              Override the output path (default: rasp-scripts/<name>.rasp)
#   --channel-name         Channel name for the launch step
#   --channel-mode         "dev" for sideloaded apps (default), or published channel id
#   --content-id           Deep-link content_id for the launch step
#   --media-type           e.g. "movie", "episode"
#   --default-keypress-wait  RASP default_keypress_wait in seconds (default: 2)
#   --initial-pause        Pause after launch in seconds (default: 3)
#   --pause-threshold-ms   Gap that triggers an auto-pause (default: 1500)
#   --no-auto-pauses       Disable auto-pause insertion
#   --auto-verify-focus    Emit verify_element_focused_by_tag after each press
#   --useWithRfi / --no-useWithRfi
#                          Enable/disable default RFI credential-flow insertion
#                          when OK lands on a login/password TextInputView
#   --no-auto-detect-credentials  Disable script-login/script-password auto-mapping
#   --text-field <id>=<value>  Explicit text-field mapping (repeatable)
#   --login-text           Override LOGIN token inside the inserted RFI flow
#   --password-text        Override PASSWORD token inside the inserted RFI flow
#   --credential-flow      Override the inserted RFI press/text flow
#   --print                Print YAML to stdout

# Examples:
hst rasp:export signin_1736888000000 login
hst rasp:export signin_1736888000000 login --channel-name "My App" --print
hst rasp:export signin_1736888000000 login --channel-name "Client2" --login-text user@example.com --password-text MyPass1!
hst rasp:export signin_1736888000000 login --no-useWithRfi
hst rasp:export signin_1736888000000 login --text-field emailField=script-login --text-field pwdField=script-password
```

**Validate a RASP file:**

```bash
hst rasp:validate <file>

# Examples:
hst rasp:validate signin_1736888000000.rasp
# Exits 0 on success, 1 on errors. Prints warnings and errors to stderr.
```

Validation checks: `rasp_version` present, `press` keys are valid RASP key names, `pause` values are positive numbers, `launch` has `channel_name`, `text` is non-empty, `verify_*` field formats.

### MCP Tools

**`export_rasp_capture`** — Convert a capture (by id) to RASP YAML. Returns `{ success, yaml, warnings, stats }`. Optional `out_path` to write to disk.

```
Parameters:
  capture_id        (required) ID of the saved capture
  out_path            Write YAML to this path
  channel_name        Override launch channel name
  channel_mode        "dev" (default) or published channel id
  content_id          Deep-link target
  media_type          e.g. "movie"
  default_keypress_wait  Seconds (default 2)
  initial_pause       Seconds after launch (default 3)
  auto_pauses         Auto-detect pauses from gaps (default true)
  pause_threshold_ms  Gap threshold in ms (default 1500)
  auto_verify_focus   Emit verify ops after each press (default false)
  use_with_rfi        Insert RFI credential flow on login/password TextInputView OK triggers (default true)
  login_text          Override LOGIN token inside the inserted RFI flow
  password_text       Override PASSWORD token inside the inserted RFI flow
  credential_flow     Override the inserted RFI press/text flow as an array of
                      { kind: "press", key: "down" } / { kind: "text", text: "LOGIN" } ops
  auto_detect_credentials  Map login/password fields to cert placeholders (default true)
  text_fields         { viewId: "script-login" | "script-password" | literal }
```

**`validate_rasp_script`** — Validate a RASP YAML string. Returns `{ valid, errors, warnings }`. No device required.

```
Parameters:
  yaml   (required) The RASP YAML string to validate
```

### Credential placeholders

Roku cert scripts use `script-login` and `script-password` as placeholders. The cert harness substitutes real credentials from the Roku developer dashboard at runtime. The exporter auto-detects fields matching `/email|username|login|user/i` → `script-login` and `/password|pwd|pass/i` → `script-password`. Override with `--text-field` / `text_fields`.

### RFI credential-flow insertion

RFI insertion is enabled by default (`--useWithRfi`, or `use_with_rfi: true` for MCP export). During export, when a captured `OK`/`Select` press lands focus on a credential `TextInputView`, the exporter keeps that trigger `press: ok` and inserts a cert-friendly press/text sequence for that field. The default email flow emits `text: LOGIN`, and the default password flow emits `text: PASSWORD`; those tokens become `script-login` / `script-password` unless you pass `--login-text` / `--password-text`.

Credential fields are detected from `inputType` / `secureMode` when the recorder captured them, with a fallback to field ids such as `emailInput`, `loginInput`, `passwordInput`, or `secretInput`. Native/RFI dialog key steps covered by the inserted flow are skipped so the generated RASP does not replay both the manual capture and the inserted credential script.

Disable insertion with `--no-useWithRfi` when you want a literal export of the captured key presses. In that mode, the capture flows through as normal `press`/`pause` operations and no RFI credential steps are added. Use `--credential-flow ./flow.rasp` to replace the default inserted sequence; the fragment may contain only `- press: <key>` and `- text: <value>` lines, with `LOGIN` / `PASSWORD` as reserved substitution tokens.

## License

Part of `@tantawowa/hosanna-tools`. See main package for license information.
