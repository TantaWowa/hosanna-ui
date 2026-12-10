import type { ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';

export interface ContractItem {
  id: string;
  title: string;
  imageUrl: string;
  text?: string;
  tabId?: string;
}

const imageUrl = 'pkg:/assets/images/fallback.png';

function items(rowId: string, count: number): ContractItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${rowId}-item-${index}`,
    title: `Item ${index}`,
    imageUrl,
  }));
}

export const stickyMixedRows: ICollectionViewDataSourceRow<{ label: string }, ContractItem>[] = [
  { id: '0-horz', settingsKey: 'rows.heroStickyRowsRig', items: [], data: { label: '0-horz' } },
  {
    id: '1-header',
    settingsKey: 'rows.tabsHeaderStickyRowsRig',
    items: [
      { id: 'supplementsTab', title: 'Supplements', text: 'Supplements', tabId: 'supplements', imageUrl },
      { id: 'collectionsTab', title: 'Collections', text: 'Collections', tabId: 'collections', imageUrl },
      { id: 'categoriesTab', title: 'Categories', text: 'Categories', tabId: 'categories', imageUrl },
      { id: 'relatedTab', title: 'Related', text: 'Related', tabId: 'related', imageUrl },
    ],
    data: { label: '1-header' },
    focusTriggers: ['ds://selectTabItem:stickyRowsTabItems'],
  },
  { id: 'supplements', settingsKey: 'rows.gridTabsContentStickyRowsRig', items: items('supplements', 15), data: { label: 'supplements' } },
  { id: 'collections', settingsKey: 'rows.horizontalTabsContentStickyRowsRig', items: items('collections', 15), data: { label: 'collections' } },
  { id: 'categories', settingsKey: 'rows.gridTabsContentStickyRowsRig', items: items('categories', 15), data: { label: 'categories' } },
  { id: 'related', settingsKey: 'rows.horizontalTabsContentStickyRowsRig', items: items('related', 15), data: { label: 'related' } },
  { id: '3-horz', settingsKey: 'rows.regular', items: items('3-horz', 12), data: { label: '3-horz' } },
  { id: '4-list', settingsKey: 'rows.list', items: items('4-list', 3), data: { label: '4-list' } },
  { id: '5-horz', settingsKey: 'rows.regular', items: items('5-horz', 12), data: { label: '5-horz' } },
  { id: '6-grid', settingsKey: 'rows.grid', items: items('6-grid', 12), data: { label: '6-grid' } },
];
