# Video capture

Hosanna Tools can record a scenario independently of the test runner. The same
capture service is available through `hst capture`, the public package API,
the Hosanna debugger MCP, and application-owned Vitest suites.

Every standalone capture stops and finalizes after 180 seconds by default.
Pass `--timeout <seconds>` in the CLI or `timeoutSeconds` in the API/MCP to
change it. Pressing Ctrl+C stops a CLI capture earlier.

## Record a Roku through its assigned capture card

Reserve the Roku and capture source through Device Deck first. On macOS, HST uses ffmpeg's AVFoundation input. Install ffmpeg and list the
available inputs when you do not know their names:

```bash
ffmpeg -hide_banner -f avfoundation -list_devices true -i ""
```

Then record the capture-card video and optional audio input:

```bash
npx hst capture roku \
  --video-device "USB Video" \
  --audio-device "USB Digital Audio" \
  --output recordings/roku-demo.mp4
```

HST auto-selects a sole external video input, or a sole capture-card-like input
when a webcam is also present. Pass `--video-device` when selection is
ambiguous. Before driving a physical Roku from the Mac Studio, verify that the
Mac is connected to Wi-Fi `zion`.

## Record a Roku capture window or browser emulator

To record a Roku capture already visible in QuickTime Player:

```bash
npx hst capture roku \
  --source macos-window \
  --application "QuickTime Player" \
  --window-title "Movie Recording" \
  --output recordings/roku-quicktime.mov
```

Window lookup requires Accessibility permission for the terminal or agent.
Screen and window recording require macOS Screen Recording permission. Pass
`--window-id` to bypass application/title lookup.

Record a full display or a fixed rectangle with:

```bash
npx hst capture web --source macos-screen --display 1
npx hst capture web --source macos-screen --rect 100,80,1920,1080 --show-cursor
```

## Let an agent drive the scenario

The debugger MCP exposes four tools backed by the same capture manager:

```text
start_video_capture({
  platform: "roku",
  videoDevice: "USB Video",
  audioDevice: "USB Digital Audio",
  timeoutSeconds: 300,
  outputPath: "recordings/roku-agent-demo.mp4"
})

get_state()
drive({ keys: ["Right", "Right", "Select"] })
add_video_marker({ name: "details-ready" })
drive({ keys: ["Select"] })
stop_video_capture()
```

`get_video_capture_status` lists the active and recent sessions. Starting a
second recording while one is active fails instead of competing for the same
device. MCP shutdown stops and finalizes an active recording.

Capture and input are separate concerns. Drive Roku and browser emulator journeys with the MCP remote tools.

## Use the package API

```typescript
import { capture } from '@tantawowa/hosanna-tools';

const session = await capture.start({
  platform: 'roku',
  videoDevice: 'USB Video',
  outputPath: 'recordings/roku-demo.mp4',
  timeoutSeconds: 240,
});

session.addMarker('details-ready', { contentId: 'programme-123' });
const result = await session.stop();
```

The lower-level API is also exported from
`@tantawowa/hosanna-tools/capture`.

## Record a Vitest UI run

Browser targets continue to use Playwright WebM capture. Roku device suites use the standalone capture service:

```typescript
export default defineHosannaTestConfig({
  // ...
  video: {
    enabled: true,
    timeoutSeconds: 300,
    videoDevice: 'USB Video',
    audioDevice: 'USB Digital Audio',
  },
});
```

For Roku device tests, `video: true` selects AVFoundation and may require
`videoDevice` when multiple inputs exist. The finalized video is embedded in the existing Hosanna HTML test report.

## Output and manifests

The default output directory is `recordings/`. Each standalone recording has
a JSON sidecar next to it:

```text
recordings/roku-demo.mp4
recordings/roku-demo.mp4.capture.json
```

The manifest contains the capture source, target and capture-input identity, timestamps,
stop reason, byte count, errors, and agent-added markers. Video is reviewable
evidence; assertions and command-plane state remain the regression verdict.
