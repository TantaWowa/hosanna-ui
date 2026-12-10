# CollectionViewStickyRowsVerticalFloatingRig contract

This directory owns the human-maintained fixture, approved geometry, and
contract tests derived from the behavior of
`CollectionViewStickyRowsVerticalFloatingRig`.

The public example rig remains unchanged in the Samples repository. Live
captures launch the private framework-owned copy from
`test/rigs`; they do not read or mutate the public app.

The files are intentionally independent of `hosanna-ui-samples` at test
runtime:

- `sticky-mixed.fixture.ts` defines deterministic mock rows and items;
- `sticky-mixed.geometry.ts` contains human-approved behavior baselines;
- `sticky-mixed.single-traversal.json` contains all 78 approved single-step
  geometry and sticky-stack checkpoints;
- `sticky-mixed.tabs.ts` contains the approved four-tab geometry for Floating,
  Fixed, and Hybrid;
- `sticky-mixed.horizontal.json` contains 131 compact browser-approved
  horizontal traversal signatures;
- `sticky-mixed.programmatic-navigation.ts` contains the approved final layouts
  for `jumpToRow` and `scrollToRow`, plus bidirectional 50 ms `scrollToRow`
  animation trajectory checkpoints, under all three vertical strategies;
- `sticky-mixed.collection-view-runtime.contract.test.ts` constructs a real
  `CollectionViewView` and verifies initialization, scrolling, sticky state,
  tab-driven data-source changes, relayout, and scrolling into the newly
  selected content row. Its horizontal matrix mounts real `HorizontalRow`,
  `GridRow`, and `ListRow` instances and traverses them through production
  animation code. Its checked-in snapshots own every 50 ms frame for all
  single-step Down/Up transitions and full long-press Down traversal under all
  three vertical strategies, plus all real `HorizontalRow` Right/Left
  cell-to-cell trajectories. The expanded matrix covers all nine interactive
  rig rows with real row classes and all 12 strategy/tab-specific long-press
  trajectories after sticky-header selection and relayout. It also drives a
  held Down through `NativeKeyInputSequencer` and `CollectionView.onInputEvent`
  while the initial press animation is active, retains per-frame focus target,
  row-local cursor, indicator geometry/visibility, sticky state, and layout
  state, and directly verifies the settled boundary, indicator visibility, and
  absence of stale sticky rows;
- `sticky-mixed.contract.test.ts` protects the fixture and approved values.

Shared capture schema, runtime artifact comparison, agent policy, and workflow
documentation live one level above this directory.

Browser source data is collected by the framework-owned deterministic host and
capture runner. Run from `hosanna-ui`:

```bash
cd /path/to/hosanna-ui
npm run test:collection-view-contracts:full -- \
  --rig=sticky-rows-vertical-floating
```

Before launch, the runner materializes a disposable app from the private rig
package and installs the current framework checkout into it. It captures 230
browser scenarios, compares them with approved contracts, and removes the
disposable runtime after execution.

Do not update approved values after a failure without explicit human review.
