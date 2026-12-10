// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewStickyRowsHybridLongPressRigViewStruct, CollectionViewStickyRowsHybridLongPressRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStickyRowsHybridLongPressRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewStickyRowsHybridLongPressRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStickyRowsHybridLongPressRig-generated-struct';
export { CollectionViewStickyRowsHybridLongPressRigViewStruct, CollectionViewStickyRowsHybridLongPressRig };
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow, VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('CollectionViewStickyRowsHybridLongPressRig')
export class CollectionViewStickyRowsHybridLongPressRigView extends BaseExampleScreenView<CollectionViewStickyRowsHybridLongPressRigState> {
  @state private dataSource = new CollectionViewDataSource([]);
  @state private selectedVerticalFocusAnimationTypeIndex = 2;
  @state private verticalFocusAnimationType = VerticalFocusAnimationType.Hybrid;
  @state private isDropdownOpen: boolean = false;

  private collectionViewId = 'collectionView-sticky-hybrid-long-press';
  private controlsHeight: number = 60;
  private controlWidth: number = 420;
  private verticalFocusAnimationTypeItems: IComboBoxItem[] = [
    { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
    { label: 'Floating', value: VerticalFocusAnimationType.Floating },
    { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
  ];

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [
      this.makeHeaderRow('1-header'),
      this.makeTabsContentRow('supplements', 'rows.gridTabsContentStickyRowsRig'),
      this.makeTabsContentRow('collections', 'rows.horizontalTabsContentStickyRowsRig'),
      this.makeTabsContentRow('categories', 'rows.gridTabsContentStickyRowsRig'),
      this.makeTabsContentRow('related', 'rows.horizontalTabsContentStickyRowsRig'),
    ];
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          Label({
            text: 'Choose Vertical Focus Animation Type: ',
            verticalAlignment: SGVerticalAlignment.Center,
            height: this.controlsHeight,
          }),

          ComboBox({
            id: 'verticalFocusAnimationTypeComboBox',
            width: this.controlWidth,
            height: this.controlsHeight,
            selectedIndex: this.selectedVerticalFocusAnimationTypeIndex,
            items: this.verticalFocusAnimationTypeItems,
            placeholder: 'Vertical focus animation',
            isDropdownOpen: this.isDropdownOpen,
            maxVisibleItems: this.verticalFocusAnimationTypeItems.length,
            styleKey: 'controls.ComboBox.default',
          })
            .onSelectionChange((event: ComboBoxEvent) => {
              this.setVerticalFocusAnimationType(event.index);
              this.isDropdownOpen = false;
            }),
        ])
          .itemSpacing(12)
          .height(this.controlsHeight)
          .vertAlignment(SGVerticalAlignment.Center),

        Group([
          CollectionView({
            id: this.collectionViewId,
            verticalFocusAnimationType: this.verticalFocusAnimationType,
            dataSource: this.dataSource,
            floatingFocusAreaHeight: 1080 - this.controlsHeight,
            viewportHeight: 1080 - this.controlsHeight,
          })
        ])
          .clippingRect([0, 0, 1920, 1080])
      ])
    ];
  }

  private setVerticalFocusAnimationType(index: number): void {
    const item = this.verticalFocusAnimationTypeItems[index];
    if (!item) {
      return;
    }
    this.selectedVerticalFocusAnimationTypeIndex = index;
    this.verticalFocusAnimationType = item.value as VerticalFocusAnimationType;
  }

  private makeHeaderRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; text: string; tabId: string; imageUrl: string }> {
    const tabItems = [
      { id: 'supplementsTab', title: 'Supplements', text: 'Supplements', tabId: 'supplements', imageUrl: 'https://via.assets.so/movie.png?id=0&q=95&w=360&h=360' },
      { id: 'collectionsTab', title: 'Collections', text: 'Collections', tabId: 'collections', imageUrl: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360' },
      { id: 'categoriesTab', title: 'Categories', text: 'Categories', tabId: 'categories', imageUrl: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360' },
      { id: 'relatedTab', title: 'Related', text: 'Related', tabId: 'related', imageUrl: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360' },
    ];

    return {
      id,
      settingsKey: 'rows.tabsHeaderStickyRowsRig',
      settingsOverrides: {
        defaultSelectedTab: 'supplements',
      },
      items: tabItems,
      data: { label: id },
      focusTriggers: ['ds://selectTabItem:stickyRowsTabItems'],
    };
  }

  private makeTabsContentRow(id: string, settingsKey: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    return {
      id,
      settingsKey,
      items: this.makeItems(50),
      data: { label: id },
    };
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({
        id: `item-${i}-${hs_GetRandomUUID()}`,
        title: `Item ${i}`,
        imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360`,
      });
    }
    return items;
  }
}
