export const seasonStrategies = ['floating', 'fixed', 'hybrid'] as const;
export const seasonVariants = [
  ['empty', [0, 0]],
  ['films', [2, 0]],
  ['seasons-season-1', [4, 0]],
  ['seasons-season-2', [4, 1]],
  ['seasons-season-3', [4, 2]],
  ['related', [2, 2]],
  ['categories', [2, 3]],
] as const;
export const seasonGroups = { main: 'tabItems', secondary: 'tabItemsSecondary' } as const;

const items = (rowId: string, count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `${rowId}-item-${index}` }));

export function createSeasonRows() {
  return [
    { id: 'hero', settingsKey: 'rows.hero', items: [] },
    { id: 'row-featured-movies', settingsKey: 'rows.largeCard', items: items('movie', 6) },
    {
      id: 'row-tabs', settingsKey: 'rows.tabsHeaderMain',
      settings: { tabGroupSelector: true, tabGroupName: seasonGroups.main, defaultSelectedTab: 'row-films' },
      items: [
        { id: 'tab-1', tabId: 'row-films' },
        { id: 'tab-2', tabId: 'row-seasons' },
        { id: 'tab-3', tabId: 'row-related-collections' },
        { id: 'tab-4', tabId: 'row-categories-with-collection-is-in' },
      ],
    },
    { id: 'row-films', settingsKey: 'rows.tabsContentMain', settings: { parentTabGroupName: seasonGroups.main }, items: items('action', 16) },
    {
      id: 'row-seasons', settingsKey: 'rows.tabsHeaderSecondary',
      settings: {
        parentTabGroupName: seasonGroups.main, tabGroupSelector: true,
        tabGroupName: seasonGroups.secondary, defaultSelectedTab: 'row-season-1',
      },
      items: [
        { id: 'comedy-1', tabId: 'row-season-1' },
        { id: 'comedy-2', tabId: 'row-season-2' },
        { id: 'comedy-3', tabId: 'row-season-3' },
      ],
    },
    { id: 'row-related-collections', settingsKey: 'rows.tabsContentMain', settings: { parentTabGroupName: seasonGroups.main }, items: items('doc', 4) },
    { id: 'row-categories-with-collection-is-in', settingsKey: 'rows.tabsContentMain', settings: { parentTabGroupName: seasonGroups.main }, items: items('category', 4) },
    { id: 'row-season-1', settingsKey: 'rows.tabsContentSecondary', settings: { parentTabGroupName: seasonGroups.secondary }, items: items('secondary-1', 4) },
    { id: 'row-season-2', settingsKey: 'rows.tabsContentSecondary', settings: { parentTabGroupName: seasonGroups.secondary }, items: items('secondary-2', 4) },
    { id: 'row-season-3', settingsKey: 'rows.tabsContentSecondary', settings: { parentTabGroupName: seasonGroups.secondary }, items: items('secondary-3', 1) },
  ];
}
