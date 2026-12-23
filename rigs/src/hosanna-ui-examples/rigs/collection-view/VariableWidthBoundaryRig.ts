// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { VariableWidthBoundaryRig, VariableWidthBoundaryRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VariableWidthBoundaryRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { VariableWidthBoundaryRigState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/VariableWidthBoundaryRig-generated-struct';
export { VariableWidthBoundaryRig, VariableWidthBoundaryRigViewStruct };

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { CollectionView, CollectionViewEvent } from '@hs-src/hosanna-list/CollectionView';
import {
  CollectionEventType, CollectionViewRowFocusStrategy, ICollectionViewDataSourceRow,
  IRowCallbacksProvider, RowCallbackType, RowFocusAnimationStrategy, VerticalFocusAnimationType,
} from '@hs-src/hosanna-list/CollectionViewAPI';
import { CollectionViewDataSource } from '@hs-src/hosanna-list/CollectionViewDataSource';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

const COLLECTION_ID = 'variableWidthBoundary';
const WIDTHS = [112, 121, 160];
const ROW_WIDTH = 640;

function makeRow(id: string): ICollectionViewDataSourceRow {
  return {
    id,
    data: {},
    items: WIDTHS.map((width, index) => ({
      id: id + index,
      title: id + (index + 1),
      cardWidth: width,
      labelWidth: width - 48,
    })),
    settings: {
      rowType: 'HorizontalRow',
      cellSettingsKey: 'cells.leadingEdgeRailFocus',
      cellSize: [ROW_WIDTH, 90],
      height: 120,
      headerSettings: { headerAppearance: 'none' },
      spacing: 20,
      viewportWidth: ROW_WIDTH,
      floatingFocusAreaWidth: ROW_WIDTH,
      isVariableWidth: true,
      focusStrategy: CollectionViewRowFocusStrategy.FocusOnClosestItem,
      focusSettings: {
        horizAnimSettings: RowFocusAnimationStrategy.Floating,
        indicatorImageUri: 'pkg:/assets/images/input-focusrect.9.png',
      },
    },
    callbacks: { onVariableWidthContentReady: 'boundaryWidths' },
  };
}

@view('VariableWidthBoundaryRig')
export class VariableWidthBoundaryRigView extends BaseExampleScreenView<VariableWidthBoundaryRigState> {
  @inject() private rowCallbacksProvider!: IRowCallbacksProvider;

  protected override getInitialFocusId(): string {
    return COLLECTION_ID;
  }

  protected override getViews() {
    this.rowCallbacksProvider.registerRowCallback(RowCallbackType.OnVariableWidthContentReady, 'boundaryWidths', row => ({
      widths: WIDTHS,
      positions: [0, WIDTHS[0] + row.cellPadding, WIDTHS[0] + WIDTHS[1] + 2 * row.cellPadding],
    }));
    return [
      Label({
        text: 'Hold Up on A1, then press Down. Focus should move to B1.',
        fontKey: '~theme.fonts.heading-32',
        width: 1400,
        height: 60,
        translation: [140, 100],
      }),
      CollectionView({
        id: COLLECTION_ID,
        dataSource: new CollectionViewDataSource([makeRow('A'), makeRow('B')]),
        viewportWidth: ROW_WIDTH,
        viewportHeight: 260,
        verticalFocusAnimationType: VerticalFocusAnimationType.Floating,
        floatingFocusAreaHeight: 260,
        onItemFocus: (event: CollectionViewEvent) => {
          if (event.type === CollectionEventType.ItemFocused) {
            console.info('VariableWidthBoundary focus', event.rowIndex, event.itemIndex);
          }
        },
      }).translation([140, 200]).size(ROW_WIDTH, 260),
    ];
  }
}
