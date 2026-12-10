import type { GeometryContract } from '../geometry-contract';

/** Approved immediately after deterministic bootstrap, before CV focus/scroll. */
export const floatingInitialContract: GeometryContract = {
  strategy: 'floating',
  scenario: 'initial',
  focusedIndices: [0, 0],
  virtualY: 0,
  targetVirtualY: 0,
  isAnimating: false,
  visibleRange: [0, 7],
  stickyRowIndices: [],
  rows: [
    {
      rowIndex: 0,
      rowLabel: '0-horz',
      isSticky: false,
      translation: [0, 0],
      cells: [{ cellIndex: 0, translation: [-5000, -5000] }],
    },
    {
      rowIndex: 1,
      rowLabel: '1-header',
      isSticky: false,
      translation: [0, 891],
      cells: [
        { cellIndex: 0, translation: [255, 942] },
        { cellIndex: 1, translation: [654, 942] },
        { cellIndex: 2, translation: [1053, 942] },
        { cellIndex: 3, translation: [1452, 942] },
      ],
    },
  ],
};

/** Approved from the settled deterministic web runtime, 2026-07-12. */
export const floatingSingleDownContract: GeometryContract = {
  strategy: 'floating',
  scenario: 'single-down',
  focusedIndices: [1, 0],
  virtualY: 791,
  targetVirtualY: 791,
  isAnimating: false,
  visibleRange: [0, 4],
  stickyRowIndices: [1],
  focusIndicator: { translation: [259, 155], size: [376, 82], visible: true },
  rows: [
    {
      rowIndex: 1,
      rowLabel: '1-header',
      isSticky: true,
      translation: [0, 100],
      cells: [
        { cellIndex: 0, translation: [255, 151] },
        { cellIndex: 1, translation: [654, 151] },
        { cellIndex: 2, translation: [1053, 151] },
        { cellIndex: 3, translation: [1452, 151] },
      ],
    },
    {
      rowIndex: 2,
      rowLabel: 'supplements',
      isSticky: false,
      translation: [0, 313],
      cells: [
        { cellIndex: 0, translation: [208, 363] },
        { cellIndex: 1, translation: [622, 363] },
        { cellIndex: 2, translation: [1036, 363] },
        { cellIndex: 3, translation: [1450, 363] },
        { cellIndex: 4, translation: [208, 609] },
        { cellIndex: 5, translation: [622, 609] },
        { cellIndex: 6, translation: [1036, 609] },
        { cellIndex: 7, translation: [1450, 609] },
        { cellIndex: 8, translation: [208, 855] },
        { cellIndex: 9, translation: [622, 855] },
        { cellIndex: 10, translation: [1036, 855] },
        { cellIndex: 11, translation: [1450, 855] },
        { cellIndex: 12, translation: [208, 1101] },
        { cellIndex: 13, translation: [622, 1101] },
        { cellIndex: 14, translation: [1036, 1101] },
      ],
    },
  ],
};

/** Fixed has the same bootstrap geometry before focus-driven scrolling begins. */
export const fixedInitialContract: GeometryContract = {
  ...floatingInitialContract,
  strategy: 'fixed',
};

/** Approved Fixed first-Down checkpoint from the deterministic web runtime. */
export const fixedSingleDownContract: GeometryContract = {
  ...floatingSingleDownContract,
  strategy: 'fixed',
  virtualY: 792,
  targetVirtualY: 792,
  rows: floatingSingleDownContract.rows.map((row) => row.rowIndex !== 2 ? row : ({
    ...row,
    translation: [0, 312],
    cells: row.cells.map((cell) => ({
      ...cell,
      translation: [cell.translation[0], cell.translation[1] - 1],
    })),
  })),
};

/** Hybrid has the same bootstrap geometry before focus-driven scrolling begins. */
export const hybridInitialContract: GeometryContract = {
  ...floatingInitialContract,
  strategy: 'hybrid',
};

/** Hybrid matches the approved Fixed sticky-header checkpoint for first Down. */
export const hybridSingleDownContract: GeometryContract = {
  ...fixedSingleDownContract,
  strategy: 'hybrid',
};

/** Approved from a real 3000ms SendKeyEvent Down hold followed by key-up. */
export const floatingLongPressDownContract: GeometryContract = {
  strategy: 'floating',
  scenario: 'long-press-down',
  focusedIndices: [9, 8],
  virtualY: 2422,
  targetVirtualY: 2422,
  isAnimating: false,
  visibleRange: [7, 9],
  stickyRowIndices: [],
  stickyLifecycle: [[], [1], []],
  focusIndicator: { translation: [212, 718], size: [376, 208], visible: true },
  rows: [{
    rowIndex: 9,
    rowLabel: '6-grid',
    isSticky: false,
    translation: [0, 132],
    cells: [
      { cellIndex: 0, translation: [208, 222] },
      { cellIndex: 1, translation: [622, 222] },
      { cellIndex: 2, translation: [1036, 222] },
      { cellIndex: 3, translation: [1450, 222] },
      { cellIndex: 4, translation: [208, 468] },
      { cellIndex: 5, translation: [622, 468] },
      { cellIndex: 6, translation: [1036, 468] },
      { cellIndex: 7, translation: [1450, 468] },
      { cellIndex: 8, translation: [208, 714] },
      { cellIndex: 9, translation: [622, 714] },
      { cellIndex: 10, translation: [1036, 714] },
      { cellIndex: 11, translation: [1450, 714] },
    ],
  }],
};

/** Approved from the same 3000ms raw hold with Fixed vertical focus. */
export const fixedLongPressDownContract: GeometryContract = {
  strategy: 'fixed',
  scenario: 'long-press-down',
  focusedIndices: [9, 8],
  virtualY: 2785,
  targetVirtualY: 2785,
  isAnimating: false,
  visibleRange: [8, 9],
  stickyRowIndices: [],
  stickyLifecycle: [[], [1], []],
  focusIndicator: { translation: [212, 355], size: [376, 208], visible: true },
  rows: [{
    rowIndex: 9,
    rowLabel: '6-grid',
    isSticky: false,
    translation: [0, -231],
    cells: [
      { cellIndex: 0, translation: [208, -141] },
      { cellIndex: 1, translation: [622, -141] },
      { cellIndex: 2, translation: [1036, -141] },
      { cellIndex: 3, translation: [1450, -141] },
      { cellIndex: 4, translation: [208, 105] },
      { cellIndex: 5, translation: [622, 105] },
      { cellIndex: 6, translation: [1036, 105] },
      { cellIndex: 7, translation: [1450, 105] },
      { cellIndex: 8, translation: [208, 351] },
      { cellIndex: 9, translation: [622, 351] },
      { cellIndex: 10, translation: [1036, 351] },
      { cellIndex: 11, translation: [1450, 351] },
    ],
  }],
};

/** Hybrid reaches the same settled floating boundary as Floating for this hold. */
export const hybridLongPressDownContract: GeometryContract = {
  ...floatingLongPressDownContract,
  strategy: 'hybrid',
};
