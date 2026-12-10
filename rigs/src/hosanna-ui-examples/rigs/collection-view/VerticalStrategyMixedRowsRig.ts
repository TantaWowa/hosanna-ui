// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VerticalStrategyMixedRowsRigViewStruct, VerticalStrategyMixedRowsRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VerticalStrategyMixedRowsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VerticalStrategyMixedRowsRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VerticalStrategyMixedRowsRig-generated-struct';
export { VerticalStrategyMixedRowsRigViewStruct, VerticalStrategyMixedRowsRig };
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow, VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';

type CollectionViewNavigationAction = (cv: CollectionViewView) => void;

/**
 * VerticalStrategyMixedRowsRig - Test rig for CollectionView with multiple row types
 *
 * Goal: Demonstrate and test CollectionView's ability to handle different row types
 * (horizontal scroll, grid, list, hero, floating) within a single collection view.
 *
 * Examined Features:
 * - Mixed row types: horizontal scroll rows, grid rows, list rows, hero rows
 * - Floating row configuration (floatingWithDefaultHeight)
 * - Row type switching and layout transitions
 * - Data source with heterogeneous row configurations
 * - CollectionView rendering of different row layouts
 *
 * Expected Behavior:
 * - CollectionView should render all row types correctly
 * - Each row type should maintain its specific layout (horizontal scroll, grid, list)
 * - Focus should navigate correctly between different row types
 * - Layout transitions should be smooth when scrolling between row types
 * - Hero and floating rows should display with appropriate styling
 */
@view('VerticalStrategyMixedRowsRig')
export class VerticalStrategyMixedRowsRigView extends BaseExampleScreenView<VerticalStrategyMixedRowsRigState> {
  @state private dataSource = new CollectionViewDataSource([]);
  @state private selectedVerticalFocusAnimationTypeIndex = 1;
  @state private verticalFocusAnimationType = VerticalFocusAnimationType.Floating;
  @state private isDropdownOpen: boolean = false;
  @state floatingFocusAreaHeight = 1080;
  @state bottomPadding = 30;

  private controlsHeight: number = 60;
  private controlWidth: number = 420;
  private collectionViewId = 'collectionView-vertical-floating-mixed-rows';
  private actionCycleIndex = 0;
  private verticalFocusAnimationTypeItems: IComboBoxItem[] = [
    { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
    { label: 'Floating', value: VerticalFocusAnimationType.Floating },
    { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
  ];

  private readonly navigationActionCycle: CollectionViewNavigationAction[] = [
    (cv) => cv.jumpToRow(2, 5),
    (cv) => cv.jumpToRow(1, 7),
    (cv) => cv.scrollToRow(4, 2),
    (cv) => cv.scrollToRow(1, 0),
    (cv) => cv.scrollToRow(0, 0),
  ];

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeHCustomRow(`0-horz`));
    rows.push(this.makeHorizontalRow(`1-horz`, true));
    rows.push(this.makeGridRow(`2-grid`, 11));
    rows.push(this.makeHorizontalRow(`3-horz`));
    rows.push(this.makeListRow(`4-list`));
    rows.push(this.makeHorizontalRow(`5-horz`));
    rows.push(this.makeGridRow(`6-grid`));
    this.dataSource.appendRows(rows, undefined, true);
  }


  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          Label({
            text: 'Mixed Rows Vertical Focus: ',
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
          .vertAlignment(SGVerticalAlignment.Center)
          .onResize((view) => {
            console.info('CollectionView resized', view.width, view.height);
            this.floatingFocusAreaHeight = 1080 - view.height - this.bottomPadding;
          }),

        CollectionView({
          id: this.collectionViewId,
          dataSource: this.dataSource,
          verticalFocusAnimationType: this.verticalFocusAnimationType,
          floatingFocusAreaHeight: this.floatingFocusAreaHeight,
        })
          .onItemSelected(() => {
            this.applyAction();
          }),
      ]),

      Rectangle({
        width: 1920,
        height: this.bottomPadding,
        translation: [0, 1080 - this.bottomPadding],
        color: '#000000',
        opacity: 0.8,
      })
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
      settingsKey: 'rows.hero',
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

  private makeGridRow(id: string, itemCount: number = 12): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(itemCount);
    return {
      id,
      settingsKey: 'rows.grid',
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
      items.push({ id: `item-${i}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }

  private getCollectionView(): CollectionViewView | undefined {
    return this.getSubView<CollectionViewView>(this.collectionViewId);
  }

  private applyAction(): void {
    const cv = this.getCollectionView();
    if (!cv || this.navigationActionCycle.length === 0) {
      return;
    }

    const index = this.actionCycleIndex;
    const action = this.navigationActionCycle[index];
    action(cv);
    console.info(`applyAction: step ${index + 1}/${this.navigationActionCycle.length}`);

    this.actionCycleIndex = (index + 1) % this.navigationActionCycle.length;
  }
}
