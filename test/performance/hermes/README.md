# Native SceneGraph replay on HSC and direct Hermes

This is a sideloaded test for [the direct rendering spike](https://app.clickup.com/t/1247bx0kzkx).
Keep all output and the beta SDK outside the checkout. The normal Hosanna application,
compiler, dependencies and BrightScript release path stay unchanged.

## What runs

1. `fixture.mjs` copies the existing [performance host](../README.md) and builds it with HSC.
   It adds a cell title so recycling is visible, samples the native CollectionView tree
   on the first warm-up and records three seconds of idle activity after the measured runs.
   Both scenarios exercise real Hosanna code. The extra sampling and label make this a
   diagnostic build. Ignore the web-only write counters in its Roku log.
2. `workload.mjs` compares successive native snapshots. It preserves node identities,
   sibling order, reparenting, transforms, visibility, opacity, label and rectangle fields,
   and logical focus indices. It omits unbounded clip resets, image loading, surrounding
   UI and intermediate writes between samples. Every step has a sequence number.
3. `build.mjs` makes two independent players. One uses HSC-generated BrightScript with
   native node operations. The other uses the RSG 2.0 SDK, plain TypeScript on Hermes
   and typed tree setters in one explicit transaction per step. There is no TSX or
   application-level Solid renderer. SDK setup lives in [bootstrap.ts](hermes/bootstrap.ts).
   Both players use the same BrightScript key handling, timer, footer and observers.
   They replay changes and recorded logical focus. They do not run Hosanna navigation
   or layout. Multiple cells can retain the original fixture's blue highlight.
4. The owner observes a native Label's `text`, checks object identity across the OK key
   change and checks detachment after Play. The sticky label's translated position
   and the recycled label's changed text are read back on the same native objects.
   Clearing the vertical root and disposing the horizontal root each leave zero children.

## Prepare an isolated run

Run from the repository root in zsh with Node 24, npm, jq, Device Deck and the
developer password already provided in `ROKU_DEVPASSWORD`. Use a fresh working
directory for every run. The measured host used the registry toolchain after
`npm ci` (HST 5.1.1, HSC 1.58.0). Bootstrap the repository toolchain separately
for the framework tests. SDK packages used for inspection and building stay local
to the run directory.

```sh
set -eu
umask 077
LAB="$PWD/test/performance/hermes"
RUN=$(mktemp -d)
SDK="$RUN/sdk"
mkdir "$SDK"
echo '{"name":"hosanna-direct-hermes-research","private":true,"type":"module"}' > "$SDK/package.json"
npm install --prefix "$SDK" --save-exact --no-fund --no-audit \
  @roku-sdk/tooling@2.20.0 @roku-sdk/native@2.20.0 @roku-sdk/ts-core@2.20.0 \
  @roku-sdk/rsg-ts@2.20.0 @roku-sdk/solid@2.20.0 typescript@5.9.3
```

Use the non-CI Ultra on the `ms` Deck. The function below reserves that device,
releases it on exit and retains the private lease file if release fails. The driver
also checks the live capabilities for this session before every launch and uses
only the returned host. No configured address is used.

```sh
with_replay_lease() (
  set -eu
  lease="$RUN/lease.json"
  test ! -e "$lease"
  devdeck --deck ms reserve --device roku-aa529c42780d3914efac \
    --owner "hosanna-$USER" --reason "SceneGraph replay benchmark" --ttl 15 --json > "$lease"
  release_replay_lease() {
    devdeck --deck ms release --session "$(jq -er .session.id "$lease")" \
      --lease "$(jq -er .leaseToken "$lease")" --json >/dev/null && rm "$lease"
  }
  trap release_replay_lease EXIT
  "$@"
)
```

## Freeze or reuse the input

For the original comparison, copy `steps.json` from the ticket's data archive to
`$RUN/steps.json` and skip the next block. Its SHA-256 is
`daffd38bb562d3ad6ab98ec22d3364c6126858de27407bff62209b22e8b51327`.
Fresh capture can change the sampling times and step count. Always compare
builds made from the same file.

```sh
node "$LAB/fixture.mjs" "$RUN/vertical" cv-vertical-longpress-floating
node "$LAB/fixture.mjs" "$RUN/horizontal" cv-horizontal-disabled-recycling
capture_native_host() {
  node "$LAB/device.mjs" "$lease" "$RUN/vertical/platforms/roku/src" "$RUN/v1" fixture
  node "$LAB/device.mjs" "$lease" "$RUN/horizontal/platforms/roku/src" "$RUN/h2" fixture
}
with_replay_lease capture_native_host
node "$LAB/workload.mjs" "$RUN/v1/device.log" "$RUN/h2/device.log" "$RUN/steps.json"
```

## Run both builds

```sh
node "$LAB/build.mjs" "$RUN/steps.json" "$RUN/pair" "$SDK"
HSC="$RUN/pair/hsc/pkg"
HERMES="$RUN/pair/hermes/dist-build/pkg-dir"
run_replay_trials() {
  node "$LAB/device.mjs" "$lease" "$HSC" "$RUN/trial1-hsc" replay
  node "$LAB/device.mjs" "$lease" "$HERMES" "$RUN/trial1-hermes" replay
  node "$LAB/device.mjs" "$lease" "$HERMES" "$RUN/trial2-hermes" replay
  node "$LAB/device.mjs" "$lease" "$HSC" "$RUN/trial2-hsc" replay
  node "$LAB/device.mjs" "$lease" "$HSC" "$RUN/trial3-hsc" replay
  node "$LAB/device.mjs" "$lease" "$HERMES" "$RUN/trial3-hermes" replay
}
with_replay_lease run_replay_trials
node "$LAB/report.mjs" "$RUN/steps.json" "$RUN"/trial{1,2,3}-{hsc,hermes} > "$RUN/measured.json"
jq .summary "$RUN/measured.json"

capture_replay_video() {
  node "$LAB/device.mjs" "$lease" "$HSC" "$RUN/video1-hsc" media
  node "$LAB/device.mjs" "$lease" "$HERMES" "$RUN/video1-hermes" media
}
with_replay_lease capture_replay_video
node "$LAB/report.mjs" "$RUN/steps.json" "$RUN"/video1-{hsc,hermes} > "$RUN/video1.json"
```

The measured schedule waits 3 s after mount. OK changes a label, Play removes it,
held Down advances the vertical samples at 64 ms, then OK twice clears and switches
roots. Right advances at 16 ms for 180, 240 and 300 ms bursts and one hold to the
end. Release pauses are 260 ms. Play disposes and Info prints the buffered log.
Taps are followed by a 400 ms pause, 800 ms after the final Play. Each hold starts
with an immediate dispatch. Media runs pause on the sticky header for HDMI capture
and are excluded from timing statistics.

## Interpret the output

- `report.mjs` verifies physical target, native observations, keys, focus checkpoints,
  order, writes and callbacks. It reports microseconds with nearest-rank p50 and p95
  across nonempty steps and preserves every sample. Sixteen horizontal steps in the
  original workload have no content edits. The first two follow the initial Right press.
- Both paths time dispatch through the native `applied` observer on one BrightScript
  clock. The HSC inner timer includes mutation and the Hermes inner timer covers
  preparing the transaction through the last setter, before the acknowledgement and
  commit. The latter excludes asynchronous execution. Counts omit the common footer,
  dispatch, instrumentation and acknowledgement fields. App-reported transactions
  count explicit outbound Hermes transactions only.
- For native timestamps use the [Roku Perfetto guide](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-runtime-and-debugging-perfetto-profiling)
  and trace processor with `--full-sort`. Check for packet loss. Join `spike.dispatch`
  and `spike.apply` by `seq` and `spike.key` by key and press. A subsequent complete
  buffer swap is a presentation proxy. Several acknowledgements can precede a swap.
- `memory` contains the app monitor's KB headroom and limits, including caches and
  retained samples. It cannot identify the JS heap or detect a leak by itself.

## Support boundary

The installed SDK exposes [TM v1 declarations](https://unpkg.com/@roku-sdk/interfaces@2.20.0/src/contract/tm-v1.ts)
at `@roku-sdk/interfaces/tm/v1`, covered by its [freeze policy](https://unpkg.com/@roku-sdk/interfaces@2.20.0/FREEZE.md).
The firmware objects used here include `roku.TreeManipulationApi`, `roku.Transaction`,
`roku.InternStringApi`, `roku.StructuredDataApi` and the anchor APIs.
Roku describes the async boundary and lack of support for alternative frameworks in
[Summit Q32 and Q38–39](https://forum.developer.roku.com/t/dev-summit-2026-q-a-recap/11740).
[Live Q3–4 and Q28](https://forum.developer.roku.com/t/rsg-2-0-live-q-a-recap/11817)
cover limited TypeScript notifications and distribution. This test uses a native
BrightScript field observer. Public store publishing is unavailable in beta.
Private beta distribution requires coordination with Roku. Keep HSC for releases.
