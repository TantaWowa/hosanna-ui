# CollectionView browser-capture recovery

## Current ownership

Browser capture is self-contained in `hosanna-ui`:

- `test/rigs/` owns the private standalone app template, copied
  proof rigs, package dependencies, and disposable-runtime materializer;
- [`browser-capture/`](./browser-capture/README.md) owns the rig registry,
  capture journeys, debugger client, and full orchestrator;
- `test/collection-view-contracts/` owns the independent runtime fixtures and
  human-approved expectations.

No capture path may read, mutate, launch, or import `hosanna-ui-samples`. The
private host is excluded from the npm source SDK and must not
become framework runtime source or a public sample.

## Recovery procedure

If browser capture stops working:

1. Install the private package from the framework checkout:

   ```bash
   npm --prefix test/rigs ci
   ```

2. Verify its boundary and materialization plan:

   ```bash
   npm --prefix test/rigs test
   ```

3. Materialize and retain one isolated runtime for inspection:

   ```bash
   npm --prefix test/rigs run materialize
   ```

   The command prints the temporary runtime path. Inspect that directory, not
   the tracked app template.

4. Run one focused capture:

   ```bash
   HOSANNA_CV_CAPTURE_FILE=/tmp/cv-recovery-candidate.json \
     npm run capture:collection-view-contracts -- \
       --rig=vertical-focus-strategies \
       --rows=1 \
       --strategy=floating \
       --journey=initial
   ```

5. Confirm the launcher stops and the disposable runtime is removed. Candidate
   artifacts must remain outside the runtime.
6. Run the complete registered matrix before presenting new browser evidence
   for approval.

## Required invariants

Recovery is complete only when:

- all eight private rig files and registry entries pass the package boundary
  test;
- the private package contains no Samples runtime dependency or template
  mutation path;
- materialization installs the selected framework checkout through the
  supported shared-source flow;
- a focused real browser capture produces a candidate artifact;
- long press uses one real down, hold, and up sequence;
- required journeys settle and contain their registered observables;
- a deliberately altered candidate value fails the exact approved comparator;
- routine runtime tests pass without a browser host or artifact;
- `git diff --check` passes.

Browser evidence remains candidate evidence. Never overwrite an approved
baseline automatically. A complete, repeatable matrix still requires explicit
human approval before any approved TypeScript, JSON, gzip, mapping, or snapshot
value changes.
