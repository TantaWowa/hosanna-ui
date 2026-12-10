# Automated UI Testing

Record, replay, and regression-test Hosanna UI navigation flows — manually or via AI agents.

## Overview

The testing system captures key press sequences with focus snapshots and optional screenshots, then replays them to detect regressions. Two recording methods produce the same JSON format:

| Method | How it works | Best for |
|--------|-------------|----------|
| **Interactive** (`hst test:record`) | You navigate the app; key presses are captured automatically | Exploratory flows, QA-driven tests |
| **Agentic** (MCP tools) | An AI agent drives the app and records steps programmatically | Scripted regression suites, CI |

Both produce recordings that are replayed with `hst test:ui`.

## CLI: use a build that includes `test:*`

`test:record` and `test:ui` are part of **hosanna-tools**. If your global `hst` was installed before those commands existed, `hst --help` will **not** list `test:*` and unknown commands fall through to the default help — exactly as in your terminal.

**Fix — run the CLI from a built hosanna-tools checkout:**

```bash
cd /path/to/hosanna-tools
npm run build
node dist/cli.js test:record --name "Home to details flow"
node dist/cli.js test:ui
```

**Optional — make `hst` point at this build globally:**

```bash
cd /path/to/hosanna-tools && npm run build && npm link
# then: hst test:record --name "..."
```

**Check:** `hst --help` should mention `test:*` in the command groups and list `test:ui` / `test:record` under Commands. If not, you are still on an old binary.

## Prerequisites

1. **Debug proxy running:**
   ```bash
   hst run:debugger
   ```

2. **Hosanna app running** with remote debugging enabled in `debug-flags.dev.json`:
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

3. **For Roku screenshots:** Device IP and developer password (passed via CLI flags or env vars).

4. **Verify connectivity:**
   ```bash
   curl http://localhost:59150/connected-apps
   ```

## Interactive Recording

Navigate the app yourself using the Roku remote or browser keyboard. Each key press is captured automatically via `NotifyKeyEvent`.

**Replay:** When you run `hst test:ui` later, put the app back on the **same screen (and focus) you had when you started this recording** — see [You must start on the same screen as when you recorded](#you-must-start-on-the-same-screen-as-when-you-recorded).

### Start recording

```bash
hst test:record --name "Home to details flow"

# With Roku screenshot support
hst test:record --name "Home to details flow" \
  --roku-ip 192.0.2.192 --roku-password rokudev

# With description
hst test:record --name "Side menu flow" \
  --description "Navigate through all side menu sections"
```

### During recording

The terminal shows each captured key with the resulting focus:

```
🎙  Recording started. Navigate the app using the remote or browser.
    Press "s" to take a screenshot. Press "q" or Ctrl+C to stop.

  [0] Right    → focus: moviesButton
  [1] Select   → focus: movieCollection  📸
  [2] Down     → focus: comedyRow
  [3] Right    → focus: movieCell_2
```

Each step’s **before** snapshot comes from the app’s `NotifyKeyEvent` payload (true focused view at key press, before focus moves). Recordings made before that behavior may have a stale **before** state; re-record those flows if replay fails on step 0.

Terminal controls:
- **s** — Take a manual screenshot (attached to the last step)
- **q** or **Ctrl+C** — Stop recording and save

### Recording saved

```
✅ Recording saved: .../test-recordings/home-to-details-flow_1711300000000.json
   ID: home-to-details-flow_1711300000000
   Steps: 4
   Duration: 12.3s
```

### Options

| Option | Default | Description |
|--------|---------|-------------|
| `--name` (required) | — | Name for this test recording |
| `--description` | — | Optional description |
| `--appId` | first connected | Target app ID |
| `--managementPort` | 59150 | Debug proxy port |
| `--extensionPort` | 59153 | Debug proxy extension WebSocket port |
| `--roku-ip` | — | Roku device IP for screenshots |
| `--roku-password` | — | Roku dev password for screenshots |
| `--screenshot-on-select` | true | Auto-capture screenshot on Select key press |

## Agentic Recording (MCP)

An AI agent drives the app and records steps programmatically using MCP tools.

### 1. Start recording

```
start_test_recording({ name: "Hosanna channel regression", appId: "hosanna-channel-web" })
```

### 2. Navigate and record steps

```
drive({ keys: ["Right", "Right", "Select"] })
record_step({ action: { type: "keys", keys: ["Right", "Right", "Select"] } })

take_screenshot()
record_step({ action: { type: "key", key: "screenshot" } })

drive({ keys: ["Down", "Down"] })
record_step({ action: { type: "keys", keys: ["Down", "Down"] } })
```

### 3. Stop recording

```
stop_test_recording()
```

### 4. Replay via MCP

```
replay_test_recording({ recording_id: "rec_1774387846126_00hljs" })
```

## Replaying Recordings — `hst test:ui`

Both recording methods produce the same JSON format. Replay is identical for both.

### Automatic Initial State Alignment

Before replaying the recorded key sequence, the replay engine **automatically aligns the app to the recording's initial focus state**:

1. **Checks current focus** — Reads the currently focused view
2. **Compares to recording** — Checks if it matches the `initialState.focusSnapshot` from the recording
3. **Jumps if needed** — If focus doesn't match, uses `SetFocusedView` to jump directly to the recorded initial focus
4. **Verifies alignment** — Confirms focus moved to the expected view

This means you can replay a recording **from any screen** — the engine will automatically navigate to the correct starting point before replaying keys.

**Note:** If alignment fails (e.g., the initial view no longer exists in the app), you'll see a warning and replay will proceed anyway. This may cause step 0 to fail with a focus mismatch.

**After each step**, replay checks that focus matches **`steps[i+1].beforeState`** when the next step exists (the same source as the next key’s `NotifyKeyEvent`). The saved `afterState` alone can lag or catch a transient; chaining to the next `before` keeps replay aligned with what actually had focus before the following key.

### Basic replay

```bash
# Replay a single recording
hst test:ui home-to-details-flow_1711300000000

# Replay multiple recordings
hst test:ui recording_1 recording_2 recording_3

# Replay ALL recordings in the test-recordings directory
hst test:ui
```

### Visual regression

```bash
# Compare screenshots against baselines
hst test:ui --compare-screenshots \
  --screenshot-threshold 0.15 \
  --screenshot-fail-percent 2.0

# After intentional UI changes, re-capture baselines without asserting
hst test:ui --update-baselines
```

### Replay options

| Option | Default | Description |
|--------|---------|-------------|
| `--suite <path>` | — | Path to a test-suite.json file |
| `--appId <id>` | (from recording) | Override target app ID |
| `--managementPort` | 59150 | Debug proxy port |
| `--extensionPort` | 59153 | Extension WebSocket port |
| `--stop-on-failure` | true | Stop each recording on first step failure |
| `--step-delay-ms` | 500 | Delay after each action before assertions (ms) |
| `--focus-assert-retry-ms` | 300 | Delay between focus polls when first read doesn't match |
| `--focus-assert-max-retries` | 12 | Max extra polls per step (~3.6s at 300ms) |
| `--screenshot-settle-ms` | 400 | Extra delay before screenshot capture (ms) |
| `--compare-screenshots` | true | Enable visual regression comparison |
| `--screenshot-threshold` | 0.15 | Pixel diff tolerance 0–1 (lower = stricter) |
| `--screenshot-fail-percent` | 2.0 | Max allowed diff % before step fails |
| `--roku-ip` | env `HOSANNA_ROKU_DEVICE_IP` | Roku device IP for screenshots |
| `--roku-password` | env `HOSANNA_ROKU_DEV_PASSWORD` | Roku developer password |
| `--json` | false | Output results as JSON only (for CI parsing) |
| `--report-dir <dir>` | — | Generate HTML visual diff report + JUnit XML |
| `--update-baselines` | false | Re-capture baselines (replays actions, no assertions) |
| `--coverage` | false | Analyze recordings offline, print navigation coverage |

### Continue on failure (see all mismatches)

By default, replay stops at the first failure (`--stop-on-failure=true`). To see **all** failures in a recording:

```bash
hst test:ui my-recording --no-stop-on-failure
```

This is useful when:
- **UI elements were removed** — see exactly which steps are affected
- **Debugging multiple issues** — get the full picture in one run
- **CI reporting** — generate a complete failure report

Example output:
```
FAIL  Home to details flow — 10/56 steps failed (focus: 10, screenshot: 0)
  Step 21: Focus mismatch: expected id "dislikeBtn", got id "moreBtn"
  Step 31: Focus mismatch: expected id "episodeTabBtn1", got id "episodeTabBtn0"
  ...
```

### Skeleton-to-content transitions

When switching tabs or navigating to screens with async data loading, focus may temporarily land on a **screen container** (e.g., `moviesScreen`) while skeleton/loading state is displayed. Once data loads, focus should propagate to the actual content (e.g., `collectionView`).

The replay engine handles this automatically:

1. **Standard retries** — 12 polls × 300ms = 3.6s for normal async transitions
2. **Extended retries** — If focus is on a screen-level view (name ends with `Screen`, `ScreenView`, `ContentScreen`) but expected on content (`collectionView`, `*Content`, `*Cv`, `*Btn`), retries extend by 6 more seconds

This means tests recorded on a pre-loaded app will still pass when replayed on a fresh app load with skeleton states.

To adjust timing for slow data sources:
```bash
hst test:ui my-recording \
  --focus-assert-retry-ms 500 \
  --focus-assert-max-retries 20
```

## Test Suites

Group recordings into suites with setup/teardown hooks.

### Create a suite file

Create `test-suite.json` in the recordings directory:

```json
{
  "name": "Hosanna Channel Regression",
  "description": "Full regression suite for the Hosanna Channel app",
  "recordings": [
    "home-to-details-flow_1711300000000",
    "side-menu-navigation_1711300500000",
    "search-and-play_1711301000000"
  ],
  "go_home_before_each": true,
  "setup_keys": ["Right"],
  "teardown_keys": ["Back", "Back"],
  "expected_initial_focus_id": "collectionView"
}
```

Suite fields:
- **`recordings`** — Ordered list of recording IDs to replay
- **`go_home_before_each`** — Send Back keys to return to root before each recording
- **`setup_keys`** — Keys to press after go_home to navigate to the correct start screen
- **`teardown_keys`** — Keys to press after each recording finishes
- **`expected_initial_focus_id`** / **`expected_initial_focus_name`** — Validate the app is on the right screen before running

### Run a suite

```bash
hst test:ui --suite test-suite.json
```

## Reports

### HTML + JUnit XML

```bash
hst test:ui --report-dir ./reports
# Creates: reports/report.html, reports/junit.xml
```

The HTML report embeds baseline, replay, and diff screenshots inline (base64) so it works as a standalone file. The JUnit XML integrates with CI dashboards (Jenkins, GitHub Actions, etc.).

### JSON output

```bash
hst test:ui --json
```

Outputs machine-readable results for custom CI parsing.

### Navigation coverage

Analyze recordings offline (no running app needed) to see which views and screens are covered:

```bash
hst test:ui --coverage
hst test:ui --coverage --json   # machine-readable
```

## CI Integration

### Web CI

```bash
#!/bin/bash
set -e

# Start debug proxy
hst run:debugger &
DEBUGGER_PID=$!
sleep 2

# Start web app
npm run dev &
APP_PID=$!
sleep 5

# Run tests
hst test:ui --suite regression-suite.json \
  --report-dir ./reports \
  --json

EXIT_CODE=$?

# Cleanup
kill $APP_PID $DEBUGGER_PID 2>/dev/null
exit $EXIT_CODE
```

### Roku CI (lab device)

```bash
#!/bin/bash
set -e

hst run:debugger &
sleep 2

# Deploy to device
hst roku:run --source-root platforms/roku/src --ip $ROKU_DEVICE_IP

# Wait for app to connect
sleep 10

# Run tests
hst test:ui --suite regression-suite.json \
  --roku-ip $ROKU_DEVICE_IP \
  --roku-password $ROKU_DEV_PASSWORD \
  --report-dir ./reports

exit $?
```

### Environment variables

| Variable | Description |
|----------|-------------|
| `HOSANNA_ROKU_DEVICE_IP` / `ROKU_DEVICE_IP` | Roku device IP |
| `HOSANNA_ROKU_DEV_PASSWORD` / `ROKU_DEV_PASSWORD` | Roku developer password |
| `HOSANNA_MANAGEMENT_PORT` | Debug proxy port (default 59150) |
| `HOSANNA_EXTENSION_PORT` | Extension WebSocket port (default 59153) |

## How It Works

### Interactive recording (NotifyKeyEvent)

1. The app's `FocusManager.reportKeyEvent()` calls `sendKeyEventToDebugger()` on every `KeyState.Press`
2. This sends a `NotifyKeyEvent` message via the `RemoteDebugClient` WebSocket to the debug proxy
3. The debug proxy broadcasts to all extension WebSocket clients (including `hst test:record`)
4. The recorder captures the key, queries `GetFocusedView` for the post-navigation focus state, and records the step
5. On `Select` presses, a screenshot is automatically captured

**Performance:** `NotifyKeyEvent` only fires when `remoteDebugClient` is registered (remote debugging enabled). In production, the IoC resolve returns `undefined` immediately — negligible overhead.

### Replay engine

1. For each recorded step, the replay engine sends the same key sequence via the debug proxy
2. After each action, it queries `GetFocusedView` and compares against the recorded focus snapshot
3. If screenshots exist, it captures a new screenshot and runs pixel-level comparison (pixelmatch)
4. Steps pass when focus matches AND screenshot diff is within threshold

### Recording format

Recordings are stored as JSON in `hosanna-ui/remote-debugging/test-recordings/`:

```
test-recordings/
├── home-to-details-flow_1711300000000.json
├── home-to-details-flow_1711300000000/
│   ├── step_1_after.png          # baseline screenshot
│   └── step_3_after.png
├── side-menu-navigation_1711300500000.json
└── test-suite.json
```

Each recording JSON contains the app ID, initial focus state, and an array of steps with before/after focus snapshots and optional screenshot paths.

## Quick Reference

| Task | Command |
|------|---------|
| Record manually | `hst test:record --name "my test"` |
| Record via agent | MCP: `start_test_recording` → `record_step` → `stop_test_recording` |
| Replay one | `hst test:ui <id>` |
| Replay all | `hst test:ui` |
| Replay suite | `hst test:ui --suite suite.json` |
| Update baselines | `hst test:ui --update-baselines` |
| HTML report | `hst test:ui --report-dir ./reports` |
| Coverage | `hst test:ui --coverage` |
| Roku screenshots | Add `--roku-ip 192.168.x.x --roku-password rokudev` |

## Troubleshooting

### `hst test:record` shows only generic help / command not listed

Your `hst` executable is an older build. Rebuild **hosanna-tools** from source and run `node dist/cli.js test:record ...`, or `npm link` after build. See [CLI: use a build that includes `test:*`](#cli-use-a-build-that-includes-test).

### "No connected apps found"
- Ensure debug proxy is running (`hst run:debugger`)
- Ensure the app has `remoteDebug.isEnabled: true` in debug flags
- Check the IP address in `debug-flags.dev.json`

### Interactive recording captures no key events
- Rebuild the app so `FocusManager` includes `NotifyKeyEvent` support
- For web: restart Vite. For Roku: retranspile and redeploy
- Verify the extension WebSocket is connected (check terminal output)

### Replay fails at step 0 with "Focus mismatch"
- The replay engine automatically aligns to the recording's initial focus before replaying keys
- If alignment fails, you'll see a warning: `⚠️  Could not align to initial state`
- Common causes:
  - The initial view no longer exists (removed or renamed)
  - The initial view is not reachable via `SetFocusedView` (e.g., inside a modal that's not open)
  - The app structure changed significantly since recording
- Fix: Re-record the test from the current app structure, or manually navigate to a state where the initial view is reachable

### Screenshot comparison fails with high diff %
- Increase `--screenshot-settle-ms` (default 400ms) to allow animations to complete
- Increase `--screenshot-fail-percent` for screens with dynamic content
- JPEG screenshots (Roku) get an auto-boosted pixelmatch threshold of 0.35

### Replay fails at step 0

Almost always **wrong starting screen** — see [You must start on the same screen as when you recorded](#you-must-start-on-the-same-screen-as-when-you-recorded). You can also use a **suite** with `go_home_before_each` and `setup_keys` so each run returns to a known state before replay. If the UI layout changed, re-record.
