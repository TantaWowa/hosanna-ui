// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewStickyRowsVerticalFloatingRigViewStruct, CollectionViewStickyRowsVerticalFloatingRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStickyRowsVerticalFloatingRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewStickyRowsVerticalFloatingRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewStickyRowsVerticalFloatingRig-generated-struct';
export { CollectionViewStickyRowsVerticalFloatingRigViewStruct, CollectionViewStickyRowsVerticalFloatingRig };
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow, VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';

/**
 * CollectionViewStickyRowsVerticalFloatingRig - Test rig for sticky row behavior in CollectionView
 *
 * Goal: Demonstrate and test sticky row functionality where certain rows remain
 * visible at the top of the viewport while scrolling through other content.
 *
 * Examined Features:
 * - Sticky row configuration (header rows, tab content rows)
 * - Sticky row behavior during vertical scrolling
 * - Mixed row types with sticky rows (hero, header, grid, horizontal, list)
 * - Tab content rows with sticky behavior
 * - Focus navigation with sticky rows present
 * - Sticky row z-index and layering
 *
 * Expected Behavior:
 * - Sticky rows should remain visible at top when scrolling
 * - Other rows should scroll normally beneath sticky rows
 * - Focus should navigate correctly with sticky rows present
 * - Sticky rows should maintain proper z-index layering
 * - Tab content rows should stick appropriately
 * - No visual glitches when rows transition to/from sticky state
 */
@view('CollectionViewStickyRowsVerticalFloatingRig')
export class CollectionViewStickyRowsVerticalFloatingRigView extends BaseExampleScreenView<CollectionViewStickyRowsVerticalFloatingRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  @state selectedVerticalFocusAnimationTypeIndex = 1;
  @state verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
  @state isDropdownOpen: boolean = false;

  private titleHeight: number = 90;
  private controlsHeight: number = 60;
  private controlWidth: number = 420;
  private verticalFocusAnimationTypeItems: IComboBoxItem[] = [
    { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
    { label: 'Floating', value: VerticalFocusAnimationType.Floating },
    { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
  ];

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHCustomRow(`0-horz`));
    rows.push(this.makeHeaderRow(`1-header`));
    rows.push(this.makeTabsContentRow(`supplements`, 'rows.gridTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`collections`, 'rows.horizontalTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`categories`, 'rows.gridTabsContentStickyRowsRig'));
    rows.push(this.makeTabsContentRow(`related`, 'rows.horizontalTabsContentStickyRowsRig'));
    rows.push(this.makeHorizontalRow(`3-horz`));
    rows.push(this.makeListRow(`4-list`));
    rows.push(this.makeHorizontalRow(`5-horz`));
    rows.push(this.makeGridRow(`6-grid`))
    this.dataSource.appendRows(rows, undefined, true);
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'CollectionView Mixed Rows (H, G, H, G)',
          height: this.titleHeight,
          verticalAlignment: SGVerticalAlignment.Center,
        }),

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
            id: 'collectionView',
            verticalFocusAnimationType: this.verticalFocusAnimationType,
            dataSource: this.dataSource,
            floatingFocusAreaHeight: 1080 - this.titleHeight - this.controlsHeight,
            viewportHeight: 1080 - this.titleHeight - this.controlsHeight,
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

  private makeHCustomRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = [] as { id: string; title: string; imageUrl: string }[];
    return {
      id,
      settingsKey: 'rows.heroStickyRowsRig',
      items,
      data: { label: id },
    };
  }

  private makeHorizontalRow(id: string, floating: boolean = false): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(12);
    return {
      id,
      settingsKey: floating ? 'rows.floatingWithDefaultHeight' : 'rows.regular',
      items,
      data: { label: id },
    };
  }

  private makeHeaderRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const tabItems = [
      { id: 'supplementsTab', title: 'Supplements', text: 'Supplements', tabId: 'supplements', imageUrl: 'https://via.assets.so/movie.png?id=0&q=95&w=360&h=360' },
      { id: 'collectionsTab', title: 'Collections', text: 'Collections', tabId: 'collections', imageUrl: 'https://via.assets.so/movie.png?id=1&q=95&w=360&h=360' },
      { id: 'categoriesTab', title: 'Categories', text: 'Categories', tabId: 'categories', imageUrl: 'https://via.assets.so/movie.png?id=2&q=95&w=360&h=360' },
      { id: 'relatedTab', title: 'Related', text: 'Related', tabId: 'related', imageUrl: 'https://via.assets.so/movie.png?id=3&q=95&w=360&h=360' },
    ];

    return {
      id,
      settingsKey: 'rows.tabsHeaderStickyRowsRig',
      items: tabItems,
      data: { label: id },
      focusTriggers: ['ds://selectTabItem:stickyRowsTabItems'],
    };
  }

  private makeTabsContentRow(id: string, settingsKey: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(15);
    return {
      id,
      settingsKey: settingsKey,
      items,
      data: { label: id },
    };
  }

  private makeGridRow(id: string, itemCount: number = 12, settingsKey: string = 'rows.grid'): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(itemCount);
    return {
      id,
      settingsKey: settingsKey,
      items,
      data: { label: id },
    };
  }
  private makeListRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(3);
    return {
      id,
      settingsKey: 'rows.list',
      items,
      data: { label: id },
    };
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}-${hs_GetRandomUUID()}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }
}
