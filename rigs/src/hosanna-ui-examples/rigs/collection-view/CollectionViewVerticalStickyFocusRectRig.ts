// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewVerticalStickyFocusRectRig, CollectionViewVerticalStickyFocusRectRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewVerticalStickyFocusRectRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewVerticalStickyFocusRectRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewVerticalStickyFocusRectRig-generated-struct';
export { CollectionViewVerticalStickyFocusRectRig, CollectionViewVerticalStickyFocusRectRigViewStruct };

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionViewFocusIndicatorTransitionType,
  ICollectionViewDataSourceRow,
  ICollectionViewRowSettings,
  RowFocusAnimationStrategy,
  VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { IComboBoxItem } from '@hs-src/hosanna-ui/hosanna-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ComboBox, ComboBoxEvent } from '@hs-src/hosanna-ui/views/controls/ComboBox/ComboBox';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export const VERTICAL_STICKY_FOCUS_RECT_COLLECTION_ID = 'verticalStickyFocusRectCollection';
export const VERTICAL_STICKY_FOCUS_RECT_SECTION = 'verticalStickyFocusRectSection';
export const VERTICAL_STICKY_FOCUS_RECT_VERTICAL_STRATEGIES: IComboBoxItem[] = [
  { label: 'Fixed', value: VerticalFocusAnimationType.Fixed },
  { label: 'Floating', value: VerticalFocusAnimationType.Floating },
  { label: 'Hybrid', value: VerticalFocusAnimationType.Hybrid },
];

interface VerticalStickyFocusRectItem {
  id: string;
  title: string;
  imageUrl: string;
  tileWidth: number;
  tileHeight: number;
}

interface VerticalStickyFocusRectRowData {
  label: string;
}

const BASE_SETTINGS: ICollectionViewRowSettings = {
  rowType: 'HorizontalRow',
  cellSettingsKey: 'cells.focusTransitionRig',
  contentOffset: [160, 0],
  screenPosition: [0, 132],
  clippingRect: [0, 0, 1920, 790],
  viewportWidth: 1760,
  headerSettings: {
    headerAppearance: 'onTop',
    height: 60,
    positionOffset: [160, 0],
    labelOffset: [160, 8],
    textColor: '#FFFFFF',
    fontKey: '~theme.fonts.heading-32',
  },
  focusSettings: {
    transitionType: CollectionViewFocusIndicatorTransitionType.Continuous,
    indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
    indicatorBlendColor: '#49D6C8',
    feedbackOffsets: [-14, -14, 14, 14],
    horizAnimSettings: RowFocusAnimationStrategy.Floating,
  },
};

function makeItems(
  rowId: string,
  count: number,
  tileWidth: number,
  tileHeight: number,
): VerticalStickyFocusRectItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${rowId}-item-${index}`,
    title: `${index + 1}`,
    imageUrl: 'pkg:/assets/images/input-focusrect-thick.9.png',
    tileWidth,
    tileHeight,
  }));
}

function makeRow(
  id: string,
  label: string,
  settings: ICollectionViewRowSettings,
): ICollectionViewDataSourceRow<VerticalStickyFocusRectRowData, VerticalStickyFocusRectItem> {
  const cellSize = settings.cellSize ?? [320, 180];
  return {
    id,
    data: { label },
    items: makeItems(id, 4, cellSize[0], cellSize[1]),
    settings,
  };
}

export function CreateVerticalStickyFocusRectRows(): ICollectionViewDataSourceRow<VerticalStickyFocusRectRowData, VerticalStickyFocusRectItem>[] {
  return [
    makeRow('vertical-sticky-lead', '1. Lead-in row', {
      ...BASE_SETTINGS,
      height: 292,
      cellSize: [320, 180],
      spacing: 36,
    }),
    makeRow('vertical-sticky-header', '2. Sticky header — continuous', {
      ...BASE_SETTINGS,
      sectionHeader: true,
      sectionName: VERTICAL_STICKY_FOCUS_RECT_SECTION,
      height: 232,
      cellSize: [340, 120],
      spacing: 90,
    }),
    makeRow('vertical-sticky-dependent', '3. Dependent row — press Up from here', {
      ...BASE_SETTINGS,
      parentSectionName: VERTICAL_STICKY_FOCUS_RECT_SECTION,
      screenPosition: [0, 364],
      clippingRect: [0, 364, 1920, 790],
      height: 300,
      cellSize: [520, 180],
      spacing: 110,
    }),
    makeRow('vertical-sticky-tail', '4. Tail row', {
      ...BASE_SETTINGS,
      height: 356,
      cellSize: [250, 250],
      spacing: 60,
    }),
  ];
}

/** Minimal visual reproduction for vertical focus returning to an already-pinned sticky row. */
@view('CollectionViewVerticalStickyFocusRectRig')
export class CollectionViewVerticalStickyFocusRectRigView
  extends BaseExampleScreenView<CollectionViewVerticalStickyFocusRectRigState> {

  @state private dataSource = new CollectionViewDataSource([]);
  @state selectedVerticalFocusAnimationTypeIndex = 0;
  @state verticalFocusAnimationType = VerticalFocusAnimationType.Fixed;
  @state isStrategyDropdownOpen = false;

  constructor() {
    super();
    this.dataSource.appendRows(CreateVerticalStickyFocusRectRows(), undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111F' }),
        CollectionView({
          id: VERTICAL_STICKY_FOCUS_RECT_COLLECTION_ID,
          dataSource: this.dataSource,
          viewportWidth: 1920,
          viewportHeight: 790,
          rowSpacing: 72,
          verticalFocusAnimationType: this.verticalFocusAnimationType,
          focusIndicatorTransitionType: CollectionViewFocusIndicatorTransitionType.Continuous,
          baseAnimationDuration: 650,
          fastScrollDuration: 300,
        })
          .translation([0, 290])
          .width(1920)
          .height(790)
          .isInitialFocus(),
        Rectangle({ width: 1780, height: 290, color: '#07111F' }).translation([140, 0]),
        Label({
          text: `${this.verticalFocusAnimationType} sticky focus-rectangle reproduction`,
          fontKey: '~theme.fonts.heading-40',
          color: '#FFFFFF',
          width: 1540,
          height: 52,
        }).translation([200, 28]),
        Label({
          text: 'Choose a strategy, return to the collection, then go Down to the sticky header, Down to its dependent row, and Up.',
          fontKey: '~theme.fonts.text-regular-20',
          color: '#A9B8C8',
          width: 1540,
          height: 68,
          wrap: true,
        }).translation([200, 88]),
        ComboBox({
          id: 'verticalStickyFocusRectVerticalStrategy',
          width: 420,
          height: 60,
          selectedIndex: this.selectedVerticalFocusAnimationTypeIndex,
          items: VERTICAL_STICKY_FOCUS_RECT_VERTICAL_STRATEGIES,
          placeholder: 'Vertical focus strategy',
          isDropdownOpen: this.isStrategyDropdownOpen,
          maxVisibleItems: VERTICAL_STICKY_FOCUS_RECT_VERTICAL_STRATEGIES.length,
          styleKey: 'controls.ComboBox.default',
        })
          .translation([200, 174])
          .onSelectionChange((event: ComboBoxEvent) => this.setVerticalFocusAnimationType(event.index)),
      ]),
    ];
  }

  private setVerticalFocusAnimationType(index: number): void {
    const item = VERTICAL_STICKY_FOCUS_RECT_VERTICAL_STRATEGIES[index];
    if (!item) {
      return;
    }
    this.selectedVerticalFocusAnimationTypeIndex = index;
    this.verticalFocusAnimationType = item.value as VerticalFocusAnimationType;
    this.isStrategyDropdownOpen = false;
  }
}
