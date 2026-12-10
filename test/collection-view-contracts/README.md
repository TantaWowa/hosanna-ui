# Human-maintained CollectionView behavioral contracts

For a concise reviewer-facing explanation of where the contracts live, how
they are authored and updated, and how they run locally and in CI, see
[WORKFLOW.md](./WORKFLOW.md).

## Purpose

This directory contains a regression suite for externally observable
`CollectionView` behavior. It is intentionally separate from ordinary unit
tests. Ordinary tests may evolve with implementation details; these contracts
are approved and maintained by humans and act as a stable behavioral boundary.

If a contract fails after a framework change, treat the failure as a possible
regression. Do not regenerate or update the expected values merely to make the
test pass.

The first contract is based on the behavior demonstrated by
`CollectionViewStickyRowsVerticalFloatingRig`, but its fixture and approved
values are owned by `hosanna-ui`. Framework tests do not import sample rig data
or sample application configuration.

Five additional rig directories contain executable contracts based on
human-selected candidate evidence: VerticalFocusStrategies,
HorizontalFocusStrategies, SeasonList, VariableCellWidth, and
CollectionViewStickyRowsHybridLongPress. Each owns an independent fixture,
real-production hermetic replay tests, approved runtime snapshots, rig-local
documentation, and a lossless schema-v4 browser artifact. See
[CANDIDATE_REVIEW.md](./CANDIDATE_REVIEW.md).

`vertical-sticky-focus-rect-rig/` adds the focused Fixed/Floating/Hybrid regression: a
dependent row returns to an already-pinned sticky header and the shared focus
poster must use the header's pinned screen position rather than list-space Y.

The primary suite is hermetic: it invokes the real production
`CollectionViewView` layout implementation with framework-owned deterministic
rows. Once approved values have been collected, routine regression testing
does not launch or read `hosanna-ui-samples`.

The executable second stage replays covered single/long-press, complete
vertical and horizontal traversal, tab-dependent relayout, nested sticky
headers, variable-width geometry, and programmatic navigation. Production
animation ticks are compared with checked-in runtime signatures. In
particular, moving upward from a dependent content row into its already-sticky
header must restore the dependent row's first-item corrected virtual position;
removing that calculation fails both SeasonList and HybridLongPress runtime
contracts.

Variable-width hermetic fixtures must provide both widths and positions, set
`isVariableWidth`, and install geometry through the production
`setCellWidthsAndPositions()` API. The harness rejects incomplete or ignored
geometry instead of silently capturing zero or uniform-width fallback values.
Runtime signatures record the applied `virtualX`; they do not invent a
`targetVirtualX` when production does not expose one.

## What is covered

The bootstrap suite uses a deterministic ten-row mixed/sticky fixture and
covers:

- row identity, order, settings keys, and item identity;
- initial unscrolled layout;
- a single downward navigation step;
- a genuine 3000 ms downward long press;
- Floating, Fixed, and Hybrid vertical focus strategies;
- focused row and item indices;
- current and target vertical virtual positions;
- visible row range and settled animation state;
- row and cell translations;
- focus-indicator translation, size, and visibility.
- every settled single-step focus state from the beginning to the end and back
  to the beginning (13 Down plus 13 Up checkpoints per strategy).
- the explicit sticky-row stack at every checkpoint, including acquisition and
  release during single-step traversal and the transient long-press lifecycle.
- switching the sticky tab selector to each of its four content rows under all
  three vertical strategies;
- final selected tab, focused indices, hidden-row set, selected Grid/Horizontal
  cell geometry, following-row geometry, and the first Down navigation after
  the layout changes.
- every settled Right-to-boundary and Left-to-origin transition for each row
  type, including horizontal rails, one Grid row line, the sticky selector,
  tab-dependent rows, and ListRow's expected no-movement result.
- direct `jumpToRow` and animated `scrollToRow` transitions into a Grid item
  and back to the beginning, including final focus/target indices, `virtualY`,
  visible range, input/animation state, and the target row's rendered Y.

Approved runtime scenarios are:

| Strategy | Scenario | Final focus | `virtualY` | Visible rows |
|---|---|---:|---:|---:|
| Floating | Initial | `[0, 0]` | `0` | `[0, 7]` |
| Floating | Single Down | `[1, 0]` | `791` | `[0, 4]` |
| Floating | 3000 ms Down hold | `[9, 8]` | `2422` | `[7, 9]` |
| Fixed | Initial | `[0, 0]` | `0` | `[0, 7]` |
| Fixed | Single Down | `[1, 0]` | `792` | `[0, 4]` |
| Fixed | 3000 ms Down hold | `[9, 8]` | `2785` | `[8, 9]` |
| Hybrid | Initial | `[0, 0]` | `0` | `[0, 7]` |
| Hybrid | Single Down | `[1, 0]` | `792` | `[0, 4]` |
| Hybrid | 3000 ms Down hold | `[9, 8]` | `2422` | `[7, 9]` |

Hybrid intentionally settles at the same boundary as Floating for this
scenario. Fixed keeps the focused cell at its fixed vertical focus position.

## Repository responsibilities

### `hosanna-ui`

The framework repository owns:

- `AGENTS.md` — the human-only modification policy;
- `collection-view-sticky-rows-vertical-floating-rig/` — all files owned by
  the first rig contract, including its fixture, approved geometry, and tests;
- `geometry-contract.ts` — runtime capture schema and normalization;
- `runtime-capture.contract.test.ts` — live artifact comparison;
- `runtime-capture.example.json` — artifact envelope example;
- npm commands that run the contract suite.

The rig directory also contains a hermetic runtime matrix. It calls the
real production `invalidateRowLayout` implementation, the real Fixed,
Floating, and Hybrid strategy implementations, and the real single/long-press
target-selection path for every approved scenario. Its 3×4 tab matrix also
uses the production `CollectionViewDSLManager`, `CollectionViewDataSource`,
`ChangeRowHidden` processing, relayout, and post-switch navigation. Changes to
row geometry, strategy endpoints, tab visibility, or navigation targets are
detected without a browser, application config, or samples checkout.

Programmatic navigation has its own approved baseline because jumping directly
to a Grid item is not geometrically equivalent to reaching that item through
repeated Down presses. `scrollToRow` is advanced through production ticks and
must release input blocking after settlement; both methods are also exercised
in the reverse direction back to `[0, 0]`. A complementary matrix calls both
methods on real mounted `HorizontalRow` and `GridRow` instances and validates
their final row focus, horizontal virtual position, and cell render geometry.
The `scrollToRow` contract additionally owns 50 ms trajectory checkpoints in
both directions, including virtual offset, focus tracking, visibility, sticky
state, row render positions, and animation state for all vertical strategies.
The same compact 50 ms signatures cover every single Down/Up transition across
the approved list path (including vertical Grid/List item transitions) and the
complete long-press Down traversal for Floating, Fixed, and Hybrid.
Real `HorizontalRow` coverage also owns every Right/Left cell-to-cell frame,
including row focus indices, horizontal virtual position, and rendered cell
coordinates from the first item to the boundary and back.
The active rig matrix additionally repeats horizontal trajectories with real
row instances for all nine interactive rows under every vertical strategy,
including Grid row boundaries and List row no-move behavior. Each of the four
sticky-header tab selections also owns a complete long-press Down trajectory
for Floating, Fixed, and Hybrid after the dependent rows have been relaid out.

Horizontal runtime coverage constructs real production `HorizontalRow`,
`GridRow`, and `ListRow` instances, mounts them into a real
`CollectionViewView`, and settles actual CollectionView/row animation ticks.
The cell pool records the coordinates passed to production `renderAt`, so a
row-layout-only translation change fails locally even when focus and
`virtualPosition` remain correct.
It runs for Floating, Fixed, and Hybrid. The compact browser baseline uses
Fixed because horizontal row behavior is strategy-independent; it still
records vertical/sticky context, focus-indicator geometry, row translation,
and every rendered cell translation at all 131 checkpoints.

### Private native Roku and browser-emulator rig host

The private application template and its eight copied CollectionView proof rigs
live under `test/rigs/`. The directory is a standalone private
package, not a root npm workspace and not framework runtime source. It has no
runtime dependency on `hosanna-ui-samples`.

[`browser-capture/`](./browser-capture/README.md) owns capture orchestration and
the rig registry. Before each capture, the private package copies its `app/`
template into a temporary directory, installs dependencies there, and installs
the current framework checkout through the supported shared-source flow. The
runner launches that disposable runtime, captures browser evidence, then removes
it on normal completion or failure. Routine tests do not materialize or launch
the private host.

## Capturing a complete browser artifact

The preferred capture workflow is one command from `hosanna-ui`:

```bash
cd /path/to/hosanna-ui
npm run test:collection-view-contracts:full -- \
  --rig=sticky-rows-vertical-floating
```

The runner materializes the top-level `rigs/` app into an isolated
temporary runtime and installs the current `hosanna-ui` checkout into it. The
capture never reads or writes a Samples checkout.

For the current rig the command creates `/tmp/cv-contract-capture.json` with
230 uniquely keyed scenarios:

- 9 base scenarios: initial, single Down, and long-press Down for Floating,
  Fixed, and Hybrid;
- 12 sticky-tab layouts: four tab selections for each vertical strategy;
- 78 vertical traversal checkpoints: 13 Down and 13 Up for each strategy;
- 131 settled horizontal checkpoints for the sticky selector, dependent tab
  rows, and all other applicable rows.

The runner launches a clean direct-rig URL for each independent scenario,
sends input through `HosannaDebuggerClient`, reads CollectionView state through
`GetCollectionView` and `GetRowsSlice`, and finally runs the capture-backed
contract suite in `hosanna-ui`. The disposable contract host is removed in a
`finally` cleanup path, including ordinary failures.

To collect candidate data after an intentional CollectionView change without
requiring it to match the currently approved baseline:

```bash
npm run capture:collection-view-contracts -- \
  --rig=sticky-rows-vertical-floating
```

`--capture-only` creates evidence for review; it never edits approved files in
`hosanna-ui`. After reviewing a mismatch, update only the corresponding
approved contract, then validate the complete artifact explicitly:

For a completely new schema-v4 rig with no approved mapping yet, run:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/new-rig-candidate.json \
  npm run review:collection-view-contracts:candidate
```

This is a structural pre-approval gate, not a behavioral approval or snapshot
update. Once a human has approved and registered the baseline, use the exact
approved comparison:

```bash
cd /path/to/hosanna-ui
HOSANNA_CV_CAPTURE_FILE=/tmp/cv-contract-capture.json \
  npm run test:collection-view-contracts:capture
```

For focused investigation the runner supports `--base-only=true`,
`--tabs-only=true`, `--horizontal-only=true`, `--visible-only=true`, and
`--single-only=true`, with `--strategy`, `--scenario`, `--tab`, or `--row`
filters. Use `--append=true` to combine phases into one artifact. Except for
the validator's explicit horizontal-only mode, a partial artifact is
investigation evidence and does not satisfy the complete approval matrix.

## Capture host verification

Verify the private package boundary and disposable-runtime materialization from
`hosanna-ui`:

```bash
npm --prefix test/rigs test
```

The full runner owns clean navigation, debugger connection, and raw
long-press down/hold/up input. See
[`browser-capture/README.md`](./browser-capture/README.md) for filters,
registered IDs, runtime materialization, and troubleshooting.

## Running the tests

Run the authoritative offline suite without a live capture host.
This includes fixture/approved-value checks and execution of the real
`CollectionView` row-layout implementation:

```bash
cd /path/to/hosanna-ui
npm run test:collection-view-contracts
```

Run only the hermetic production runtime contracts for all six registered rig
fixtures:

```bash
npm run test:collection-view-contracts:runtime
```

This command verifies production layout, navigation target selection,
strategy virtual-position calculation, approved settled endpoints, rendered
row/cell geometry, and the deterministic animation trajectories owned by the
runtime contracts. Browser-measured geometry, fonts, launcher integration,
and debugger-driven input remain browser/platform integration concerns; use
optional capture mode when those layers specifically need certification.

The runtime matrix additionally replays all 26 single-step Down/Up navigation
targets for each strategy through production key handling. The complete suite
also validates the 78 approved browser geometry checkpoints stored in
`sticky-mixed.single-traversal.json`.

For this rig, row 1 becomes sticky at `single-down-01`, releases at
`single-down-06`, becomes sticky again at `single-up-08`, and releases when the
list returns to its start at `single-up-13`. A long press records the ordered
stack lifecycle `[] → [1] → []`, even though its settled endpoint is non-sticky.

Optionally compare a browser capture artifact with approved contracts:

```bash
cd /path/to/hosanna-ui
HOSANNA_CV_CAPTURE_FILE=/tmp/cv-contract-capture.json \
  npm run test:collection-view-contracts:capture
```

Capture mode deliberately fails when `HOSANNA_CV_CAPTURE_FILE` is absent.
Duplicate strategy/scenario keys, missing registered scenarios, and scenarios
with no approved contract fail. A dedicated horizontal-only artifact is the
one supported reduced matrix; other partial artifacts are for investigation,
not approval.

## Normalization rules

Only behavior stable enough to be a public contract is retained:

- fractional animation sampling is rounded to whole pixels;
- transient `_hid` values, generated fragment IDs, timestamps, and pool IDs are
  excluded;
- only explicitly captured active rows and cells are compared;
- animation must be settled (`isAnimating=false`);
- current and target virtual positions must match;
- focus-indicator geometry is derived from the focused cell and approved focus
  feedback offsets.

Do not hide meaningful differences with broad tolerances. If a value is not
deterministic, first determine why and either stabilize the host or exclude the
field with a documented reason.

## Approval and maintenance policy

Files in this directory must not be added, removed, regenerated, updated, or
"fixed" by an agent unless a human explicitly requests that contract change.

When a live comparison fails:

1. confirm the correct rig, strategy, viewport, fixture, and clean starting
   state were used;
2. replay the same raw input sequence;
3. inspect the runtime difference;
4. decide whether it is a framework regression, an unstable capture, or an
   intentional product change;
5. change an approved value only after explicit human approval.

See [AGENT_RUNBOOK.md](./AGENT_RUNBOOK.md) for the exact procedure for adding a
different rig. If private-host browser capture is unavailable, verify or repair
the framework-owned implementation using
[SAMPLES_CAPTURE_TOOLING_RECOVERY.md](./SAMPLES_CAPTURE_TOOLING_RECOVERY.md).
