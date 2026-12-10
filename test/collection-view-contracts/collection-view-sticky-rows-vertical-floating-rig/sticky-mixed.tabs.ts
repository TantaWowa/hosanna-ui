import type { Point, RuntimeGeometryCapture } from '../geometry-contract';

export const stickyMixedTabIds = ['supplements', 'collections', 'categories', 'related'] as const;
export type StickyMixedTabId = typeof stickyMixedTabIds[number];

export interface StickyMixedTabContract {
  strategy: RuntimeGeometryCapture['strategy'];
  tab: StickyMixedTabId;
  focusedIndices: Point;
  virtualY: number;
  visibleRange: Point;
  stickyRowIndices: number[];
  hiddenContentRows: boolean[];
  rowYPositions: number[];
  selectedCells: Array<[number, number, number]>;
  followingRowCells: Array<[number, number, number]>;
}

const horizontalCells = (y: number): Array<[number, number, number]> =>
  [208, 622, 1036, 1450, 1864, 2278, 2692].map((x, index) => [index, x, y]);
const gridCells = (firstY: number): Array<[number, number, number]> => {
  const result: Array<[number, number, number]> = [];
  for (let index = 0; index < 15; index++) {
    result.push([index, 208 + (index % 4) * 414, firstY + Math.floor(index / 4) * 246]);
  }
  return result;
};
const followingCells = (y: number): Array<[number, number, number]> =>
  [255, 654, 1053, 1452, 1851, 2250, 2649].map((x, index) => [index, x, y]);

export function getStickyMixedTabContract(
  strategy: RuntimeGeometryCapture['strategy'],
  tabId: StickyMixedTabId,
): StickyMixedTabContract {
  const floatingOffset = strategy === 'floating' ? 1 : 0;
  const tabIndex = stickyMixedTabIds.indexOf(tabId);
  const isGrid = tabId === 'supplements' || tabId === 'categories';
  const contentY = 312 + floatingOffset;
  const isDefaultGrid = tabId === 'supplements';
  const followingY = isDefaultGrid ? 313 : isGrid ? 1337 : 683;
  const rowYPositions = isDefaultGrid
    ? [0, 100, contentY, 0, 0, 0, 313, 651, 0, 0]
    : isGrid
      ? [0, 100, contentY, contentY, contentY, 0, 1337, 651, 1425, 1763]
      : [0, tabId === 'related' && strategy !== 'floating' ? 99 : 100, contentY, contentY, tabId === 'collections' ? 0 : contentY, tabId === 'related' ? contentY : 0, 683, 1021, 1795, 1763];

  if (strategy === 'floating' && !isDefaultGrid) {
    for (const index of isGrid ? [6] : [6, 7, 8]) {
      if (rowYPositions[index] !== 0) rowYPositions[index] += 1;
    }
  }

  return {
    strategy,
    tab: tabId,
    focusedIndices: [1, tabIndex],
    virtualY: strategy === 'floating' ? 791 : 792,
    visibleRange: [0, isDefaultGrid ? 4 : isGrid ? 6 : 8],
    stickyRowIndices: [1],
    hiddenContentRows: stickyMixedTabIds.map((_, index) => index !== tabIndex),
    rowYPositions,
    selectedCells: isGrid ? gridCells(362 + floatingOffset) : horizontalCells(362 + floatingOffset),
    followingRowCells: followingCells(isDefaultGrid ? 364 : followingY + 51 + floatingOffset),
  };
}

export const stickyMixedTabContracts = (['floating', 'fixed', 'hybrid'] as const)
  .flatMap((strategy) => stickyMixedTabIds.map((tabId) => getStickyMixedTabContract(strategy, tabId)));
