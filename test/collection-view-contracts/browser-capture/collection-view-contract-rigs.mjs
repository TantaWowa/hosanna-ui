export const defaultContractRigId = 'sticky-rows-vertical-floating';

const seasonStrategies = ['floating', 'fixed', 'hybrid'];
const seasonSelections = [
  { main: 'films' },
  { main: 'seasons', secondary: 'season-1' },
  { main: 'seasons', secondary: 'season-2' },
  { main: 'seasons', secondary: 'season-3' },
  { main: 'related' },
  { main: 'categories' },
];
const seasonJourneys = ['initial', 'long-press-down', 'vertical-traversal', 'horizontal-traversal'];
const seasonCaptureCases = seasonStrategies.flatMap((strategy) => [
  {
    variant: 'empty',
    strategy,
    journey: 'initial',
    launchArgs: { cvContractStrategy: strategy, cvContractSeasonData: 'empty' },
  },
  ...seasonSelections.flatMap((selection) => seasonJourneys.map((journey) => ({
    variant: selection.secondary ? `${selection.main}-${selection.secondary}` : selection.main,
    strategy,
    journey,
    tab: selection.main,
    secondary: selection.secondary,
    launchArgs: { cvContractStrategy: strategy, cvContractSeasonData: 'loaded' },
    prepareArgs: [
      `--main=${selection.main}`,
      ...(selection.secondary ? [`--secondary=${selection.secondary}`] : []),
    ],
  }))),
]);
const hybridStickyTabs = ['supplements', 'collections', 'categories', 'related'];
const hybridStickyJourneys = ['initial', 'long-press-down', 'vertical-traversal', 'horizontal-traversal'];
const hybridStickyCaptureCases = ['floating', 'fixed', 'hybrid'].flatMap((strategy) => [
  ...hybridStickyTabs.flatMap((tab, tabIndex) => hybridStickyJourneys.map((journey) => ({
    variant: tab,
    strategy,
    journey,
    tab,
    launchArgs: { cvContractStrategy: strategy },
    prepareArgs: ['--down=1', `--right=${tabIndex}`],
  }))),
  {
    variant: 'supplements',
    strategy,
    journey: 'repeat-long-press-composed',
    tab: 'supplements',
    launchArgs: { cvContractStrategy: strategy },
    prepareArgs: ['--down=1', '--right=0'],
    captureArgs: ['--focus-indicator-source=poster'],
  },
]);

export const collectionViewContractRigs = {
  [defaultContractRigId]: {
    originalName: 'CollectionViewStickyRowsVerticalFloatingRig',
    launchStrategyArg: 'cvContractStrategy',
    artifact: '/tmp/cv-contract-capture.json',
    scenarios: [
      ['floating', 'initial'],
      ['floating', 'single-down'],
      ['floating', 'long-press-down'],
      ['fixed', 'initial'],
      ['fixed', 'single-down'],
      ['fixed', 'long-press-down'],
      ['hybrid', 'initial'],
      ['hybrid', 'single-down'],
      ['hybrid', 'long-press-down'],
    ],
  },
  'vertical-focus-strategies': {
    originalName: 'VerticalFocusStrategiesRig',
    fixture: 'vertical-focus-strategies',
    artifact: '/tmp/cv-vertical-focus-strategies-capture.json',
    collectionViewId: 'VerticalFocusStrategiesRig',
    entryKeyCount: 1,
    captureProfile: 'strategy-row-count',
    strategies: ['floating', 'fixed', 'hybrid'],
    rowCounts: [1, 2, 10],
    journeys: ['initial', 'single-down', 'long-press-down', 'vertical-traversal', 'horizontal-traversal', 'programmatic'],
    scenarios: [],
  },
  'horizontal-focus-strategies': {
    originalName: 'HorizontalFocusStrategiesRig',
    fixture: 'horizontal-focus-strategies',
    artifact: '/tmp/cv-horizontal-focus-strategies-capture.json',
    collectionViewId: 'collectionView',
    entryKeyCount: 0,
    captureProfile: 'journeys',
    strategies: ['mixed-horizontal'],
    variants: ['default'],
    journeys: ['initial', 'vertical-traversal', 'horizontal-traversal'],
    scenarios: [],
  },
  'variable-cell-width': {
    originalName: 'VariableCellWidthRig',
    fixture: 'variable-cell-width',
    artifact: '/tmp/cv-variable-cell-width-capture.json',
    collectionViewId: 'collectionView',
    entryKeyCount: 0,
    captureProfile: 'journeys',
    strategies: ['mixed-horizontal'],
    variants: ['deterministic-static'],
    journeys: ['initial', 'vertical-traversal', 'horizontal-traversal'],
    scenarios: [],
  },
  'season-list': {
    originalName: 'SeasonListRig',
    fixture: 'season-list',
    artifact: '/tmp/cv-season-list-capture.json',
    collectionViewId: 'collectionView',
    entryKeyCount: 0,
    captureProfile: 'configured-journeys',
    captureCases: seasonCaptureCases,
    prepareScript: 'prepare-season-list-contract.mjs',
    scenarios: [],
  },
  'sticky-rows-hybrid-long-press': {
    originalName: 'CollectionViewStickyRowsHybridLongPressRig',
    fixture: 'sticky-rows-hybrid-long-press',
    artifact: '/tmp/cv-sticky-rows-hybrid-long-press-capture.json',
    collectionViewId: 'collectionView-sticky-hybrid-long-press',
    entryKeyCount: 0,
    captureProfile: 'configured-journeys',
    captureCases: hybridStickyCaptureCases,
    prepareScript: 'prepare-collection-view-tab.mjs',
    scenarios: [],
  },
  'long-press-interior-stop': {
    originalName: 'CollectionViewSupplementaryViewsRig',
    fixture: 'long-press-interior-stop',
    artifact: '/tmp/cv-long-press-interior-stop-candidate.json',
    collectionViewId: 'longPressInteriorStopCollection',
    entryKeyCount: 0,
    captureProfile: 'journeys',
    captureArgs: ['--include-trajectory=false', '--include-focus-slot-trajectory=true'],
    launchStrategyArg: 'cvContractStrategy',
    strategies: ['fixed', 'floating', 'hybrid'],
    variants: ['mixed-header-row-types'],
    journeys: [
      'initial',
      'vertical-traversal',
      'long-press-down',
      'long-press-up',
      'long-press-down-interior-stop',
      'long-press-up-interior-stop',
      'long-press-down-from-header',
      'grid-interior-up',
      'list-interior-up',
      'rapid-down',
      'rapid-up',
    ],
    scenarios: [],
  },
  'vertical-sticky-focus-rect': {
    originalName: 'CollectionViewVerticalStickyFocusRectRig',
    fixture: 'vertical-sticky-focus-rect',
    artifact: '/tmp/cv-vertical-sticky-focus-rect-capture.json',
    collectionViewId: 'verticalStickyFocusRectCollection',
    entryKeyCount: 0,
    captureProfile: 'journeys',
    captureArgs: ['--focus-indicator-source=poster', '--include-trajectory=false'],
    launchStrategyArg: 'cvContractStrategy',
    strategies: ['fixed', 'floating', 'hybrid'],
    variants: ['continuous-sticky'],
    journeys: ['initial', 'vertical-traversal'],
    scenarios: [],
  },
};

export const getContractRig = (id) => {
  const rig = collectionViewContractRigs[id];
  if (!rig) {
    throw new Error(`Unknown contract rig "${id}". Available rigs: ${Object.keys(collectionViewContractRigs).join(', ')}`);
  }
  return rig;
};
