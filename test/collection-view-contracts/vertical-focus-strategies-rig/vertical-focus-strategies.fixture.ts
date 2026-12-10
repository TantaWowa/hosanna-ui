export const verticalStrategies = ['floating', 'fixed', 'hybrid'] as const;
export const verticalRowCounts = [1, 2, 10] as const;

export const verticalRowSettings = {
  cellSize: [384, 216],
  spacing: 15,
  contentOffset: [255, 0],
  viewportWidth: 1920,
  floatingFocusAreaWidth: 1800,
  height: 285,
  screenPosition: [0, 100],
  headerSettings: { headerAppearance: 'none' },
  focusSettings: { feedbackOffsets: [4, 4, -4, -4], horizAnimSettings: 'floating' },
} as const;

export function createVerticalRows(count: number) {
  return Array.from({ length: count }, (_, rowIndex) => ({
    id: `row${rowIndex}`,
    settingsKey: 'rows.verticalFloatingWithDefaultHeight',
    items: Array.from({ length: 10 }, (_, itemIndex) => ({
      id: `row${rowIndex}-item-${itemIndex}`,
      title: `Item ${itemIndex}`,
      imageUrl: 'framework-local-fixture',
    })),
  }));
}
