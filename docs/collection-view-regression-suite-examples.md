# CollectionView regression suite: examples and reuse

This document shows what the human-maintained CollectionView regression tests look like, what they protect, and how the same structure can be reused for additional scenarios.

The protected test suite lives in `test/collection-view-contracts/`, outside
the framework's regular `src` tree. Those files form a human-owned behavioral
contract and are never distributed as framework runtime source. If a test
fails after an implementation change, we investigate the behavior change
instead of automatically updating the expected values.

The snippets below are intentionally shortened for discussion. The exact executable sources are:

- `sticky-mixed.fixture.ts` for test-owned data;
- `sticky-mixed.contract.test.ts` for approved traversal and geometry contracts;
- `sticky-mixed.collection-view-runtime.contract.test.ts` for tests against the production `CollectionViewView`;
- `sticky-mixed.single-traversal.json` and `sticky-mixed.geometry.ts` for approved checkpoints.

## What is currently covered

The first scenario is based on the sticky/mixed-row CollectionView configuration. The sample rig was used as a behavioral reference, but the tests do not import or run the rig. They own deterministic data for:

- a hero/custom row;
- a sticky tab-header row;
- tab-controlled grid and horizontal rows;
- regular horizontal, list, and grid rows;
- Floating, Fixed, and Hybrid vertical focus strategies;
- single-step Down/Up traversal;
- long-press movement to the lower boundary;
- focus-indicator, row, cell, visibility, scrolling, and sticky-row geometry;
- changing tabs and updating which content row is visible.

## 1. Test-owned fixture

The fixture replaces sample-app dependencies, random IDs, remote assets, and timing-sensitive data with stable values.

```ts
const imageUrl = 'pkg:/assets/images/fallback.png';

function items(rowId: string, count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${rowId}-item-${index}`,
    title: `Item ${index}`,
    imageUrl,
  }));
}

export const stickyMixedRows = [
  { id: '0-horz', settingsKey: 'rows.heroStickyRowsRig', items: [] },
  {
    id: '1-header',
    settingsKey: 'rows.tabsHeaderStickyRowsRig',
    items: [
      { id: 'supplementsTab', tabId: 'supplements', imageUrl },
      { id: 'collectionsTab', tabId: 'collections', imageUrl },
      { id: 'categoriesTab', tabId: 'categories', imageUrl },
      { id: 'relatedTab', tabId: 'related', imageUrl },
    ],
    focusTriggers: ['ds://selectTabItem:stickyRowsTabItems'],
  },
  { id: 'supplements', settingsKey: 'rows.gridTabsContentStickyRowsRig', items: items('supplements', 15) },
  { id: 'collections', settingsKey: 'rows.horizontalTabsContentStickyRowsRig', items: items('collections', 15) },
  { id: '3-horz', settingsKey: 'rows.regular', items: items('3-horz', 12) },
  { id: '4-list', settingsKey: 'rows.list', items: items('4-list', 3) },
  { id: '6-grid', settingsKey: 'rows.grid', items: items('6-grid', 12) },
];
```

Why this is reusable: a new scenario supplies a different deterministic row array while retaining the same runtime setup and geometry-capture approach.

## 2. Traversal contract

This test protects the complete focus path, sticky-header lifecycle, and settled scroll state for all three strategies.

```ts
it('owns every single-step Down and Up traversal checkpoint for all strategies', () => {
  const scenarios = singleTraversalArtifact.scenarios;
  const expectedFocusPath = [
    [1, 0], [2, 0], [2, 4], [2, 8], [2, 12], [6, 0],
    [7, 0], [7, 1], [7, 2], [8, 0], [9, 0], [9, 4], [9, 8],
    [9, 4], [9, 0], [8, 0], [7, 2], [7, 1], [7, 0], [6, 0],
    [2, 12], [2, 8], [2, 4], [2, 0], [1, 0], [0, 0],
  ];

  for (const strategy of ['floating', 'fixed', 'hybrid']) {
    const checkpoints = scenarios.filter((item) => item.strategy === strategy);

    expect(checkpoints).toHaveLength(26);
    expect(checkpoints.map((item) => item.focusedIndices)).toEqual(expectedFocusPath);
    expect(checkpoints.every((item) => !item.isAnimating)).toBe(true);
    expect(checkpoints.every((item) => item.virtualY === item.targetVirtualY)).toBe(true);
  }
});
```

This is more useful than asserting only that a key handler was called. It verifies the externally meaningful result after every move: the selected row/item and the final scroll position.

## 3. Geometry checkpoint

Geometry expectations are explicit and reviewable. The following shortened example represents the state after one Down movement using Floating focus:

```ts
expect(normalizeGeometryCapture({
  strategy: 'floating',
  scenario: 'single-down',
  focusedIndices: [1, 0],
  virtualY: 791,
  targetVirtualY: 791,
  isAnimating: false,
  visibleRange: [0, 4],
  stickyRowIndices: [1],
  focusIndicator: {
    translation: [259, 155],
    size: [376, 82],
    visible: true,
  },
  rows: [
    {
      rowIndex: 1,
      rowLabel: '1-header',
      isSticky: true,
      translation: [0, 100],
      cells: [
        { cellIndex: 0, translation: [255, 151] },
        { cellIndex: 1, translation: [654, 151] },
      ],
    },
  ],
})).toEqual(floatingSingleDownContract);
```

The normalized contract deliberately includes behaviorally relevant state and excludes unstable details such as generated runtime IDs, object identity, mock-call history, and timer IDs.

## 4. Production-class runtime test

The hermetic runtime test constructs the real `CollectionViewView`. Only platform services and rendering boundaries are mocked.

```ts
function createCollectionView(strategyName: StrategyName) {
  const collectionView = new CollectionViewView();
  const rows = createContractRows();

  collectionView.applyStateChanges();
  collectionView.rowSpacing = 10;
  collectionView.floatingFocusAreaHeight = 900;
  collectionView.rows = rows;
  collectionView.virtualY = 0;
  collectionView.targetVirtualY = 0;
  collectionView.focusedIndices = [0, 0];
  collectionView.targetIndices = [0, 0];

  collectionView.verticalFocusAnimationStrategy =
    createVerticalStrategy(strategyName, collectionView);

  return { collectionView, rows };
}
```

This layer proves that the approved contract is produced by CollectionView behavior, rather than by a standalone snapshot transformer.

## 5. Strategy matrix

The same scenario is parameterized instead of copied three times:

```ts
it.each(['floating', 'fixed', 'hybrid'] as const)(
  '%s follows every approved single-step Down/Up target',
  (strategy) => {
    const { collectionView } = createCollectionView(strategy);

    for (const checkpoint of approvedCheckpoints(strategy)) {
      moveOneStep(collectionView, checkpoint.direction);
      settle(collectionView);

      expect(captureGeometry(collectionView)).toEqual(checkpoint);
    }
  }
);
```

The fixture and user journey stay the same; only the strategy and its approved geometry vary. This makes differences between strategies visible without duplicating setup.

## How to reuse this structure

For another CollectionView configuration:

1. Create a new scenario directory under `test/collection-view-contracts` after explicit human approval.
2. Add deterministic fixture data owned by that scenario. Do not import a sample rig.
3. Identify a small set of meaningful journeys, such as initial layout, repeated horizontal movement, vertical traversal, a direct jump, tab selection, or entering/leaving a custom row.
4. Capture normalized checkpoints containing focus, scroll, visibility, sticky rows, focus-indicator geometry, and relevant row/cell positions.
5. Review and approve those checkpoints as the human-maintained contract.
6. Run the same journey against the real `CollectionViewView` with only environmental dependencies mocked.
7. Parameterize strategy variants where the fixture and journey are shared.

A useful folder shape is:

```text
test/collection-view-contracts/
  new-scenario-rig/
    new-scenario.fixture.ts
    new-scenario.geometry.ts
    new-scenario.fixture.test.ts
    new-scenario.contract.test.ts
    README.md
```

The `*-rig/**/*.contract.test.ts` convention is intentional:
`npm run test:collection-view-contracts:runtime` discovers those executable
contracts automatically. Fixture-only, schema-only, and browser-artifact-only
tests must use another suffix such as `*.fixture.test.ts` or live outside a
`*-rig` directory.

## Example extensions

The same framework can be reused for:

- a long horizontal row under Fixed, Floating, and Hybrid horizontal strategies;
- `jumpToRow` or `scrollToRow` into an initially invisible grid item;
- focus transfer into and out of a `CustomViewRow`;
- partially visible rows or cells at viewport boundaries;
- variable-width cells;
- first/last item boundary behavior;
- data-source changes that add, remove, hide, or reveal rows.

## Interpreting a failure

A failure means the current CollectionView behavior differs from the approved contract. The expected workflow is:

1. Inspect the focused indices, scroll position, visible rows, sticky state, and geometry diff.
2. Decide whether the implementation introduced a regression or an intentional behavior change.
3. Fix the implementation when it is a regression.
4. Change the protected contract only when a human explicitly approves the new behavior.

The contract must not be regenerated merely to make CI green.
