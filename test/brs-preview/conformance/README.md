# BrightScript probe catalog

Run the [paired browser check](ownership.md) to compare the JavaScript
and BrightScript construction paths, list pixels and field notifications.
The same guide maps each registration and preview subclass to its owner.

For the separate original Roku sample set, see [Validate the 64 gallery
inputs](gallery.md). That inventory pins the input ZIPs and checks for every
sample before capturing or scoring a run.

Use the Node version in `.nvmrc` and Git 2.49 or later. From the Hosanna UI
root, prepare a disposable, metadata-only checkout of
[Lv Cabral's probes](https://github.com/lvcabral/brs-engine/tree/187104278b5f98eff0e6e0b363f65935812a1158/test/simulator/probes).
Skip the clone and checkout steps if you already have this revision.

```sh
out=$(mktemp -d)
reference="$out/brs-engine"
revision=187104278b5f98eff0e6e0b363f65935812a1158
git clone --filter=blob:none --no-checkout --revision="$revision" https://github.com/lvcabral/brs-engine.git "$reference"
git -C "$reference" sparse-checkout set --no-cone --stdin <<'PATTERNS'
/LICENSE
/test/simulator/probes/*/README.md
/test/simulator/probes/**/manifest*
/test/simulator/probes/**/*-trace*.txt
PATTERNS
git -C "$reference" checkout --detach "$revision"
node test/brs-preview/conformance/catalog.mjs "$reference" > "$out/catalog.json"
BRS_ENGINE_CHECKOUT="$reference" node --test test/brs-preview/conformance/catalog.node-test.mjs
```

The catalog reads local Git objects at the pinned commit. It ignores working
tree edits and never runs upstream code. The clone above omits the apps and
captures. Keep those, raw traces and generated files outside Hosanna UI.
The JSON includes the upstream MIT notice and paths relative to the external
checkout. Without `BRS_ENGINE_CHECKOUT`, the local tests skip the pinned data check.

## Read the results

`readCatalog(checkout)` returns the same data as the CLI. The 132 top-level
probe directories have **85 paired**, **4 device-only**, **8 engine-only**
and **35 without original text traces**. A pair means both sources have
a trace in the directory. They may cover different cases or inputs.

- Each `probe.apps` entry points to a manifest and lists its declared
  `resolutions` and alternate manifests in `alternatives`. There are 156 app
  roots including nested cases, plus five alternate manifests.
- Filter `probe.traces` by `source`, `derived === false`, `resolution` and
  the exact `variant` (filename suffix or `default`). For example,
  `grid-rect-probe` has one original device and one engine trace each for
  `hd` and `fhd`. Check the same scenario and OS before comparing a pair.
  Prefer device observations. Keep missing or ambiguous references explicit.
- The 108 device and 114 engine traces exclude 12 decoded pixel traces.
  `images` separates device captures from engine snapshots and reserves
  `derived` for generated comparisons. Images and `otherResults` such as
  node dumps never count as traces.
- `model` and `os` on engine records describe the simulated profile. A
  device README can supply missing details or a compatible OS patch.
  `readmeLine` identifies that note. Conflicting notes have a
  `conflictingReadmeLine` and cannot override the recording.
- `resolutionSource` identifies the trace, filename or README describing
  the scene. A reported `profileResolution` may differ. The manifest alone
  cannot establish a recorded resolution. Unknown fields are omitted.
- `readme`, `scripts` and top-level `helpers` locate recording instructions,
  case lists, drivers and decoders. Review the inputs before replay.
  Inventory does not authorize running a probe or accessing a device.

## Replay in Microsoft Edge

Start from the pinned checkout and `out` directory above. Install Microsoft
Edge locally. Prepare the two test-only packages outside Hosanna UI and build
the same preview server used by `hst preview`. The sparse additions fetch
the reviewed apps, their package images and the measured Roku screenshots.
Skip setup on subsequent runs.

```sh
npm ci
npm ci --prefix packages/tools
npm --prefix packages/tools run build
npm install --prefix "$out/engine" --ignore-scripts --no-save --package-lock=false \
  brs-engine@2.7.4 brs-scenegraph@0.7.4
git -C "$reference" sparse-checkout add --stdin <<'PATTERNS'
/test/simulator/probes/timer-control-probe/source/
/test/simulator/probes/timer-control-probe/components/
/test/simulator/probes/setfocus-return-probe/source/
/test/simulator/probes/setfocus-return-probe/components/
/test/simulator/probes/focus-flag-probe/source/
/test/simulator/probes/focus-flag-probe/components/
/test/simulator/probes/nested-forward-focus-probe/source/
/test/simulator/probes/nested-forward-focus-probe/components/
/test/simulator/probes/detached-focus-adoption-probe/source/
/test/simulator/probes/detached-focus-adoption-probe/components/
/test/simulator/probes/panelset-slide-probe/source/
/test/simulator/probes/panelset-slide-probe/components/
/test/simulator/probes/panelset-bounce-focus-probe/source/
/test/simulator/probes/panelset-bounce-focus-probe/components/
/test/simulator/probes/observer-dispatch-mutation-probe/source/
/test/simulator/probes/observer-dispatch-mutation-probe/components/
/test/simulator/probes/group-subtype-hierarchy-probe/source/
/test/simulator/probes/group-subtype-hierarchy-probe/components/
/test/simulator/probes/move-child-probe/source/
/test/simulator/probes/move-child-probe/components/
/test/simulator/probes/alias-component-scope-probe/source/
/test/simulator/probes/alias-component-scope-probe/components/
/test/simulator/probes/component-m-probe/source/
/test/simulator/probes/component-m-probe/components/
/test/simulator/probes/callfunc-result-type-probe/source/
/test/simulator/probes/callfunc-result-type-probe/components/
/test/simulator/probes/task-fanout-batch-probe/*/source/
/test/simulator/probes/task-fanout-batch-probe/*/components/
/test/simulator/probes/task-mref-probe/source/
/test/simulator/probes/task-mref-probe/components/
/test/simulator/probes/rendezvous-probe/source/
/test/simulator/probes/rendezvous-probe/components/
/test/simulator/probes/port-observer-leak-probe/source/
/test/simulator/probes/port-observer-leak-probe/components/
/test/simulator/probes/clone-basetype-probe/source/
/test/simulator/probes/clone-basetype-probe/components/
/test/simulator/probes/node-container-copy-probe/source/
/test/simulator/probes/node-container-copy-probe/components/
/test/simulator/probes/clone-and-setref-probe/source/
/test/simulator/probes/clone-and-setref-probe/components/
/test/simulator/probes/float-field-read-paths-probe/source/
/test/simulator/probes/float-field-read-paths-probe/components/
/test/simulator/probes/field-coercion-probe/source/
/test/simulator/probes/field-coercion-probe/components/
/test/simulator/probes/field-coercion-probe/images/poster.png
/test/simulator/probes/field-coercion-probe/images/failed.png
/test/simulator/probes/text-fitting-probe/source/
/test/simulator/probes/text-fitting-probe/components/
/test/simulator/probes/text-fitting-probe/device-page*.jpg
/test/simulator/probes/monospace-grapheme-probe/source/
/test/simulator/probes/monospace-grapheme-probe/components/
/test/simulator/probes/monospace-grapheme-probe/device-*.jpg
/test/simulator/probes/system-font-file-probe/source/
/test/simulator/probes/system-font-file-probe/components/
/test/simulator/probes/system-font-file-probe/device-*.jpg
/test/simulator/probes/label-newline-probe/source/
/test/simulator/probes/label-newline-probe/components/
/test/simulator/probes/label-newline-probe/device-*.jpg
/test/simulator/probes/grid-rect-probe/source/
/test/simulator/probes/grid-rect-probe/components/
/test/simulator/probes/grid-rect-probe/images/poster_grey.png
/test/simulator/probes/list-focus-motion-probe/source/
/test/simulator/probes/list-focus-motion-probe/components/
/test/simulator/probes/rowlist-focus-motion-probe/source/
/test/simulator/probes/rowlist-focus-motion-probe/components/
/test/simulator/probes/focus-motion-edge-probe/source/
/test/simulator/probes/focus-motion-edge-probe/components/
/test/simulator/probes/focus-motion-edge-probe/images/circle-400x200.png
/test/simulator/probes/grid-focus-motion-probe/source/
/test/simulator/probes/grid-focus-motion-probe/components/
/test/simulator/probes/grid-ok-midmotion-probe/source/
/test/simulator/probes/grid-ok-midmotion-probe/components/
/test/simulator/probes/rowlist-short-row-probe/source/
/test/simulator/probes/rowlist-short-row-probe/components/
/test/simulator/probes/rowlist-short-row-probe/device-wrap-short-row-right.jpg
/test/simulator/probes/rowlist-short-row-probe/device-fixed-back-to-short-row.jpg
/test/simulator/probes/rowlist-empty-row-probe/source/
/test/simulator/probes/rowlist-empty-row-probe/components/
/test/simulator/probes/rowlist-row-removal-probe/source/
/test/simulator/probes/rowlist-row-removal-probe/components/
/test/simulator/probes/focus-populate-buttons-probe/source/
/test/simulator/probes/focus-populate-buttons-probe/components/
PATTERNS
```

Run offline from the Hosanna UI root. Each case uses one unchanged ZIP
built from Git blobs, separate loopback servers and fresh Edge profiles.
No device is contacted. The reference packages stay outside the preview.

```sh
suite=test/brs-preview/conformance
engine_modules="$out/engine/node_modules"
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" node --test "$suite"/*.node-test.mjs
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" text-fitting-probe
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" \
  setfocus-return-probe focus-flag-probe observer-dispatch-mutation-probe timer-control-probe
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" \
  group-subtype-hierarchy-probe move-child-probe field-coercion-probe float-field-read-paths-probe
```

| Selected case | Checkpoints |
| --- | --- |
| `text-fitting-probe` | FHD. Press Play twice. Check six blue marker bounds on page 1 and five events over all three pages. |
| `monospace-grapheme-probe` | FHD cell widths and ellipsis state during initialization and after rendering. |
| `system-font-file-probe` | FHD XML fonts, dynamic changes and the spelling grid for three node types. |
| `label-newline-probe` | FHD. Press Play 15 times and compare all 381 records including alignment and clipping. |
| `timer-control-probe` | HD replay, no keys. Compare 62 events through the boot end marker and report the 100 ms buckets separately. The original device trace omits the model row and gives no display resolution. |
| `setfocus-return-probe` | HD focus return, final node and focus chain, through the done event. |
| `focus-flag-probe` | HD nested `focusedChild` callbacks, field values and focus flags through the done event. Allow the eight-second startup delay. |
| `observer-dispatch-mutation-probe` | Seven field observer cases. Both previews use HD. The recorded display resolution is unknown. |
| `grid-rect-probe-hd`, `grid-rect-probe-fhd` | The [same grid probe](arraygrid.md) using each original manifest. All 861 records through completion. Allow at least 72 seconds per variant. |
| [ArrayGrid navigation](arraygrid.md#replay-arraygrid-navigation) | Compare 72 grid, 56 list and 57 RowList steps, focus recovery, OK, three short row styles, empty rows and content removal. Device-only traces still run in both previews. |
| `group-subtype-hierarchy-probe` | FHD creation and ancestry through the final custom component. Some built-ins only implement their base node and report a warning. |
| `move-child-probe` | FHD single and batch reparenting, observer order, duplicate children, focus and PanelSet cases. |
| `float-field-read-paths-probe` | HD replay of whole-number coordinates and typed array members through direct reads, field APIs, observer events and Task copies. |
| `field-coercion-probe` | HD field conversion, return values and notification counts across four write paths, plus local Poster status transitions. |

`focus.node-test.mjs` runs the reviewed HD inputs in `focus-cases.mjs`.
It checks both nested focus modes, 26 Play keys through detached adoption,
five panel handoffs and the 22 slide checkpoints. The slide test compares
ordered events and settled geometry separately from the 16 completed
intervals. It allows 80 ms of timing variation, or 130 ms for the reversal
because the device driver took about 220 ms between presses. The last
zero-second slide intentionally remains open on Roku OS 16.0. No device
or engine reference refresh is enabled for these interactions.

### Replay the original 72 constructors

Run from the same shell after building Tools and installing the two
external engine packages. Only the PanelSet test needs the pinned checkout.

```sh
BRS_ENGINE_MODULES="$engine_modules" \
  node --test --test-reporter=tap "$suite/constructors.node-test.mjs"
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" \
  node --test --test-name-pattern='PanelSet timing' "$suite/focus.node-test.mjs"
```

The [first-party inputs](constructors.mjs) reconstruct four HD ZIPs in
memory and verify each SHA-256 before replay. The same bytes went to
both Edge previews. The device cases use an Ultra 4850X on OS 16.0.4
with a 1920 × 1080 UI and a 1280 × 720 scene. There are no keys.

- `schema` covers 49 tracked types. `detached` covers another 21 without
  attaching them to the scene, starting playback or entering text.
- `root` creates the XML scene extending `OverhangPanelSetScene` through
  `roSGScreen`. Read the parent of the custom component and its parent.
- `extra` runs only in the two isolated previews. It contributes just
  `ChannelStore`. Never use this package on a device.

The output rows start with `# |` and list name, original inventory status,
input, Roku parent, Hosanna and brs-engine. Keep the 44 Missing and 28
Partial names from [6b1a299](https://github.com/TantaWowa/hosanna-ui/blob/6b1a299cdd703ed02183f01018bf23f73267a3f1/website/docs/platforms/scenegraph-coverage.md)
when reporting progress. The regression assertions protect the matches
and inherited behavior already observed. A passing test can still report
differences. The probes also read fields to preserve the original inputs.
Only construction, subtype and direct parent contribute to these results.

The PanelSet test reports ordered matches against Roku, total records,
completed intervals and the first x coordinate of panel C. A missing
checkpoint fails the test. Use the [scenario results](../../../website/docs/platforms/scenegraph-scenarios.md)
for the separate event, still and motion measurements.

### Component libraries and script scopes

Build Tools and use the checkout and external modules from the Edge setup.

```sh
node test/brs-preview/run.mjs
BRS_ENGINE_CHECKOUT="$reference" node --test "$suite/components.node-test.mjs"
node "$suite/replay.mjs" --checkout "$reference" --modules "$engine_modules" --out "$out" \
  alias-component-scope-probe component-m-probe callfunc-result-type-probe
```

The first command builds small local ZIPs in memory. Check that different
providers can share component and script names, that two loaders can use
the same provider and that removing the last loader drops the registration.
The test closes a screen with a pending load and repeats three times.
It also covers aliases, default values, nested XML, overrides, shared
`m.global` and missing or conflicting imports.

The second command checks both complete scope traces and all 152
`callFunc` rows on render and Task. The last command compares
**all** rows in both simulators and exits nonzero on remaining differences.

| Probe | Device reference | Input and comparison |
| --- | --- | --- |
| `alias-component-scope-probe` | HD, OS 16.0.4 | All 24 rows including internal and supplied children and deep clones. |
| `component-m-probe` | FHD, OS 16.1.4 | Press Right at each of four prompts. Compare the 18 recorded rows. Both stored traces omit the start, key requests and done markers. |
| `callfunc-result-type-probe` | FHD, OS 16.1.4 | Compare 152 rows including values passed to other functions, containers, print and JSON. |

For the unchanged Roku package and response ZIP layout, see
[Load a component library](../../../website/docs/platforms/scenegraph-coverage.md#load-a-component-library).
Keep the sample and response archive outside the checkout.

### Task delivery and cancellation

After the checkout and build above, use the same command from the repository
root to exercise the original Task apps in both previews.

```sh
BRS_ENGINE_CHECKOUT="$reference" BRS_ENGINE_MODULES="$engine_modules" \
  node --test "$suite/tasks.node-test.mjs"
node test/brs-preview/run.mjs
```

The first command reads only the pinned Git blobs. Omit
`BRS_ENGINE_MODULES` for a Hosanna-only run. It checks the following cases
outside the paired trace and refresh commands.

- Eleven HD programs under `task-fanout-batch-probe` check the Streaming Stick
  OS 15.3.4 observations in its README. Check 20 distinct launch requests,
  delivery order through 3,000 writes, restart values and render callbacks.
  The render-port case ends at the first observed port read. The 15.8 MB
  payload in `batch-drop` is excluded. String truncation remains unverified.
- `port-observer-leak-probe` checks the 4850CA OS 15.3.4 result of 200,000
  deliveries in Hosanna. The reference engine's README reports about 1.7 GB
  of peak memory during this launch, so the test skips that engine.
- `task-mref-probe` checks five FHD node identities and the visible effect
  of writes through aliases. The Ultra 4850X OS 16.0.4 screen confirmed the
  copied stamp and five identities. Its label clips the later write results,
  which the browser tests read from the app log.
- `rendezvous-probe` uses Up, Down, Left and Right for global reads,
  global writes, `callFunc` and local node operations. Check return values
  and phase order. The app's expected counts are labels. The test does
  not measure OS rendezvous events, thread timing or the busy-spin phase.

The second command includes the self-contained `tasks.mjs` cases. These
cover control and state callbacks, stop during a sleep or callback, three
open/close cycles, simultaneous Tasks, and port replacement. The offline
equivalent of `set-port-invalid-probe` uses a packaged text response and
a repeating timer. The original requests device information over ECP and
is deliberately excluded. Texture manager and store ports are untested.

### Check scoped ports and member lookup

Run `node test/brs-preview/run.mjs` after building Tools. The self-contained
`member-queries` and `scoped-port-snapshots` cases in `nodes.mjs` cover the
method and event checks. `tasks.mjs` exercises a port moved from init,
a stopped run and fresh registration on restart. Check deliveries directly.
The Ultra returns true even when a scoped removal matches no subscription.

For a hardware comparison, use the same offline HD package on all targets.
The 4850X on OS 16.0.4 used a 1080p display. The seven queries in
`ScopedMember` return `ifSGNodeField` for both spellings of
`observeFieldScopedEx` and for `observeFieldScoped`, `ifSGNodeFocus` for
`setFocus`, and `Invalid` for `getTitle`, `text` and `notThere`. Check for
one `Ready` event with ID `status` and height 210, then an empty queue
after removing the observer and setting `Done`. For two owners, change
the requested name array after registration and the source fields before
draining. Each event keeps the original list and its own metadata snapshot.

For `MemberKinds`, count each query on Node and Label separately. Of the
95 per type, Hosanna recognized 67, agreed on 15 absent names and left
13 device methods unavailable. These are `getFieldType`, `removeField`,
`threadInfo`, `queueFields`, `getHttpAgent`, `setHttpAgent`,
`clear`, `delete`, `getSubtype`, `addHeader`, `setHeaders`,
`setCertificatesFile` and `initClientCertificates`. Add discovery only
alongside callable bindings. Roku reports `update` on `ifSGNodeChildren`
and `signalBeacon` and `threadInfo` on `ifSGNodeDict`. The reference
engine reports `ifSGNodeField` for those three on each node.

### Replay launch beacons

Run `node test/brs-preview/run.mjs` after building Tools. The two sequences
in `nodes.mjs` start with a Scene and alternate with a Group. Check each
integer in order on a fresh launch per sequence. On a 4850X with OS
16.0.4 and a 1920 × 1080 UI, Hosanna matched 18/18 and 15/15. The pinned
engine matched 7/18 and 5/15. Compare both the code and the reported type.
A second dialog start returned 3 even though another completion returned 0.

For the original Solid catalog control, run `hst preview --debug` on
`brightscript-only.zip` and bind a breakpoint on `msg = wait(0, port)` in
`source/Main.brs`. Confirm `scene.subtype()` is `MainScene`. The mounted
log precedes the beacon and cannot establish that the call returned.

### Check interface handles and generated configuration reads

Run `node test/brs-preview/run.mjs` with the built Tools package.
`interfaces.mjs` exercises a direct script and a packaged SceneGraph
component. Keep the two lookups separate. For example, `ifSGNodeField` is
an interface name and `getField` is a method name. A handle can rediscover
a method of the same interface. It cannot read a node's fields or mutate
the node through a call.

For the [hardware comparison](../../../website/docs/platforms/scenegraph-coverage.md#check-an-interface-before-using-a-value),
use the original offline HD ZIPs with
`lane=East%20Bay&day=07&intent=inspect` and no remote keys. Verify the
SHA-256 prefix for each input. Capture the settled text on the 1080p
display and record the full ordered output, excluding the launch markers
`begin`, `before show`, `finish` and `after show`. Normalize whitespace
only. Compare each simulator with the Ultra separately. A matching label
cannot prove that a caught error has the right number.

### Check string URI methods

Build Tools and run `node test/brs-preview/run.mjs`. The `values.mjs`
cases cover strings in a standalone script, an `roScreen` and a packaged
SceneGraph component with debugging on and off. `interfaces.mjs` checks
the errors for extra arguments, calling a detached interface and using
a different receiver.

For the [device comparison](../../../website/docs/platforms/scenegraph-coverage.md#encode-and-decode-uri-components),
verify the two ZIP hashes and launch each with no arguments or keys.
Compare the original `[probe] URI` lines in order, including spaces
inside the result and missing lines after an error. Exclude the launch
marker. Both packages set their completion label even if the channel
catches error 244 on every call, so check the log as well as the pixels.

For `UriJourney` (`ae468d034e64`), capture launch, OK, Right, Left,
Down and Up. After Left decodes `ab%2`, verify that Down displays
`++` and Up displays `%E2%9C%93`. Keep the final 21 length and
round-trip records separate from the 46 original calls. In a generated
Media starter debug run (`3336a1fe888e`), break at `source_5.brs` line
9198. Check both encoder hits, the pair count at 9202 and the joined
query at 9211. Block outbound requests and log only counts, positions
and boolean results.

### Check associative array key spelling

Run `node test/brs-preview/run.mjs` after building Tools. The
`checkRecordKeys` cases in `values.mjs` exercise a standalone file and
a packaged XML component in debug mode. Compare `Keys()` in order.
Compare the names found by `for each` independently of visit order.
Keep the exact traversal as a separate observation, including after an
`Append` into a case-insensitive destination.

For the [device comparison](../../../website/docs/platforms/scenegraph-coverage.md#associative-array-keys),
use the same offline HD packages, launch parameters
`lane=East%20Bay&day=07&intent=inspect` and no remote keys. Verify SHA-256
prefixes before replay. The 4850X ran OS 16.0.4 at 1080p. Compare after
collapsing whitespace and excluding `begin` and `done` markers.

- `RecordKeys` (`bcc008f8afa1`) has six `Keys()` records, five read or
  write results and six loop records. The Ultra visits `mixedkey`,
  `clippingRect`, `Label` in the literal and `mixedKey`, `clippingRect`,
  `Label` in the parsed object. Check the last spelling and value of
  duplicate keys. The visible count alone cannot distinguish them.
- `CaseAccess` (`0d80539caa86`) has seven results. Store 42 under
  `timerService`, then 33 under `timerservice`. A dotted assignment of
  24 changes the lowercase entry. The stored method reads 42 from its
  receiver through the exact bracket key.
- `KeyEdits` (`fb9a165f1160`) checks case variants, overwrites, deleted
  and invalid entries, types, prototype-like names and JSON. In an
  ordinary record, deleting the same key twice returns true then false.
- `KeyModes` (`14c51cc0d6e4`) switches a populated record to exact
  keys and tests compound assignments. An expression that produces the
  receiver or index runs once before the right side and once after it.
  The three evaluations of duplicate literal values run in source order.
- `KeyCopy` (`c5434b2cce97`) checks ordinary and parsed records copied
  to an `assocarray` field. It also compares a real device event and the
  memory limits. The Ultra visits `Mute` before `Mode` and the managed
  heap limit before the background and foreground limits. `Keys()`
  returns `Mode` first and the managed heap limit last.
- `KeyAppend` (`7f4433f2b656`) compares a manual loop with `Append`
  after inserting case variants, replacing a value and adding unrelated
  fields. Preserve the winning spelling and value on both copies. The
  Ultra's winner can change when the record grows.

### Replay inputs

Use `launch` for URI parameters and `steps` for input after a log marker.
For example, `inputs: [{ key: 'right', holdMs: 50 }, { key: 'left', atMs: 150 }]`
reverses a move after 150 ms. Offsets start at the same captured marker.
The default hold is 100 ms. Keys cannot overlap. `inputs.node-test.mjs`
exercises this path with the same package and launch arguments on both previews.

`nodes.node-test.mjs` also runs `clone-basetype-probe` in FHD. It checks
subtype, fields, callback scope and shallow and deep children against the
D0–D6 verdict in that probe’s pinned README. No raw trace exists for this
verdict, so it stays separate from the replay CLI. The field regression
test checks all 2,400 rows, including return values, observer counts,
large number formatting, LongInteger handling and reported bitmap sizes.
It also checks the two fallback rectangles in the final frame.

For the two FHD identity probes, compare the ordered observation IDs and
values, including the refusal paths. Both original apps catch exceptions,
so check for aborted blocks as well as the completion marker.

```sh
BRS_ENGINE_CHECKOUT="$reference" node --test \
  --test-name-pattern='node-container-copy|clone-and-setref' "$suite/nodes.node-test.mjs"
```

The 3810X OS 15.3 READMEs supply S1–S12 and the two C1–C7 runs. The
4850X OS 16.0.4 replay on January 2, 2027 confirmed the values and supplied
the exact order of C4–C7 refusals in Main. Keep the 108 S observations
separate from the 39 C observations per thread.

The float field trace has no start or end markers. Compare 33 render
records (including function observers), four port records and 14 Task
records in order within each group. Scheduling can interleave the groups.
Do not sort or deduplicate the output. An extra callback, a repeated
value and a missing row each affect the result.

Each run writes a fresh `sg-replay-*/report.json`, filtered traces and
frames outside Git. Read `device` first. Where a saved engine trace exists,
`baseline` checks it separately, even when it disagrees with Roku. The first
difference uses one-based row or marker numbers. Most cases compare exact
events in order, ignoring numeric padding in text-fitting and monospace traces and the observer and subtype
boot profiles. [ArrayGrid navigation](arraygrid.md#replay-arraygrid-navigation)
compares selected fields and focus destinations at matched inputs. The text
marker check measures connected blue bounds at 1920×1080 with zero pixel
tolerance. Different glyph breaks can coexist with matching bars.

Only a pass on every selected comparison exits zero. The reference engine still differs
from Roku in the focus cases, and an unsupported API can stop a probe before its final
event. The report distinguishes mismatches, missing evidence, unsupported
calls, errors and timeouts. It lists unselected probes and rejects attempts
to run unreviewed cases. The tests also exercise a forced one-pixel shift,
missing evidence, two concurrent replays and a separate Play key on the
reference engine that captures pages 1 and 2.

For [reviewed local refreshes](refresh.md), add `--references "$accepted"` when
selecting `setfocus-return-probe` or either grid variant. The runner validates
the revision, source, profile, resolution, key sequence and full case order
of `$accepted/<run-id>/{device,engine}.json`. At least one source must be
present per selected refreshable case. An absent counterpart still uses its
pinned trace. Invalid files fail the run. The report marks each accepted source.

To extend coverage, review the script and its dependencies first. Register
the explicit resolution, trace variants, component files and stop marker in
`probes.mjs`. For a bounded key sequence, add ordered `steps` such as
`[{ stop: /^PROBE\|page\| ?1$/, key: 'play' }]` before the final stop.
Both simulators capture a frame at each marker and then send that step's
key. Match the ordered events and relevant geometry to the same input on
Roku. Keep sources, recordings and generated output outside Git.
