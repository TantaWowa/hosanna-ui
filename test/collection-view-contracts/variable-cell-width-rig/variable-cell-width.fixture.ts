export const variableRows = [
  ['non-dynamic-3-items-fixed', 'fixed', 3],
  ['non-dynamic-6-items-floating', 'floating', 6],
  ['non-dynamic-9-items-fixed', 'fixed', 9],
  ['non-dynamic-12-items-floating', 'floating', 12],
  ['dynamic-eager-fixed', 'fixed', 100],
  ['dynamic-eager-floating', 'floating', 100],
  ['dynamic-lazy-fixed', 'fixed', 100],
  ['dynamic-lazy-floating', 'floating', 100],
] as const;

export const variableRowSettings = {
  cellSize: [384, 90], spacing: 15, contentOffset: [255, 0], viewportWidth: 1920,
  floatingFocusAreaWidth: 1800, height: 150, screenPosition: [0, 90], isVariableWidth: true,
  headerSettings: { headerAppearance: 'onTop', height: 51 },
  focusSettings: { feedbackOffsets: [4, 4, -4, -4], horizAnimSettings: 'fixed' },
} as const;

export function createVariableRows() {
  return variableRows.map(([id, focusStyle, count]) => ({
    id,
    settingsKey: focusStyle === 'fixed'
      ? 'rows.textDataSourceVariableWidth'
      : 'rows.textDataSourceVariableWidthFloating',
    items: Array.from({ length: count }, (_, index) => ({
      id: `${id}-item-${index}`,
      title: `Item ${index + 1} - ${'N'.repeat(index % 2 === 0 ? 10 : 5)}`,
    })),
  }));
}

export function deterministicWidths(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index % 2 === 0 ? 420 + (index % 5) : 302 + (index % 7));
}

export function positionsForWidths(widths: readonly number[]): number[] {
  let x = 0;
  return widths.map((width) => {
    const current = x;
    x += width + 15;
    return current;
  });
}
