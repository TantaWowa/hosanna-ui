# A live Hosanna screen on Roku Hermes

[Prototype ticket](https://app.clickup.com/t/1247bx0m1up) · [Decision and evidence](https://app.clickup.com/t/1247bx0kzku)

This is an opt-in sideload experiment. It leaves the shipped framework, default
renderer, compiler and application launch paths alone. No trace or saved view
sequence drives the screen. A remote can navigate it freely.

For mixed cells, sticky focus and focus handover, see [the sample comparison](samples/README.md).
The same build-time selector can switch the six-row screen between `hsc`,
`hsc-demand` and `hermes`. It writes a new, external package. No runtime
switch or SDK configuration is installed by this experiment.

## What runs on the device

- Both builds run [LiveApp](app/LiveApp.ts) and [LiveScreenView](app/LiveScreen.ts)
  against the same Hosanna source. The small host registers the Roku services it
  needs, checks out the root view from the instance pool and enters `BaseApp.tick`.
  The live view manager resolves declarative state. Hosanna's CollectionView and
  HorizontalRow own focus, key repeats, offsets, recycling and selection for six
  rows of forty items. Headers and cards use [view fragments](app/sky.json).
- HST generates the normal HSC production source. The reference Scene calls that
  BrightScript app on a repeating 1/60 s timer. Its driver passes 17 ms to
  `advance`, and handles incoming key events outside that timed call. The
  reference uses the small test host for a focused screen comparison.
- [HscDemand](host/HscDemand.brs) is a separate control. It runs that same
  BrightScript application on input and during animation, refreshes time
  before dispatch, and prepares the row immediately after a tap starts
  movement. It stops the 60 Hz timer after two quiet frames. This isolates
  the benefit of changing the driver from the benefit of changing runtimes.
- The second package uses RSG 2.0 and SDK 2.20.0. esbuild resolves the generated
  files and Roku services using the same project. It selects shared TypeScript
  bodies where `__ROKU__` would select native HSC intrinsics. The separate
  [entry point](renderer/bootstrap.ts) runs that code in Hermes. This test owns
  the JS host and implements only the object factories, row registration and
  SceneGraph fields used by the screen. It has no browser renderer.
- [DirectTree](renderer/DirectTree.ts) keeps one typed SceneGraph reference per
  pooled node. It compares the final value with the last submitted value, copies
  numeric arrays and sends only changed properties. Hosanna's initial zero clip
  means leave the native default alone. The actual collection viewport has a
  1920 × 900 clip. Card groups move independently. The renderer reconciles final
  child membership and order after all view updates, so an intermediate pool
  release and reacquisition can cancel within a tick. Detaching a view on Play
  returns its nodes to a hidden pool. The test also counts true sibling reorders.
- Key and Task events wake a tick immediately. A measured JS timeout aims for
  60 Hz during motion, rebases after missed deadlines and stops after two quiet
  ticks. A tick opens one transaction and closes it in a finally block. The
  Scene observer receives an applied sample from that transaction. A new key
  or Task result cancels a pending timeout. When releasing a tap starts an
  animation without moving any groups, the next tick prepares the row after a
  1 ms yield. The first translation keeps the pending frame deadline when
  possible and allows at least half a frame from release for motion. It uses
  actual elapsed time. There is no synthetic input or startup warm-up.
  The host has no general purpose idle scheduler for arbitrary Hosanna timers.
- Both builds request `pkg:/live-title.txt` through `FileManager.readFile`,
  `AsyncCommandHandler` and the existing default queue. In Hermes the
  [field adapter](task/TaskBridge.ts) sends the control or command envelope
  through an anchor. [BrightScript](task/TaskBridge.brs) forwards that command
  to the packaged HSC `AsyncManagerTask` and returns its real events. TaskReady
  and Completed wake the normal handler. The result updates the heading.
  The JS bundle has no successful title literal. Back unsubscribes and stops
  the task. There is one default queue, one host and one Task in this test.

## First use on Hermes

The [screen bundler](compile-screen.mjs) runs after HSC finishes. It targets
ES2020 and preserves class names used for pooling. The standalone screen
never starts the full launcher's debug, remote asset, media, navigation,
dialog and toast services. Requesting an excluded service throws with its
name. Only the HSC Task installs the generated command registry. The front
end keeps the queue, marshalling, request and completion logic.
The TypeScript emitter groups top-level variables in a private namespace to
reduce the number of bindings visible to nested functions. Bare calls stay
lexical to preserve their receiver. This pass expects the screen's named
entry points and is specific to this experiment.

[Navigation preparation](prepare-navigation.mjs) moves the bodies of a
short list of profiled handlers into arrows created when the module loads.
The public methods still run on the original instances and pass the receiver
and arguments through to those bodies. This trades some initial compilation
for less work on the first real input. Methods requiring special lexical
scope are excluded. Recheck the list when the framework or SDK changes.

The device comparison uses the SDK's JavaScript output. The tested Ultra
refused both the ZIP and SquashFS development archives containing Hermes
bytecode with `Compiled hbc not permitted`. Both signed RPAKs were rejected by
the local installer before launch. SDK 2.20.0 also supports
[`--compile-ts` in the development pipeline](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-advanced-pipeline-extension-api).
Its [on-device optimization flag](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-release-notes-release-notes)
did not produce a positive compilation confirmation here. Do not attribute
these results to precompiled bytecode or an installed signed package.

A diagnostic build timed the
first view and focus update, input dispatch and field submission separately.
Use the uninstrumented builds for comparisons. The [ticket](https://app.clickup.com/t/1247bx0m1up)
includes those traces and the repeated-tap control.

## Reproduce

Use Node 24, the bootstrapped checkout and an external SDK directory. The
[setup and Device Deck function](../README.md#prepare-an-isolated-run) define
`LAB`, `RUN`, `SDK` and `with_replay_lease`. Set the device password only in the
environment. Use a fresh build path. The measured setup used Node 24.17.0,
HST 5.3.2, HSC 1.58.0 and esbuild 0.28.1.

```bash
LIVE="$LAB/live"
node --test "$LIVE/"*.node-test.mjs
node "$LIVE/build.mjs" "$RUN/build" "$SDK"
node "$LIVE/verify-bundle.mjs" "$RUN/build"
node_modules/.bin/vitest run test/performance/hermes/live/task/TaskBridge.test.ts
```

The build generates and compiles the HSC reference, checks TypeScript against
the SDK's TM v1 interface, then uses the SDK to check and compile the Hermes
entry point. The local contract executes the compiled SDK bundle against a
deterministic sink. It checks transactions, duplicate writes, clipping,
focus, reuse, Task dispatch, idle and disposal. With a zero-cost fake clock,
the first translation after Right must take at most one frame from release,
with only one pending timer. Actual timing and Task execution require a
physical Roku.

Use only the non-CI Roku Ultra on Deck `ms`. The existing lease function
releases on exit. The driver checks the live session, ID, model name and
expiry before its first device query and uses the host returned by that lease.
Never use a configured address or the Ultra labelled CI.

```bash
run_live_pair() {
  local mode="$1" prefix="$2" driver pkg
  shift 2
  for driver in "$@"; do
    case "$driver" in
      hsc) pkg="$RUN/build/hsc/platforms/roku/src" ;;
      hermes) pkg="$RUN/build/hermes/dist-build/pkg-dir" ;;
      *) return 2 ;;
    esac
    node "$LAB/device.mjs" "$lease" "$pkg" "$RUN/$prefix-$driver" "$mode" || return
  done
}
with_replay_lease run_live_pair live-media media1 hermes hsc
with_replay_lease run_live_pair live proof2 hsc hermes
with_replay_lease run_live_pair live proof3 hermes hsc
with_replay_lease run_live_pair live proof4 hsc hermes
node "$LIVE/report.mjs" "$RUN"/proof{2,3,4}-{hermes,hsc} > "$RUN/results.json"
node "$LIVE/report.mjs" "$RUN"/media1-{hermes,hsc} > "$RUN/media-results.json"
```

The [journey](journey.mjs) waits for the Task, takes an idle baseline, taps
and holds Right, moves Down, selects, returns Up and holds Left. Info records
a native checkpoint. Play releases the screen, Info prints the buffered
result and Back exits. A stationary check reads native card text, code,
geometry, focus color and node identity. The observer caps a launch at 2,400
recorded ticks. The separate media run adds HDMI screenshots and video.
Check the native trace for matching `live.key` and `live.apply` sequences.
A trace from a preceding developer session invalidates that timing pair.
Retry in fresh output directories and keep media out of the timing set.

## Reading results

The Scene clock starts inside the app. To include the time before the Scene
exists, the offline report also measures the firmware trace from `start` to
the first settled `live.apply` with a valid row and a loaded Task result.
For a launch comparison use a fresh app process each time and rotate package
order. Keep first Right, subsequent Rights and the first Right after a second
idle interval separate.

`report.mjs` verifies the card data, focus, selection, reuse and disposal
against the real native tree. It reports nearest-rank percentiles per launch.
`firstTickWorkMs` includes the app's first tick and any measured setters.
For Hermes, `direct.firstRight` separates work on press and release and
times both events to the first Group translation at the Scene observer.
`heldMotionTickMs` covers active CollectionView animation during held keys.
`firstMotionMs` ends at the native Scene observer for Right, Down and Up.
Neither metric measures presentation. The independent Perfetto scripts in
the ticket attachment pair native input, group translation and the next
complete render and buffer swap. A swap is the earliest observed opportunity
to display a change. The panel itself was not timed.

Each sample records the Scene time in microseconds and a pipe-separated row
with tick, latest input sequence, focused row and column, animation and load
flags, local work and setter time in microseconds, cumulative created references
including the anchor, changed fields this tick, cumulative moves and reorders,
focus flag and quiet count. Hermes adds a count of Group translation writes
for that tick. HSC fills unavailable counters with zero. Work on a Hermes
event tick includes dispatch and excludes the final acknowledgement and
transaction close. App-level timings omit native rendering. The native
[available memory estimate](https://developer.roku.com/dev/docs/ifappmemorymonitor)
is in KB and includes changes due to the test instrumentation.

## Scope and remaining questions

The renderer uses the SDK's low-level TM v1 setters and an SDK-specific anchor
bootstrap. It assumes the tested firmware's field types, callbacks and timer
availability. This is a sideload-only beta test. Roku's [publishing answer
28](https://forum.developer.roku.com/t/rsg-2-0-live-q-a-recap/11817) excludes
public TypeScript publishing during beta. The ordinary HSC path stays separate.

The host deliberately omits product startup, native accessibility integration,
network image traffic, video and general SceneGraph compatibility. Its globals and
adapters belong to a single test host. The measured build logs a temporary
focus warning while the collection is being populated. Every ready checkpoint
must show the correct logical focus and exactly one highlighted native card.
A fixed-duration key hold may end one card earlier on a different launch.
The check verifies the actual focused item and the corresponding return path.

The existing marshalling boundary could later accommodate a separate JS task
runtime. SDK 2.20.0's `tooling/src/tooling-utils/dcl-wrapper-template.cjs`
documents a shared JS context across hosts. Another component does not
establish an independent VM. Roku's [Summit answer 16](https://forum.developer.roku.com/t/dev-summit-2026-q-a-recap/11740)
reports no supported TypeScript worker. [Live answer 27](https://forum.developer.roku.com/t/rsg-2-0-live-q-a-recap/11817)
gives no ETA. Isolation, supported APIs, lifecycle, transfer costs and
cancellation remain open. No JS background trial ran. The work is for manual
evaluation only and carries no rollout, integration or publishing authority.
