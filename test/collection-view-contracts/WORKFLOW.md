# CollectionView regression contracts: authoring and maintenance

This page describes where the CollectionView regression contracts live, how
they are authored, how candidate baselines are captured, and how they run in
local development and CI.

## Where the tests live

All framework-owned contract code and approved baselines live under
`test/collection-view-contracts/`, outside the production `src` tree. They are
therefore test assets, not framework runtime source and not part of the
published framework package.

Each covered rig has its own directory. The original contract is in
`collection-view-sticky-rows-vertical-floating-rig/`; VerticalFocusStrategies,
HorizontalFocusStrategies, SeasonList, VariableCellWidth, and
StickyRowsHybridLongPress follow the same two-stage model. Each contains:

- deterministic fixture data owned by `hosanna-ui`;
- tests that exercise the real production `CollectionViewView` and real row
  classes while mocking only environmental boundaries;
- approved TypeScript, JSON, and Vitest snapshot baselines;
- a rig-specific README explaining its coverage.

`geometry-contract.ts` defines the normalized browser-capture format, and
`runtime-capture.contract.test.ts` compares an optional captured artifact with
the approved contracts.

## How tests are authored

Start with a deterministic fixture: stable IDs, local assets, fixed row
settings, and no sample-app, network, random, or clock-dependent data. Define
meaningful user journeys such as initialization, single-step traversal,
long-press scrolling, horizontal movement, sticky-row transitions, tab
switching, and programmatic navigation.

For each checkpoint, retain externally observable behavior such as focused
indices, virtual scroll position, visible and sticky rows, animation state,
and row/cell geometry. Exclude unstable implementation details such as object
identity, generated IDs, timers, and mock call history. Run the journeys
against real CollectionView and row instances and parameterize Fixed,
Floating, and Hybrid strategies where applicable.

Create a separate directory under `test/collection-view-contracts/` for every
additional rig. Do not import a sample rig or its application configuration
into the framework tests.

## How candidate baselines are captured

The ordinary suite is hermetic and does not need a browser host. Browser-level
evidence uses the private standalone package under
`test/rigs/`. Its deterministic app template and rig copies are
test assets owned by `hosanna-ui`, not public samples or framework runtime
source. From `hosanna-ui`, run:

```bash
npm run capture:collection-view-contracts -- \
  --rig=sticky-rows-vertical-floating
```

The runner copies the top-level `rigs/` app into a new temporary
directory, installs the package there, and installs the current framework
checkout through the supported shared-source flow. It launches the temporary
web app, drives the registered scenarios, and writes candidate evidence to
`/tmp/cv-contract-capture.json`. Cleanup waits for the launcher process and
ports to stop, then removes the disposable runtime. Candidate artifacts stay
outside that runtime.

Override the registered candidate path when concurrent or isolated runs need a
unique artifact:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/my-cv-candidate.json \
  npm run capture:collection-view-contracts -- --rig=<rig-id>
```

Capture-only mode deliberately does **not** overwrite approved baselines. This
prevents an implementation regression from being accepted by blindly
regenerating expected data.

Before a new schema-v4 rig has any checked-in candidate or approved comparator
mapping, review its external candidate structurally:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/new-rig-candidate.json \
  npm run review:collection-view-contracts:candidate
```

This command verifies that the artifact is schema v4, non-empty, uniquely
keyed, settled, and structurally complete down to row and cell geometry. It
does not compare behavioral values with an approved baseline, create a gzip
file, register the rig, or approve anything. Keep the artifact outside the
disposable execution host and present its scenario matrix and values to a
human.

The command prints `CANDIDATE — HUMAN APPROVAL REQUIRED`. At that point the
agent must stop before adding approved snapshots, gzip candidates, comparator
mappings, or human-maintained expectations. The initial request to add a rig,
successful tests, and replies such as "ok" or "continue" are not behavioral
approval.

Only a complete, repeatable matrix is approvable. Mark focused or partial
captures `REHEARSAL/PARTIAL — NOT APPROVABLE`. After reviewing the documented
fixture, complete matrix, captured values, exclusions, and unresolved
questions, the human may issue the separate instruction printed by the review
command. That explicit instruction changes the state to
`APPROVED FOR PROMOTION`.

Do not include a technically unresolved value in that approval request. If an
animation remains active, row-level and CollectionView settlement disagree,
focus and target differ unexpectedly, or repeated runs diverge, mark that case:

```text
UNRESOLVED TECHNICAL OBSERVATION — EXCLUDED FROM APPROVAL
```

Investigate whether the harness stopped early, capture is unstable, or
production has a defect. Exclude only that scenario from the baseline proposal
and explain the exclusion; it does not prevent approval of other complete,
stable scenarios. Add it back only after browser and hermetic runtime evidence
agree on a repeatable final state.

## How approved baselines are updated

Compare the candidate artifact with the current contract:

```bash
cd /path/to/hosanna-ui
HOSANNA_CV_CAPTURE_FILE=/tmp/cv-contract-capture.json \
  npm run test:collection-view-contracts:capture
```

Review every difference and classify it as a regression, capture instability,
or an intentional behavior change. Fix regressions in production code. Only
after explicit human approval, update the corresponding approved TypeScript,
JSON, or snapshot value in the rig directory. There is intentionally no
automatic "accept all new baselines" command. The baseline edit must remain a
visible, reviewable source change.

`test:collection-view-contracts:capture` is the exact comparator for an
already registered approved contract. It intentionally fails with
`No extended contract registered` if a schema-v4 fixture has not yet been
promoted. Use `review:collection-view-contracts:candidate` during the
pre-approval stage instead.

After an approved edit, run both the hermetic suite and the artifact
comparison before committing it.

## How the tests run

Run the complete CollectionView contract suite from `hosanna-ui`:

```bash
npm run test:collection-view-contracts
```

Run only the production-class runtime matrix:

```bash
npm run test:collection-view-contracts:runtime
```

The focused command discovers executable contracts by convention through
`vitest.collection-view-runtime.config.ts`. A rig directory named
`test/collection-view-contracts/<rig-id>-rig/` with a
`*.contract.test.ts` executable contract is included automatically; do not
append its path to the package script.

This command does not merely validate that browser evidence exists. It creates
real production `CollectionViewView` and row-class instances, replays the
covered input/programmatic journeys, advances production animation ticks, and
compares normalized focus, target, virtual-position, sticky, visibility,
layout, trajectory, and rendered-cell signatures with human-approved
snapshots. Candidate gzip artifacts remain the browser-certification layer;
the executable snapshots are the independent routine regression oracle.

The repository's normal command also discovers these files because Vitest's
test pattern is repository-wide:

```bash
npm test
```

Therefore the hermetic contract suite runs in the normal test/CI path without
a browser, capture artifact, or samples checkout. Browser capture is a
separate maintenance and certification workflow; it is not a prerequisite for
routine regression testing.

For detailed coverage and troubleshooting, see [README.md](./README.md). For
adding another rig, see [AGENT_RUNBOOK.md](./AGENT_RUNBOOK.md).
