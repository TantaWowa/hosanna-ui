---
id: roku-runtime-performance
title: Compare Roku runtime performance
description: Compare CPU, memory, input and scrolling on one Roku across two BrightScript clocks and Hermes, then profile a Solid screen.
---

import RuntimeCosts from '@site/src/components/shared/RuntimeCosts';

# Compare Roku runtime performance

A runtime comparison helps you decide whether changing the way your Roku
app runs is worth the cost. Check **idle CPU** while the screen is still,
**frame pacing** while it scrolls and **peak memory** across the whole run.
A lower CPU reading alone won’t tell you whether scrolling feels smooth.

Start with the [regular BrightScript build](./roku-runtimes.md#choose-a-runtime).
If an idle screen uses too much CPU, change just the
[frame clock](./roku-runtimes.md#enable-the-input-driven-clock) and repeat
the test. To compare JavaScript with BrightScript,
[stage Hermes from the original build](./roku-runtimes.md#switch-runtimes)
and use the same device, data and input sequence.

## How the three builds compared

{/* Measurements from PR #39. The separate app trace is from #42, and the Solid trials are from #21 and #50. */}

The comparison used the Vertical Sticky Focus Rect collection at revision
`0c51fcb` on a Roku Ultra 4850X, OS 16.0.4 build 853. The two BrightScript
builds differed only in `roku.inputDrivenClock`. The Hermes build used diagnostic JavaScript
staged from the regular HSC package. All three used BrightScript Tasks.

Switch between idle and navigation to compare CPU usage. Peak memory
covers the entire run, including both periods.

<RuntimeCosts samples={[
  {build: 'Regular HSC', idle: 9.95, navigation: 17.28, memory: 47.0},
  {build: 'Input-driven HSC', idle: 1.54, navigation: 14.95, memory: 47.2},
  {build: 'Hermes UI', idle: 1.40, navigation: 11.70, memory: 116.6},
]} />

The input-driven build stopped ticking at rest and used about the same
peak memory as regular HSC. Hermes used the least CPU during navigation.
Its peak memory was **69.4 MiB higher** than input-driven HSC. Roku
measured the whole channel, so the JavaScript heap's share is unknown.

### Input and motion

| Measurement | Regular HSC | Input-driven HSC | Hermes UI |
| --- | ---: | ---: | ---: |
| UI clock callbacks in 4 seconds at rest | 250 | 0 | 0 |
| First held Down to completed buffer swap | 508 ms | 523 ms | 575 ms |
| 95th percentile gap between swaps | 18.72 ms | 17.75 ms | 19.84 ms |
| Repeated pictures during motion at 59.94 Hz | 0 of 399 | 0 of 399 | 0 of 388 |
| Card movement per refresh at 720p on the first transition of each Down hold | 12–14 px | 12–14 px | 10–27 px |

All three updated the picture on every moving refresh in this capture.
The card traveled less evenly under Hermes. Tracking one edge revealed
the variation that a frame count alone missed.

These were short samples on one Ultra. Each build had one trace, with
about 7 seconds at rest and 11 seconds of navigation including pauses.
Separate HDMI recordings covered six vertical moves and one horizontal
move per build. The held-key timing includes the 500 ms long-press
threshold and ends at a buffer swap. Tap response and TV display latency
need separate measurements. Repeat the test on your lowest-memory device
before setting a budget.

## Repeat the comparison in your app

1. **Prepare three packages.** Save the regular HSC package, stage
   Hermes from it, then rebuild with only the input-driven setting changed.
   Keep each output separate. Record the source revision, build flags
   and resolved clock setting. For timing runs, omit `--diagnostics` and
   record [any confirmed Hermes optimization](./roku-hermes.md#verify-optimization).
2. **Control the run.** Use the same device, firmware, resolution, data,
   artwork and initial focus. Reserve shared hardware through Device Deck
   before connecting and release it on every exit. Keep cold launch separate
   from warmed navigation. Repeat the runs in alternating order.
3. **Replay one route.** Start idle, tap Right, hold a direction through
   several cells, release, reverse and return with Back. Keep holds and
   pauses the same length. Check the focused item, scroll offset and final
   position before comparing times. Test a delayed Task result after idle.
4. **Measure CPU and memory.** Use [Roku's External Control Protocol (ECP)](https://developer.roku.com/dev/docs/external-control-api)
   with developer mode and **Control by mobile apps** enabled. Sample
   `/query/chanperf?duration-seconds=1` at a fixed cadence. Check that each
   sample belongs to the app under test. Divide resident bytes by 1,048,576
   for MiB. To express CPU as a share of one core, divide the change in
   user plus system CPU seconds by elapsed seconds and multiply by 100.
5. **Check frame pacing.** In a [Perfetto trace](https://developer.roku.com/dev/docs/app-tracing),
   compare key events, UI callbacks, render work and completed swaps. A
   sideloaded app needs `run_as_process=1` in its manifest for tracing.
   For visible motion, use a capture with known timestamps, verify that no
   samples are missing, and compare the same moving card across refreshes.

If idle CPU stays high, inspect the Scene timer as well as Main. In a separate
application trace,
Main sent zero notifications in four seconds at rest while the Scene timer
fired 239 times. Check [continuous tickables and extra host timers](./roku-runtimes.md#custom-tickables-and-scene-hosts)
before tuning the scheduler.

## Profile Solid separately

To measure the cost of a Solid screen, compare the same interactions and
data under one runtime. The following HSC trials measured launch and
navigation on separate apps.

- **Standalone launch.** In the single-anchor trials
  on the same Ultra model and OS build, Roku's `AppLaunchComplete` beacon
  reported 461 and 492 ms for Baseline and 592 and 595 ms for Extends.
  These early examples used HSC 1.58.0 and two launches each.
- **Hosted navigation.** The [Solid Journey walkthrough](./native-development-roku-solid.md#observed-on-the-candidate)
  used HSC 1.61.0. All 204 timed keys produced the expected callback once.
  The median was 51.1 ms and the 95th percentile was 266.8 ms from sending
  an ECP key to receiving its app log. This includes transport and any
  focus animation. In a separate 60-trip run, Home used 31,376 KiB at every
  five-trip sample after warmup.

For a hosted screen, sample memory after warmup, after repeated trips and
after an equal period at rest. Check `sgnodes roots` and `sgnodes all` on
port 8080 at the same settled screen. A covered tab retains its state.
Dismiss the entire screen to [check cleanup](./performance-optimizing-memory.md).
Include a Back press while a request is pending and use
[`onCleanup`](./solid-api.md#load-data-with-createresource) to cancel or
settle app-owned work. For long shelves, compare how often cells mount and
dispose when using [CollectionView recycling](./solid-collections.md).

For a repeatable extension test, use [the Movies catalog](./solid-catalog.md#check-the-return-path).
Time the array replacement separately from the native Task delay and
the transition. Compare the same selected ID and settled offset on return.
Use a fresh run without `--diagnostics` for renderer measurements.
