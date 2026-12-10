# Agent runbook: create CollectionView contracts for another rig

## Objective

Use this runbook when a human explicitly asks an agent to create a new
human-maintained CollectionView behavioral contract based on another sample
rig. The result must compare live rendered behavior with human-approved values
without importing sample data into framework tests. Completion requires both
reviewable browser evidence and an independent executable runtime regression
contract. Candidate artifact validation by itself is not complete.

Do not use this runbook to refresh a failing contract automatically.

## Preconditions

Before editing:

1. Confirm explicit human authorization to add or change files under
   `test/collection-view-contracts`.
2. Confirm `/path/to/hosanna-ui` is writable and the private
   `test/rigs/` package is installed.
3. Read the repository `AGENTS.md` and this directory's `AGENTS.md`.
4. Ensure the repository is on the intended feature branch.
5. Preserve unrelated working-tree changes.
6. Verify the selected rig currently behaves correctly according to a human.

Confirm that `browser-capture/` contains the framework-owned runner and
registry, and that `test/rigs/` contains the private app template,
rig copies, and disposable-runtime materializer.

## Phase 1: investigate the source rig

Read the rig and every configuration entry that affects its CollectionView.
Record at least:

- CollectionView properties and viewport geometry;
- row count, order, IDs, row types, and settings keys;
- item counts and stable item fields;
- sticky sections and tab relationships;
- row heights, screen positions, clipping rectangles, content offsets, spacing,
  and cell sizes;
- header appearance, height, translation/offset, and visibility;
- focus feedback offsets, image, color, appearance, and animation strategies;
- custom-row behavior and nested focus targets;
- any random UUID, network data, clock, animation, or external asset dependency.

Keep the canonical proof under `rigs/src/hosanna-ui-examples/rigs/`.
Use it only as browser evidence from which an independent deterministic runtime
fixture is designed.

## Phase 2: define the contract scenarios

Agree on the smallest useful scenario matrix with the human. A typical first
matrix is:

1. initial unscrolled layout;
2. one single directional move;
3. one genuine long press to a stable boundary;
4. each applicable vertical or horizontal focus strategy;
5. jump/scroll-to-index behavior when the rig specifically demonstrates it;
6. custom-row entry/exit behavior when present.

For every scenario specify:

- clean starting state;
- exact input sequence;
- hold duration for long press;
- expected final focused row and item;
- rows and cells that must be captured;
- focus-indicator expectations;
- required settled-state checks.

Never treat repeated complete key presses as a long press.

## Phase 3: maintain the deterministic private browser rig

Under `hosanna-ui/rigs/src/hosanna-ui-examples/rigs/`:

1. Add the exact private TypeScript rig used by the registry. Do not add an
   execution-host import path to framework production code.
2. Replace random IDs with stable row-scoped IDs such as
   `row-id-item-0`.
3. Replace network-dependent images with a local `pkg:/` fallback when image
   content is not the subject of the contract.
4. Remove time/random/network dependencies from the contract path.
5. Add an explicit launch arg when scenario configuration would otherwise
   require fragile UI interaction. Example:

   ```text
   cvContractStrategy=fixed|floating|hybrid
   ```

6. Keep the rig private and out of every public Samples springboard.
7. Let `runner/materialize-runtime.mjs` copy the app into a disposable runtime
   and install the current framework through the supported shared-source flow.
8. Run the private package tests and a focused browser capture.

The private rig is a test asset owned by `hosanna-ui`. It may expose
configuration, but must not own approved expected values.

## Phase 4: create an independent framework fixture

In a new sub-area under `hosanna-ui/test/collection-view-contracts`:

1. Create deterministic mock rows and items.
2. Preserve the source rig's meaningful row types, settings keys, counts, tab
   relationships, and focus triggers.
3. Do not import from `hosanna-ui-samples` or the private browser host.
4. Do not read either host's app config at test runtime.
5. Add a structural test that protects row order, settings keys, item counts,
   and deterministic item IDs.

If the new rig requires new style geometry, encode only the style fields needed
to reproduce and explain the contract.

## Phase 5: extend the capture schema and CLI

Prefer the existing runtime artifact schema:

```ts
{
  strategy,
  scenario,
  focusedIndices,
  virtualY,
  targetVirtualY,
  isAnimating,
  visibleRange,
  focusIndicator,
  rows: [{ rowIndex, rowLabel, translation, cells }]
}
```

Extend
`test/collection-view-contracts/browser-capture/capture-collection-view-rig-journey.mjs`
or create a narrowly named sibling there when the new rig needs different row
selection.

Required implementation rules:

1. Use `HosannaDebuggerClient`; do not scrape browser DOM for CollectionView
   state.
2. Use raw `SendKeyEvent` down/up for input.
3. For long press, send key-down once, wait the documented duration, then send
   key-up once.
4. Use `GetCollectionView` for row/cell content and translations.
5. Use `GetRowsSlice` for authoritative `virtualY`, `targetVirtualY`, visible
   range, settled state, and row translations.
6. Capture only the rows explicitly required by the scenario.
7. Exclude runtime handles and generated IDs.
8. Fail clearly when the app, CollectionView, focused row, or runtime fields are
   missing.
9. Replace only the matching scenario in an artifact; never modify approved
   contract source files.

## Phase 6: collect clean live captures

Register every new runtime host in
`test/collection-view-contracts/browser-capture/collection-view-contract-rigs.mjs`
and give it a stable kebab-case ID. Do not add new hard-coded rig branches to
the materializer or full runner. Validate it from `hosanna-ui` through
`npm run test:collection-view-contracts:full -- --rig=<id>`.

The registry entry must name a rig present in the private package. The full
runner must materialize a new temporary runtime, install the current framework
checkout there, and remove the runtime after stopping and awaiting the launcher
process group. Always write candidate artifacts outside the disposable host.

For each scenario:

1. Open a clean direct rig URL using `defaultSpringboardRig` and
   `noAutoOpenLastScreen=true`.
2. Set every required launch arg explicitly.
3. Confirm debugger health and the active strategy/configuration.
4. Run one capture command.
5. Inspect final focus indices and verify the target boundary was reached.
6. Confirm `isAnimating=false` and `virtualY===targetVirtualY`.
7. Reload or navigate to a new clean URL before the next scenario.
8. Append all scenarios to one temporary artifact.

Example direct URL:

```text
http://localhost:5170/?adapters=keyboard,mouse&defaultSpringboardRig=NewRigName&noAutoOpenLastScreen=true&contractStrategy=floating
```

Never approve a capture from a dirty starting state or from a scenario that did
not reach its intended focused row/item.

For an existing registered rig, prefer the single orchestrated command over
manually starting services and invoking each capture script:

```bash
cd /path/to/hosanna-ui
npm run test:collection-view-contracts:full -- --rig=<id>
```

Use `--capture-only=true` when the current approved values are expected to
differ. This produces a candidate artifact without promoting it. Focused phase
flags and filters may be used to investigate a mismatch, but final approval
requires the complete registered scenario matrix (apart from a deliberately
supported reduced matrix such as horizontal-only).

## Phase 7: normalize and propose approved values

Create a dedicated rig directory under
`test/collection-view-contracts/<rig-id>/` and keep its fixture, approved
geometry, executable snapshots, and rig-specific contract tests inside it.
Shared schemas, runtime harnesses, artifact comparison, policy, and
documentation remain at `test/collection-view-contracts/`.

Normalization may:

- round fractional translation sampling to whole pixels;
- remove `_hid`, timestamps, generated fragment IDs, and pool IDs;
- omit stale pooled/off-screen nodes with a documented reason.

Normalization must not:

- change focused indices;
- change row/cell ordering;
- conceal a different virtual position;
- ignore animation that never settles;
- apply a broad numerical tolerance merely to make a mismatch pass.

Present questionable differences to the human before approval. For example, if
two focus strategies unexpectedly settle at different boundaries, reproduce
with raw input before deciding whether either result is correct.

The artifact under `/tmp` is source evidence, not an approved file. Compare it
first through the generic pre-approval review:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/new-rig-capture.json \
  npm run review:collection-view-contracts:candidate
```

This validates schema-v4 structure, unique scenario keys, settled state, and
row/cell geometry without requiring or creating an approved mapping. Inspect
the reported matrix, identify the exact scenario and field values, trace
questionable values to current production logic, and repeat the focused
capture when determinism is in question. Only after explicit human approval
should the corresponding framework-owned baseline file be added or updated.
Do not bulk-copy unrelated artifact scenarios merely to make a comparison
pass.

Treat the review command's `CANDIDATE — HUMAN APPROVAL REQUIRED` output as a
hard stop. Do not treat the original implementation request, "ok", "continue",
passing tests, or structural validity as approval. A focused or incomplete
capture must be reported as `REHEARSAL/PARTIAL — NOT APPROVABLE`.

After the full registered matrix has been captured, repeated for determinism,
and presented with its values and exclusions, request the separate
fixture-specific approval instruction printed by the review command. Do not
add approved snapshots, gzip candidates, comparator mappings, or
human-maintained expectations until the human provides that instruction or
equally explicit wording.

Before requesting approval, separate semantic questions from technically
unsettled observations. If CollectionView reports a target but row-level
animation is still active, focus has not reached that target, the settling loop
may have ended early, or repeated captures disagree, report:

```text
UNRESOLVED TECHNICAL OBSERVATION — EXCLUDED FROM APPROVAL
```

Include reproduction steps, raw focus/target and animation state, and the
suspected production/harness path. Do not present the unresolved value as a
choice the human can approve. Exclude that scenario while investigating it;
do not block approval of unrelated stable scenarios. Restore it to the matrix
only after clean browser and hermetic replays agree on the final settled state.

## Phase 8: build the executable runtime contract

Browser capture is evidence used to understand and approve behavior. It is not
the routine regression oracle. Independently rebuild the approved fixture in
`hosanna-ui` and add executable contracts that:

1. instantiate the real production `CollectionView` and the real row/layout
   classes used by the rig;
2. mock only environmental boundaries such as rendering containers, assets,
   platform services, or browser measurement;
3. protect the independent fixture structure, including row order, settings
   keys, item counts, stable IDs, sticky dependencies, and tab variants;
4. start every logically independent journey from a clean deterministic
   CollectionView instance;
5. replay the complete human-approved scenario matrix, including applicable
   single-step traversal, complete forward/back traversal, genuine long press,
   horizontal traversal, tab/content switching, and programmatic navigation;
6. advance production animation ticks until both CollectionView-level and
   row-level animations have settled;
7. capture normalized externally meaningful state at initial, intermediate,
   and final checkpoints;
8. compare human-approved focus and target indices, virtual positions,
   visible/sticky rows, row layout, rendered row/cell geometry, selected state,
   and contractual trajectory frames with checked-in expectations;
9. assert important final destinations directly in addition to snapshot
   comparison, so an ignored input cannot silently become an approved trace;
10. use compact deterministic digests only for very large geometry collections
    and keep enough explicit state to diagnose a failure.

Use `runtime-harness.ts` when its observables and settling behavior fit. Extend
the shared harness only for genuinely shared behavior; keep rig-specific
fixture and replay logic in the rig directory.

An executable suite is not complete if it only checks:

- that a gzip/JSON artifact exists or parses;
- checkpoint counts or scenario keys;
- fixture structure;
- mocked method calls;
- hand-authored expected values without running production instances.

Keep browser-artifact comparison as a separate certification layer:

1. require the complete registered scenario-key matrix for approval, allowing
   only deliberately implemented reduced modes;
2. reject duplicate scenario keys;
3. reject captured scenarios that have no approved contract;
4. keep capture-comparison mode failing when its required capture file is
   missing;
5. never make the ordinary hermetic runtime command require the samples
   checkout or a capture artifact.

## Phase 9: register both test paths

Follow the focused runtime discovery convention: put the executable contract
in `test/collection-view-contracts/<rig-id>-rig/` and name it
`*.contract.test.ts`. `vitest.collection-view-runtime.config.ts` discovers it
automatically; do not append individual test paths to `package.json`. Confirm
that:

1. the focused runtime command executes the new file without a browser;
2. `npm run test:collection-view-contracts` executes the complete contract
   layer;
3. normal `npm test` discovers the executable contract;
4. routine execution does not import `hosanna-ui-samples`, its app config, or
   its rig source;
5. snapshot update mode is not used by any normal or CI command.

Run:

```bash
npm run test:collection-view-contracts:runtime
npm run test:collection-view-contracts

HOSANNA_CV_CAPTURE_FILE=/tmp/new-rig-capture.json \
  npm run review:collection-view-contracts:candidate
```

Use `HOSANNA_CV_CAPTURE_FILE` with the capture command as well when an isolated
or concurrent run needs a unique candidate path.

After human approval and registration, run the exact approved comparator:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/new-rig-capture.json \
  npm run test:collection-view-contracts:capture
```

The approved capture-comparison command must fail on a deliberately altered
captured value before the work is considered verified. The generic candidate
review is structural and is not expected to detect a settled one-pixel
behavioral change.

## Phase 10: prove regression sensitivity

Passing tests do not prove that the suite reaches the intended production
branch. Before declaring the rig complete:

1. identify a meaningful production calculation that one or more new journeys
   should protect;
2. record which rig, strategy, scenario, and observable should change;
3. temporarily bypass or alter only that calculation;
4. run `npm run test:collection-view-contracts:runtime` without `-u` or any
   baseline-update mode;
5. confirm that the expected test fails because observable runtime state or
   trajectory differs;
6. restore the production code exactly;
7. confirm the runtime command passes again;
8. confirm `git diff -- <production-file>` is empty.

Do not update snapshots during this proof. If the mutation does not fail,
investigate the journey, fixture, settling loop, captured observables, and test
registration. Do not claim runtime coverage until the gap is resolved or
reported explicitly.

## Phase 11: validation

At minimum run:

### `hosanna-ui`

```bash
npm --prefix test/rigs test
npm run test:collection-view-contracts:runtime
npm run test:collection-view-contracts
npm run lint
npm test
git diff --check
```

The private package tests must prove that all registered rigs exist, the package
has no Samples dependency, and disposable materialization uses the supported
shared-source installation flow.

When preparing a PR, also follow the full validation requirements in each
repository's root `AGENTS.md`.

## Phase 12: human review checklist

Before declaring the new rig contract complete, report:

- source rig and exact direct URL;
- independent fixture location;
- deterministic-host changes;
- scenario matrix and input timing;
- approved final focus indices;
- approved virtual positions and visible ranges;
- captured rows/cells and focus-indicator fields;
- normalization/exclusion rules;
- browser-artifact comparison result;
- executable runtime baseline files and protected observables;
- confirmation that the focused runtime command and normal `npm test` execute
  the new suite;
- sensitivity mutation used and the tests it caused to fail;
- confirmation that the temporary production mutation was restored;
- all validation commands and results;
- any unresolved semantic question.

Do not commit, push, refresh baselines, or open a PR unless the human asks for
those actions.

## Failure triage

When an existing contract fails:

1. Do not edit the expected value.
2. Confirm the host is deterministic and the correct launch args are active.
3. Confirm the scenario began from a clean reload.
4. Confirm long press used raw down/hold/up.
5. Compare focused indices before geometry.
6. Compare `virtualY`, `targetVirtualY`, visible range, and animation state.
7. Compare row translation, then cell translation, then focus indicator.
8. Reproduce the mismatch a second time.
9. Trace the relevant CollectionView strategy/layout source.
10. Report whether evidence indicates a regression, capture instability, or an
    intentional behavioral change requiring human approval.
