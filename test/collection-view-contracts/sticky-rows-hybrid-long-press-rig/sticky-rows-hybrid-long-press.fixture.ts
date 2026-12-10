export const hybridStickyStrategies = ['floating', 'fixed', 'hybrid'] as const;
export const hybridStickyTabs = ['supplements', 'collections', 'categories', 'related'] as const;

export function createHybridStickyRows() {
  return [
    {
      id: '1-header', settingsKey: 'rows.tabsHeaderStickyRowsRig',
      items: hybridStickyTabs.map((tab) => ({ id: `${tab}Tab`, tabId: tab, title: tab })),
    },
    ...hybridStickyTabs.map((id, index) => ({
      id,
      settingsKey: index % 2 === 0
        ? 'rows.gridTabsContentStickyRowsRig'
        : 'rows.horizontalTabsContentStickyRowsRig',
      items: Array.from({ length: 50 }, (_, itemIndex) => ({
        id: `${id}-item-${itemIndex}`, title: `Item ${itemIndex}`,
      })),
    })),
  ];
}
