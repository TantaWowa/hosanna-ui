# Compare render modes on the same Ultra

These are focused runs of three existing Hosanna collection screens. The
[staging step](stage.mjs) copies the original rig classes, their base, the
settings they use and local artwork into a temporary project. It records
file hashes in `sample-inputs.json`. Both modes enter the same
[screen wrapper](LiveScreen.ts). It chooses the view after a real
`FileManager.readFile` request completes on the HSC Task. The wrapper
observes the collection. The sample owns its data, layout, navigation
and focus transitions.

| Screen | What to look for |
| --- | --- |
| `mixed` | The highlight follows the arrow buttons, posters and text-only cells. |
| `sticky` | Vertical movement pins the header and preserves horizontal focus across rows. |
| `handover` | Down moves from the top buttons through a second row to the collection. Up returns to the buttons. |

## Build and choose a mode

Use the [isolated setup](../../README.md#prepare-an-isolated-run) and
[live build prerequisites](../README.md#reproduce). Start in the repository
root with an unused external output directory. Each stage creates a fresh
directory and refuses to replace an existing one.

```bash
LIVE="$LAB/live"
node "$LIVE/build.mjs" "$RUN/samples" "$SDK" --samples
for screen in mixed sticky handover; do
  node "$LIVE/verify-bundle.mjs" "$RUN/samples" "$screen"
  for mode in hsc hsc-demand hermes; do
    node "$LIVE/stage-mode.mjs" "$RUN/samples" "$RUN/$screen-$mode" "$mode" "$screen"
  done
done
```

- `hsc` uses the reference 60 Hz BrightScript driver.
- `hsc-demand` changes only the host clock and the timing of input handling.
- `hermes` packages the same UI as SDK release JavaScript and uses direct
  Tree Manipulation. The single HSC Task still owns background processing.
  The startup code never starts a second JS executor.

For the original six-row test, build without `--samples` and omit the
screen argument to `stage-mode.mjs`. Its device modes are `live`,
`live-taps`, `live-relaunch` and `live-media`. `live-taps` runs twelve alternating Right and
Left taps with an idle window before the first pair and another before the
last. The media run adds pauses to let the HDMI capture catch up.

`live-relaunch` sideloads and waits for a successful first launch, exits
the app with Back and then traces a separate `launch/dev` on that same
lease. It adds process counters to the tap journey. Navigation covers the
first five pairs. The final pair follows the second quiet interval. Compare
these results separately from a fresh sideload. No signed app is involved.

## Collect independent measurements and video

Use the non-CI Ultra on `ms` through the lease helper. Keep the lease
private and use the target returned by that lease. The driver rejects a
different target or an expiring lease. The following example covers one
screen. Use new run names, rotate runtime order, and keep each batch short
enough for its lease.

```bash
sample_batch() {
  local screen="$1" run="$2" action="$3" mode
  shift 3
  for mode in "$@"; do
    node "$LAB/device.mjs" "$lease" "$RUN/$screen-$mode" \
      "$RUN/$run-$screen-$mode" "$action" || return
  done
}
with_replay_lease sample_batch mixed r1 live-samples hsc hsc-demand hermes
with_replay_lease sample_batch mixed r2 live-samples hsc-demand hermes hsc
with_replay_lease sample_batch mixed r3 live-samples hermes hsc hsc-demand
with_replay_lease sample_batch mixed video live-samples-media hsc hermes
```

[Journey](journey.mjs) uses real ECP keypresses. Each timed run samples
[channel performance](https://developer.roku.com/dev/docs/external-control-api)
at the start and end of initial idle, navigation and final rest. The driver
saves only the selected counters in `chanperf.json`. Check that the process
start time and clock frequency stay constant.

- CPU as a percentage of one core equals
  `100 × Δ(utime + stime) / clk-tck / elapsedSeconds`. Combine both idle
  intervals by summing CPU seconds and wall seconds separately. Navigation
  includes the deliberate spacing between keys and the final settling time.
- Sampled memory in MiB equals `used / 1048576`. Report the largest of the
  six readings per launch. This can miss a transient peak and includes more
  than the JavaScript heap.
- Measure launch from firmware `start` to the first settled, loaded
  `live.apply` with a valid collection row. Track the following native swap
  separately. For motion, start at firmware key-down, identify the first
  Group translation and pair the applied frame with the next native render
  and completed buffer swap. Compare only the same moving key positions.
  Some keys change only the highlight. Keep the first swap after any press
  as a separate metric. Neither measurement includes remote transport or
  display scanout.
- Compare [native checkpoints](Check.brs), including font metrics, focus,
  poster status and the cleared tree after disposal. Normalize generated
  numeric node IDs across processes. Inspect the HDMI images as well. An
  identical reported font size can still produce different glyphs.

During the ten-key sticky journey the same header and four cell groups
pin twice and return twice. This moves them between the scrolling and pinned
layers that CollectionView already owns. The extra Down presses for the
focused screenshot pin them once more. [The local check](verify.mjs)
records actual TM removals and insertions, checks these identities and
rejects any transfers on the other two screens. Screen disposal returns
nodes to the pool and is checked separately.

## Boundaries

The host supports these local screens. Poster notifications coalesce into
the next transaction. A small native [Label subtype](LiveLabel.xml) applies
an explicitly sized system font because TM cannot read a scratch Label's
native Font reference. Packaged font files use ordinary Font references.
This host defers a wrapped label's automatic height to SceneGraph and
cannot synchronously lay out siblings from an intrinsic text measurement.
Its idle policy assumes a single initial Task, known image events and one
active collection. Arbitrary application timers need their own wakeups.
The mixed screen's unstyled explanatory label inherits the native default
white on HSC (254 per channel on the tested Ultra). The JS LabelView emits
its explicit default white (255). Keep this visible in field comparisons.

Any wider integration needs review. Keep the selector in the Roku build
tool, with HSC as the default and no second payload on that path. Preserve
the existing app entry, Task queue and view pools. Reject unsupported
features in the opt-in build. Before expanding support, verify the target
firmware, timers, lifecycle, accessibility, network images, playback,
memory limits and signed delivery on a permitted test target.
