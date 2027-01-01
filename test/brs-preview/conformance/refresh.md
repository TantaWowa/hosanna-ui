# Refresh a reviewed SceneGraph reference

Follow the [replay setup](README.md#replay-in-microsoft-edge) first. Use the
same local checkout of [Lv Cabral's MIT-licensed probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
The refresh command reads the pinned Git blobs and runs only
`setfocus-return-probe` at HD, with no keys, through the completion marker.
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
