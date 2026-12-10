# Perfetto Tracing Utilities

This directory contains scripts and utilities for enabling and recording Perfetto traces from Roku devices. Perfetto is a performance tracing system available on Roku OS 15.1+.

## Prerequisites

- **Roku OS 15.1 or higher** - Perfetto is only available on Roku OS 15.1+
- **websocat** - Required for recording traces (install via `brew install websocat` on macOS or `cargo install websocat` on Linux)
- **curl** - Required for enabling Perfetto (usually pre-installed on macOS/Linux)
- **Network access** - Your development machine must be on the same network as the Roku device

## Setup

### 1. Configure Environment Variables

Create a `.env` file in either:

- `.vscode/.env` (preferred)
- Root `.env` file

Add your Roku device IP address:

```bash
ROKU_DEV_TARGET=192.0.2.100
# OR
ROKU_IP=192.0.2.100
```

You can also set `CHANNEL_ID` if your channel ID is different from the default "dev":

```bash
CHANNEL_ID=dev
```

## Scripts

### enable-perfetto.sh

Enables Perfetto tracing on a Roku device via ECP (External Control Protocol).

**Usage:**

```bash
./scripts/util/perfetto/enable-perfetto.sh
```

**What it does:**

- Loads environment variables from `.env` file
- Sends a POST request to `http://<ROKU_IP>:8060/perfetto/enable/<CHANNEL_ID>`
- Displays the response from the Roku device

**Environment Variables:**

- `ROKU_DEV_TARGET` or `ROKU_IP` - Roku device IP address (required)
- `CHANNEL_ID` - Channel ID (default: "dev")

**Example:**

```bash
CHANNEL_ID=myapp ./scripts/util/perfetto/enable-perfetto.sh
```

### record-perfetto.sh

Records Perfetto traces from a Roku device via WebSocket connection.

**Usage:**

```bash
./scripts/util/perfetto/record-perfetto.sh
```

**What it does:**

1. Automatically enables Perfetto tracing (unless `SKIP_PERFETTO_ENABLE=1` is set)
2. Connects to the Roku device via WebSocket at `ws://<ROKU_IP>:8060/perfetto-session`
3. Records trace data to a file with timestamp: `perfetto_data_YYYYMMDD_HHMMSS.trace`
4. Shows hex dump of received data (can be disabled)
5. Handles Ctrl+C gracefully to stop recording

**Environment Variables:**

- `ROKU_DEV_TARGET` or `ROKU_IP` - Roku device IP address (required)
- `CHANNEL_ID` - Channel ID (default: "dev")
- `OUTPUT_FILE` - Custom output filename (default: `perfetto_data.trace`)
- `SKIP_PERFETTO_ENABLE` - Set to `1` to skip automatic enabling (default: `0`)
- `SHOW_TRAFFIC` - Set to `0` to disable hex dump output (default: `1`)

**Examples:**

```bash
# Basic recording
./scripts/util/perfetto/record-perfetto.sh

# Custom output filename
OUTPUT_FILE=my_trace.trace ./scripts/util/perfetto/record-perfetto.sh

# Skip automatic enabling (if already enabled)
SKIP_PERFETTO_ENABLE=1 ./scripts/util/perfetto/record-perfetto.sh

# Disable traffic logging
SHOW_TRAFFIC=0 ./scripts/util/perfetto/record-perfetto.sh
```

**Stopping Recording:**

Press `Ctrl+C` to stop recording. The script will:

- Save the trace file
- Display file size
- Provide instructions for viewing the trace

**Viewing Traces:**

Open the recorded `.trace` file in Perfetto UI:

- https://ui.perfetto.dev/
- Drag and drop your trace file to view it

## PerfettoUtil TypeScript Class

The `PerfettoUtil` class provides a TypeScript API for instrumenting your application with Perfetto tracing events.

### Import

```typescript
import { PerfettoUtil } from '@hs-src/hosanna-bridge-lib/PerfettoUtil';
```

### Getting the Instance

The `PerfettoUtil` is registered in the IoC container and can be injected:

```typescript
import { inject } from '@hs-src/hosanna-bridge-lib/decorators';

class MyClass {
  @inject() private perfettoUtil!: PerfettoUtil;

  myMethod() {
    this.perfettoUtil.instantEvent('my.event');
  }
}
```

Or resolve it directly:

```typescript
import { resolve } from '@hs-src/hosanna-bridge-lib/decorators';

const perfettoUtil = resolve<PerfettoUtil>('perfettoUtil');
```

### Enabling Perfetto

Perfetto must be enabled via debug flags. Add to your `debug-flags.*.json`:

```json
{
  "perfetto": {
    "enabled": true
  }
}
```

**Note:** Perfetto tracing requires Roku OS 15.1+. In the browser emulator and
on older Roku versions, these methods are no-ops.

### API Methods

#### Instant Events

Record a point-in-time event:

```typescript
perfettoUtil.instantEvent('event.name');
perfettoUtil.instantEvent('event.name', { key: 'value' });
```

#### Duration Events

Track the duration of an operation:

```typescript
// Begin an event
perfettoUtil.beginEvent('operation.start', { operationId: '123' });

// ... do work ...

// End the event
perfettoUtil.endEvent();
```

#### Scoped Events

Automatically track duration using a scoped event:

```typescript
const scopedEvent = perfettoUtil.createScopedEvent('operation', { id: '123' });
if (scopedEvent) {
  try {
    // ... do work ...
  } finally {
    scopedEvent.end(); // Automatically ends the event
  }
}
```

#### Flow Events

Track asynchronous operations across different parts of your code:

```typescript
// Start a flow (flowId must be > 0)
const flowId = 12345;
perfettoUtil.flowEvent(flowId, 'data.load.start');

// ... later, in a different part of the code ...

// End the flow
perfettoUtil.terminateFlow(flowId, 'data.load.complete');
```

#### Helper Methods

**Player Tracing:**

```typescript
perfettoUtil.tracePlayerStart();
```

**Data Load Tracing:**

```typescript
perfettoUtil.traceDataLoad('fetchUserData');
perfettoUtil.traceDataLoad('fetchUserData', { userId: '123' });
```

**Render Tracing:**

```typescript
perfettoUtil.traceRender('VideoPlayer');
perfettoUtil.traceRender('VideoPlayer', { videoId: 'abc123' });
```

**Playback Flow:**

```typescript
const flowId = 12345;
perfettoUtil.startPlaybackFlow(flowId, 'video123');
// ... playback happens ...
perfettoUtil.endPlaybackFlow(flowId, 'completed');
// or
perfettoUtil.endPlaybackFlow(flowId, 'error');
```

### Error Handling

All `PerfettoUtil` methods are designed to never throw exceptions. If Perfetto is disabled, unavailable, or encounters an error:

- Methods return early (no-op)
- Errors are logged as warnings
- App functionality is never affected

### Platform Support

- **Roku OS 15.1+**: Full support
- **Roku OS < 15.1**: No-op (methods return without doing anything)
- **Roku browser emulator**: No-op implementation

### Example Usage

```typescript
import { PerfettoUtil } from '@hs-src/hosanna-bridge-lib/PerfettoUtil';
import { inject } from '@hs-src/hosanna-bridge-lib/decorators';

class VideoPlayer {
  @inject() private perfettoUtil!: PerfettoUtil;
  private playbackFlowId = 0;

  async playVideo(videoId: string) {
    // Record instant event
    this.perfettoUtil.tracePlayerStart();

    // Start playback flow
    this.playbackFlowId = Date.now();
    this.perfettoUtil.startPlaybackFlow(this.playbackFlowId, videoId);

    // Track data loading
    const loadScope = this.perfettoUtil.createScopedEvent('video.load');
    try {
      await this.loadVideoData(videoId);
      this.perfettoUtil.traceDataLoad('videoMetadata', { videoId });
    } finally {
      loadScope?.end();
    }

    // Track rendering
    this.perfettoUtil.traceRender('VideoPlayer', { videoId });

    // End playback flow when done
    this.perfettoUtil.endPlaybackFlow(this.playbackFlowId, 'completed');
  }

  private async loadVideoData(videoId: string) {
    // ... load video data ...
  }
}
```

## Troubleshooting

### Script Issues

**Error: ROKU_DEV_TARGET or ROKU_IP not set**

- Make sure your `.env` file exists and contains `ROKU_DEV_TARGET` or `ROKU_IP`
- Check that the script is reading from the correct location (`.vscode/.env` or root `.env`)

**Error: websocat is not installed**

- Install websocat: `brew install websocat` (macOS) or `cargo install websocat` (Linux)

**Error: Failed to enable Perfetto tracing**

- Verify Roku OS version is 15.1 or higher
- Check that the device IP address is correct
- Ensure the device is on the same network
- Try enabling manually via the Roku ECP API

**No trace data recorded**

- Make sure Perfetto is enabled (`perfetto.enabled: true` in debug flags)
- Verify the app is running and generating events
- Check that the WebSocket connection was established

### TypeScript API Issues

**Perfetto events not appearing**

- Verify `perfetto.enabled: true` in your debug flags
- Check OS version is 15.1+ (older versions will silently no-op)
- Ensure the app is actually calling the Perfetto methods

**Methods throwing errors**

- This should never happen - all methods are wrapped in try-catch
- If you encounter errors, check the console for warnings
- Verify the `PerfettoUtil` is properly injected

## Additional Resources

- [Perfetto UI](https://ui.perfetto.dev/) - View and analyze trace files
- [Roku Developer Documentation](https://developer.roku.com/) - Roku platform documentation
- [Perfetto Documentation](https://perfetto.dev/docs/) - General Perfetto documentation
