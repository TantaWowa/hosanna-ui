// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CollectionViewMixedCellStyleKeysRigViewStruct, CollectionViewMixedCellStyleKeysRig } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewMixedCellStyleKeysRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CollectionViewMixedCellStyleKeysRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/CollectionViewMixedCellStyleKeysRig-generated-struct';

export { CollectionViewMixedCellStyleKeysRigViewStruct, CollectionViewMixedCellStyleKeysRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { CollectionView } from '@hs-src/hosanna-list/CollectionView';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import {
  ICollectionViewDataSourceRow,
  ICollectionViewFocusSettings,
  ICollectionViewRowSettings,
  RowFocusAnimationStrategy,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

/**
 * Demo of `useMixedCellStyleKeys` and `useMixedFocusSettings`: one horizontal row with mixed cell fragments.
 * The first and final button cells use item-level focus settings to hide the CollectionView focus indicator.
 */
@view('CollectionViewMixedCellStyleKeysRig')
export class CollectionViewMixedCellStyleKeysRigView extends BaseExampleScreenView<CollectionViewMixedCellStyleKeysRigState> {
  @state private dataSource = new CollectionViewDataSource([]);

  constructor() {
    super();
    this.dataSource.appendRows([this.buildDemoRow()], undefined, true);
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Label({
        text:
          'useMixedCellStyleKeys + useMixedFocusSettings: poster cells show the CollectionView focus wrapper; the arrow buttons hide it and use only their own focused state.',
        width: 1800,
        wrap: true,
        translation: [40, 40],
      }),

      CollectionView({
        id: 'collectionViewMixedCellStyles',
        translation: [120, 240],
        dataSource: this.dataSource,
      }),
    ];
  }

  private buildDemoRow(): ICollectionViewDataSourceRow<
    { hint: string },
    {
      id: string;
      title: string;
      arrow?: string;
      posterUrl?: string;
      cellSettingsKey: string;
      focusSettings?: Partial<ICollectionViewFocusSettings>;
    }
  > {
    const settings: ICollectionViewRowSettings = {
      rowType: 'HorizontalRow',
      useMixedCellStyleKeys: true,
      useMixedFocusSettings: true,
      cellSettingsKey: 'cells.mixedRigTextOnly',
      cellSize: [300, 200],
      height: 240,
      spacing: 24,
      contentOffset: [0, 0],
      viewportWidth: 1920,
      headerSettings: { headerAppearance: 'none', height: 0 },
      focusSettings: {
        horizAnimSettings: RowFocusAnimationStrategy.Fixed,
        indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
        feedbackOffsets: [4, 4, -4, -4],
      },
    };

    return {
      id: 'mixed-cell-style-keys-row',
      data: { hint: 'Mixed cell styles with arrow buttons' },
      settings,
      items: [
        {
          id: 'previous',
          title: 'Previous',
          arrow: '<',
          cellSettingsKey: 'cells.mixedFocusRigRailLinkButton',
          focusSettings: { hideFocusIndicator: true },
        },
        {
          id: 'tile-image',
          title: 'Image only',
          posterUrl: 'pkg:/assets/images/rigs/paris.jpg',
          cellSettingsKey: 'cells.mixedRigImageOnly',
        },
        {
          id: 'tile-text',
          title: 'Text only — no poster in this cell style',
          posterUrl: 'pkg:/assets/images/rigs/london.jpg',
          cellSettingsKey: 'cells.mixedRigTextOnly',
        },
        {
          id: 'tile-both',
          title: 'Poster + label',
          posterUrl: 'pkg:/assets/images/rigs/paris.jpg',
          cellSettingsKey: 'cells.mixedRigImageAndText',
        },
        {
          id: 'more',
          title: 'More',
          arrow: '>',
          cellSettingsKey: 'cells.mixedFocusRigRailLinkButton',
          focusSettings: { hideFocusIndicator: true },
        },
      ],
    };
  }
}
