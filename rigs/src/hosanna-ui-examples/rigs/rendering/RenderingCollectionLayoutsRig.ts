// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RenderingCollectionLayoutsRigViewStruct, RenderingCollectionLayoutsRig } from '@hs-generated/hosanna-ui-examples/rigs/rendering/RenderingCollectionLayoutsRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { RenderingCollectionLayoutsRigState } from '@hs-generated/hosanna-ui-examples/rigs/rendering/RenderingCollectionLayoutsRig-generated-struct';
export { RenderingCollectionLayoutsRigViewStruct, RenderingCollectionLayoutsRig };

import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import {
  ICollectionViewDataSourceRow,
  ICollectionViewRowSettings,
  VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { BaseExampleScreenView } from '../BaseExampleScreen';

interface RenderingCollectionItem {
  id: string;
  title: string;
  imageUrl: string;
  tileWidth: number;
  tileHeight: number;
}

interface RenderingCollectionRowData {
  label: string;
}

const HORIZONTAL_COLLECTION_ID = 'renderingHorizontalCollection';
const GRID_COLLECTION_ID = 'renderingGridCollection';
const LIST_COLLECTION_ID = 'renderingListCollection';

@view('RenderingCollectionLayoutsRig')
export class RenderingCollectionLayoutsRigView
  extends BaseExampleScreenView<RenderingCollectionLayoutsRigState> {

  @state private horizontalDataSource = new CollectionViewDataSource([
    this.row('rendering-horizontal-row', 'HorizontalRow · 300 × 170 · spacing 24', {
      ...this.baseSettings('HorizontalRow', 1800, 260),
      rowType: 'HorizontalRow',
      cellSize: [300, 170],
      spacing: 24,
    }, 6),
  ]);

  @state private gridDataSource = new CollectionViewDataSource([
    this.row('rendering-grid-row', 'GridRow · 220 × 125 · spacing 20', {
      ...this.baseSettings('GridRow', 850, 610),
      rowType: 'GridRow',
      cellSize: [220, 125],
      spacing: 20,
    }, 9),
  ]);

  @state private listDataSource = new CollectionViewDataSource([
    this.row('rendering-list-row', 'ListRow · 620 × 120 · spacing 18', {
      ...this.baseSettings('ListRow', 850, 610),
      rowType: 'ListRow',
      cellSize: [620, 120],
      spacing: 18,
    }, 4),
  ]);

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ width: 1920, height: 1080, color: '#07111FFF' }),
        Label({
          id: 'renderingCollectionLayoutsTitle',
          text: 'CollectionView horizontal, grid and list layout contracts',
          width: 1760,
          height: 52,
          color: '#FFFFFFFF',
          fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,34',
        }).translation([60, 24]),
        Rectangle({ width: 1800, height: 270, color: '#101C2CFF' }).translation([60, 100]),
        CollectionView({
          id: HORIZONTAL_COLLECTION_ID,
          dataSource: this.horizontalDataSource,
          viewportWidth: 1800,
          viewportHeight: 260,
          verticalFocusAnimationType: VerticalFocusAnimationType.Fixed,
        })
          .translation([60, 105])
          .width(1800)
          .height(260)
          .isInitialFocus(),
        Rectangle({ width: 850, height: 630, color: '#101C2CFF' }).translation([60, 405]),
        CollectionView({
          id: GRID_COLLECTION_ID,
          dataSource: this.gridDataSource,
          viewportWidth: 850,
          viewportHeight: 610,
          verticalFocusAnimationType: VerticalFocusAnimationType.Fixed,
        })
          .translation([60, 415])
          .width(850)
          .height(610),
        Rectangle({ width: 850, height: 630, color: '#101C2CFF' }).translation([1010, 405]),
        CollectionView({
          id: LIST_COLLECTION_ID,
          dataSource: this.listDataSource,
          viewportWidth: 850,
          viewportHeight: 610,
          verticalFocusAnimationType: VerticalFocusAnimationType.Fixed,
        })
          .translation([1010, 415])
          .width(850)
          .height(610),
      ]).id('renderingCollectionLayoutsRoot'),
    ];
  }

  private baseSettings(
    rowType: string,
    viewportWidth: number,
    height: number,
  ): ICollectionViewRowSettings {
    return {
      rowType,
      cellSettingsKey: 'cells.focusTransitionRig',
      contentOffset: [20, 70],
      screenPosition: [0, 0],
      clippingRect: [0, 0, viewportWidth, height],
      viewportWidth,
      height,
      headerSettings: {
        headerAppearance: 'onTop',
        height: 56,
        positionOffset: [0, 0],
        labelOffset: [20, 8],
        textColor: '#FFFFFFFF',
        fontKey: 'pkg:/assets/fonts/Poppins-Medium.ttf,22',
      },
      focusSettings: {
        indicatorImageUri: 'pkg:/assets/images/input-focusrect-thick.9.png',
        indicatorBlendColor: '#49D6C8FF',
        feedbackOffsets: [-8, -8, 8, 8],
      },
    };
  }

  private row(
    id: string,
    label: string,
    settings: ICollectionViewRowSettings,
    count: number,
  ): ICollectionViewDataSourceRow<RenderingCollectionRowData, RenderingCollectionItem> {
    const cellSize = settings.cellSize ?? [300, 170];
    return {
      id,
      settingsKey: 'rows.regular',
      settingsOverrides: settings,
      data: { label },
      items: Array.from({ length: count }, (_, index) => ({
        id: `${id}-item-${index}`,
        title: String(index + 1),
        imageUrl: 'pkg:/assets/images/video/thumbnail-background-fhd.png',
        tileWidth: cellSize[0],
        tileHeight: cellSize[1],
      })),
    };
  }
}
