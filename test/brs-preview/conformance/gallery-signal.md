# Measure the Roku capture path

Run this offline check before interpreting a new HDMI recording. A
native still, a screenshot request time, a video timestamp and the
app’s clock answer different questions. Keep this control separate from
the [64 gallery inputs](gallery.md).

## Replay the January 2027 reference

Use the root Node version, `npm ci`, FFmpeg and ffprobe 9.0.2. The
lockfile supplies Sharp 0.33.5. Keep the private signal kit outside Git.
It contains the original offline `pattern.zip`, its `pattern.json`
geometry, a sanitized `uvc.json` inventory and three directories named
`trial-1`, `trial-2` and `trial-3`. Each holds `run.json`, `hdmi.mp4` and
the unaltered `shot-N.jpg` stills. Never use a scaled comparison sheet
or a video excerpt as a measurement input.

```sh
suite=test/brs-preview/conformance
export ROKU_SIGNAL_REFERENCE=/path/to/private/signal-kit
kit="$ROKU_SIGNAL_REFERENCE"
out=$(mktemp -d)
node "$suite/gallery-signal.mjs" --usb "$kit/uvc.json" "$kit" \
  "$kit/trial-1" "$kit/trial-2" "$kit/trial-3" > "$out/signal.json"
node --test "$suite/gallery-signal.node-test.mjs"
```

The first command accepts one or more new run directories with the
same chart. Omit `--usb` when no descriptor inventory is available. It
only reads local files. The second command checks the **original** three
movie hashes and measured results when `ROKU_SIGNAL_REFERENCE` is set.
Without the variable it runs the independent clock, color, spatial and
transport tests and skips that one recording check.

The chart ZIP SHA-256 is
`6062d0ca901683228d9ad8a85ce2f9b8aae4d7aa9b96a07534c380f85d615dd9`.
The analyzer pins the chart metadata separately. The original stills
and videos came from a 4850X running OS 16.0.4 with a 1920 × 1080 UI.
The two Edge controls used the same ZIP, no keys and no network.
See [Roku capture limits](../../../website/docs/platforms/roku-capture.md)
for the revisions and results.

## Refresh the reference safely

1. Use the [physical capture wrapper](device.mjs) and follow the
   [lease and cleanup instructions](refresh.md#capture). Reserve a
   physical non-CI Roku on the `ms` Device Deck exclusively. Verify the
   active reservation, identity and assigned capture source. Use only
   the leased target. Never change display settings, start another
   camera client, prompt for permissions or record other channels.
2. For a mode check, match the leased USB input to its system device
   privately. Read the negotiated `UsbLinkSpeed` and the active USB video
   streaming descriptors. Record all frame intervals in 100 ns units
   and check the format’s FourCC and bit depth. Compare them with
   AVFoundation’s `formats` and `activeFormat`. Its decoded pixel format
   cannot identify compression on the USB link. Keep only
   `lines.linkBitsPerSecond` and `lines.entries` in `uvc.json`. Each
   entry needs numeric `width` and `height`, `pixel` (`MJPG` or `YUY2`),
   `bitsPerPixel` (16 for YUY2) and an `intervals` array. Exclude all
   serials, addresses, device IDs and camera identifiers.
3. For a recording, review the silent offline chart, verify its digest
   and use the leased device’s development channel. Verify that
   **Signal reference** is active before recording and at each checkpoint.
   Start the session’s own recorder with `record('start')`, stop it in
   `finally` with `record('stop')` and collect the original MP4. Leave
   enough time for startup and a final still before the 65.536 s clock
   wrap. Use 24–26 seconds of video. Try one run with still requests
   during recording and two with only a before and after still. On
   interruption, stop the recording first and let `withRoku` return
   Home and release the lease even on failure. Confirm both operations.
4. Store each trial in a new private directory. In `run.json`, keep
   `model`, `os`, `displayResolution`, the chart ZIP `sha`, recording
   `ready` and `stopped` times, and `shots`. Each shot has a sequential
   `filename` starting at `shot-0.jpg`, its SHA-256 `digest`, request
   time `ms` and completion time `until`. Times share one monotonic
   millisecond origin. Set `released` to true only after cleanup succeeds.
   Discard unrelated or incomplete recordings. Analyze fresh runs with
   the command above and retain the new video hashes privately.

## Read the report

- **USB.** `advertised` converts intervals to frame rates. `fitsLink`
  tests the 16-bit YUY2 payload of 1920 × 1080 at 60 fps before overhead.
  Even a payload that fits needs a listed mode and a sustained capture.
- **Timing.** The first white cell is the pilot. Fifteen cells encode a
  little-endian counter in 2 ms ticks. Reject ambiguous levels, reversals
  and clock wrap. `missingSlots` counts nominal file intervals missing
  between presentation timestamps, rounded to the nearest interval.
  `repeats` counts consecutive equal readings. Divide positive changes
  by the span between the first and last timestamps for
  `changesPerSecond`. Use the next timestamp to end a hold and one
  nominal interval for the final frame. `p95StepMs` and `maxStepMs`
  use only positive app-clock increments. None of these counts identifies
  losses at an individual capture stage.
- **Matching.** Check `matches` for the nearest clock in the same movie.
  A zero `deltaMs` identifies a matching clock tick. Trial 1, shot 3 and
  frame 208 share 17,706 ms. The 320 × 180 area decode is sufficient for
  the clock, marker and flat interiors. The marker center advances one
  scene pixel per 3 ms and wraps after 1,664 pixels. Its reported p95
  error includes sampling uncertainty and cannot verify fine geometry.
- **Appearance.** Each central 36 × 30 scene-pixel block yields a rounded
  mean per channel. Use the lower median over captures, then the largest
  absolute channel difference. `variation` is the largest deviation
  from the HDMI median. Inspect the 256 ramp centers and count rising
  crossings of green level 128 at scene y = 604 in six stripe groups
  (1, 2, 3, 4, 6 and 12 px). This uses the native JPEG and actual video
  frame dimensions at five seconds. Matrix comparisons use the same
  frame and the 36 individual center pixels. Keep the tagged decode
  even if forcing another matrix looks better.

Use the native still for appearance and ordered device events alongside
motion footage. Keep skipped intervals unmeasured. Do not tune gallery
thresholds, compensate individual samples or infer device rendering speed
from the encoded frame rate.
