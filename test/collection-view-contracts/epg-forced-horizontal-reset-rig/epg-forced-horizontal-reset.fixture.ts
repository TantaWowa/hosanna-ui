export const epgTimeHeaderFixture = {
  id: 'epg-time-header',
  itemCount: 144,
  cellSettingsKey: 'cells.epgTimeHeader',
  staleVirtualX: 4500,
  resetVirtualX: 0,
  settings: {
    rowType: 'HorizontalRow',
    height: 39,
    cellSize: [200, 39],
    spacing: 0,
    contentOffset: [240, 0],
    viewportWidth: 1680,
    cellSettingsKey: 'cells.epgTimeHeader',
    headerSettings: { headerAppearance: 'none', height: 0 },
    focusSettings: { hideFocusIndicator: true },
  },
} as const;

export const epgTimeHeaderItemIds = Array.from(
  { length: epgTimeHeaderFixture.itemCount },
  (_, index) => `epg-time-${String(index).padStart(3, '0')}`,
);
