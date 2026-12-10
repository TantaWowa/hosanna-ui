import type { Point, RuntimeGeometryCapture } from '../geometry-contract';

export interface ProgrammaticNavigationContract {
  strategy: RuntimeGeometryCapture['strategy'];
  method: 'jumpToRow' | 'scrollToRow';
  target: Point;
  focusedIndices: Point;
  virtualY: number;
  visibleRange: Point;
  stickyRowIndices: number[];
  targetRowRenderY: number;
}

export type ScrollTrajectoryFrame = readonly [
  phase: 'forward' | 'backward', elapsedMs: number, virtualY: number,
  focusedRow: number, nextRow: number, firstVisibleRow: number,
  lastVisibleRow: number, stickyRowIndices: readonly number[],
  headerRenderY: number, targetRowRenderY: number, isAnimating: boolean,
];

/**
 * Human-approved final states for direct CollectionView navigation. A direct
 * jump intentionally differs from reaching the same Grid item through repeated
 * Down presses: it positions the requested item using the strategy's jump path.
 */
export const programmaticNavigationContracts: ProgrammaticNavigationContract[] = [
  { strategy: 'floating', method: 'jumpToRow', target: [2, 8], focusedIndices: [2, 8], virtualY: 412, visibleRange: [0, 5], stickyRowIndices: [1], targetRowRenderY: 692 },
  { strategy: 'fixed', method: 'jumpToRow', target: [2, 8], focusedIndices: [2, 8], virtualY: 1104, visibleRange: [1, 9], stickyRowIndices: [1], targetRowRenderY: 0 },
  { strategy: 'hybrid', method: 'jumpToRow', target: [2, 8], focusedIndices: [2, 8], virtualY: 1104, visibleRange: [1, 9], stickyRowIndices: [1], targetRowRenderY: 0 },
  { strategy: 'floating', method: 'scrollToRow', target: [2, 0], focusedIndices: [2, 0], virtualY: 412, visibleRange: [0, 5], stickyRowIndices: [1], targetRowRenderY: 692 },
  { strategy: 'fixed', method: 'scrollToRow', target: [2, 0], focusedIndices: [2, 0], virtualY: 1104, visibleRange: [1, 9], stickyRowIndices: [1], targetRowRenderY: 0 },
  { strategy: 'hybrid', method: 'scrollToRow', target: [2, 0], focusedIndices: [2, 0], virtualY: 1104, visibleRange: [1, 9], stickyRowIndices: [1], targetRowRenderY: 0 },
];

const floatingScrollToRowTrajectory: readonly ScrollTrajectoryFrame[] = [
  ['forward', 50, 395.5, 0, 1, 0, 8, [], 495.5, 708.5, true],
  ['forward', 100, 791, 1, 2, 0, 7, [], 100, 313, true],
  ['forward', 150, 791, 1, 2, 0, 7, [], 100, 313, true],
  ['forward', 200, 412, 2, 2, 0, 5, [1], 0, 692, false],
  ['backward', 50, 651.5, 2, 1, 0, 5, [1], 0, 452.5, true],
  ['backward', 100, 891, 1, 0, 0, 7, [], 0, 213, true],
  ['backward', 150, 445.5, 1, 0, 0, 7, [], 445.5, 658.5, true],
  ['backward', 200, 0, 0, 0, 0, 7, [], 891, 1104, false],
];

const fixedAndHybridScrollToRowTrajectory: readonly ScrollTrajectoryFrame[] = [
  ['forward', 50, 396, 0, 1, 0, 8, [], 495, 708, true],
  ['forward', 100, 792, 1, 2, 0, 7, [], 99, 312, true],
  ['forward', 150, 948, 1, 2, 0, 7, [], -57, 156, true],
  ['forward', 200, 1104, 2, 2, 1, 9, [1], 0, 0, false],
  ['backward', 50, 948, 2, 1, 1, 9, [1], 0, 156, true],
  ['backward', 100, 792, 1, 0, 0, 6, [], 99, 312, true],
  ['backward', 150, 396, 1, 0, 0, 6, [], 495, 708, true],
  ['backward', 200, 0, 0, 0, 0, 7, [], 891, 1104, false],
];

export const scrollToRowTrajectoryContracts = {
  floating: floatingScrollToRowTrajectory,
  fixed: fixedAndHybridScrollToRowTrajectory,
  hybrid: fixedAndHybridScrollToRowTrajectory,
} as const;
