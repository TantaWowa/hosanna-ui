# CollectionView browser-capture tooling

This directory owns the optional browser-certification layer for the
CollectionView regression contracts. Routine runtime tests do not use a
browser. Full capture runs use the private app in
the top-level `rigs/` app; they do not require another repository.

## Repository boundary

- `test/rigs` owns the standalone private package, runnable app,
  deterministic rig sources, and disposable-runtime materializer.
- This directory owns the capture journey registry, browser orchestration,
  debugger clients, candidate comparison, and capture documentation.
- The approved contracts remain under the corresponding sibling contract
  directories. Changing them requires explicit human approval.
- Candidate artifacts are written outside the repository, normally under
  `/tmp`.

Each run copies the private app and its package manifests into a temporary
directory. The materializer installs the current Hosanna UI checkout into that
runtime as a local npm package, then runs `hst sdk:install`. The launcher,
generated source, app-local framework installation, and other build output all
remain in the disposable runtime. Cleanup removes the complete runtime after a
successful or failed run.

The checked-in private package is not a root npm workspace and is never part of
the published framework package. Install the Hosanna UI repository dependencies
normally before running capture commands. The browser and debugger modules are
resolved from the Hosanna UI dependency tree through the private package
boundary.

Install the Playwright-managed Chromium binary before the first live capture:

```bash
npx --prefix test/rigs playwright install chromium
```

## Commands

Capture one registered rig without comparing it to approved values:

```bash
npm run capture:collection-view-contracts -- \
  --rig=vertical-focus-strategies
```

Capture and compare with framework-owned approved browser contracts:

```bash
npm run test:collection-view-contracts:full -- \
  --rig=sticky-rows-vertical-floating
```

Choose a unique candidate output path:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/my-cv-candidate.json \
  npm run capture:collection-view-contracts -- \
    --rig=vertical-focus-strategies \
    --rows=1 \
    --strategy=floating \
    --journey=initial
```

Verify the private package boundary and disposable-runtime materialization
without launching a browser:

```bash
npm run verify:collection-view-capture-hosts
```

`--capture-only=true` never promotes approved values. The
`capture:collection-view-contracts` alias sets it automatically. Supported
filters include:

```text
--strategy=<id>
--scenario=<id>
--journey=<id>
--rows=<count>
--row=<id-or-index>
--tab=<id>
--secondary=<id>
--append=true
--debug=true
```

For generic capture profiles, `--scenario=<id>` is an alias for
`--journey=<id>`.

The StickyRowsVerticalFloating profile also supports its focused phase flags:
`--base-only`, `--traversal-only`, `--tabs-only`, `--horizontal-only`,
`--visible-only`, and `--single-only`.

Registered rig IDs:

- `sticky-rows-vertical-floating`
- `vertical-focus-strategies`
- `horizontal-focus-strategies`
- `variable-cell-width`
- `season-list`
- `sticky-rows-hybrid-long-press`
- `long-press-interior-stop`
- `vertical-sticky-focus-rect`

## Files

- `collection-view-contract-rigs.mjs` owns scenario matrices and launch
  configuration for every rig. Its `originalName` values map directly to
  `rigs/src/hosanna-ui-examples/rigs/collection-view/<OriginalName>.ts`.
- `run-collection-view-contracts.mjs` creates the disposable runtime, launches
  it with the current framework source, drives Playwright, captures evidence,
  optionally compares it, and cleans up.
- `capture-collection-view-rig-journey.mjs` captures generic schema-v4 initial,
  traversal, long-press, animation, row, cell, and geometry evidence, including
  focus-indicator geometry and visibility in every retained animation frame.
- The specialized capture scripts retain the original rig's approved
  certification matrix.
- Preparation scripts select SeasonList nested tabs and HybridLongPress tabs
  through real debugger input. HybridLongPress preparation first moves focus
  past the rig's strategy control and into the CollectionView, so tab selection
  and capture input use the same public focus path as a user.
- The `sticky-rows-hybrid-long-press` profile owns a focused
  `repeat-long-press-composed` journey for the Supplements grid. In one live app
  instance it records held Down, held Up back to the start, a second held Down,
  Right, and Up. It requires equivalent held-Down behavior, stable sticky state,
  visible focus indication, intermediate progress, and correct row-local focus.
- `internal-host-boundary.test.ts` proves that every registered journey maps to
  a private rig and that the runner has no external-host synchronization seam.

## Adding another rig

1. Add the deterministic app source under
   `rigs/src/hosanna-ui-examples/rigs/collection-view/` and register it with
   `ContractRigApp.ts`.
2. Add one data-driven entry to `collection-view-contract-rigs.mjs` using the
   exact runtime rig name.
3. Reuse an existing capture profile or extend the generic journey schema
   narrowly.
4. Run the private package tests and a focused capture. Inspect the candidate
   artifact and confirm that the disposable runtime is removed.
5. Build the independent executable runtime contract under the rig's sibling
   directory in `test/collection-view-contracts`.
6. Obtain human approval before changing any approved baseline.
