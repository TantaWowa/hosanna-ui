# Additional CollectionView candidate review

These five additions follow the same protection layers as the approved
`CollectionViewStickyRowsVerticalFloatingRig` suite:

1. a deterministic test-only browser host derived from the source rig;
2. current framework runtime files copied and byte-verified before launch;
3. raw remote input with clean URLs for independent journeys;
4. complete normalized browser candidate evidence;
5. an independent framework-owned fixture outside `src`;
6. hermetic tests using real production CollectionView and row classes;
7. explicit human review before any candidate becomes approved behavior.

The source rigs contain random IDs, random text, network images/data, or
delayed loading. Contract hosts replace only those unstable inputs with stable
IDs, local assets, deterministic text, and immediate data. They retain source
row types, settings keys, item counts, focus strategies, tab relationships,
and user journeys.

Candidate artifacts are losslessly gzip-compressed. To review one:

```bash
gzip -dc test/collection-view-contracts/<rig>/candidate.capture.json.gz \
  > /tmp/candidate.json
```

For a newly captured rig that has not been registered or approved, validate
the external schema-v4 artifact without promoting it:

```bash
HOSANNA_CV_CAPTURE_FILE=/tmp/new-rig-candidate.json \
  npm run review:collection-view-contracts:candidate
```

The command rejects malformed, empty, duplicate-keyed, unsettled, or
structurally incomplete scenarios. Passing means only that the evidence is
reviewable. It does not assert that the fixture, journeys, geometry, focus, or
strategy results are correct.

The command deliberately prints an approval gate and a fixture-specific
instruction. The agent must stop there. A focused or partial artifact is
`REHEARSAL/PARTIAL — NOT APPROVABLE`, even if structural review passes. Only
after the complete matrix is repeated and reviewed may the human separately
approve promotion using the printed instruction or equally explicit wording.
Replies such as "ok" and "continue" are not approval.

A captured or hermetic observation is not approvable while an animation is
still active, CollectionView and row settlement disagree, focus unexpectedly
differs from target, or repeated runs produce different results. Mark it
`UNRESOLVED TECHNICAL OBSERVATION — EXCLUDED FROM APPROVAL`, investigate the
harness/production lifecycle, and omit it from the proposed baseline. Do not
ask a reviewer to declare an incomplete intermediate state correct.

Do not update these files merely because a CollectionView change causes a
failure. Reproduce the browser capture, classify the difference, and obtain
human approval for intentional behavior changes.

## Captured candidate matrix

| Rig | Candidate checkpoints | Contract dimensions |
|---|---:|---|
| VerticalFocusStrategies | 861 | 1, 2, and 10 rows × Floating, Fixed, Hybrid; initial, single/long press, complete vertical/horizontal traversal, programmatic steps |
| HorizontalFocusStrategies | 151 | every source horizontal strategy and row shape; initial plus complete vertical and horizontal traversal |
| SeasonList | 264 | 88 per vertical strategy; every main tab, every dependent season tab, two sticky headers, vertical/horizontal journeys |
| VariableCellWidth | 859 | all eight rows; every cell to the right boundary and back; measured cell positions and sizes |
| StickyRowsHybridLongPress | 579 | 193 per vertical strategy; all four tabs, long-press trajectories, vertical and horizontal traversal |
| VerticalStickyFocusRect | 21 | Fixed, Floating, and Hybrid + Continuous; initial and complete Down/Up traversal with the actual focus-indicator poster |

The candidate evidence has now been promoted into executable, framework-owned
runtime signatures. Vertical strategies replay every source size and
programmatic action; horizontal and variable-width suites replay every
cell-to-cell transition; SeasonList replays every main/secondary selection
with production row classes and a two-header sticky chain; HybridLongPress
replays every strategy/tab vertical and long-press journey. A dedicated
dependent-row restoration contract covers the upward move into an
already-sticky header for Floating, Fixed, and Hybrid.

The automation confidence is **high** for the framework-owned deterministic
fixtures and executable production-class tests. It is **medium** for browser
capture because app startup, font measurement, and animation timing require
normalization and repeatability checks. Product correctness remains a human
decision: these gzip files are candidate evidence until a reviewer explicitly
approves their fixtures, journeys, and expected states.

Routine `npm test` and `npm run test:collection-view-contracts:runtime` read
only framework-owned contract files; they never materialize the private browser
host or import `hosanna-ui-samples`.
The runtime command compares current production output with checked-in
rig-local Vitest snapshots; it does not merely inspect the gzip files.
To prove that a candidate remains sensitive, change one pixel in a temporary
decompressed copy and run it through `HOSANNA_CV_CAPTURE_FILE` with
`npm run test:collection-view-contracts:capture`; the exact approved comparator
must fail. The generic `review:collection-view-contracts:candidate` command is
not an exact behavioral comparator. Never perform that experiment by editing
the checked-in gzip candidate.
