---
id: platforms-contribute-scenegraph
title: Contribute a SceneGraph fix
description: Reproduce a gap in the BrightScript preview, extend a virtual Roku node and verify it in Edge.
---

# Contribute a SceneGraph fix

Start with one behavior in the [SceneGraph inventory](./scenegraph-coverage.md#node-inventory).
A useful first change gets one observable interaction working and gives the
next contributor a test to run. For a recorded case,
[replay a probe](#replay-a-probe) before changing the preview.

## Reproduce the gap

Use a checkout with preview support, currently on `brs-support`. Run these
commands from the repository root to install the candidate SDK tooling.

```bash
npm ci
npm run monorepo:bootstrap
node test/brs-preview/run.mjs
```

Pick an example from [Roku's UX samples](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components).
Keep that checkout and your recordings outside the framework repository.
For a known working baseline, open the directory containing
the `ScrollingLabelExample` manifest and create a fresh ZIP.

```bash
output=$(mktemp -d)
zip -qr "$output/label.zip" .
```

Return to the repository root in the same terminal and run
`npx hst preview "$output/label.zip"`. Open the printed URL in Edge.
The centered label should start scrolling after a pause. Repeat with the
package that exposes your gap. Record the first failing node, field or method. If the package needs a
feed, supply a [separate response archive](./scenegraph-coverage.md#provide-offline-responses)
and describe its contents. Keep the application source unchanged.

### Verify the channel package

Run `npm --prefix packages/tools test -- src/preview/channel.test.ts` for
the offline package checks. In an HST integration, call
`previewFiles(input, undefined, false, launch, 'native')` once. Native
timing honors the [manifest minimum](./scenegraph-coverage.md#compare-startup-timing)
in the simulator. Pass the result to
`listenPreview` and append `preview.search` to the loopback URL.
Inside the existing `withRoku` reservation in
`test/brs-preview/conformance/device.mjs`, pass `preview.channel` and the
leased host, installer password and abort signal to `launchRokuChannel`.
Keep credentials out of logs. Use an exclusive device on the `ms` Deck.
Sideloading replaces its developer channel.

Check that the upload hash matches
[the Edge response header](./scenegraph-coverage.md#identify-the-channel-build).
Then compare the app's launch values, key sequence, focus and rendered
checkpoints. Matching hashes show which package was used. A behavior or
rendering difference still needs its own evidence. Keep the original ZIP,
maps and captures outside Git.

### Compare the unchanged Media starter

From a bootstrapped checkout, create a disposable app outside the
repository. Keep the SDK and compiler versions selected by the starter.

```bash
HST="$PWD/node_modules/.bin/hst"
app="$(mktemp -d)/media"
"$HST" template:create "$app" --template app --no-git
npm --prefix "$app" run dev
```

Open the URL with `?case=Preview&device=rokufhd&deviceChrome=off` in
Edge at 1920 × 1080. Run the journey below in **JavaScript**, choose
**BrightScript** and **Restart**, then repeat after switching back.
Use [the simulator controls](./scenegraph-coverage.md#compare-javascript-and-generated-hosanna-brightscript)
to cancel a pending build and check that focus stays put. A successful
restart should return to the featured journey with the query intact.
Toggle the device frame and check it survives a restart. Turn it off
before measuring focus.

In Edge Sources, break on the `getViews` return statements in
`AppShell.ts` and `HomeScreen.ts`. Check the actual pauses in both
modes and match embedded source text against the working files.
The toolbar requests a build from the HST server with no path or command.
HST stages the channel in an isolated directory. The browser loads one
build's script, map and assets under the same prefix. The host cancels
work on disconnect or shutdown and discards the staging directory.
The focused tests are in `packages/tools/src/preview/simulator.test.ts`
and `src/hosanna-bridge-targets/web/lib/device-preview/WebExecutionPicker.test.ts`.

For a separately staged channel, run these commands from the checkout.

```bash
npm --prefix "$app" run build:roku
"$HST" preview "$app" --debug
```

For a hardware run, use the [same channel snapshot](#verify-the-channel-package)
and `{ case: 'Preview' }` on both targets. Match the full HD viewport.
Use only the arrow keys below, waiting for focus to settle at each step.

| Keys | Expected focus after each press |
| --- | --- |
| Launch | Featured journey |
| Down, Right, Right, Left | Beyond the blue, A quieter world, Where the tide goes, A quieter world |
| Up, Up, Right, Left, Down | Featured journey, Home, Browse, Home, Featured journey |

HSC 2.4.2 produced 24 BrightScript files for this comparison. Both Edge
modes matched all ten settled focus targets on a Roku Ultra 4850X
running OS 16.0.4. The first three poster outlines
started at x = 96, 534 and 972, each 414 pixels wide. The starter's
published SDK 2.8.1 could wrap the hero text differently during font
loading. With the local SDK and generated BrightScript, both previews
showed the same two lines as Roku. Check motion separately. The HDMI
capture repeated frames, so these observations establish no latency
result.

Run `node test/brs-preview/run.mjs` for a smaller offline check. It
loads a staged channel via HSC configuration, exercises a key handler
and verifies a missing method points back to the TypeScript in its map.

### Check app metadata without reading a device registry

`node test/brs-preview/run.mjs` runs the same BrightScript against a staged
channel and a ZIP. The [metadata and registry check](./scenegraph-coverage.md#check-app-metadata-and-registry-state)
changes the manifest, rebuilds on the same origin and checks a fresh
registry after reload. Keep writes, deletes, capacity limits and test
values in the disposable Edge context.

For a hardware comparison, use the exclusive lease above and a synthetic
manifest. On an Ultra 4850X running OS 16.0.4, the SessionInfo probe
reported `roRegistry`, `roList` for `Type(registry.GetSectionList())`
and `Integer` for `Type(registry.GetSpaceAvailable())`. Compare just the
types on hardware. Never print section names, keys, registry values or a
device's developer ID.

### Verify silent device registration

Run `node test/brs-preview/run.mjs` to exercise
[local device changes](./scenegraph-coverage.md#test-device-events-without-changing-settings).
The BrightScript tests use the browser simulator's command parser and
`WebDeviceEmulationState`. Keep port bindings in `web/preview/deviceEvents.js`.
Check the initial queue, repeated enables, disabled masks, port
replacement, Task stop and screen close. The tests also check that a
browser offline event cannot change the channel's state.

On an Ultra 4850X running OS 16.0.4, the HD registration probe found
the following results on a 1080p display.

| Object | Port discovery with `FindMemberFunction` | Observation |
| --- | --- | --- |
| `roAudioGuide` | Both methods returned `Invalid` | Binding threw an error. |
| `roTextToSpeech` | `ifTextToSpeech` | Binding and detaching queued no speech. |
| `roDeviceInfo` | `ifDeviceInfo` | Every bind queued `Mute` and `Mode`. Enabling events without a port returned `false`. |
| `roAppMemoryMonitor` | `ifSetMessagePort` and `ifGetMessagePort` | `EnableMemoryWarningEvent(true)` succeeded even before binding. |

Use an exclusive lease for the hardware check. Inspect field names and
types only. Compare message order separately from key order inside
`GetInfo()`. The preview enumerates `Mode` before `Mute`, the reverse
of the tested Ultra. Its memory-limit keys also enumerate in a different
order. Test pressure and accessibility changes only with local simulator
commands. No hardware pressure or preference change was induced.

### Verify the source map

From the bootstrapped checkout, run `npm --prefix packages/tools test -- src/preview`.
The mapping tests check both directions through esbuild, including the first
line of XML CDATA, shared files and skipped conditional branches. Rebuild
with `npm --prefix packages/tools run build` after changing Tools.

`node test/brs-preview/run.mjs` also pauses Edge in a standalone file, a
ZIP and a [BrighterScript project](./scenegraph-coverage.md#build-an-existing-roku-project).
The project check runs the built CLI outside the SDK, verifies a mapped
image and stops in the original namespace function after reload. It runs
a broken build and a rejected plugin request before the working build.
The debugger checks bind by full source URL and line, reject an inactive
line, verify the actual pause and inspect the live scope. They
send one Edge protocol request per step and verify that the screen
updates after resume. If you change the generated call sequence, also
check `STOP`, disabled breakpoints and two scripts with the same filename.
To inspect an unexpected location, [open the original source in Edge](./scenegraph-coverage.md#find-the-original-source-in-edge).

With desktop VS Code and Edge installed, run `npm --prefix extensions/vscode ci`
and `npm --prefix extensions/vscode run test:preview`. The desktop check
first rejects both launch commands in a restricted workspace. In a trusted
test profile it starts HST from the extension, binds an unopened nested
source in a second workspace folder and opens a ZIP read-only. It checks
cancellation, restart, recovery from a broken build and port cleanup.
The separate manual URL case verifies that the external HST listener
survives debugger shutdown.

Both debugger checks pause at the print statement on line 5 of
`test/brs-preview/locals.brs`. Before and after reload, verify that
`key`, `scale`, `layout` and `color` are `"right"`, `11`, `22` and `33`.
The expression `scale + layout + color` should return `66`.
In [VS Code Watch](./scenegraph-coverage.md#brightscript-in-watch),
`ScaLe = 99` should return `false` and leave `scale` at `11`. Use a
different session for the JavaScript control. Check the actual Edge
frame too. VS Code can recover names from the source map
even when the bundle has renamed them.

The extension host and the Edge protocol tests also share
`test/brs-preview/callback-channel.mjs`.
They check the Task after a port wait, an inline XML observer and two
instances of the same script. The rebuilt fixture moves the breakpoint
from line 8 to line 9. Verify West and East report 111 and 121, then
112 and 122 after the breakpoints are removed.

### Verify an error report

Run `node test/brs-preview/run.mjs` after rebuilding Tools. The diagnostics
cases run the CLI and compare its error stream with Edge's console and
overlay. They exercise a shared observer script, an inline Task after
`sleep()`, and a nested failure after `wait()`.

To check a change by hand, save this as `failure.brs` outside Git.

```brightscript
sub Main()
  ReadRows()
end sub

sub ReadRows()
  items = []
  print items.Missing()
end sub
```

Run `npx hst preview /path/to/failure.brs` and open its URL in Edge.
[Check the error report](./scenegraph-coverage.md#trace-a-preview-error).
The first frame should point to `ReadRows` at line 7, column 9. Its caller
is `Main` at line 2, column 3. Replace `Missing` with `Count`, restart the
preview and check the console for zero.

For handled errors, `test/brs-preview/exceptions.mjs` compares the
[catch fields and backtrace](./scenegraph-coverage.md#inspect-a-caught-error)
in regular and debug previews. It pauses inside a handler, checks the
original record after rethrow and verifies separate stacks for an observer
and a Task after `sleep()`. Compare the package filenames and one-based
lines in caller order. Keep the raw JavaScript frames private to the
diagnostic report. Verify that a handled throw leaves the error overlay
hidden and a rethrown failure still redacts launch values.

The compiler marks programs with catch blocks. For those programs the
preview server saves a compressed line index in the local page before
composing upstream maps. The browser reads it on the first caught error.
Keep this metadata out of the channel and ordinary JavaScript preview.

## Replay a probe

A probe is a small Roku package with a known sequence of observations.
Start with the [recorded comparisons](./scenegraph-coverage.md#roku-comparisons).
Use the Node version in `.nvmrc`, Git 2.49 or newer and Microsoft Edge.

In `test/brs-preview/conformance/README.md`, run the catalog setup and
the first code block under **Replay in Microsoft Edge**. They create
`$out` outside Git, check out
[the pinned probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes)
at `$reference` and prepare the preview and separate engine packages.
The catalog reads Git objects without running the apps. Review the manifest,
source, trace variant and inputs before adding a case to `probes.mjs`.

From the repository root in the same shell, run one offline case. This
opens two isolated Edge sessions without contacting a Roku.

```bash
suite=test/brs-preview/conformance
engine_modules="$out/engine/node_modules"
node "$suite/replay.mjs" \
  --checkout "$reference" \
  --modules "$engine_modules" \
  --out "$out" text-fitting-probe
```

Expect six matching bars in each preview. The numeric traces on pages 2 and 3 still differ in the pinned engine. Replace
`text-fitting-probe` with `setfocus-return-probe`, `focus-flag-probe` or
`observer-dispatch-mutation-probe` to check callbacks. The command exits
zero only when every selected comparison passes.

### Check text layout

Use the same pinned checkout, engine modules and output folder as in
[Replay a probe](#replay-a-probe). Include the source and components of
all four probes, plus their saved device images, in the sparse checkout.

```bash
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" \
  text-fitting-probe monospace-grapheme-probe system-font-file-probe label-newline-probe
```

Open the saved frames alongside the
[original Roku captures](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
The runner presses Play twice for text fitting and 15 times for the newline
cases. Check the last character, number of visible lines, and whether the
dots split a combining mark. The trace cannot tell you which letters drew.
Compare with the [published results](./scenegraph-coverage.md#text-size-and-wrapping).

For font loading, follow the rig setup in
`test/brs-preview/conformance/ownership.md` and run
`node test/brs-preview/conformance/font-activation.mjs`. The check
holds the JavaScript font response until the first layout and assigns
a packaged face to a missing BrightScript font on Right. It compares
the final text, ink and decoded frames. Left restores the missing face.
Use a fresh browser context for every cold start. Wait for the specific
face to register because `document.fonts.ready` can resolve before
registration starts.

To repeat the [wrapped label comparison](./scenegraph-coverage.md#wrapped-labels-when-a-font-arrives)
on a leased FHD Roku, use the text and dimensions in that check. Set
`maxLines` to 3. Vary `lineSpacing` between the default, 12, 9, 8 and
0. Add heights 117 and 171 with default spacing and a two-line limit at
height 104. Capture line bounds independently of `boundingRect()`.
For the shared font sequence, read the fields 480 ms after the initial
layout and each change. Keep the early and settled observations separate.

To repeat the system font measurements, use a local test scene on a
reserved Roku. Set a Label's Font URI to `font:SystemFontFile` and then
`font:BoldSystemFontFile`. Measure each printable ASCII character alone
with `boundingRect()` in FHD at sizes 14, 16, 18, 20, 21, 22, 24, 27,
30, 33, 34, 36, 38, 40, 45, 50, 54, 60, 90 and 100. For a character
of width `w` at size `s`, its advance lies between `w/s` inclusive and
`(w+1)/s` exclusive. Intersect those intervals before rounding.

At sizes 33, 36, 45 and 100, also measure pairs. Subtract the second
character's width from the pair width to find the first character's
advance when followed by that neighbor. Check the result on separate
strings at both resolutions. For visible labels compare the bounding box
of pixels brighter than 119 on a dark background, and count the ink
separately. Keep the ZIP, captures and raw measurements outside Git.
The local Edge checks in `node test/brs-preview/run.mjs` cover packaged
fonts, missing files, recovery, opacity, anchors and panel fields.

### Refresh the sample scorecard

The [64-sample scorecard](./roku-sample-scorecard.md) uses the original
packages from [Roku samples at 35f8dcb7](https://github.com/rokudev/samples/tree/35f8dcb7a1e0840f950920e7a635e45542c94d01/ux%20components).
Use a clean checkout of the preview revision under test. Prepare Edge and
the pinned engine packages as in [Replay a probe](#replay-a-probe). Install
`ffmpeg` and `ffprobe` on PATH. Keep the sample checkout, ZIPs, offline
responses, captures and reviews outside Git. Work from the framework root.

1. **Verify the inputs.** Set `ROKU_SAMPLES_CHECKOUT` to the sample checkout
   root, `ROKU_GALLERY_ZIPS` to the original archive directory,
   `ROKU_GALLERY_RESOURCES` to the reviewed offline response ZIP and
   `BRS_ENGINE_MODULES` to the external engine’s `node_modules`. See
   `test/brs-preview/conformance/gallery.md` for the archive recipe and
   fixture SHA-256. Stop on any altered or missing input. Expect 64 verified
   ZIPs and 827 original files. Use a new private directory for each build.

   ```bash
   suite=test/brs-preview/conformance
   proof=$(mktemp -d)
   head=$(git rev-parse HEAD)
   node "$suite/gallery.mjs" --plan > "$proof/plan.json"
   node "$suite/gallery.mjs" --checkout "$ROKU_SAMPLES_CHECKOUT" \
     --packages "$ROKU_GALLERY_ZIPS" --resources "$ROKU_GALLERY_RESOURCES" \
     > "$proof/inputs.json"
   ```

2. **Replay offline.** The two Edge sessions block outgoing requests.
   Use the plan’s empty launch arguments, scene dimensions and key sequence.
   Checkpoint 0 follows a 4,950 ms startup interval. Later checkpoints are
   2,200 ms apart. Each key precedes its checkpoint by 875 ms. A wait sends
   no input. Append one sample name to the Edge command for a focused check.

   ```bash
   capture_gallery() {
     node "$suite/gallery-replay.mjs" --out "$proof" \
       --checkout "$ROKU_SAMPLES_CHECKOUT" --packages "$ROKU_GALLERY_ZIPS" \
       --resources "$ROKU_GALLERY_RESOURCES" "$@"
   }
   capture_gallery --source edge --modules "$BRS_ENGINE_MODULES"
   ```

3. **Record Roku.** Follow the [device setup](#refresh-a-local-reference).
   Sideloading replaces the developer channel. The hardware command obtains
   an exclusive physical Roku lease through Device Deck on `ms` before
   accessing the device. Supply no address. Verify Home and release even
   after failure. Use HDMI for timed comparisons. The runner skips hardware
   launches for the 15 external originals. Never enable live hosts to fill
   these gaps. Capture the 15 offline controls as a separate group for
   the website. Record each control on Roku first so the Edge runner
   can verify the same substituted ZIP and response bundle.

   ```bash
   capture_gallery --source device
   capture_gallery --source device --control
   capture_gallery --source edge --control --modules "$BRS_ENGINE_MODULES"
   node "$suite/gallery-replay.mjs" --source report --out "$proof" > "$proof/index.json"
   node "$suite/gallery-score.mjs" --out "$proof" --head "$head" \
     --launch-timing --ramp-cycles --calibrated --perceptual > "$proof/measured.json"
   ```

4. **Review differences.** Confirm package hashes, both RectangleExample
   resolutions, actual input times, frames and application logs. Reject blank
   or stale output. Apply the [scoring rules](./roku-sample-scorecard.md#scoring-rules).
   Follow **Record a visual or behavioral inspection** in `gallery.md` to
   write `reviews.json` with the new keys and bindings. Preserve missing
   callbacks as unmeasured. A nonempty `rejected` list needs investigation.

   ```bash
   node "$suite/gallery-score.mjs" --out "$proof" --head "$head" \
     --launch-timing --ramp-cycles --calibrated --perceptual \
     --review "$proof/reviews.json" > "$proof/scores.json"
   node website/scripts/sample-scorecard.mjs --scores "$proof/scores.json" \
     --candidate > "$proof/candidate.json"
   ```

   Keep the same clock and cycle options for measurement, review and
   the strict digest check. For a historical capture, preserve the flags
   in its provenance. The January 1 baseline predates `--launch-timing`
   and `--ramp-cycles`. The January 2 run uses both.

   If HDMI starts late or stops before the final checkpoint, keep the
   failed session privately with its timestamps, reason, OS and file hash.
   Repeat the entire affected session in a fresh directory. Use the first
   recording that meets the same timing and integrity limits. Preserve
   application startup delays, mismatches and refusals. Never select an
   attempt by its score or combine frames from different attempts.
   When a mapped endpoint changes, repeat both Edge controls against the
   matching new control ZIP and response bundle.

   Provide both image flags for a website refresh. For new captures, inspect
   `launchTiming.basis` and `status` on each measured pair. Preserve gaps
   when startup timing prevents matching an animation phase.

   The [capture-calibrated comparison](./roku-rectangle-capture.md#calibrated-capture-score)
   uses the same private replay and strict review bindings.
   Inspect `calibration.counts` and each target’s `calibrated.pixels`,
   `detail` and `frames`. An unvalidated resolution stays unmeasured.
   The independent checks still apply. See
   `test/brs-preview/conformance/gallery-calibration.md` for controls and
   reproduction steps.

   For [foreground similarity](./roku-sample-scorecard.md#perceptual-foreground-score),
   inspect each target’s `perceptual.pixels` and the mean and worst
   window of every region in `perceptual.frames`. Match the still hashes
   and checkpoint index to the original capture. The totals are in
   `perceptual.counts`. Keep `perceptual.controlCounts` separate. See
   `test/brs-preview/conformance/gallery-perceptual.md` for the formula
   and the procedure for repeating the device tests.

5. **Publish only reviewed results.** Compare the candidate with
   `website/src/components/SampleScorecard/measurements.json`. A partial
   rerun belongs under [later measurements](./roku-sample-scorecard.md#later-measurements).
   Keep its build and evidence separate. For a complete new baseline,
   review every change before replacing the snapshot. The candidate keeps
   the original verdicts in `rows[].scores` and adds image-only `pixels`
   plus `calibrated` and `perceptual` results. Check each resolution’s
   `images` against the native crops. Frame indices start at 0 and the
   explorer numbers regions from 1. Confirm `controls` stays separate.

   Record the report’s `digest` and the reconstructed `strictDigest` on
   the page. Check the latter against a strict-only score run with the
   same reviews and timing options. Preserve earlier totals, revisions
   and evidence as history before updating the current snapshot.
   The page pairs `baseline.json` and `baseline-observations.json` with
   `measurements.json` and `observations.json` in `SampleScorecard`.
   Preserve the January 1 overview sheets with their original notes.
   For the current run, use the per-sample sheets from the explorer.
   Keep the 64 names in order, with a zero-based checkpoint and a fresh
   observation on each. Identify the substituted controls explicitly.
   Update the dates in `results.ts`, the report hashes and the guide links.
   Keep the same original manifest and scoring thresholds. Changing
   either requires a separate series.

   A gain or loss requires two measured verdicts. An unmeasured case
   that later passes changes the pass count but stays outside the gain
   count. Recheck the visual and behavioral verdicts independently.
   Refresh the [recording catalog](#refresh-the-comparison-explorer)
   before validating a new pair of builds. Recheck all rows against
   the full report and run website validation.

   ```bash
   node "$suite/gallery-score.mjs" --out "$proof" --head "$head" \
     --launch-timing --ramp-cycles --review "$proof/reviews.json" > "$proof/strict.json"
   node website/scripts/sample-scorecard.mjs --scores "$proof/strict.json"
   node website/scripts/sample-scorecard.mjs --scores "$proof/scores.json"
   npm --prefix website run docs:validate
   HOSANNA_DOCS_BASE_URL=/hosanna-ui/ npm --prefix website run build
   ```

### Refresh the comparison explorer

The [explorer](/roku-comparisons) reads the scorecard’s 64 names, checks
and original ZIP hashes. Its media catalog is separate. Updating a clip
leaves the measured scores unchanged.

1. Start with the reviewed replay above. For samples with external URLs,
   use its separate local control recordings on all three targets.
   Verify the three ZIP hashes, resolution and ordered checkpoints match.
   Keep the original and substituted ZIP hashes separate.
2. Make one PNG per run. Place three equal 16∶9 tiles across each row, in
   Roku, Hosanna, brs-engine order. Start with checkpoint 0 and add a row
   for each press or wait. Mark missing output explicitly in the tile.
   Scale the complete sheet evenly if necessary and record the tile size.
3. For motion, align the three recordings once on a documented event.
   Make a silent H.264 MP4 with the same column order, 15 fps HDMI and
   25 fps Edge sources in a 30 fps composite. Label each source, input and
   alignment limit. A hold on a still cannot substitute for HDMI footage.
   Omit clips or seek times that you cannot verify.

   For new timing checks, install `ffmpeg` with the `libvpx` encoder.
   Check both Edge runs for `frameClock.source` equal to
   `edge-frame-swap`. Keep `frameClock.swapsMs` with the input log.
   Each 40 ms video sample uses the most recent compositor frame.
   A repeated image can mean no swap arrived during that interval.
   Use `ffprobe` to verify the range on each source. The new Edge VP8
   clips use TV range. When converting the full-range Ultra HDMI
   recordings to TV range, keep the Edge levels unchanged. Compare
   the same flat area in the PNG, decoded video and final composite.
   The [older 25 fps recordings](./roku-sample-scorecard.md#scoring-rules)
   can stretch short moves even at normal speed. Use them for geometry,
   sequence and direction. A frame count alone cannot establish precise
   duration or latency.
4. Review all frames before sharing. Cover device pairing links and QR
   codes, account or network details, system prompts and personal
   notifications throughout the stills and videos. For example, check the
   upper right of KeyboardExample. Review the exported files again.
   Measure on the private originals. Attach only reviewed copies to the
   PR with `gh pr comment --attach` and check access while signed out.
5. Copy `website/src/components/SampleExplorer/gallery.json` to
   `$proof/gallery.json`. Use one entry per sample, resolution and Hosanna
   build. List the current build first. The explorer defaults to that
   exact build and matches ZIP, resolution and revision before showing
   measured regions. Keep both full runs and separate focused replays for
   direct links. Validate each run independently. For the January pair
   expect 63 sheets and 51 clips on each date. The rotated rectangle
   and the FHD rectangle request have no verified recording.
   If the date, device, OS or source rates change, update the capture
   details for that build. Set `id`, `resolution`, `variant`
   (`original` or `control`), the tested ZIP’s `sha`, full commit `head`
   and `keys` from the replay. Use permanent GitHub attachment URLs for
   `stills` and optional `video`. Describe video alignment in `alignment`.
   Set `frameClock` to `edge-frame-swap` only for a video where both
   Edge inputs carry the verified timestamp marker.
   When the clip has verified cues, set `at` to seconds starting with 0,
   then one marker per key. Record scaling, exclusions or gaps in `note`.

   ```bash
   node website/scripts/sample-scorecard.mjs --gallery "$proof/gallery.json" \
     --candidate > "$proof/checked-gallery.json"
   ```

6. Review the checked file before copying it into the explorer. Run
   `npm --prefix website run docs:validate` and rebuild. Check the new
   attachments, keyboard navigation, image filters, **First miss** links,
   region outlines, wipe, playback and failure messages in a fresh Edge
   profile. Verify a region link reopens on the same sample, variant,
   resolution, build, test and checkpoint. Keep alternate builds available
   with their own labels. Do not outline a region over a different build.
   Serve the build on a free loopback port.

   ```bash
   npm --prefix website run serve -- --host 127.0.0.1 --port 51071 --no-open
   ```

   From another terminal, run the optional live check. It uses Playwright
   from the root install and requests each public image and MP4.

   ```bash
   node website/scripts/check-sample-explorer.mjs http://127.0.0.1:51071/hosanna-ui/
   ```

### Compare the 72 nodes

Use the same Edge setup and module directory. No Roku or sample checkout
is needed for this constructor check.

```bash
BRS_ENGINE_MODULES="$engine_modules" \
  node --test --test-reporter=tap "$suite/constructors.node-test.mjs"
```

Compare the rows starting with `# |` against the
[recorded results](./scenegraph-scenarios.md#constructor-results).
Check the node, its original classification, the input and both preview
results. A base warning means only the ancestry matched. To report an
improvement, keep the original 72 names and record the tested commit.
Leave `ChannelStore` in simulation only.

For a visual change, [package the original sample](#reproduce-the-gap)
and use the same ZIP in both previews. Repeat the
[listed inputs](./scenegraph-scenarios.md#sample-results) at HD.
For the two focus sequences use 90 ms presses, 1.2 seconds apart.
Capture the initial frame, intermediate frames and each settled state.
Check the callback log separately. On a physical device, follow the
[reservation and release instructions](#refresh-a-local-reference).

### Check focus during input

Use the same checkout and module directory. These tests create disposable
Edge sessions and run the reviewed packages offline.

```bash
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" \
  node --test "$suite/inputs.node-test.mjs" "$suite/focus.node-test.mjs"
```

The input check sends launch arguments and a sequence of keys to both
previews. The focus tests compare Hosanna with recorded Roku events,
including nested callbacks, a modal dialog and mid-slide reversals.
To reproduce a failure, inspect the launch mode and key offsets in
`test/brs-preview/conformance/focus-cases.mjs`. Check the live
`focusedChild` links and the next key recipient separately.

### Check component scopes

Use the same pinned checkout and run these commands from the repository root.

```bash
node test/brs-preview/run.mjs
BRS_ENGINE_CHECKOUT="$reference" node --test "$suite/components.node-test.mjs"
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" \
  alias-component-scope-probe component-m-probe callfunc-result-type-probe
```

The first command checks local ZIPs, instance isolation, inherited methods
and three screen lifetimes. In `callback-channel.mjs`, the card imports
`shared.brs` by relative and package paths. A single breakpoint in `update`
must pause once for West and once for East, with each card’s own counter.
The second command checks the recorded scope traces
and all `callFunc` result types. The full replay reports gaps and exits
nonzero when either preview differs from the device.

For a receiver change, check `Methods.brs` and `Buttons.zip` in
`test/brs-preview/breakpoints.mjs`. Step across the assignment and inspect
`m` again after `sleep`. On the shared component script, confirm that
`m.top.id` still identifies the scene and the caller keeps its own counter.
On a Roku Ultra 4850X running OS 16.0.4, the HD probes returned `first`
when they skipped reassignment and `second` when they executed it.
Both previews matched all 35 trace lines across the receiver, two-instance
and detached-call probes.

Both previews matched all 24 HD alias records and all 18 FHD component
`m` records. The latter uses four Right presses at the recorded prompts.
For `callFunc` at FHD, Hosanna matched all 152 rows and the pinned
simulator matched 137. The check follows results through variables,
typed arguments, arrays, associative arrays, JSON and print output.
See the [offline library example](./scenegraph-coverage.md#load-a-component-library)
for a visual check.

For inherited XML, follow `inherited-siblings` in `test/brs-preview/libraries.mjs`.
The [initialization table](./scenegraph-coverage.md#inherited-component-initialization)
shows what each callback sees. Keep the screen's active scene separate
from the parent chain used for focus. Check the ID in both languages
with `node test/brs-preview/conformance/ownership.mjs` after preparing the rigs.

We also ran three unchanged HD packages on an Ultra 4850X with OS 16.0.4
and a 1080p display, then replayed them in Edge. These counts compare
printed values in order, with runs of whitespace collapsed.

| Offline case | Hosanna before (`68c5140`) | Hosanna after | brs-engine 2.7.4 with SceneGraph 0.7.4 |
| --- | ---: | ---: | ---: |
| InheritedScripts | 16/21 | 21/21 | 21/21 |
| AttributeOrder | 16/24 | 24/24 | 21/24 |
| SiblingDispatch | 16/27 | 27/27 | 24/27 |

The first two launch without keys. In SiblingDispatch, send Right, Left,
Right, OK and Left. Verify each `m.top` against the called instance,
`GetGlobalAA()` against its private counter and `m.global` against the
shared screen node. OK replaces the left child. Its next two calls
return counts one and two. Both browsers drew the same three counter
bar widths as Roku at all six checkpoints. Text edges still differ.
The reference simulator returned `invalid` for the parent in all three
XML title callbacks. Check child counts under a Group to avoid counting
the Ultra's default Scene background Poster.

### Check child records

After [setting up the preview](#replay-a-probe), run the JavaScript and
BrightScript checks from the repository root.

```bash
npx vitest run src/hosanna-bridge-targets/web/sg/sg-global-functions-web.test.ts
node test/brs-preview/run.mjs
```

The `update-child-records` scene in `test/brs-preview/nodes.mjs` keeps
an existing Rectangle, adds records to a Group and checks both values of
`addFields`. Set `subType` and then `SUBTYPE` on the same case-sensitive
record. Write to `subType` again. Check the selected type, both indexed
values, the new node's parent and the order of the children. Repeat with
the same record under two parents and with two separate copies.

For the [recorded comparison](./scenegraph-coverage.md#creating-children-with-update),
use the offline HD packages UpdateChild (`a347ca4af153`) and MergeChildren
(`a6125a457821`). The identifiers are ZIP SHA-256 prefixes. No keys are
required. In the 1280 × 720 captures check the 180 × 90 fills at x = 150,
550 and 950, y = 130. Count caption pixels with all RGB channels at least
170 inside x = 144–863, y = 391–508. In MergeChildren, both rows should
keep the ten gray markers and show teal only in columns six and seven.

The shared `web/sg/SGNodeUpdate.ts` owns type lookup and record identity
for one call. Keep the JavaScript registry and the BrightScript XML
resolver separate. A direct request for a missing component should still
identify the error. A missing child in an update should leave the next
sibling usable.

### Check field and method names

Run the shared JavaScript tests and the Edge preview suite from the repository root
after building the tools.

```bash
node_modules/.bin/vitest run src/hosanna-bridge-targets/web/sg/VirtualSGNode.test.ts
node test/brs-preview/run.mjs
```

The `field-method-names` check covers XML, aliases, dynamic fields, removal,
observers and cloning. The debugger pauses at `Bindings.brs` line 5 to read
the same fields through DevTools, BrightScript Watch and the VS Code scope tree.
Keep field storage in the shared browser nodes. BrightScript resolves field
reads and method calls separately and preserves the names returned by `keys()`.

For the [device comparison](./scenegraph-coverage.md#fields-with-method-names),
use identical archives across all targets. The SHA-256 prefixes for the HD
probes were `e0381d49c99b` (XML) and `bca17da6dc66` (dynamic).
Compare all 20 lines in each, excluding only the begin and complete markers.
Check `roArray` and `roInt` on field reads, `roList` and `Integer` on method calls
and three callbacks per probe. The earlier dynamic run stopped after six lines.

Replay the original Roku Solid SDK revision `a2e44aae` archives at 1080p.
Record the initial screen and each key press and release, holding for about
450 ms. Check the focused handler at `KeyHandler.brs` line 13.

| Archive and SHA-256 prefix | Keys | Expected checkpoints |
| --- | --- | --- |
| `key-handler` · `f37168137c8f` | Right, Down, OK | Modifier, Inner, Inner |
| `dynamic-component` · `4b182c9ef793` | Down, Right, OK | Intrinsic Rectangle A, blue Rectangle B, Label B |

### Check node identity and references

Use the checkout from [Replay a probe](#replay-a-probe). These two packages
have device results in their READMEs. Run the focused tests directly.

```bash
BRS_ENGINE_CHECKOUT="$reference" node --test \
  --test-name-pattern='node-container-copy|clone-and-setref' "$suite/nodes.node-test.mjs"
node test/brs-preview/run.mjs
```

Compare all 108 S1–S12 observations and the 39 C1–C7 observations in
each of Main and render, in order. The 3810X on OS 15.3 recorded the
render values in the second run. The 4850X on OS 16.0.4 at 1080p supplied
the full Main refusal sequence. A caught exception can leave a completion
message even when half the checks never ran.

Keep storage and reference replacement in the browser’s shared virtual
fields. The BrightScript binding owns script handles, thread checks and
live variable ownership. On the Ultra, moving a record empties every
alias of that record. Each distinct nested object still held elsewhere
counts once. In a helper call, look at the caller’s locals and receiver
as well. Test both import orders when two components share the caller but
supply different helpers. A JavaScript call cannot enumerate unrelated
lexical variables, so check the count in BrightScript.

### Check numeric fields

Run the same packages in both previews. The first command checks the
Hosanna results against Roku. The second reports both comparisons.

```bash
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" \
  node --test "$suite/nodes.node-test.mjs"
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" \
  field-coercion-probe float-field-read-paths-probe
```

Check assignment, `setField`, `setFields` and `update` separately. A
`LongInteger` write to a time or color field leaves the previous value
intact and sends no notification. Check the write result as well as the
value and the observer count.

Compare float members in order within each of the three groups. The
render script and its function observers produce 33 records, the message
port produces four and the Task produces 14. These groups can interleave.
Sorting or dropping duplicates can hide a missed or repeated notification.

### Check local time and calendar dates

Run `node test/brs-preview/run.mjs` after building Tools. The cases in
`test/brs-preview/date-time.mjs` use isolated Edge contexts for London,
Los Angeles and Kathmandu. They set the browser clock to January and
leave the host clock alone. In BrightScript, an ISO timestamp without
a zone starts in UTC. Preserve local constructor inputs in the JavaScript
`HsDate` path when changing the shared `WebRoDateTime` implementation.

For a [device comparison](./scenegraph-coverage.md#local-time-and-calendar-dates),
record the current offset separately. On the Ultra with a winter offset
of zero, `2024-06-30T23:45:10.234Z` was Sunday (0), the last day of June
(30). After one `ToLocalTime()`, it was Monday (1) at 00:45:10.234 on
July 1, with 31 days in the month. Compare `GetWeekday()`,
`GetDayOfWeek()`, `GetLastDayOfMonth()` and `ToISOString("milliseconds")`
before and after the call. A Task that changes its copy must leave the
original clock in render scope intact.

### Check BrightScript expressions

After bootstrapping the tools, run `node test/brs-preview/run.mjs` from
the repository root. The cases in `test/brs-preview/values.mjs` run in
standalone BrightScript, an `roScreen` script and a SceneGraph component
with and without debugging. JavaScript inputs still go through the
ordinary JavaScript preview. Keep the comparison and type rules in the
BrightScript bindings. A virtual node supplies the field value and type.

Check bare calls separately from reads of the same name. On the Ultra
4850X running OS 16.0.4, `len = Len("North")` stores 5 and the next
`Len("mm")` returns 2. With a local function named `len` that returns
85, `Len("abc")` returns 3. Calling an alias, `(len)("abc")` or
`len?("abc")` returns 85. A method such as `record.len("abc")` still
uses its own receiver. In Edge, Hosanna matched all five printed values
of the LocalFunction probe. With brs-engine 2.7.4 and brs-scenegraph
0.7.4 the second length call failed and a local function returned 21
where the device returned 4. These checks cover the supported built-ins.
They do not establish availability of every optional Roku library.

Keep `Run` separate from `Len`. On the same Ultra, a timer resolved
`"RUn"` to the scene's `sub ruN()`. It started a Task whose
`functionName = "rUN"` selected the worker's `function Run()`. Hosanna
matched the five trace markers, including both receivers and the return
to the scene. The pinned brs-engine rejected both declarations. In
`test/brs-preview/tasks.mjs`, Edge stops on the original XML and imported
`.brs` statements and checks `m.top.id` in both frames.

| BrightScript input | Ultra and preview result |
| --- | --- |
| `Run()` with a declared `sub run()` | Runtime error 241 for the built-in's missing argument |
| `Run(invalid)` | Runtime error 24 for a type mismatch |
| `Run("pkg:/missing.brs")` | `invalid` |
| `alias = run`, `(run)()`, `run?()`, `run = 12` or `Run "pkg:/missing.brs"` | Compile error |
| Parameter named `run` | Declaration accepted, reading it as a value rejected |
| `record.run()` | Calls the record's method with the record as its receiver |

The preview reports that dynamic script loading is unsupported. The
missing-file check does not verify execution of an existing script.
Keep exception numbers separate from compile diagnostics. The preview
preserves the original source location but diagnostic wording can differ.

For a Watch check, pause in the original script after the test setup.
Use the same selected frame for the expression, `Type(value)` and
`Type(value, 3)`. Keep the error outcome separate from a returned
`invalid`. The following examples come from a Roku Ultra 4850X on
OS 16.0.4. Here `word` is `"UP"`, `bag` is
`{word:word, countValue:21, empty:invalid}`, `items` is `[word, invalid]`
and `exact` is a case-sensitive associative array containing only the
spelling `"FLAG"` for that key.

| Expression | Value | Type | Type with version 3 |
| --- | --- | --- | --- |
| `wOrD` | `"UP"` | String | String |
| `word + word` | `"UPUP"` | String | roString |
| `bag.WORD` | `"UP"` | roString | String |
| `bag.countValue` | 21 | roInteger | Integer |
| `box(21)` | 21 | roInt | roInt |
| `bag.empty` or `items[2]` | invalid | Invalid | Invalid |
| `items[1]` | invalid | roInvalid | Invalid |
| `box(invalid)` | invalid | roInvalid | roInvalid |
| `exact.flag` or `exact.lookupCI("flag")` | `"present"` | roString | String |
| `exact["flag"]` | invalid | Invalid | Invalid |
| `9007199254740993& - 9007199254740992&` | 1 | LongInteger | LongInteger |
| `16777216.0 + 1.0 = 16777216.0` | true | Boolean | Boolean |
| `word[1]`, `"7" = 7` or `3 / 0` | caught error | — | — |

The [two-package comparison](./scenegraph-coverage.md#brightscript-expressions)
used `lane=East%20Bay&day=07&intent=inspect` with no keys or network
access. Match the SHA-256 of each input before replaying a local copy.

- `BoxedValues.zip` used `72b8098ebb5fb940fc565f7478e30700d1608f15e57bbac21eef4aa36219869f`.
- `FrameValues.zip` used `f619e4be375a6edfae7128df1c40e9b7f17ae09c243e0ebfa39db995ff8e18a9`.

Start `hst preview /path/to/FrameValues.zip --debug` and open the debug
URL with the launch arguments. At `pkg:/components/runprobe.brs` line
81, `runChecks` has arguments `score = 7` and `armed = true`. Inspect
`m.privateName`, `m.global.role` and `roster[1].label` for `"owner"`,
`"host"` and `"right"`. Resume and check all 21 records through the
completion marker. To test expression evaluation in VS Code, select
`runChecks` and add `ScOrE = 7 and ARMED`, `m.privateName <> "other"`
and `roster[1].label` in **Watch**. Expect `true`, `true` and `"right"`.
Select another stack frame, step and return to check that values follow
the invocation. The built-in Edge adapter should still own stepping.

For each device record, compare the expression and both type queries
where recorded. Treat an expected error as a match only when Watch
reports an error. Do not invoke application functions or repeat mutations
from Watch. Pause after the app executes an operation and inspect the
result variable or verify that the app reached the matching catch block.
Across eight offline packages, the Ultra comparison covered 419 direct
expressions, 21 function results, 36 values after statements and six
catch outcomes. That includes the 379 extended numeric, string, boxing
and update cases. It does not establish support for arbitrary calls.

Keep the adapter's selected frame IDs and Watch responses in
`extensions/vscode`. HST parses a single expression with BrighterScript
and uses its existing direct emitter. Debug builds provide a reader for
the live arguments, locals, receiver and type information. The browser
bindings check read operations and use the regular BrightScript value
rules. A failed parse or missing frame must never send the input to
Edge as JavaScript.

### Check optional access

After building Tools, run `node test/brs-preview/run.mjs`. The cases in
`test/brs-preview/optional-access.mjs` check normal and debug runs.
Count side effects in the owner, index and arguments separately. For
example, use 3 for selecting an object, 2 for choosing a key and 1 for
the argument. Append each digit as the expression runs. With a valid
receiver, `selectItem(item)?[pick()]?(bump())` produces 321 and the
method reads that item's `m`. With an invalid receiver, only 3 appears.

The generated BaseView pattern `hs_discard(m.activeAnimation?.releaseView?(m))`
runs with a missing and a present transition. This checks the expression
in isolation. Verify the whole generated app separately. In the standalone
test, a method returns a `LongInteger` of 352 after `wait()`. The next
call skips its argument. At the original breakpoint, confirm that
`m.calls` is 1 and Watch refuses a script function shadowing `count()`.
An ordinary read following an optional read can still fail. Check the
reported BrightScript line and column in `test/brs-preview/diagnostics.mjs`.

For a hardware refresh of the
[optional access comparison](./scenegraph-coverage.md#optional-access),
verify the SHA-256 of each external package. Use `lane=East%20Bay&day=07&intent=inspect`
for OptionalChain and no extra parameters for the other packages. Use
an HD scene on every target. In ChainLookup, also press Left, Right and
Left after launch and compare each settled counter with the device trace.

- `OptionalChain` — `4abee50a91e399fe82d9fa9492f66e905ed9b326decce7600a9ea6699324fa79`
- `ChainOrder` — `f699c6b06efaf0ee049a5bcc83de9525b075217960ebd4617f6a35f096e2b7ed`
- `ChainLookup` — `4ee0918fd6de2ea96ad4d893782084eb70150994c78d6b3e8840206f2c54f061`
- `ChainTyped` — `8f7017ece3a86901cfea3b3801c33bf27485e1fa288fb576d6be6f11efb847a4`

### Check BrightScript scopes

After building Tools, run `npm --prefix extensions/vscode run test:preview`.
This starts an isolated VS Code instance with the built-in Edge debugger.
Verify that switching callers in **Call Stack** changes **Variables** and
**Watch** together. Inspect a Task after `wait()`, then its observer.
Check both an F5 workspace launch and read-only sources from **Debug in
Simulator** on a ZIP.

Use a shared script to distinguish component ownership from source location.
For example, the offline `SiblingDispatch` check on a Roku Ultra 4850X,
OS 16.0.4, called `advance(item, shared)` in the same base script.
Right, Left, Right, OK and Left produced private call counts of 1, 1, 2,
1 and 2. OK replaced the left instance. The shared counter advanced from
2 to 6. Check for stable debugger identities on return and a new identity
after replacement. Compare the values with the device trace. The numbers
assigned by the debugger are local to one preview.

Record function ownership when binding the script to each component.
Keep the browser reader lazy so expanding one member never serializes a
whole scene. The extension owns the read-only Variables tree and expires
its handles on resume. Preserve raw JavaScript scopes for JavaScript
frames.

### Check number formatting

Run `node test/brs-preview/run.mjs` to exercise the cases in
`test/brs-preview/values.mjs` in standalone scripts and in normal and
debug SceneGraph previews. Keep the sign column when comparing strings.
For example, with `v = 1 / 7`, the two expressions below print
`[ 0.1428571] [0.142857]` on a Roku Ultra 4850X running OS 16.0.4.

```brightscript
v = 1 / 7
print "[" + Str(v) + "] [" + v.toStr() + "]"
```

`Str` converts the argument to a single-precision Float before rounding
to seven significant digits. Exact ties round to an even last digit.
The rounded exponent determines the notation. For example,
`Str(9999999.5#)` returns `" 1e+07"`, while `Str(0.000099999995#)`
returns `" 0.0001"`. Check `Str(-0.0)` for `"-0"`. Check `Print`,
`StrI` and `toStr()` separately.

The [number probes](./scenegraph-coverage.md#number-formatting) use the
same launch arguments as the expression probes, with no keys. Match
the SHA-256 before comparing each row, including both bracketed values.

- `NumberText.zip` used `7a574744a512f610909115c3de886f370f8127a160c3498cfb0edd874630f1a1`.
- `RoundBoundary.zip` used `b10f3d76e3c580867515a4d7611a49ee47946453c3a45ddf3d4cfa389d35cffa`.

For a reproduction from the pinned checkout, use the
[focus checks](#check-focus-during-input). The PanelSet probe reports
`1169.7` for the poster position after `Str(Int(v * 10 + 0.5) / 10).trim()`.
Check all 22 positions and 221 events in order. Parsing the strings back
into numbers can hide a formatting regression.

### Check offline audio

Run these checks from the repository root with the tools built and the
rig dependencies installed.

```sh
node test/brs-preview/conformance/audio.mjs
npx vitest run src/hosanna-bridge-targets/web/sg/WebSGAudio.test.ts \
  src/hosanna-bridge-targets/web/sg/WebSGSoundEffect.test.ts \
  src/hosanna-bridge-targets/web/lib/audio/WebSoundEffectPlayer.test.ts
```

The Edge check generates one second of quiet PCM noise in memory and
refuses unmuted playback. It sends the same keys through the rig bridge
and a compiled channel ZIP. It checks repeated controls, completion,
resource cleanup and the channel's response to an unavailable URL. The
JavaScript graph must remain independent of the preview compiler.

To repeat the hardware comparison, reserve an Ultra through Device Deck
on `ms` and use one unchanged offline package on every target. Keep the
ZIP, traces and captures outside Git. Leave system volume alone. Before
playback verify `Audio.mute` is true and every effect has volume zero.
Return Home and release the lease even if a check fails.

- **Audition** (`fe0cc08c`) used an eight-second MP3 and a 1.25-second
  WAV of synthetic noise. Set the notification interval to one second.
  Start idle. Press OK eight times to play both, pause and play the
  effect twice, resume and stop the effect, stop Audio, replay through
  completion, request absent files, restore the files and release both.
  Compare state, control, position, duration, error code and load status
  in observer order at each checkpoint. HD design ran at 1080p on
  Ultra 4850X OS 16.0.4. One Edge replay matched all 77 probe lines.
- **Intervals** (`59152966`) checked default fields, repeated controls,
  six simultaneous effects and seeking during playback. Compare the
  sixth result separately. Record position and timing differences
  [alongside the callback results](./scenegraph-coverage.md#muted-audio-and-soundeffect).

### Check Timer callbacks

Use the [offline probe setup](#replay-a-probe). For the paired JavaScript
and BrightScript check, first prepare the rigs as described in
`test/brs-preview/conformance/ownership.md`.

```bash
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" timer-control-probe
node "$suite/timers.mjs"
npx vitest run src/hosanna-bridge-targets/web/sg/WebSGTimer.test.ts
```

In `report.json`, compare `device` for the 62 ordered rows and
`device.timing` for the 11 rounded 100 ms buckets. Both checks must
pass. The saved traces omit the startup model line. The original ZIP
used on the Ultra had SHA-256 prefix `c7cc3e81`. Repacking the same
four files with the runner changes ZIP metadata.

For a [running clock comparison](./scenegraph-coverage.md#timer-control-and-callbacks),
record control notifications and fire counts separately. In ZeroTimer
(`1cf1a0e2`), cancel one timer immediately and start another twice.
Stop and restart that timer from its first callback. Check the count
after 350 ms. In LaterTimer (`da33f34a`), start with the same callback
restart. Every 120 ms, try a fresh start, a start followed by a stop,
then two starts, each preceded by a stop. Check the count on the fourth
tick. Preserve each run, including the order of automatic stops.

For `TimerExample` (`f2664750`), take five HD checkpoints two seconds
apart after the splash. To check the Solid focus handoff, open the
unchanged `focus-boundary-sg-tree` ZIP and press Right, Down, Down.
The focus should leave the TypeScript grid for **BRS Bottom 1**.
The original two builds (`5e7dc865` and `5d49e7c6`) both logged
`focusActive` changing to false after that handoff.

### Check Task messages and cancellation

Use the same pinned checkout. The Task tests read the app files from Git.
The second command includes local cases for closing screens and replacing
ports without querying a device.

```bash
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" \
  node --test "$suite/tasks.node-test.mjs"
node test/brs-preview/run.mjs
```

In the first command, check that all 20 workers receive their own request
once. Their completion order may vary. For a restart, compare the current
field value and the new run's `m` separately. The 200,000-event stress case
runs only in Hosanna because the reference engine buffers the whole launch.
See the Task section of `test/brs-preview/conformance/README.md` for the
input list, device observations and exclusions.

### Read the first difference

Open `$out/sg-replay-*/report.json`. Check the revision, keys, scene size
and `provenance`. Give `device` results priority. The engine matched
its own `baseline` on all 13 focus records and differed from Roku on line 6.

| Result | What to check |
| --- | --- |
| `mismatch` | Compare expected and actual values at `first.line`, counting from 1. |
| `missing` | Check pinned files, references and package versions. |
| `unsupported` | Find the unavailable call. Later steps are untested. |
| `timeout` or `error` | Check the stop marker and runtime errors. Repeat the full case. |
| `skipped` | Only selected, reviewed cases run. |

### Compare events, layout and pixels

1. **Events.** Keep callbacks in order, including duplicates and their
   field values. The text test ignores page 1 number padding. Observer
   and subtype checks ignore the boot profile. Panel tests separate run
   IDs and frame timing from ordered events. ArrayGrid checks select
   fields per probe. The short-row and OK cases group consecutive
   fractional values on one axis into a movement event. They keep
   integer landings and duplicate callbacks. Compare `device.outcomes`
   separately to see whether focus reached the right item.
2. **Layout.** Match the scene size and coordinate space. Compare rectangles
   at the same animation progress and again at rest. For a worked example,
   see `test/brs-preview/conformance/arraygrid.md` and the
   [HD and FHD grid traces](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/grid-rect-probe).
3. **Pixels.** Inspect the saved frames at matching inputs. Check the visible
   focus ring, crop and text cuts. The automated text check measures only
   the blue bars in a 1920 × 1080 frame, with zero pixel tolerance.
   The short-row checks measure the outer white border in HD. Look at
   frame 8 for fixed wrap and frame 10 for fixed focus. A matching
   `rowItemFocused` value can still have a misplaced border.

For the [grid comparisons](./scenegraph-coverage.md#arraygrid-coordinates-and-navigation),
use the same shell as the first replay. Each resolution has 861 ordered
records, including the start and end markers.

```bash
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" \
  --out "$out" grid-rect-probe-hd grid-rect-probe-fhd
```

See **Replay ArrayGrid navigation** in `test/brs-preview/conformance/arraygrid.md`
for the input sequences and local reference option. Inspect both previews
in the report. A difference in either one makes the command exit 1.

### Check a moving list or grid

Run the original HD packages with the pinned checkout and Edge modules.
The four motion probes together take several minutes.

```bash
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" \
  --out "$out" grid-focus-motion-probe list-focus-motion-probe \
  rowlist-focus-motion-probe focus-motion-edge-probe
```

1. Inspect `device.outcomes` for the focus callbacks grouped by numbered step.
   Check `device` separately for event order. A held RowList key publishes
   an interim item during the pause before repeat.
2. Compare fractional `currFocusRow` and `currFocusColumn` values in the raw
   traces relative to the first `scrollingStatus=true`. Compare the painted
   frame too. A slot rectangle alone cannot demonstrate motion.
3. Keep rapid double presses 150 ms apart and holds at 1.2 seconds. Retain
   each device's OS, display and dispatch timing when results differ.
   The [list measurements](./scenegraph-coverage.md#list-and-grid-motion)
   show why the original observations stay separate.

### Measure LabelList text

Use a fresh output directory and the [scorecard setup](#refresh-the-sample-scorecard).
Run the unmodified HD packages in Edge and on a leased Ultra with the
same 1080p display profile. Use Device Deck on `ms`. The launcher returns
Home and releases each lease.

```bash
lists=(LabelListExample LabelListFocusStyleExample LabelListFocusFontExample)
capture_gallery --source device "${lists[@]}"
capture_gallery --source edge --modules "$BRS_ENGINE_MODULES" "${lists[@]}"
```

Use the native JPEG and PNG stills for [text measurements](./scenegraph-coverage.md#labellist-text-and-focus).
At each checkpoint measure the outermost ink columns of the focused
title and its next visible neighbor. For black focus text inside the
bar, require every channel below 95. For yellow focus text, require
red above 185, green above 178 and blue below 151, with red and green
exceeding blue by more than 65 and 50 respectively. Count the width
inclusively and average the absolute differences from Roku.

Estimate weight separately. Expand each title box by 9 px on the sides
and 7 px vertically. Within each scanline use median luma as background,
and normalize each pixel’s contrast to the declared ink color. Use
0.299 R + 0.587 G + 0.114 B for luma. Sum coverage above 10%, capped
at 100%. For a baseline estimate, take the median bottom pixel across
columns with coverage above 45%. JPEG compression and antialiasing can
change these estimates. Inspect the title and highlight edges as well.

For individual letters, collect a second set of rulers on the Ultra in
FHD. For each font and title, subtract each successive suffix width from
the full width using `Label.boundingRect()`. This keeps the contribution
of a neighboring pair. On each HD still, scale those distances to the
visible title width and use the leftmost ink column as the starting
point. Use the predicted positions only to split adjacent letters.

1. Sum the normalized coverage in each column. Skip spaces and search
   within 3 px of the midpoint between adjacent letter boxes for a gap.
   Minimize the mean of the two adjoining column sums plus 0.13 times
   the squared distance from that midpoint. Keep at least 48% of each
   predicted letter on its own side.
2. Take the weighted mean screen x coordinate of the columns with summed
   coverage above 0.15 in each segment. Compare absolute screen positions
   to Roku without shifting either image. Average absolute differences
   across the focused and next regular titles at all five steps.
3. Check individual letters and row edges visually. Touching letters,
   stroke weight and JPEG artifacts can move these estimates. Keep the
   strict foreground comparison on the original 440 × 288 region at
   (420, 198).

Run `node test/brs-preview/run.mjs` to check the glyph origins for
`AVATAR 17:45` at HD and FHD in Edge. The shared renderer positions one
text run per eligible title. Keep browser shaping for packaged fonts,
non-ASCII text and common f ligatures. Check that repeated navigation
leaves the number of live elements stable.

`WebSGLabelList` in `web/sg` lays out both JavaScript and BrightScript
titles. Keep script handles in the BrightScript binding. The Edge checks
in `test/brs-preview/typography.mjs` cover live font edits, truncation,
visible ink, inactive highlights and callback order. Test ordinary
JavaScript construction with `WebSGLabelList.test.ts`.

#### Measure moving titles

Repeat the unchanged HD `LabelListExample` three times per target. Use
the same five checkpoints as above. Starting at the first **Down**,
send **Down**, **OK** and **Up** at 2.2 s intervals. At 8.8 s press
**Down** then **Up** 100 ms later. At 11 s hold **Down** for 1.3 s.
Check the settled text after each move. The bar stays fixed while the
titles move by 48 px per row and 72 px across the divider.

For a timed comparison align the recordings once at the first motion
of “Animations”. Keep later timestamps and duplicate frames. For a
separate spatial comparison take the frame nearest 21 px of upward
travel on that title’s lower ink edge. Compare the top and bottom
clips, the divider and the tint of the incoming and outgoing letters.
Inspect the original Edge frames and HDMI frames. Compression and the
15 fps HDMI cadence limit precise color and timing comparisons.

The stock sample does not print focus events. In a separate four-row
control observe `scrollingStatus`, `itemUnfocused`, `itemFocused`,
`itemSelected`, `vertFocusDirection` and `currFocusRow` with a single
`roTimespan`. Time the hold from the first scrolling notification and
compare the row readings nearest 720 ms and 1,200 ms. Check the
callback order and the final focus after release. Run
`node test/brs-preview/conformance/ownership.mjs` for a deterministic
Edge comparison of both preview paths, including the moving ink and
the reversal. The HD and FHD unit cases also check cleanup when the
list content changes.

Use `boundingRect()` to center the list in both paths. The browser's DOM
box omits the focus outsets and wrap divider. `WebSGGridLayout` computes
the local extent and `WebSGBounds` projects it through parent transforms.
Run `node test/brs-preview/conformance/ownership.mjs` to check all five
focus positions in Edge. Follow “Recheck all three coordinate spaces” in
`test/brs-preview/conformance/ownership.md` for the HD and FHD controls.
Include both a new empty list and a list cleared after showing rows.
Only the latter keeps its previous local bounds.

The BrightScript `roSGScreen.show()` binding queues one initial list
notification. On the Ultra, an observer attached just after
`setFocus(true)` in `init()` still saw `itemFocused` after `show()`
returned. Check both cases in `test/brs-preview/focus.mjs`.

- `list-show-transfer` immediately focuses another list. The first
  list reports item 0 before the second reports item 0. Both callbacks
  run before startup finishes. Only the second list retains focus.
- `list-show-still` leaves focus in place. Startup finishes before the
  first list reports item 0.

Deliver the queued event directly, without refocusing the list.
A second `show()` must leave the focus notification count unchanged.
The empty-list case must publish no item at all.

### Check scene startup

After bootstrapping Tools, run `node test/brs-preview/run.mjs` in the
repository root. The [screen binding](./scenegraph-coverage.md#scene-startup)
owns startup for direct BrightScript. Keep ordinary node construction
synchronous. Run `node test/brs-preview/conformance/ownership.mjs` with
the rigs set up to check the shared JavaScript and BrightScript list
behavior separately.

- `screen.mjs` tests immediate and delayed display with a controlled clock.
  Check for child and scene initialization between the markers around
  `show()`. Queue writes, port registration and removal before that call.
  Check the copied values, node identities and delivered messages. Close
  a second screen before showing it and confirm only the fresh scene starts.
- `diagnostics.mjs` checks the source location of a rejected early read.
  For a failure inside an initializer, the caller in Main should be the
  original `show()` statement.
- `focus.mjs` checks the order of the two list cases above. Recheck the
  [three unmodified list samples](#measure-labellist-text) at all five stops.

For a device comparison, use a leased Ultra with the same HD ZIP and a
1080p display. Record each case separately. Count a trace as matching only
if the ordered output agrees from start to finish, including duplicates.
Run both with no pause and with a 400 ms pause between creating and showing
the scene. In the early read case, bound the capture externally and record
the last marker and active app. Keep incomplete traces out of match counts.
Compare visible rows and focus independently of the console.

### Check scene backgrounds

After setting up Tools and the browser rig, run
`node test/brs-preview/conformance/scene-background.mjs`. It creates
a temporary XML channel and exercises the same fields through the rig's
JavaScript bridge in separate Edge contexts. It checks 13 states at HD
and Full HD. Keep the Rectangle above the background and verify both
the observer's child count and the field readback. See the
[Ultra results](./scenegraph-coverage.md#scene-backgrounds).

For a hardware refresh, reserve an Ultra on the connected Device Deck
before any device access and release it in a `finally` block. Use a
1080p display with separate HD and Full HD manifests. Record the OS,
package hash and keys for each run. Replay the identical package in
both browsers. Keep original ZIPs and captures outside Git.

- Start with the default Scene, write only the color, clear the URI,
  recolor, and replace the two packaged images. Repeat a URI, request
  a missing image, clear it, then write both images in the same key
  callback. The last image should win.
- Compare the Poster before and after every change. Check identity,
  visibility, parent, bitmap dimensions and load status. Read the URI
  and signed color even while the poster is covering the fill.
- For the 2027-01-02 captures, average a 32 × 32 region centered on
  each of (84, 84), (205, 180), (1180, 140) and (952, 530). Multiply
  the center coordinates by 1.5 for Full HD. The first region samples
  the opaque Rectangle. The others cover the left, translucent upper
  right and opaque lower right of the stretched image. Allow three RGB
  levels per channel for the JPEG still. Check the full frame and
  gallery foreground crops separately with their existing thresholds.

### Check a zooming row or program guide

After bootstrapping the checkout, run `node test/brs-preview/run.mjs`.
The cases in `test/brs-preview/specialized-grids.mjs` use a controlled
clock. They exercise UTC conversions, channel and program selection,
empty rows, moving focus and pixel clipping. Keep the external FHD
[comparison](./scenegraph-coverage.md#zoomrowlist-and-timegrid) separate
from these small HD tests.

1. Package the unchanged [upstream probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes)
   outside the checkout, with each manifest at the ZIP root. Use the same
   ZIP on every target. Check `zoomrowlist-defaults-probe` and
   `zoomrowlist-row-layout-probe` without remote input. Capture each
   named shot when prompted. Compare `item0`, `item1` and `item2` separately
   from the rectangles painted by the custom cells.
2. On `zoomrowlist-empty-row-probe`, send Down once at each Down prompt.
   Wait for the two scripted jumps. Keep repeated and intermediate
   notifications, even if the settled position is correct.
3. On `timegrid-test`, record the initial state. Then send
   `OK Right Right OK Left Down Down Right OK Right Right Right Right OK`,
   six Downs and `OK Left Left Up OK`. Record focus, selection and the
   white rectangle after each press. Compare program indexes and cell
   widths independently of wall time and the moving current-time bar.

### Check packaged posters

Run `node test/brs-preview/run.mjs` after bootstrapping. The cases in
`test/brs-preview/package-assets.mjs` reverse the ZIP entry order, check
exact and mixed-case names and sample the rendered colors. A rapid row
rebuild must release each image URL after its request starts. Closing
the screen must release the rest.

For the [sample comparison](./scenegraph-coverage.md#packaged-posters),
prepare the original `zoomRowListDefaultLayoutTest` ZIP as described in
`test/brs-preview/conformance/gallery.md`. Repeat with its unmodified
extracted files. At 1920 × 1080, capture startup
and the settled state after each of **Right, Right, Down, Up, Left, OK**.
Expect row/item pairs `0/0, 0/1, 0/2, 1/0, 0/2, 0/1, 0/1`. Record
intermediate motion and the scrolling status separately.

Compare the three visible posters in the focused row and five in each
lower row, including clipped cells. Check artwork against the packaged
JPEGs. For the pixel check, use the same visible rectangles on each
target without shifting the images. A region passes when at most 2% of
its pixels differ from Roku by more than 24 in any RGB channel.
After Down, the second slot in the bottom row is blank on Roku.
Keep this missing-file check separate from the 90 image comparisons.

### Check Poster pivots

After the rig setup in `test/brs-preview/conformance/ownership.md`, run
`node test/brs-preview/conformance/poster-pivots.mjs`. It compares both
browser paths with the [Ultra measurements](./scenegraph-coverage.md#poster-pivots).
The green edges and yellow child markers must each match within one pixel.
The mask clips the green image at x = 1628. Its scene bounds still reach
x = 1740.

To refresh the reference, use the module's exported `channel` bytes on an
exclusively leased Ultra on `ms`. Press Play to print the eight local,
parent and scene rectangles. Press Right, then Play while the image grows.
Press Left before two seconds elapse. Compare the next Play report and
screenshot with another pair after the original animation would have ended.
Check the center throughout, since the hardware and browser clocks differ.

For the two HD controls, follow `test/brs-preview/conformance/gallery.md`
with `--control` on the device first and then in Edge. Capture startup and
every settled frame. In MarkupGridExample press Right, Down, OK, Left.
In RowListExample press Right, Right, Down, Left, OK. Compare each heading
and content crop separately. Align recordings once at the first Right and
keep intermediate frames. Neither control logs selection. Verify callbacks
separately with a two-column grid and a two-row list of three items each.
The same sequences select grid index 3 and row/item `[1, 1]`.

### Check local video

Prepare the tools and rig as described in
`test/brs-preview/conformance/ownership.md`. Install FFmpeg with `libx264`
and use a version of Microsoft Edge that can decode H.264. Run these
commands from the repository root.

```sh
node test/brs-preview/conformance/video-transport.mjs
node test/brs-preview/conformance/ownership.mjs
npx vitest run src/hosanna-bridge-targets/web/sg/WebSGVideoSurface.test.ts
```

The first check creates a temporary silent eight-second clip with a
red first half and a blue second half. It verifies decoded pixels and
the width of the standalone bar in the JS factory and a compiled ZIP.
Play, Right and OK exercise focus. Up advances through seek, end, a
missing file, retry and stop. Compare all 18 notifications. The tests
also cover replacement, reentrant replay and scene teardown.

To repeat the [hardware comparison](./scenegraph-coverage.md#local-video-and-transport-controls),
use a single unchanged HD control on all three targets. Reserve the
Ultra exclusively with `withRoku` on Device Deck `ms`. Use the leased
host and release on every exit. Keep packages, logs and media outside Git.

- Use a silent local clock, 640 × 360 at 24 fps, lasting 24 seconds.
  The recorded transport ZIP starts with SHA-256 `567fac6c5763`.
  Set `notificationInterval` to 1. Press OK to play, pause, sample three
  time points, seek to 13, seek back to 4, resume, seek to 22, try a
  missing package file, retry and stop. The pause also samples the first
  point, so this takes 11 presses. Save command times and the pre-action
  state, position and duration for each press.
- Repeat with focus on Video. The second ZIP starts with SHA-256
  `7f95bfe93a85`. Set hash marks to `[0.33]`, `[0.1, 0.2, 0.3, 0.4, 0.5]`
  and `[]`. Inspect child 3, children 6–9, focus and visibility while
  pressing Play at five seconds, Right, OK, Play and Play.
- Compare the clock over HDMI. Use device screenshots for the overlay
  only when the video plane is absent. Keep key timestamps separate
  from decode and presentation times. Read the
  [OS 16 child trace](https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes/trickplaybar-children-probe/device-trace-os16.0.txt)
  for the FHD structure. Leave its remote stream disabled.

### Check animated images and effects

After the setup in `test/brs-preview/conformance/ownership.md`, run
the paired checks in Microsoft Edge.

```sh
node test/brs-preview/conformance/visual-fields.mjs
node test/brs-preview/conformance/ownership.mjs
node test/brs-preview/conformance/poster-pivots.mjs
node test/brs-preview/run.mjs
```

The [visual fields check](./scenegraph-coverage.md#animated-images-effects-and-palettes)
uses the rig's three-frame WebP with 140 ms per frame. It compares the
decoded pixels in both hosts, including all four edges and the half-opacity
image. A repeated mask can differ by one channel level at an antialiased
edge. The array values must match exactly. The dialog must show at least
1,000 pixels of the local fill, then of the scene fill after clearing
the local palette.

To repeat the external cases, use the
[pinned probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
Package only each probe's original manifest, source, components and images.
Do not change its files. A different ZIP writer or timestamp can change the
archive hash. Reuse a single archive across all three targets. Keep the
ZIP and captures outside Git. Reserve a physical Ultra on Device Deck
`ms` with `withRoku` from `test/brs-preview/conformance/device.mjs`.
Use its leased host and release even after failure.

| Probe | Recorded SHA-256 prefix | Check |
| --- | --- | --- |
| `animated-image-node-probe` | `baf0a672f615` | Compare seven lines at init and seven at 2 seconds. Treat signed zero as zero. Inspect the white idle and cyan completed frames. |
| `animation-control-probe` | `078ab7701aec` | Keep the full run through row 034. Match child and group states by row number. Compare target opacity separately, including the held frame and the final writes. |
| `effect-demo` | `4042168cec54` | Leave the multiline call at line 17 intact. Inspect all nine panels, the animated corner order and the poster fade. |
| `animated-image-tint-probe` | `bdda82e077b6` | Record the separate 2D constructor failure in Hosanna. The pinned engine matched all eight manual records in the upstream device trace. Its first automatic tint differed. |

For an HD animation check, drive `Effect.borderRadius` with keys
`[0, 0.5, 1]` and arrays `[90, 0, 50, 0]`, `[0, 80, 0, 100]` and
`[90, 0, 50, 0]`. Write fractions 0.25, 0.375, 0.5, 0.75, 1 and 0
before starting a linear four-second repeat. Loop, pause, hold, resume
for one pass, stop, restart and finish. Record both the immediate reads
and subsequent state events. Compare frames at the same elapsed time.
A difference at a timed pause counts even when the final still matches.

### Check color interpolation

After the rig setup in `test/brs-preview/conformance/ownership.md`, run
`node test/brs-preview/conformance/color-interpolation.mjs`. It drives
the same 12 rectangles through the JavaScript factory and a BrightScript
channel in Edge. Compare the packed fields first, then the center pixels
and the full decoded frames. The [observed differences](./scenegraph-coverage.md#color-interpolation)
include one-level rounding at some declared keys.

To refresh the stills, use the module’s exported `channel` bytes on an
exclusively leased Ultra on `ms`. Press Right three times. After each
press, save the `RGBA` line and a screenshot before continuing. The
fractions are 0.125, 0.25 and 0.625 for keys at 0, 0.25 and 1. Compare
each signed field as an unsigned 32-bit value. Check the original key
at 0.25 separately from the two interpolated midpoints. Sample each
tile at its origin plus (120, 75) in the 1280 × 720 screenshot. Return
Home and release the lease even if capture fails.

For timing, follow the [sample replay](#refresh-the-sample-scorecard)
for the unchanged HD `AnimationColorExample`. Send no keys. Align the
first confirmed rising crossing of the center blue level and measure
to the next rising crossing. Keep the original frame rates. A separate
probe can drive opacity from 1 to 0 and back using the same keys and
clock. Read both fields in one callback to identify each color’s phase
on the outgoing and return legs. A free-running screenshot alone cannot
establish the packed color at an exact fraction.

### Check ZoomRowList motion

The JavaScript factory and the BrightScript binding use
`web/sg/WebSGZoomRowList.ts` and `WebSGZoomRow.ts` for motion, layout,
item lifetime and focus. Keep script handles, aliases and scoped callbacks
in `web/preview/zoomRows.js`. Run the JavaScript factory tests in
`WebSGZoomRowList.test.ts` and the Edge pixel checks in
`test/brs-preview/specialized-grids.mjs` through `node test/brs-preview/run.mjs`.

For the [motion comparison](./scenegraph-coverage.md#zoomrowlist-horizontal-motion),
record the packaged poster sequence above with the gallery replay tool.
Keep the original resolutions and decode the HDMI full range and Edge
limited range separately. Reject a capture if it skips a move. Align all
three recordings once on the first visible response to Right. Keep the
2.2 s key spacing. Measure common artwork separately from the stationary
outline and inspect the first exposed strip on Left. Check the status
label, counter and focused item independently.

Use a separate FHD probe for events the original ZIP does not report.
Give the rows 10, 2, 4, 1 and 0 items. Compare scrolling status, row and
item focus, selection and the custom cell's `itemHasFocus` in order.
Keep repeated notifications. Select 120 ms into a Left step, reverse a
Right step after 130 ms, tap Right twice 140 ms apart and hold each
direction for 1.2 s. Test the seam and the short row's right edge.
Then blur during motion, restore focus and repeat with removal. Cross
the two axes in both orders with 110 ms between presses.

For input timing, alternate the base and candidate in Edge. On each
build run six Rights and six Lefts twice, 550 ms apart. Time each key
from key-down to the first compositor swap that changes the focused
row's artwork. Capture at 480 × 270 and compare the 425 × 66 strip at
(50, 46) with the preceding frame. Count a change when more than
275 pixels differ by over 75 summed absolute RGB levels. Keep this
separate from the aligned videos. Report misses and slow frames as
well as the median.

### Check a replaced page

Run `node test/brs-preview/run.mjs` from the bootstrapped root. The
`checkReturn` cases in `test/brs-preview/grids.mjs` exercise MarkupGrid,
MarkupList and RowList. They replace content while item 0 is offscreen,
revisit a distant item, force reuse and clear the feed.

For a [longer comparison](./scenegraph-coverage.md#returning-to-a-replaced-page),
use the same ZIP on all three targets. Keep a serial in each cell's `m`.
Record the serial, index, row, title and focus flag inside each
`itemContent` and `itemHasFocus` callback. Compare the order with
`itemFocused` and both selection fields. On a flat grid, the first
`itemContent` callback can see focus already set. On RowList the
content callback comes first.

Check the poster, badge and highlight in the captured image too.
Count live cells after garbage collection separately from total
initializations. The number of visible elements alone misses detached
cells that still have font listeners.

## Refresh a local reference

Refresh `setfocus-return-probe` at HD with no keys.
Use a private directory outside Git. Keep its path for later runs. Start
with the engine to review a change without a device.

```bash
accepted=$(mktemp -d)
refresh_focus_reference() {
  node "$suite/refresh.mjs" \
    --checkout "$reference" \
    --references "$accepted" \
    --probe setfocus-return-probe "$@"
}
refresh_focus_reference capture \
  --source engine \
  --modules "$engine_modules"
refresh_focus_reference review \
  --source engine
```

Read `changes` and `firstDeviceDifference`. Check all 12 cases and the
final marker, the OS or engine versions, and the app and display sizes.
A leased Roku Ultra on OS 16.0.4 reproduced the 13 Express records with
an HD scene on a 1920 × 1080 display.

For a new device result, follow `test/brs-preview/conformance/refresh.md`.
Device capture replaces the developer channel. The wrapper reserves a
physical Roku exclusively through Device Deck on `ms`, checks its identity,
returns to Home and verifies release even after a failed capture. Use
`--source device` without `--modules` and review it separately. Never run
upstream drivers against a configured address.

For the engine capture, copy the `review` digest into the command below.
To keep the previous result, replace `accept` with `reject`. Only the
reviewed source changes. If either the candidate or the reference changes
before you decide, run `review` again.

```bash
refresh_focus_reference accept \
  --source engine \
  --confirm '<review digest>'
```

After accepting at least one source, rerun the comparison and check
`accepted` in `provenance`. Pending files have no effect. The other source
still uses the pinned recording unless you accepted it separately.

```bash
node "$suite/replay.mjs" \
  --checkout "$reference" \
  --modules "$engine_modules" \
  --out "$out" \
  --references "$accepted" \
  setfocus-return-probe
```

### Check dynamic input

Prepare the two hosts as in `test/brs-preview/conformance/ownership.md`.
Run these checks from the repository root.

```bash
npx vitest run src/hosanna-bridge-targets/web/sg/WebSGDynamicEntry.test.ts
node test/brs-preview/run.mjs
node test/brs-preview/conformance/dynamic-entry.mjs
node test/brs-preview/conformance/ownership.mjs
```

The paired Edge check compares every settled grid pixel at launch, after
reaching the two-character limit and after Backspace. It also compares the
seven text and selection callbacks. The independent caret blink lies
outside the grid. The XML test covers a custom `keySelected` handler,
disabled keys, focus return, the mini keyboard, both pads and local text.

For [the measured comparison](./scenegraph-coverage.md#dynamic-keyboards-and-local-text-entry),
use the original probe folders in the
[pinned checkout](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
Keep the ZIPs and evidence outside Git. Check the same SHA-256 and key
sequence on the leased Roku and both Edge sessions. Use Device Deck on
`ms` and release in `finally`. Keep voice disabled, avoid account services
and exclude system phone prompts from shared evidence.

| Original directory | Measured ZIP SHA-256 prefix | Input and comparison |
| --- | --- | --- |
| `custom-kdf-width-probe` | `ed902467d4a3` | At FHD save the first frame, then Right, Down and OK. Inspect both 447 px boards. |
| `dynamic-keyboard-modes-probe` | `ee90992594ea` | Alternate Play and OK for 32 pairs. Stop after Shift at step 31, before the digit action. Keep trailing spaces in text events. |
| `keyselected-return-probe` | `6377515b8a40` | Send Play and OK 13 times, then Play once. Check handler, text and call results through the final marker. |
| `texteditbox-vertical-anchor-probe` | `27cce768002b` | Compare the four reported rectangles. Separate device identification from geometry. |

For the full keyboard HD editing trace set the maximum length to two.
Press Up, Left, Right, Right, Down, OK three times, Left, Down, OK and
Play twice. The fixture uses Play to toggle `hideTextBox`. Check that
keys still work after focus returns. Compare the largest connected bright
area in the key rows, using four-neighbor pixels whose red, green and blue
channels each exceed 180. Use the original unscaled images. This measures
the highlight only. Inspect the rest of the control separately.

### Check legacy dialogs

After the rig setup in `test/brs-preview/conformance/ownership.md`, run
`node test/brs-preview/conformance/dialogs.mjs`. This checks the same
four dialog types with JavaScript and a compiled BrightScript ZIP in
separate Edge contexts at HD and FHD. It checks settled pixels, focus,
typing, masked entry, rotation, timed close and reopening. The ZIP
also observes the stock child nodes.

For a [hardware comparison](./roku-sample-scorecard.md#legacy-dialog-rerun),
use the gallery replay steps with `DialogExample`, `KeyboardDialogExample`,
`PinDialogExample` and `ProgressDialogExample`. Keep the unchanged ZIPs
and raw recordings outside Git. Observe the full scene privately. Remove
any Roku OS phone prompt from shared media. The January 2 keyboard
comparison omits the first 146 rows from the video on every target.
No rows were removed from the scored foreground.

Compare the backdrop at (32, 345), the divider edges and the lit area
of each focused key. At `3351e5a`, the backdrop RGB values for the open
HD dialog were (25, 7, 45) on Roku, (24, 9, 44) in Hosanna and
(42, 21, 61) in brs-engine. The `h` highlight spanned 82 × 78 on
Roku and Hosanna and 70 × 62 in brs-engine.

For timing, align the first frame of dimming and keep the original
frame rates. Check the first appearance of artwork separately. To
measure rotation in these HD captures, track the angle of the bright
portion of the ring around (640, 391), within four pixels of radius 38.
Weight each pixel by the amount its green channel exceeds 140. Unwrap
the angle across turns and fit the change over time.

### Check standard dialogs

After the rig setup in `test/brs-preview/conformance/ownership.md`, run
`node test/brs-preview/conformance/standard-dialogs.mjs`. It presents
the same [dialog controls](./scenegraph-coverage.md#standard-dialogs) in
Edge using JavaScript and a directly compiled BrightScript ZIP. Use
`node test/brs-preview/run.mjs` for the focus regression that opens a
replacement inside `wasClosed` and again on a later event.

Check the panel origin and size, event stream and visible color regions
separately. Compare the two browser captures after key focus settles.
Two child labels have different default typefaces between hosts. The
test checks visible text inside those rectangles and exact RGB equality
outside them. The scroll test checks that Down and Up change and restore
the reading position. It does not assert the precise Roku scroll rate.

For the original FHD run, use the tracked runtime files from
[the Roku sample](https://gitlab.com/rokudev/standard-dialog-framework/-/tree/e11911d11e8d581bc4a1a0521f9d61d3bbfb97a4)
at `e11911d11e8d581bc4a1a0521f9d61d3bbfb97a4`. The comparison ZIP had
SHA-256 `040edab7732dc9e752ca42eef1df5a3128a57825de3608a0ecb01c077bf0bf2a`.
Keep one untouched ZIP outside Git and use it for all three targets.
Reserve the Ultra on the `ms` Device Deck first, return Home and release
the reservation on every exit. Keep phone prompts and raw captures
private. Use only synthetic text and navigate the PIN pad without entry.

Start at the first menu row. Take a checkpoint there and after each key.

```text
OK Down OK
Down OK Right Down Back
Down OK Back
Down OK Back
Down OK Down OK
```

Compare opening, focus, selection and close messages in order. Preserve
the app's own log labels even where several dialogs print the same
closing message. Record the actual OS, resolution, package hash and
browser revisions. The 4850X reference used Roku OS 16.0.4 at 1920 × 1080.
Use the separate HD controls for the checkbox and side card.

For the radio card example, relaunch the same ZIP. Press Down 11 times
from the first row. Press OK, Up, Up, Down, OK, Down, OK, Back. Keep
the initial screen and each of the 19 resulting frames. Look for the
button highlight, focus entering the first card, the end stop, focus
moving independently of the selected dot, two changes of selection
and the restored menu. The twelfth entry opens `RadioButtonActionCardsDialog`.
It can be tested without opening the broken tenth entry.

Run `node test/brs-preview/conformance/dialog-items.mjs` for a smaller
paired check. The generated HD control contains a packaged color swatch,
three radio cards and two buttons. It checks the Poster pixels, group
rectangle, child order, focus and observer sequence in both hosts.
Use separate XML cases for an extension of `DialogBase` and a literal
`<DialogBase/>`. The former returns `invalid` when constructed. The latter
retains earlier siblings, reports the unknown type and skips scene init.

For a device refresh, use the same three HD inputs on all targets.
Keep these controls outside the repository. Verify the SHA-256 prefixes
and launch each control separately. The reference run used a 1280 × 720
design on the Ultra's 1080p display and Edge 159.0.4402.72. Compare
graphics in design coordinates.

| Input | SHA-256 prefix | Keys after launch |
| --- | --- | --- |
| CardChoices | `90b002271c124b6d` | OK Up OK Up OK Down Down OK Back OK Up Back OK Up Back |
| CardChoices3, XML extension | `c60cebf6844950b9` | None |
| CardChoices4, literal XML | `d8946ca95a3744b6` | None |

Compare every non-rectangle probe line in order. For the geometry
check, compare the panel, background, graphic, both Posters, group and
three radio cards at each open checkpoint. Accept a one-pixel difference
per HD coordinate and require the same focus flag. Keep differences in
private labels and divider children separate.

The following reuse decisions refer to
[brs-engine at `1871042`](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph).
The MIT notice is in `web/sg/WebSGStandardModal.ts`.

| Family | Reference under `src/extensions/scenegraph` | Shared implementation and check |
| --- | --- | --- |
| Construction and subtype | `factory/NodeFactory.ts` | Check registration against `constructors.node-test.mjs` and the device. Keep the existing JS factory and direct compiler. |
| Standard, message, keyboard, PIN and progress dialogs | `nodes/StandardDialog.ts` and `nodes/StandardMessageDialog.ts` | Adapt focus targets, widget-first navigation and message ordering. Check repeated OK, cancellation, caller focus and the separate progress Back rule. |
| Title, content, side card, button areas and buttons | `nodes/StdDlgContentArea.ts`, `nodes/StdDlgSideCardArea.ts` and `nodes/StandardDialog.ts` | Adapt column layout, side extent and button traversal. Use measured device spacing. Check the side swatch and skipped action. |
| Text, bullets, styled text, action cards and custom items | `nodes/StdDlgTextItem.ts` and `nodes/StdDlgBulletTextItem.ts` | Reuse the measured-height and delimiter rules. Use the shared text layout, styled runs and SG children. Check scrolling, checked state, custom width and ink. |
| Graphic, group and dialog base | `factory/NodeFactory.ts` and `nodes/StdDlgActionCardItem.ts` | Adapt repeated OK delivery. The two Group aliases lack the measured Poster and radio behavior. Use shared dialog parts, keep the base abstract and test child identity, alignment and selection order. |
| Keyboard, busy and determinate items | `nodes/StandardDialog.ts` | Use the existing dynamic key grid and a browser-painted ring. Check the `h` event and visible progress changes. |

Keep layout, rendering and key handling in `WebSGStandardModal` and
`WebSGDialogPart`. The preview binding supplies script handles, field
translation and callback ownership. The JavaScript app's keyboard
history adapter remains available when the host supplies button roles.

### Check offline ChannelStore

Keep all offline `ChannelStore` simulation logic in `web/sg/WebSGChannelStore.ts`,
registered once in `web/sg/WebSGNativeRegistry.ts` (never through a generic fallback).
Keep `web/preview/channelStore.js` limited to BrightScript field declarations,
`ContentNode` construction wiring, and lowercase `requestStatus` associative-array
translation, and keep direct JavaScript app DI hooks (`developerUtils`,
`deviceRegistry`, `appConfig`, `persistentStore`) in `web/sg/WebFactoryFunctions.ts`.
Never issue store commands on physical Roku hardware; any hardware check must be
limited to read-only construction, subtype, and field-type inspection on a Device
Deck lease on `ms` and released on every exit.

Audit of [brs-engine `ChannelStore.ts` at `1871042`](https://github.com/lvcabral/brs-engine/blob/187104278b5f98eff0e6e0b363f65935812a1158/src/extensions/scenegraph/nodes/ChannelStore.ts)
(with backing semantics in `RoChannelStore.ts`; full MIT notice preserved in
`web/sg/WebSGChannelStore.ts`):

| Area | Decision | Details |
| --- | --- | --- |
| Order, request, user-data and partner-order rules | Adapted (MIT) | Incremental `deltaOrder` line-item mutation without cart rebuilds, eager input capture + asynchronous publication, exact-case `GetRokuCustomerId` and `-4` invalid-request handling, `getUserData` `signin`/`signup` filtering, single-use partner-order handshake, and `pkg:/csfake/*.xml` fixture support. |
| Interpreter, XML and UUID dependencies | Not reused | No `brs-engine` runtime, `RoChannelStore`, `xmldoc`, or `uuid` dependency added. Direct JS and ZIP previews share `WebSGChannelStore`. |
| Ultra 4850X OS 16.0.4 metadata | Corrected vs upstream | Live read-only metadata probe measured 34 fields (upstream declares 27), parent `SceneGraph::Node` (`isSubtype("Node") = false`), `focusable = false`, and `storeChannelCredDataStatus` typed as `ContentNode` rather than `assocarray`. |
| Offline safety, tests and performance | Extended | Labels every offline response with `simulated = true`, adds deterministic retry sequences (`pkg:/csfake/fixtures.json`) and owner-scoped timer cancellation on `unmount()` / screen close. Verified via `npx vitest run src/hosanna-bridge-targets/web/sg/WebSGChannelStore.test.ts` (25 tests) and `node test/brs-preview/run.mjs` (`channel-store.mjs`). Uses a linear-time zero-dependency XML scanner, `O(1)` `Set`/`WeakMap` timer tracking, and `O(k)` single-item `deltaOrder` updates with no polling. |

## Choose the owner

When only one browser mode reproduces a defect, check
`test/brs-preview/conformance/ownership.md` in the repository. It maps both
factories, preview subclasses and generic fallbacks. Follow its setup steps
and run `node test/brs-preview/conformance/ownership.mjs` to compare
LabelList pixels, focus and callbacks in Edge. A constructor returning the
expected subtype still needs a separate behavior check.

| Symptom | Where to start |
| --- | --- |
| The CLI rejects a script or XML declaration | `packages/tools/src/preview` owns package loading, parsing and JavaScript emission. |
| The browser reports an unsupported node | Look up its name, parent and construction policy in `web/sg/VirtualNodeUtils.ts`. Check that the active host provides its renderer. |
| An item draws in the wrong place or ignores input | Inspect the virtual node's layout, focus and input methods under `web/sg`. |
| A callback sees the wrong instance | Check XML bindings in `web/preview/scene.js` and script scope in `web/preview/scripts.js`. |

Here `web/` is short for `src/hosanna-bridge-targets/web/`.
Both paths resolve native constructors in `web/sg/WebSGNativeRegistry.ts`.
Register a common class there once. Keep app overrides in
`web/sg/WebFactoryFunctions.ts`. The BrightScript host in
`web/preview/scene.js` resolves XML and library names before requesting
the native base. A name used for ancestry alone can lack a constructor.
Check warnings for generic base behavior before counting a node as supported.

Reuse an existing virtual class where possible. For a new visual node,
extend the closest virtual base, use `@sgField` for observable properties
and release timers, image URLs and listeners when the node leaves the scene.
Keep the BrightScript binding responsible for script names and value
conversion. An emulator gap belongs below the Hosanna controls. Keep the Roku
runtime, app code, rigs and shared framework behavior unchanged.

For an ArrayGrid descendant, start in `web/sg/WebSGCollection.ts`.
It owns focus and painting. `web/sg/WebSGGridMotion.ts` advances the axes
and times held keys. `web/sg/WebSGGridLayout.ts` calculates the
slots even when a component has never been drawn. The adapter in
`web/preview/collection.js` creates
XML instances and supplies fields such as `itemContent`. Keep this dependency
direction so a raw package can run without a Hosanna app or CollectionView.
Target-based lists use `WebSGTargetGroup.ts` and `web/preview/targets.js`.

Check the [Roku class reference](https://developer.roku.com/dev/docs/scenegraph)
first. Compare one input at a time with another implementation such as
[brs-engine](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158).
If adapting a calculation from it, preserve the revision and full MIT notice
alongside the code, as in `web/sg/sceneGraphMotion.ts`. Keep interpreter,
renderer and worker dependencies out of the direct JavaScript path.

## Prove the behavior

Use `test/brs-preview/presentation.mjs` as a template. Its scrolling label
check contrasts short and overflowing text, advances the animation, checks
the visible position and verifies cancellation on close. Its mask check
samples rendered pixels. Add your own small XML case to the suite launched
by `test/brs-preview/run.mjs`. Avoid conditions keyed to a package name or node ID.

Run the checks for the files you changed. For a virtual node, add a sibling
Vitest file like `WebSGCollection.test.ts` and run the framework checks.

```bash
npm run lint
npm test
node test/brs-preview/run.mjs
```

For Tools changes, run the package checks and bootstrap again before
repeating the Edge test and original ZIP.

```bash
node scripts/monorepo.mjs check tools
node scripts/monorepo.mjs pack tools
npm run monorepo:bootstrap
```

## Update the inventory

Edit the row in `website/docs/platforms/scenegraph-coverage.md` with the
observed behavior and the remaining limitation. Compare new classes with
[Roku's tree](https://developer.roku.com/dev/docs/scenegraph) and update the
catalog revision and counts when the source changes. Use **Partial** if
the sample renders but important behavior is missing.

For a changed comparison, record the date, tested commit, device model
and OS, scene size, engine versions, inputs and first difference. Keep the
original baseline identifiable. List skipped checks separately and update
the [replay results](./scenegraph-coverage.md#tested-at-launch) with the test.

```bash
npm --prefix website ci
npm --prefix website run lint
npm --prefix website run typecheck
npm --prefix website run docs:validate
npm --prefix website run build
```

In the PR, give the sample revision, input sequence, expected result,
observed result and commands. Attach a short recording for motion or focus.
For a comparison, use the same ZIP, offline responses and keys in both
engines. Label versions and any differences. A simulator comparison is
useful evidence for a gap. Verify device-specific claims on a reserved Roku.
Keep sample archives, third-party artwork, credentials and captures out of Git.
