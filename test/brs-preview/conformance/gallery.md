# Validate the 64 gallery inputs

From the Hosanna UI root, use the Node version in `.nvmrc` and run `npm ci`.
Use a local, clean [Roku samples checkout](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components)
at `35f8dcb7a1e0840f950920e7a635e45542c94d01` with the selected folders present.
Keep it, all ZIPs, responses, reports and captures outside this repository.

```sh
suite=test/brs-preview/conformance
out=$(mktemp -d)
node "$suite/gallery.mjs" --plan > "$out/plan.json"
export ROKU_SAMPLES_CHECKOUT=/path/to/samples
export ROKU_GALLERY_ZIPS=/path/to/original-archives
export ROKU_GALLERY_RESOURCES=/path/to/offline/resources.zip
node "$suite/gallery.mjs" --checkout "$ROKU_SAMPLES_CHECKOUT" \
  --packages "$ROKU_GALLERY_ZIPS" --resources "$ROKU_GALLERY_RESOURCES" > "$out/inputs.json"
node --test "$suite/gallery.node-test.mjs"
```

`--plan` works without these external inputs. The second command checks
the revision, original ZIP SHA-256, each extracted file in memory against
its local source and the offline response archive. It neither launches the
samples nor accesses the network. The original set has **64 ZIPs and 827
files**. Read `counts`, `source`, `responses` and each row's `original` and
`status`. Missing or changed inputs cause exit 1 and retain all rows.
`verified` describes input identity only. Without the three environment
variables the tests omit the external file comparison.

## Reconstruct a missing archive set

Prefer the exact gallery originals. To reproduce them from the clean
checkout, use Python 3 with zlib 1.2.12. The two original ZIP timestamps,
sort order, Unix modes and compressor matter. This optional step writes
to a new folder, checks every digest and leaves the checkout untouched.
Rerun validation above with the resulting `ROKU_GALLERY_ZIPS`.

```sh
export ROKU_GALLERY_ZIPS="$out/originals"
python3 - "$out/plan.json" <<'PY'
import hashlib, io, json, os, pathlib, sys, zipfile
root = pathlib.Path(os.environ["ROKU_SAMPLES_CHECKOUT"])
out = pathlib.Path(os.environ["ROKU_GALLERY_ZIPS"])
out.mkdir()
late = {"AdvancedRowList", "variableWidthRowList", "zoomRowListDefaultLayoutTest"}
for row in json.loads(pathlib.Path(sys.argv[1]).read_text())["rows"]:
    folder = root / row["path"]
    stamp = (2026, 12, 31, 18, 39, 8) if row["id"] in late else (2026, 12, 31, 18, 6, 20)
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        for file in sorted(folder.rglob("*")):
            if not file.is_file() or file.is_symlink():
                continue
            entry = zipfile.ZipInfo(file.relative_to(folder).as_posix(), stamp)
            entry.create_system = 3
            entry.external_attr = (0o100755 if file.stat().st_mode & 0o111 else 0o100644) << 16
            archive.writestr(entry, file.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=6)
    if hashlib.sha256(data.getvalue()).hexdigest() != row["sha"]:
        raise ValueError("ZIP drift for " + row["id"])
    (out / (row["id"] + ".zip")).write_bytes(data.getvalue())
PY
```

## Keep all inputs offline

49 rows are self-contained. The 15 `external` rows reference historical
URLs. Both Edge sessions must use the same local response archive and
block all outgoing requests. The archive is an external test fixture with
replacement images and generated feeds. Its SHA-256 is
`a138d685aa80904af4d396e845a08161327861355b0b2c1356c6174bf9726641`.
All 57 referenced paths are present, including the four MarkupList icons,
both generated series of 12 images and the paths inside XML feeds.
Four additional grid XML aliases at the host root are unused by those
inputs. XML namespace and schema declarations do not fetch resources.
Record actual requests, missing responses and errors during replay.
Static references alone cannot prove a request occurred.

Never send these 15 originals to hardware that could reach the live hosts.
If the pinned responses cannot be served offline to the identical package,
leave the original device comparison unmeasured. Any substituted URI or
other edited channel is a separate control. Keep its own ZIP digest and
label. `assertOriginalCapture` rejects controls and requires the recorded
source revision, original ZIP hash, external fixture hash where applicable,
scene resolution and exact scheduled checkpoints. Record actual timings
separately. Check the bytes again at launch. Use the [Device Deck lease and
cleanup path](refresh.md) for all physical runs.

## Apply the checks

[Package identities](gallery-inputs.mjs) and [per-sample journeys](gallery-cases.mjs)
expand into the JSON plan. Retain one row per sample. Run both declared
modes for `RectangleExample`. An implicit manifest uses the HD test case.
Record actual scene and display dimensions separately. Compare HD at
1280 × 720 and FHD at 1920 × 1080. Never stretch one resolution to score
another or turn a missing variant into a pass.

- Use the same package bytes, empty launch arguments, local responses,
  viewport and key schedule on Roku and both simulators. Capture startup
  and confirm the active app. Allow 4950 ms to reach the first checkpoint,
  recording any additional startup delay. Each `atMs` is relative to that
  initial frame. A `press` sends one ECP key at `pressAtMs` and samples
  875 ms later. A `wait` advances time with no input. Checkpoints are
  2200 ms apart. Keep the original 64 rows even when a session ends early.
- Compare the named foreground and all visible text, geometry and crops
  independently at every applicable checkpoint. Require exact strings,
  wrapping, truncation, glyph presence and style. Allow 3 scene pixels per
  edge and 2 per baseline. In each foreground region allow at most 2% of
  pixels with any RGB channel differing by more than 24 on the 0–255 scale.
  A missing item, wrong overlap or incorrect clipping fails even if its
  area is small. Only changing clock digits may be excluded where listed.
  Measure the clock bounds and the rest of the header.
- Use `isBlankFrame` on the app viewport. An almost uniform frame has at most
  12 levels of variation per channel after trimming 0.01% of extreme pixels
  at each end. Reject missing, blank, stale, background-only and unrelated
  output. A fully masked or faded interval is meaningful only when matched
  between verified visible phases in a continuous recording. A blank still
  cannot supply the foreground check.
- For motion, record at least 15 fps through the stated cycle or key
  transition. Align the first common event once. Compare starts, intermediate
  frames at 25%, 50% and 75%, extrema, holds, reversals and completion.
  Allow 6 scene pixels of displacement and 134 ms for timing differences
  (two frames at 15 fps). Do not realign individual frames. More than 100 ms
  of key skew makes that comparison unmeasured.
- Check actual focus, selection, state and callback values, counts and
  order. Require the device sequence exactly. Capture press and release,
  transitions and settled state. For static scenes require the named
  foreground and state to persist through the second checkpoint. A missing
  observable or inaccessible callback is unmeasured. Use only the listed
  `inapplicable` reasons. Do not infer event parity from a screenshot.
- Score each simulator independently against Roku. Record mismatch,
  unsupported, unmeasured and inapplicable separately. Combined parity
  requires **every applicable** visual and behavioral check in every
  required mode. A working launch or a control result cannot count.

## Capture matching journeys

Build the local preview server and install the two pinned test dependencies
using [Replay in Microsoft Edge](README.md#replay-in-microsoft-edge). Install
`ffprobe` for recording checks and `ffmpeg` with the `libvpx` encoder for
Edge video. Set the three gallery variables above
and `BRS_ENGINE_MODULES` to the external `node_modules` directory containing
`brs-engine@2.7.4` and `brs-scenegraph@0.7.4`. Run from a clean, built
revision. Keep the capture directory private, outside any Git checkout.

```sh
suite=test/brs-preview/conformance
evidence=$(mktemp -d)
capture_gallery() {
  node "$suite/gallery-replay.mjs" --out "$evidence" \
    --checkout "$ROKU_SAMPLES_CHECKOUT" --packages "$ROKU_GALLERY_ZIPS" \
    --resources "$ROKU_GALLERY_RESOURCES" "$@"
}
capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" FloatingFocusWrap
capture_gallery --source edge --modules "$BRS_ENGINE_MODULES"
```

The first command selects one example. The second covers all 65 requested
resolution cases across 64 examples, including the first result. Each
session uses a fresh browser context on a disposable loopback origin. The
two Edge processes use the login home. Both block outgoing network access.
The reference receives only exact fixture responses. Hosanna reads those
bytes from its normal preview asset bundle. A non-pausing Edge logpoint
counts those lookups. If that binding changes, check the recorded gaps.

The Hosanna gallery driver and probe replay use `--timing native`.
To reproduce one launch outside the recorder, run
`node packages/tools/dist/cli.js preview "$ROKU_GALLERY_ZIPS/PosterAnimation.zip" --timing native`.
The 1,000 ms splash minimum runs on the page navigation clock.
Measure entry, scene initialization, the return from `show()` and visible
content separately. Console arrival does not establish first paint.

For `PosterAnimation`, check all seven foreground crops against the same
device recording. The first checkpoint is due at 4,950 ms and the last
at 18,150 ms. Check the actual `originMs` on both targets. If starting
HDMI delayed the first checkpoint, retain that run as a late capture
and collect a separate on-time reference. Do not shift individual frames
or infer two complete ten-second cycles from seven stills. For two cycles,
start a separate recording before launch and run through at least 22 seconds.
Keep any footage of the player home screen private.

For motion cases, the recorder sets the Edge window's **content area** to
the scene size with `Browser.setContentsSize` before drawing the blank
pre-roll. A Playwright viewport of 1280 × 720 can still yield a 1272 × 636
first swap. An outer window size does not guarantee a matching content
area. If Edge rejects the command, capture fails before launch.

Recording starts on the launch clock and ends when Edge acknowledges
stop. Read `frameClock` in the private `run.json` for each
`edge-frame-swap` recording.

- `durationMs` is the measured interval. The 25 fps WebM has a frame at
  zero and every 40 ms **strictly before** stop. Its encoded duration
  rounds up to a whole frame. Use the measured stop for comparisons.
- `swapsMs` retains every compositor timestamp relative to start, in
  arrival order. `selectedSwapIndices[i]` points to the last swap at or
  before `i * periodMs`. A value of `-1` means the initial image. Repeated
  indices show held images. Skipped indices indicate intervening swaps.
- `receivedMs[i]` records when the Node callback received swap `i` on the
  same launch clock. A presentation can lie slightly in the future at
  receipt. Inspect both arrays in delivery order. Never substitute receipt
  time, reorder swaps or move timestamps across a 40 ms boundary. Older
  recordings lack receipt times and retain their original scoring.
- Edge can report a pending presentation at or after stop.
  `excludedAtOrAfterStop` counts those trailing swaps. They cannot
  extend the video or replace a frame. A swap between the last boundary
  and stop also has no eligible sample. Keep the raw times unchanged.

A lead of a full 40 ms period or more is a clock error. So are negative,
nonfinite or decreasing times and a trace without any usable swap.
Missing images, inconsistent viewports and cropped video frames fail
capture. The recorder checks the pre-roll JPEG and every swap's JPEG,
including superseded swaps and the stop tail. A size error identifies
the pre-roll or zero-based swap index. These image errors, cancellation,
and failures opening the browser, encoding or writing files still stop
the batch and remove the unfinished directory.

When only the swap clock fails validation, the recorder keeps the
independent checkpoint images, commands and events. Inspect
`motionFailure.reason` in `run.json` for the offending index, presentation,
previous time and stop where available. The private `motion-clock.json`
contains all delivered swap and receipt times, including the tail. Its
digest is verified alongside the stills. Nonfinite values are strings.
There is no WebM or usable `frameClock`. The run cannot earn a pass.
Motion remains unmeasured.

The Edge command finishes independent cases, names each rejected run
and exits 1. The report and score commands still write JSON and also exit
1 with those keys in `rejected`. Original and control keys stay distinct.
Resuming the same selection reuses the rejected run and still fails.
Keep that evidence. Use a separate directory for a new investigation.

To check both clocks, run
`capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" AnimationParallelExample AnimationColorExample`.
Each original has four HD checkpoints with no keys. Compare each trace in
delivery order and check every still digest with the report command below.
The replay tests cover inversions within one slot and across two slots.

To check startup at both sizes, run
`capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" MaskGroupExample MultiStyleLabelExample`
twice, assigning a new `evidence=$(mktemp -d)` before each run. Check
both targets' `viewport`, `sceneResolution`, first `swapsMs`, video
dimensions and checkpoint frames. Expect HD for the mask and FHD for
the labels. Verify mapped artwork on the mask and two Select presses
with four ellipsis messages on the labels. A complete recording alone
cannot establish visual or behavioral parity.

The recorder converts full-range JPEGs to TV-range VP8 and records
`frameClock.colorRange` as `tv`. Check the HDMI stream separately before
making a composite. Even with matching video levels, the HDMI capture
can differ from the Ultra’s own screenshot. Use native stills for
pixel comparisons. See [measure the signal path](gallery-signal.md) to
check color, spatial detail and timing before comparing new recordings.

Use a fresh output directory to refresh an older clip. Replaying into
the original directory reuses verified observations. Without this
timestamp marker, short movements can appear slower on video. On Edge
159 with Playwright 1.63, 16 HD and FHD CSS and canvas sweeps gained
73–90 ms in the old recording. The timestamped recordings differed from
the animation clock by at most one video frame. For the grid checks, see
[moving focus outlines](arraygrid.md#moving-focus-outlines).

### Collect device evidence

Follow [Device Deck setup](refresh.md#capture). These commands replace the
developer channel. Each run takes its own exclusive lease on a physical
non-CI Roku on `ms`, confirms its identity, then sends Home and confirms
release on exit. Supply no device address. The script checks the active
developer channel and title before keys and around screenshots. The lab
needs HDMI recording for timed journeys. Leave display settings unchanged.
The test profile is a 1080p UI on Roku Ultra. Both simulators expose
that display profile even to a 720p app. The viewport follows the scene.
For a plain `roScreen` channel, the probe checks the screen that Hosanna
created. The empty HTML canvas present before launch is insufficient.
The command records still dimensions and device UI resolution separately.
For the reference it checks both the app's display buffer and the visible
canvas, redrawing native FHD content after startup if required. A requested
mode that the app does not enter stays unmatched.

```sh
capture_gallery --source device
```

The 15 external originals have an explicit unmeasured device result. For
supplemental comparisons only, run the following in this order.

```sh
capture_gallery --source device --control
capture_gallery --source edge --control --modules "$BRS_ENGINE_MODULES"
```

The hardware control substitutes only the reviewed URL prefixes in the
package and its nested feeds. A temporary fixture server accepts only the
leased Roku and exact fixture paths on its private network. The Edge pair
rebuilds that same control and response bundle locally and checks both
hashes against the device run. Keep the private `endpoint` file with the
local evidence, never in shared reports. No control fills a missing original.

### Inspect or resume

```sh
node "$suite/gallery-replay.mjs" --source report --out "$evidence" > "$evidence/index.json"
node --test "$suite"/gallery*.node-test.mjs
```

The index retains all 64 rows even during an interrupted refresh. Follow
each relative `report` path to its `run.json`. Frame and video filenames
are relative to that report. Inspect `commands` (actual send and return
times), `frames` (request and receipt times, dimensions, blank flags and
digests), ordered `events`, resource hits, errors and gaps. Times use
milliseconds since that target's launch, with `originMs` marking the
scheduled first still. Device keypress acknowledgements do not establish
the instant of physical release. Match transitions using actual input
skew and one shared visible event. Record unavailable callbacks as
unmeasured. Never infer them from a focus highlight.

`captured` means the expected observations were collected. It says nothing
about parity. Inspect `partial`, `blank`, `unsupported`, `error` and
`unmeasured` separately. A device video that ends before the last
checkpoint is partial. Even a full-duration video can drop intermediate
frames. Check each required transition before comparing its timing.
A capture can include both blank and nonblank frames. Review the named
foreground even if the whole image is nonblank.
An error panel, splash, wrong resolution or stale content cannot establish
a match.

Repeat the same command to verify saved digests and resume missing cases.
Reading a report rejects stale launch arguments, checkpoint schedules and
display profiles marked captured. A paired control must match both device
digests, including the offline responses.

A normal interrupt closes active sessions, drops only the unfinished case
and preserves all complete reports. If a crash left a `.lock` directory,
check the process and lease before moving that directory aside. Use a fresh
directory for a different build or deliberate recapture. Never publish
raw reports, endpoint files, originals or unreviewed footage. Link only
reviewed, privacy-checked stills and comparison video.

## Score an existing replay

Install `ffmpeg` and `ffprobe` on PATH. Use a private output directory and
the full **capture** commit from the Edge sessions. The scoring checkout
can be newer than the simulator under test. No device, browser, package
installation or app launch takes place in this step.

```sh
suite=test/brs-preview/conformance
head=$(node -p 'require(process.argv[1]).head' \
  "$evidence/ExtendingCustomComponents-hd-original-hosanna/run.json")
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" > "$out/measured.json"
node --test "$suite/gallery-score.node-test.mjs"
```

Confirm `head` against the intended build first. A different simulator
revision, changed digest, wrong key sequence, malformed recording or
contradictory timestamp rejects that comparison. Inspect `rejected` and
the exit status. Missing or incomplete evidence stays unmeasured. A blank
checkpoint cannot earn a pass. A failed launch on Roku leaves both
comparisons unmeasured. A simulator that reports an unsupported API gets
its own unsupported result when Roku evidence exists.

Read `rows[].cases[].results.hosanna` and `.engine` independently.
`sources` points to each private run manifest with the ZIP digest,
revisions, display and scene dimensions. Frame indices identify the
corresponding files in that manifest. The CLI reports the following
measurements.

- `frames` contains native sRGB counts in the viewport and named
  [foreground rectangles](gallery-pixels.mjs). Rectangles are
  `[left, top, width, height]`. Ink bounds use exclusive right and bottom
  edges. The first rectangle's white or yellow mask locates visible ink.
  Inspect actual text, baselines and clipping separately. Only the two
  solid rectangle cases can earn automatic visual passes. For a clock,
  retain the raw viewport delta and check the header crops. Review the
  clock visually, excluding just the digits.
- `events` lists the first differing application message and the arrival
  times in milliseconds from each key to its checkpoint. Compare both
  global order and per-key slices. Identical empty logs cannot prove
  observer delivery. Mark unavailable callbacks unmeasured even when the
  screen looks right.
- `motion` uses [decoded frames](gallery-motion.mjs). For translated
  rectangles, align on the first rightward crossing of x=280 and sample
  every quarter-leg on a single clock. The observer label uses the first
  long-to-short change. The spinner envelope covers the visible sweep.
  Ramp profiles use a 3×3 interior patch and a shared crossing direction.
  Inspect alpha and color separately from timing because recording
  pipelines can convert color levels.
- For other transitions the activity trace uses 320 × 180 pixels, except
  for the native counter crop. Pulses start at 12 changed pixels and
  group gaps up to 145 ms. The first paired change of at least 100 pixels
  anchors key comparisons. `shifted` includes relative start and end
  deltas plus activity at 25%, 50% and 75% of the Roku transition.
  Confirm that each pulse belongs to that key on the recordings. Codec
  refreshes, caret changes and dropped frames can affect the trace.
  Activity counts alone never prove motion or callback parity. Compare
  geometry only on native-resolution captures.

### Check launch timing before comparing motion

New captures carry `launchTimingVersion: 1`. The scorer applies the check
when **either** run in a pair has that marker. Two earlier captures retain
their original report and review binding by default. To recheck them,
write a separate report from the same untouched captures.

```sh
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" \
  --launch-timing --calibrated --perceptual > "$out/launch-checked.json"
```

Read `launchTiming` on each measured simulator result. Its `device` and
`simulator` clocks start at the respective launch requests. Compare actual
screenshot requests (`requestsMs`) and key sends (`inputsMs`) in order.
A matched schedule requires both origins within 134 ms of 4,950 ms,
every paired request within 134 ms and every paired key within 100 ms.
A matched schedule alone cannot establish a matching animation.

- For `basis: launch`, a timing gap leaves all applicable checks
  `unmeasured`. These scenes run before any input, including
  `SimpleAnimatedSprite` whose keys change its speed. The raw pixels,
  callbacks, relative periods and motion traces remain in `measurements`.
  Neither an image score nor a signed review can turn those observations
  into a pass or a loss. The pair has no review binding.
- For `basis: input` and `basis: settled`, the launch schedule can be
  `unmeasured` while the settled state and key-relative measurements remain
  comparable. The existing checks for key skew, event order, frame clocks
  and media integrity still apply. Inspect those verdicts separately.

For example, a slow HDMI start moved the Ultra's `PosterAnimation` origin
to 5,942 ms. Local request skew stayed within 11 ms. Against the same
Edge frames, the raw crop difference changed from 22.82% to 1.95% for
Hosanna and from 2.09% to 34.04% for brs-engine. Exclude the late pair.
`recordRequestedMs` and `recordReadyMs` bracket recorder startup.
`firstMessageMs` is the first retained console message. Neither it nor
recorder readiness indicates first visible paint. The video duration
does not determine the launch offset.

To replace a late run, keep its folder and choose a fresh `evidence`
directory. Repeat `capture_gallery --source device PosterAnimation` and
`capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" PosterAnimation`
using the same inputs. Check all seven timestamps before inspecting pixel
errors. Never move a frame or select an offset to improve agreement.

### Measure a complete fade or color cycle

Use `PosterAnimation` and `AnimationColorExample` for an offline check of
both durations. Capture each original ZIP on Roku and both Edge targets
using the commands above. Check all seven poster requests and all four
color requests against launch. Retain late captures separately.

New ramp recordings carry `rampCycleVersion: 1`. Either side of the pair
enables this measurement. Two older recordings keep their original
scores and review bindings by default. To remeasure those recordings,
keep the reports separate and inspect the new binding before reviewing.

```sh
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" > "$out/original.json"
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" \
  --ramp-cycles --launch-timing > "$out/cycles.json"
node --test "$suite/gallery-motion.node-test.mjs"
```

In `measurements.motion`, compare `device` and `simulator` separately.
Each profile keeps the decoded patch `values`, raw midpoint `crossings`
and `confirmed` crossings as zero-based frame indices. After the initial
1.25 seconds, the observed range must span at least 20 levels. Two
consecutive frames at least two levels beyond the midpoint establish
each side. Keep the first crossing frame that reaches the other side
without crossing back, even if confirmation comes later.

Use the first two confirmed rising crossings on both recordings, or
falling if only that direction has two on each. Both outer quarters of
each observed range must appear between those crossings. Divide their
frame difference by the recording's own frame rate. For example, a
25 fps poster trace had rising frames 63, 193 and 313. A one-frame
rebound from 97 to 98 at frame 193 interrupted a falling leg. The
confirmed interval was 250 frames (10,000 ms), up from 130 frames
(5,200 ms) in the original report.

The declared duration only sets the offsets for the nine `points`.
Check the endpoints, intermediate levels and reversals on that shared
clock. Keep the 134 ms timing limit. An in-range period alone cannot
establish a match. HDMI processing can alter color and opacity levels.
No complete cycle in a common direction leaves motion and timing
unmeasured and prevents a signed verdict. The launch check also applies
when refreshing ramps, even if both recordings predate it.

### Check sensitivity to JPEG edges

Keep the original pixel score when investigating recording artifacts.
For example, on the [60816856 replay](https://github.com/TantaWowa/hosanna-ui/pull/178)
the Ultra stills used 4:2:0 JPEG and both Edge images were PNG. At
checkpoint 0 in `ZORectanglesExample`, both simulators had identical RGB
pixels in the 180 × 60 crop at (190, 195). Each differed from Roku on
874 of 10,800 pixels. All 874 were within 2 px of a known rectangle edge.
The same crop in `PCRectanglesInheritExample` had 820 such differences.

To test sensitivity, encode the unmodified full HD-scene PNG (1280 × 720)
with Sharp `.jpeg({ quality: 85, chromaSubsampling: '4:2:0' })`, decode
back to RGB and compare the crop with the original PNG. This reproduced
874 changed pixels in the first sample and 759 in the second. The
experiment shows how easily JPEG can affect thin colored edges. It
cannot isolate every cause of the difference. Keep both mismatches,
include every edge pixel and apply the original 2% threshold.

### Add the capture-calibrated score

Pass `--calibrated` to the same scoring command. The strict report and
review bindings stay intact. Read the [calibration protocol](gallery-calibration.md)
for the version, per-region fields, held-out controls and limitations.
Only the validated Full HD profile can receive a calibrated pass.

### Add perceptual similarity

Pass `--perceptual` alone or with `--calibrated`. Inspect each target’s
`perceptual.frames` for the original still hashes, per-region mean and
lowest-scoring window. A high mean can conceal a missing edge. Keep
every independent inspection and the original strict result. See the
[foreground protocol](gallery-perceptual.md) for the thresholds,
repeatability study, failure cases and rerun commands.

### Separate encoding and drawing differences

Keep the gallery variables and the `capture_gallery` function from
[Capture matching journeys](#capture-matching-journeys). For a fresh study
use a new private `evidence` directory. The device command replaces the
developer channel under an exclusive Device Deck lease on `ms`. Skip both
capture commands when reusing the same verified recordings.

```sh
capture_gallery --source device ZORectanglesExample PCRectanglesInheritExample
capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" ZORectanglesExample PCRectanglesInheritExample
head=$(git rev-parse HEAD)
node "$suite/gallery-rectangles.mjs" --out "$evidence" --head "$head" \
  --packages "$ROKU_GALLERY_ZIPS" > "$out/rectangles.json"
ROKU_RECTANGLE_REPLAY="$evidence" ROKU_RECTANGLE_HEAD="$head" \
  node --test "$suite/gallery-rectangles.node-test.mjs"

# With the rig and Edge prepared as in ownership.md, check the current fix.
ROKU_RECTANGLE_REPLAY="$evidence" ROKU_RECTANGLE_HEAD="$head" \
  node "$suite/opacity.mjs"
```

For saved captures, supply the actual simulator commit instead of the
current checkout. Both originals must have two nonblank stills on all
three targets. The command verifies the ZIPs, manifests, launch schedule
and file digests. It reads the background from each verified ZIP. The
optional private replay test compares every region with the normal
scorer, which reads all captures in the supplied directory. The other
tests need no external assets.

Read `sources` for revisions, image formats, sampling, quantization table
digests and repeatability. At each checkpoint, each simulator has three
sets of counts in the original masks.

- `strict` uses the original RGB difference. `near` counts changes within
  two pixels of a rectangle perimeter, including corners and internal
  edges. `other` counts the rest. Keep both.
- `sameFrame` compares each PNG with a single full-frame Sharp quality-75
  4:2:0 JPEG round trip. `residual` compares the Ultra with that round trip.
  Check `matchingTablesAndSampling` before interpreting the result. The
  setting came from JPEG headers before comparing the regions. A table
  match cannot identify the device encoder.
- `scene` records pixels closer in RGB to any nominal layer combination
  than to the packaged background. Compare missing pixels and spill
  independently. Edges are left, top, exclusive right and exclusive bottom.
  Each scan requires one crossing within 12 pixels, with six of eleven
  adjacent lines on the same side. The five 16 × 16 patches estimate
  visible opacity from the nominal underlay and fill. The estimate can
  include color conversion error.
- `defects` at the first opaque checkpoint compares each original frame
  against a deliberately changed copy, first raw and then with both
  encoded. Counts stay in red, green, blue order. Check translation,
  cropping, order and tint below and above the threshold.

See the [measured limits](../../../website/docs/platforms/roku-rectangle-capture.md).
This diagnostic leaves the strict result, behavior checks and all 64
original samples intact. It does not supply a calibrated score.

### Record a visual or behavioral inspection

Review each applicable check against the frame pair, video and ordered
application trace. Keep a JSON array outside Git, one entry per inspected
simulator and mode. Copy `key` and `binding` verbatim from that result.
The binding hashes the plan, both complete capture manifests including
media digests, and the measurements. For each observed check give a
status (`pass`, `mismatch` or `unmeasured`) and detail naming the
checkpoints, actual values and applicable threshold. For example, this
is the shape of an incomplete inspection.

```json
[
  {
    "key": "ButtonExample-hd-original-hosanna",
    "binding": "<binding from the measured result>",
    "reviewer": "<reviewer>",
    "checks": {
      "selection": {
        "status": "unmeasured",
        "detail": "CP0 and CP1 show the same focused label. The press and release could not be verified."
      }
    }
  }
]
```

```sh
node "$suite/gallery-score.mjs" --out "$evidence" --head "$head" \
  --review "$out/reviews.json" > "$out/scores.json"
```

Inspections can only resolve applicable, unmeasured checks on the exact
verified replay. The scorer rejects stale, duplicate or unknown entries
and changes to measured results. For journeys with an explicitly visible
event sequence, inspect that sequence in the recording. A missing
console callback cannot be signed off using the final image.

`counts` always covers 64 originals. `controlCounts` covers the 15
URI controls separately. Visual includes content, geometry, clipping,
typography and motion. Behavior includes state, focus, navigation,
selection, events and timing. Any mismatch wins over unsupported and
unmeasured in the rollup. Read the individual `checks` for all remaining
gaps and inapplicable reasons. Both categories must pass at every
requested resolution for a combined pass. Keep each revision's results
separate and link any later correction to its own evidence.
