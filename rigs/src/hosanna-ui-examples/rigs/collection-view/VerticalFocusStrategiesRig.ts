// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VerticalFocusStrategiesRigViewStruct, VerticalFocusStrategiesRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VerticalFocusStrategiesRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VerticalFocusStrategiesRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VerticalFocusStrategiesRig-generated-struct';
export { VerticalFocusStrategiesRigViewStruct, VerticalFocusStrategiesRig };
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { CollectionView, CollectionViewView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { ICollectionViewDataSourceRow, VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { Key } from '@hs-src/hosanna-bridge-lib/api';
import { moveToFirstRow } from '@hs-src/hosanna-list/CollectionViewUtils';
import { moveToFirstItemInRow } from '@hs-src/hosanna-list/CollectionViewUtils';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { IFocusable, INextFocusResolutionEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';

/**
 * VerticalFocusStrategiesRig - Test rig for vertical floating focus
 *
 * Goal: Exercise CollectionView with `verticalFocusAnimationType` on a tall vertical stack of
 * horizontal scroll rows so focus and scroll position stay aligned inside a floating focus band.
 *
 * Examined Features:
 * - `verticalFocusAnimationType` on CollectionView
 * - Vertical navigation across many horizontal rows (`rows.verticalFloatingWithDefaultHeight`)
 * - Horizontal navigation within each row (10 items per row)
 * - Fixed `rowSpacing: 20` between collection rows
 * - Focus indicator and row scroll behavior while moving up/down the list
 *
 * Manual verification:
 * - Open from Examples springboard → CollectionView → Vertical Floating Focus
 * - Press Up/Down: focus moves between rows; the list scrolls so the focused row stays in the
 *   floating focus area rather than jumping the whole viewport
 * - Press Left/Right: focus moves within the current horizontal row
 * - Confirm no focus loss or large layout jumps when crossing row boundaries
 * - Press OK: cycles through preset jumpToRow / scrollToRow navigation actions
 */
type CollectionViewNavigationAction = (cv: CollectionViewView) => void;

@view('VerticalFocusStrategiesRig')
export class VerticalFocusStrategiesRigView extends BaseExampleScreenView<VerticalFocusStrategiesRigState> {
  @state selectedVerticalFocusAnimationTypeIndex = 2;
  @state verticalFocusAnimationType = VerticalFocusAnimationType.Hybrid;
  @state isDropdownOpen: boolean = false;

  private dataSource: CollectionViewDataSource | undefined = undefined;
  private numRows = 10;
  private actionCycleIndex = 0;
  private collectionViewId = 'VerticalFocusStrategiesRig';
  private controlsHeight: number = 60;
  private controlWidth: number = 420;
  private bottomPadding = 30;
  private verticalFocusAnimationTypeItems: IComboBoxItem[] = [
    { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
    { label: 'Floating', value: VerticalFocusAnimationType.Floating },
    { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
  ];

  private readonly navigationActionCycle: CollectionViewNavigationAction[] = [
    (cv) => cv.jumpToRow(0, 8),
    (cv) => cv.scrollToRow(0, 8),
    (cv) => cv.jumpToRow(9, 8),
    (cv) => cv.jumpToRow(2, 5),
    (cv) => cv.jumpToRow(1, 7),
    (cv) => cv.scrollToRow(4, 2),
    (cv) => cv.scrollToRow(1, 0),
    (cv) => cv.scrollToRow(0, 0),
  ];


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
          Rectangle({
            color: '#222222',
            width: 1920,
            height: 1080 - this.controlsHeight - this.bottomPadding,
            canReceiveFocus: false,
          }),

          Rectangle({
            width: 1920,
            height: this.bottomPadding,
            translation: [0, 1080 - this.bottomPadding - this.controlsHeight],
          }),

          CollectionView({
            id: this.collectionViewId,
            rowSpacing: 20,
            dataSource: this.createDataSource(),
            verticalFocusAnimationType: this.verticalFocusAnimationType,
            floatingFocusAreaHeight: 1080 - this.controlsHeight - this.bottomPadding,
            viewportHeight: 1080 - this.controlsHeight - this.bottomPadding,
          })
            .onItemSelected(() => {
              this.applyAction();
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

  private createDataSource(): CollectionViewDataSource {
    if (this.dataSource) {
      return this.dataSource;
    }

    this.dataSource = new CollectionViewDataSource([]);
    const rows: ICollectionViewDataSourceRow[] = [];
    for (let i = 0; i < this.numRows; i++) {
      rows.push(this.createRow('horizontalScrollRow', `row${i}`, 10));
    }
    this.dataSource.appendRows(rows, undefined, true);
    return this.dataSource;
  }

  private createRow(rowType: string, id: string, numItems = 1): ICollectionViewDataSourceRow {
    const url = Math.random() < 0.5 ? 'pkg:/assets/images/rigs/paris.jpg' : "pkg:/assets/images/rigs/london.jpg"
    const items = [];
    for (let i = 0; i < numItems; i++) {
      items.push({
        id: `item${i}`,
        title: `Item ${i}`,
        imageUrl: url,
      });
    }
    return {
      id: id,
      settingsKey: 'rows.verticalFloatingWithDefaultHeight',
      data: { label: id },
      items: items
    };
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

  override onInputEvent(event: HsInputEvent): void {
    if (!this.standardCollectionInputEventHandler(event, false)) {
      super.onInputEvent(event);
    }
  }

  private standardCollectionInputEventHandler(
    event: HsInputEvent,
    animated: boolean = false
  ): boolean {
    if (!event.isKeyPress || event.key !== Key.Back) {
      return false;
    }
    const cv = this.getCollectionView();
    if (!cv) return false;
    const ds = cv.getDataSource();
    const rows = ds?.getRows();
    if (!rows || rows.length === 0) return false;
    const moveOptions = { animated };
    if (moveToFirstItemInRow(cv, moveOptions)) {
      event.preventDefault = true;
      return true;
    }
    moveOptions.animated = true;
    if (moveToFirstRow(cv, moveOptions)) {
      event.preventDefault = true;
      return true;
    }
    return false;
  }
}