# Refresh a reviewed SceneGraph reference

Follow the [replay setup](README.md#replay-in-microsoft-edge) first. Use the
same local checkout of [Lv Cabral's MIT-licensed probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
The refresh command reads the pinned Git blobs and runs the HD
`setfocus-return-probe` or [grid rectangles](#grid-rectangles) at HD or FHD.
All three run without keys through the completion marker.
It uses the same package, trace validation and reference files as replay.
It never edits the upstream checkout. Keep all captures outside Git.

## Capture

From the Hosanna UI root, use an existing, private directory for accepted
results or create one. Keep this path to use the same references next time.

```sh
suite=test/brs-preview/conformance
engine_modules="$out/engine/node_modules"
accepted=$(mktemp -d)
refresh_focus_reference() {
  node "$suite/refresh.mjs" --checkout "$reference" --references "$accepted" \
    --probe setfocus-return-probe "$@"
}
```

Device capture requires the Device Deck CLI connected to `ms`, an available
physical lab Roku and its developer password in `DEVICE_LAB_ROKU_PW` or
`ROKU_DEVICE_PASSWORD`. Sideloading replaces the developer channel. The
command skips CI devices, checks the lease target and serial in memory and
uses only that target. It sends Home, checks that Home is active and verifies
the release even after a failed or interrupted run. A mismatched identity
stops the run before sideload or input. Never supply a host or run the
upstream drivers.

```sh
refresh_focus_reference capture --source device
refresh_focus_reference review --source device
```

The result shows changes from the accepted source, falling back to the pinned
trace. Check the model family, OS, UI resolution and each changed event.
`resolution` is the app's design size. `displayResolution` is the Roku ECP
UI size or Edge viewport. Both captures must contain all 12 cases in order
and the final marker. A failed capture creates no candidate.

## Decide separately for each source

Copy the `review` digest after reading the diff. Choose **one** action.
Accept atomically replaces only the selected source. Reject removes only its
pending file. A changed candidate, baseline or compared Roku trace requires
a fresh review. A second capture cannot replace a pending one.

```sh
refresh_focus_reference accept --source device --confirm '<review digest>'
# Or leave the previous device result in place
refresh_focus_reference reject --source device --confirm '<review digest>'
```

Capture the simulator independently. It uses the local brs-engine 2.7.4 and
brs-scenegraph 0.7.4 packages in Microsoft Edge, without leasing a Roku.
Review the first disagreement with Roku even when the engine matches its own
baseline. Roku takes precedence for expected behavior.

```sh
refresh_focus_reference capture --source engine --modules "$engine_modules"
refresh_focus_reference review --source engine
refresh_focus_reference accept --source engine --confirm '<engine review digest>'
```

## Replay

After accepting at least one source, pass the same directory to replay. It
reads only `device.json` and `engine.json` under
`$accepted/setfocus-return-probe/`. Pending captures have no effect.
Check the `accepted` flag on each entry in the report's `provenance`.
The missing source still uses the pinned trace. A real difference from Roku
still returns a nonzero exit code.

```sh
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" \
  --out "$out" --references "$accepted" setfocus-return-probe
node --test "$suite/refresh.node-test.mjs"
```

The tests use a fake lease. Set both `BRS_ENGINE_CHECKOUT` and
`BRS_ENGINE_MODULES` to include a live Edge capture and replay.
After an interruption, check for an active capture and lease before
touching a leftover `refresh.lock` directory. The tool never takes over
someone else's session.

## Grid rectangles

Use the same setup, Device Deck requirements and private output directories
as above. Choose one ID per run. Repeat with the other ID to capture both.

| Run ID | Original manifest | Required scene | Edge viewport |
| --- | --- | --- | --- |
| `grid-rect-probe-hd` | `manifest-hd` | HD | 1280×720 |
| `grid-rect-probe-fhd` | `manifest` | FHD | 1920×1080 |

```sh
id=grid-rect-probe-hd
refresh_grid() {
  node "$suite/refresh.mjs" --checkout "$reference" --references "$accepted" \
    --probe "$id" "$@"
}
refresh_grid capture --source device
refresh_grid review --source device
# Check the profile, package digest and changed measurements before accepting.
refresh_grid accept --source device --confirm '<device review digest>'

refresh_grid capture --source engine --modules "$engine_modules"
refresh_grid review --source engine
# Use reject in place of accept to discard only this pending capture.
refresh_grid accept --source engine --confirm '<engine review digest>'
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" \
  --out "$out" --references "$accepted" "$id"
```

The runner packages only the selected manifest, main script, three component
files and local poster. A Roku with 1080p UI can report either design size.
Use an FHD-capable device for FHD. The boot record must confirm the scene.
Each source under `$accepted/$id/` requires the same package SHA-256, scripted
waits, 859 ordered measurements and final marker. A change to the accepted
device profile invalidates a pending engine review even if all coordinates
match. Review it again before accepting or rejecting.

Allow at least 71.6 seconds per capture. The app waits 2 seconds at launch
and 1.2 seconds after each of 58 state changes. Sideloading, scheduling,
layout and console delivery add unmeasured time. These are settled rectangle
queries. They cannot establish frame timing, interpolation or painted bounds.
Inspect [the checkpoints](arraygrid.md#refresh-targets), especially row 264
after jumps to [0,5] and [3,7]. Expect a nonzero replay exit on unsupported
calls or device differences, even when the engine repeats its own trace.
