export const horizontalRows = [
  ['row-1-fixed', 'rows.regular', 'fixed', 10],
  ['row-2-floating', 'rows.floatingWithDefaultHeight', 'floating', 10],
  ['row-3-hybrid', 'rows.hybrid', 'hybrid', 10],
  ['row-4-hybrid-variable-width', 'rows.hybridVariableWidth', 'hybrid', 10],
  ['row-5-hybrid', 'rows.hybrid', 'hybrid', 4],
  ['row-6-hybrid-variable-width', 'rows.hybridVariableWidth', 'hybrid', 2],
  ['row-7-fixed', 'rows.regular', 'fixed', 10],
  ['row-8-floating', 'rows.floatingWithDefaultHeight', 'floating', 10],
  ['row-9-fixed', 'rows.regular', 'fixed', 10],
] as const;

export const horizontalSettings = {
  cellSize: [384, 216], spacing: 15, contentOffset: [255, 0], viewportWidth: 1920,
  floatingFocusAreaWidth: 1800, height: 285, screenPosition: [0, 90],
  headerSettings: { headerAppearance: 'none' },
  focusSettings: { feedbackOffsets: [4, 4, -4, -4], horizAnimSettings: 'floating' },
} as const;
