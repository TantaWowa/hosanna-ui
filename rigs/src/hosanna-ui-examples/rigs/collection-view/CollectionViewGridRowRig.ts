// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewGridRowRigViewStruct, CollectionViewGridRowRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewGridRowRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewGridRowRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewGridRowRig-generated-struct';
export { CollectionViewGridRowRigViewStruct, CollectionViewGridRowRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { ICollectionViewDataSourceRow, VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * CollectionViewGridRowRig - Test rig for grid-style rows in CollectionView
 *
 * Goal: Demonstrate and test grid row layout where items are displayed in a
 * multi-column grid format within CollectionView rows.
 *
 * Examined Features:
 * - Grid row configuration (rows.grid settingsKey)
 * - Multi-column grid layout (typically 3-4 columns)
 * - Grid item spacing and alignment
 * - Focus navigation in grid format (left/right/up/down)
 * - CollectionView with grid-style rows
 * - Switching `verticalFocusAnimationType` (Fixed / Floating / Hybrid) at runtime
 *
 * Expected Behavior:
 * - Items should be displayed in a grid with multiple columns
 * - Focus should navigate correctly in all directions (up/down/left/right)
 * - Grid spacing should be consistent and visually appealing
 * - CollectionView should handle grid rows correctly
 * - Grid layout should adapt to viewport width
 */
@view('CollectionViewGridRowRig')
export class CollectionViewGridRowRigView extends BaseExampleScreenView<CollectionViewGridRowRigState> {

  @state private dataSource = new CollectionViewDataSource([]);
  @state private selectedVerticalFocusAnimationTypeIndex = 0;
  @state private verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
  @state private isDropdownOpen: boolean = false;

  private collectionViewId = 'collectionView';
  private controlsHeight: number = 60;
  private controlWidth: number = 420;
  private bottomPadding = 30;
  private verticalFocusAnimationTypeItems: IComboBoxItem[] = [
    { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
    { label: 'Floating', value: VerticalFocusAnimationType.Floating },
    { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
  ];

  constructor() {
    super();
    const rows: ICollectionViewDataSourceRow[] = [];
    rows.push(this.makeGridRow('row1-grid'));
    rows.push(this.makeGridRow('row2-grid'));
    rows.push(this.makeGridRow('row3-grid'));
    this.dataSource.appendRows(rows, undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    const contentHeight = 1080 - this.controlsHeight - this.bottomPadding;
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
          Rectangle({
            color: '#222222',
            width: 1920,
            height: contentHeight,
            canReceiveFocus: false,
          }),

          Rectangle({
            width: 1920,
            height: this.bottomPadding,
            translation: [0, 1080 - this.bottomPadding - this.controlsHeight],
          }),

          CollectionView({
            id: this.collectionViewId,
            dataSource: this.dataSource,
            verticalFocusAnimationType: this.verticalFocusAnimationType,
            floatingFocusAreaHeight: contentHeight,
            viewportHeight: contentHeight,
          })
        ])
          .id('collectionViewGroup')
          .clippingRect([0, 0, 1920, 1080])
          .onFindNextFocusable((event: INextFocusResolutionEvent): IFocusable | undefined => {
            const originView = event.originView;
            if (originView.id === 'collectionViewGroup') {
              return this.getSubView(this.collectionViewId);
            }
            return undefined;
          })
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

  private makeGridRow(id: string): ICollectionViewDataSourceRow<{ label: string }, { id: string; title: string; imageUrl: string }> {
    const items = this.makeItems(30);
    return {
      id,
      // Use style preset from app.config.json → rows.grid
      settingsKey: 'rows.grid',
      items,
      data: { label: id },
      // No per-row overrides; styling comes from rows.grid
    };
  }

  private makeItems(count: number): { id: string; title: string; imageUrl: string }[] {
    const items: { id: string; title: string; imageUrl: string }[] = [];
    for (let i = 0; i < count; i++) {
      items.push({ id: `item-${i}`, title: `Item ${i}`, imageUrl: `https://via.assets.so/movie.png?id=${i}&q=95&w=360&h=360` });
    }
    return items;
  }
}
