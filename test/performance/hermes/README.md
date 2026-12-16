# Native SceneGraph replay on HSC, direct Hermes and batched Hermes

For interactive scrolling, focus, Task delivery and a live resolver, use the
[opt-in Hosanna screen](live/README.md). The tests below remain replay controls.

This sideloaded test covers [direct rendering](https://app.clickup.com/t/1247bx0kzkx)
and [batched commits](https://app.clickup.com/t/1247bx0kzky).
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
3. `build.mjs` makes three players. HSC-generated BrightScript assigns native fields.
   Direct Hermes uses the RSG 2.0 SDK's typed tree setters. Batched Hermes
   [groups adjacent fields on one node](batched/pack.ts) and sends a compact JSON
   command list through a string output on the anchor. The [BrightScript observer](batched/Driver.brs)
   decodes it and applies `setFields` for groups, individual assignments for single
   fields and ordered edits for tree structure. Both Hermes players use plain TypeScript,
   the same [bootstrap](hermes/bootstrap.ts) and one transaction per command.
4. All players share key handling, a native timer, footer and observers. They replay
   changes and recorded logical focus without running Hosanna navigation or layout.
   Multiple cells can retain the original fixture's blue highlight.
5. The owner observes a native Label's `text`, checks object identity across the OK key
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
      --lease="$(jq -er .leaseToken "$lease")" --json >/dev/null && rm "$lease"
  }
  trap release_replay_lease EXIT
  trap 'exit 1' INT TERM HUP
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

## Run all three builds

Use the same frozen input for every launch. Each build occupies each position twice.
The report lists launches in trial number and build order specified on its command line.

```sh
node --test test/performance/runner/*.node-test.mjs "$LAB"/batched/*.node-test.mjs
node "$LAB/build.mjs" "$RUN/steps.json" "$RUN/build" "$SDK"
run_players() {
  local build="$1" mode="$2" item player pkg
  shift 2
  for item in "$@"; do
    player="${item##*-}"
    pkg="$build/$player/dist-build/pkg-dir"
    if [[ "$player" == hsc ]]; then pkg="$build/hsc/pkg"; fi
    node "$LAB/device.mjs" "$lease" "$pkg" "$RUN/$item" "$mode"
  done
}
with_replay_lease run_players "$RUN/build" replay \
  trial1-{hsc,hermes,batched} trial2-{hermes,batched,hsc} trial3-{batched,hsc,hermes} \
  trial4-{hsc,batched,hermes} trial5-{batched,hermes,hsc} trial6-{hermes,hsc,batched}
node "$LAB/report.mjs" "$RUN/steps.json" "$RUN"/trial{1..6}-{hsc,hermes,batched} > "$RUN/measured.json"
jq .summary "$RUN/measured.json"

with_replay_lease run_players "$RUN/build" media video1-{hsc,hermes,batched}
node "$LAB/report.mjs" "$RUN/steps.json" "$RUN"/video1-{hsc,hermes,batched} > "$RUN/video1.json"
```

For a separate native correctness run, set `ARCHIVE` to the unpacked batched
comparison archive. Its `readback.py` copies each package and adds diagnostic reads
to the native observer. It follows child indices after each command and compares
all 3,242 field values, the scene focus and 203 footer captions against the original
plan. It allows 0.005 units for printed fractional coordinates. Keep the instrumented
packages and HDMI captures out of timing runs.

```sh
python3 "$ARCHIVE/analysis/readback.py" prepare "$RUN/steps.json" "$RUN/build" "$RUN/readback"
with_replay_lease run_players "$RUN/readback" replay probe3-{batched,hermes,hsc}
python3 "$ARCHIVE/analysis/readback.py" verify "$RUN/steps.json" "$RUN"/probe3-{batched,hermes,hsc}
node "$LAB/report.mjs" "$RUN/steps.json" "$RUN"/probe3-{batched,hermes,hsc} > "$RUN/diagnostic.json"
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
- `latency` runs from dispatch to the native `applied` observer on one BrightScript
  clock. It includes packing, transfer, decoding and native application for the
  batched player. `work` covers HSC mutation, direct Hermes transaction preparation
  through the last setter, or Hermes grouping and JSON encoding. Both JS timers
  stop before the output envelope and transaction commit. On the batched path,
  `decodeapply` times the BrightScript callback through native application.
  Subtracting the two producer timers would not isolate queue or network time.
- `writes` counts content fields. `singles` counts assignments or direct typed setters.
  `groups` counts native `setFields` calls. The 203 batched string messages include
  empty lists. `payloadchars` includes the sequence and producer timer in the JSON
  envelope. This workload is ASCII. Counts omit common footer, dispatch, instrumentation
  and acknowledgement fields. `transactions` counts explicit outbound Hermes
  transactions. `pending` counts commands still awaiting acknowledgements at dispatch,
  including the new command. Internal firmware queues are not observable here.
- For native timestamps use the [Roku Perfetto guide](https://developer.roku.com/dev/docs/rsg-sdk-standing-docs-runtime-and-debugging-perfetto-profiling)
  and trace processor with `--full-sort`. Check for packet loss. Join `spike.dispatch`
  and `spike.apply` by `seq` and `spike.key` by key and press. A subsequent complete
  buffer swap is a presentation proxy. Several acknowledgements can precede a swap.
- `memory` contains the app monitor's KB headroom and limits, including caches and
  retained samples. It cannot identify the JS heap or detect a leak by itself.

## Why use a BrightScript anchor?

SDK 2.20.0's [transaction manager](https://unpkg.com/@roku-sdk/common@2.20.0/src/transaction.ts)
opens one transaction for a synchronous burst and schedules a microtask commit.
The [Solid setter](https://unpkg.com/@roku-sdk/solid@2.20.0/src/solid.ts) sends typed
property operations. Direct Hermes already uses one transaction per step.
The frozen input has zero repeated fields on the same node within a step.
The builder rejects duplicates to avoid dropping a value. Groups never cross
a node, structural edit, key or step boundary. The observed OK change keeps
its text and color as two ordered assignments.

The [typed TM interface](https://unpkg.com/@roku-sdk/interfaces@2.20.0/src/tm-interface.ts)
declares `updateNodeProps`, but the 4850X running OS 16.0.4 build 853 raised
a TypeError on the first call. The `SPIKE_TM_MULTI` marker reports the runtime
type without attempting it again. The measured alternative uses
`roku.AnchorManipulationEventApi.onAnchorNodeStringPropChange` and native
`roSGNode.setFields`. The comparison therefore includes a change of transport.

## Support boundary

The installed SDK exposes [TM v1 declarations](https://unpkg.com/@roku-sdk/interfaces@2.20.0/src/contract/tm-v1.ts)
at `@roku-sdk/interfaces/tm/v1`, covered by its [freeze policy](https://unpkg.com/@roku-sdk/interfaces@2.20.0/FREEZE.md).
The firmware objects used here include `roku.TreeManipulationApi`, `roku.Transaction`,
`roku.InternStringApi`, `roku.StructuredDataApi` and the anchor APIs.
Roku describes the async boundary and lack of support for alternative frameworks in
[Summit Q32 and Q38–39](https://forum.developer.roku.com/t/dev-summit-2026-q-a-recap/11740).
[Live Q1–4 and Q28](https://forum.developer.roku.com/t/rsg-2-0-live-q-a-recap/11817)
cover incoming anchor order, TypeScript notifications and distribution. This test uses a native
BrightScript field observer. Public store publishing is unavailable in beta.
Private beta distribution requires coordination with Roku. Keep HSC for releases.
