// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { GridGroupAlignmentRigViewViewStruct, GridGroupAlignmentRigView } from '@hs-generated/hosanna-ui-examples/rigs/views/GridGroupAlignmentRigView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { GridGroupAlignmentRigViewState } from '@hs-generated/hosanna-ui-examples/rigs/views/GridGroupAlignmentRigView-generated-struct';
export { GridGroupAlignmentRigViewViewStruct, GridGroupAlignmentRigView };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('GridGroupAlignmentRigView')
export class GridGroupAlignmentRigViewView extends BaseExampleScreenView<GridGroupAlignmentRigViewState> {
  blockHieghts = [400, 0, 100];
  blockWidths = [1000, 0, 500];

  protected override getViews(): ViewStruct<ViewState>[] {
    const sampleWidth = 350;
    const sampleHeight = 600;
    const columns = 3;

    return [
      Group([
        Group([Label().fontKey('Smallest,30').color('white').text('horiz - right, vert - center'), Label().fontKey('Smallest,30').color('white').text(`width - 0, height - 0`).translation([0, 40])]),
        GridGroup([Rectangle().color('#FF00FF').width(90).height(60), Rectangle().color('#FFFFFF').width(90).height(160), Rectangle().color('#FFFFFF').width(90).height(60), Rectangle().color('#FF00FF').width(90).height(60), Rectangle().color('#FF00FF').width(90).height(60)])
          .id('gridAlignmentAutoSize')
          .columns(columns)
          .itemSpacing(10)
          .translation([0, 100])
          .horizAlignment(SGHorizontalAlignment.Right)
          .vertAlignment(SGVerticalAlignment.Center),
      ]).translation([20, 40]),

      Group([
        Group([Label().fontKey('Smallest,30').color('white').text('horiz - right, vert - center'), Label().fontKey('Smallest,30').color('white').text(`width - ${sampleWidth}, height - ${sampleHeight}`).translation([0, 40])]),
        Rectangle()
          .id('gridAlignmentFixedSizeBounds')
          .color('#999999')
          .width(sampleWidth)
          .height(sampleHeight)
          .opacity(0.2)
          .translation([0, 100]),
        GridGroup([Rectangle().color('#FF00FF').width(90).height(60), Rectangle().color('#FFFFFF').width(90).height(160), Rectangle().color('#FFFFFF').width(90).height(60), Rectangle().color('#FF00FF').width(90).height(60), Rectangle().color('#FF00FF').width(90).height(60)])
          .id('gridAlignmentFixedSize')
          .columns(columns)
          .itemSpacing([30, 3])
          .translation([0, 100])
          .height(sampleHeight)
          .width(sampleWidth)
          .horizAlignment(SGHorizontalAlignment.Right)
          .vertAlignment(SGVerticalAlignment.Center),
      ]).translation([420, 40]),

      Group([
        Group([Label().fontKey('Smallest,30').color('#ffffff').text('horiz - right, vert - bottom'), Label().fontKey('Smallest,30').color('#ffffff').text(`width - 0, height - 600`).translation([0, 40])]),
        Rectangle().color('#99999990').width(0).height(sampleHeight).opacity(0.2).translation([0, 100]),
        GridGroup([Rectangle().color('#FF00FF90').width(90).height(60), Rectangle().color('#FFFFFF90').width(90).height(160), Rectangle().color('#FFFFFF90').width(90).height(60), Rectangle().color('#FF00FF90').width(90).height(60), Rectangle().color('#FF00FF90').width(90).height(60)])
          .columns(columns)
          .itemSpacing(-20)
          .translation([0, 100])
          .height(sampleHeight)
          .width(0)
          .horizAlignment(SGHorizontalAlignment.Right)
          .vertAlignment(SGVerticalAlignment.Bottom),
      ]).translation([820, 40]),

      Group([
        Group([Label().fontKey('Smallest,30').color('white').text('horiz - right, vert - bottom'), Label().fontKey('Smallest,30').color('white').text(`width - 100, height - 300`).translation([0, 40])]),
        Rectangle().color('#999999').width(100).height(300).opacity(0.2).translation([0, 100]),
        GridGroup([Rectangle().color('#FF00FF').width(90).height(60), Rectangle().color('#FFFFFF').width(90).height(160), Rectangle().color('#FFFFFF').width(90).height(60), Rectangle().color('#FF00FF').width(90).height(60), Rectangle().color('#FF00FF').width(90).height(60)])
          .columns(columns)
          .itemSpacing(10)
          .translation([0, 100])
          .height(300)
          .width(100)
          .horizAlignment(SGHorizontalAlignment.Right)
          .vertAlignment(SGVerticalAlignment.Bottom),
      ]).translation([1420, 40]),
    ];
  }
}
