// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { GroupAlignmentRigViewViewStruct, GroupAlignmentRigView } from '@hs-generated/hosanna-ui-examples/rigs/views/GroupAlignmentRigView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { GroupAlignmentRigViewState } from '@hs-generated/hosanna-ui-examples/rigs/views/GroupAlignmentRigView-generated-struct';
export { GroupAlignmentRigViewViewStruct, GroupAlignmentRigView };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('GroupAlignmentRigView')
export class GroupAlignmentRigViewView extends BaseExampleScreenView<GroupAlignmentRigViewState> {
  blockHieghts = [400, 0, 100];
  blockWidths = [1000, 0, 500];
  @state labelHeight = 40;

  constructor() {
    super();
    // setInterval(() => {
    //   this.labelHeight += 4;
    //   if (this.labelHeight > 400) {
    //     this.labelHeight = 20;
    //   }
    // }, 1000 / 60);
  }
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Label().fontKey('Smallest,30').color('white').text('horiz - right, vert - center'),
        Label().fontKey('Smallest,30').color('white').text(`width - 0, height - ${this.blockHieghts[0]}`).translation([0, 40]),
      ]).translation([0, 30]),
      Group([
        Rectangle().color('#000000').width(400).height(this.blockHieghts[0]).opacity(0.8),
        VGroup([
          Rectangle().color('#FF0000').width(400).height(30),
          Label().fontKey('Smallest,30').text('horiz - right, vert - center').color('#ffffff').height(this.labelHeight),
          Rectangle().color('#FFFF00').width(200).height(80),
          Rectangle().color('#FF00FF').width(90).height(60),
        ])
          .id('groupAlignmentPrimary')
          .height(this.blockHieghts[0])
          .horizAlignment(SGHorizontalAlignment.Right)
          .vertAlignment(SGVerticalAlignment.Center),
      ]).translation([0, 110]),

      Group([
        Label().fontKey('Smallest,30').text('horiz - center, vert - bottom'),
        Label().fontKey('Smallest,30').text(`width - 200, height - ${this.blockHieghts[0]}`).translation([0, 40]),
      ]).translation([510, 30]),
      Group([
        Rectangle().color('#999999').width(200).height(this.blockHieghts[0]).opacity(0.2),
        VGroup([Rectangle().color('#FF0000').width(400).height(30), Rectangle().color('#FFFF00').width(200).height(80), Rectangle().color('#FF00FF').width(90).height(60)])
          .width(200)
          .height(this.blockHieghts[0])
          .horizAlignment(SGHorizontalAlignment.Center)
          .vertAlignment(SGVerticalAlignment.Bottom),
      ]).translation([510, 110]),

      Group([Label().fontKey('Smallest,30').text('horiz - right, vert - center'), Label().fontKey('Smallest,30').text(`width - 0, height - ${this.blockHieghts[1]}`).translation([0, 40])]).translation(
        [920, 30],
      ),
      Group([
        Rectangle().color('#999999').width(400).height(170).opacity(0.2),
        VGroup([Rectangle().color('#FF0000').width(400).height(30), Rectangle().color('#FFFF00').width(200).height(80), Rectangle().color('#FF00FF').width(90).height(60)])
          .height(this.blockHieghts[1])
          .horizAlignment(SGHorizontalAlignment.Right)
          .vertAlignment(SGVerticalAlignment.Center),
      ]).translation([920, 110]),

      Group([
        Label().fontKey('Smallest,30').text('horiz - center, vert - bottom'),
        Label().fontKey('Smallest,30').text(`width - 500, height - ${this.blockHieghts[1]}`).translation([0, 40]),
      ]).translation([1330, 30]),
      Group([
        Rectangle().color('#999999').width(500).height(170).opacity(0.2),
        VGroup([Rectangle().color('#FF0000').width(400).height(30), Rectangle().color('#FFFF00').width(200).height(80), Rectangle().color('#FF00FF').width(90).height(60)])
          .height(this.blockHieghts[1])
          .width(500)
          .horizAlignment(SGHorizontalAlignment.Center)
          .vertAlignment(SGVerticalAlignment.Bottom),
      ]).translation([1330, 110]),

      Group([
        Rectangle().color('#000000').width(1920).height(3).opacity(1).translation([0, -10]),
        Group([
          Label().fontKey('Smallest,30').text('horiz - right, vert - center'),
          Label().fontKey('Smallest,30').text(`width - ${this.blockWidths[0]}, height - ${this.blockHieghts[2]}`).translation([0, 40]),
        ]),
        Group([
          Rectangle().color('#999999').width(this.blockWidths[0]).height(this.blockHieghts[2]).opacity(0.2),
          HGroup([Rectangle().color('#FF0000').width(400).height(30), Rectangle().color('#FFFF00').width(200).height(80), Rectangle().color('#FF00FF').width(90).height(60)])
            .id('groupAlignmentHorizontal')
            .width(this.blockWidths[0])
            .height(this.blockHieghts[2])
            .horizAlignment(SGHorizontalAlignment.Right)
            .vertAlignment(SGVerticalAlignment.Center),
        ]).translation([600, 0]),

        Group([
          Label().fontKey('Smallest,30').text('horiz - center, vert - bottom'),
          Label().fontKey('Smallest,30').text(`width - ${this.blockWidths[1]}, height - ${this.blockHieghts[1]}`).translation([0, 40]),
        ]).translation([0, 120]),
        Group([
          Rectangle().color('#999999').width(690).height(80).opacity(0.2),
          HGroup([Rectangle().color('#FF0000').width(400).height(30), Rectangle().color('#FFFF00').width(200).height(80), Rectangle().color('#FF00FF').width(90).height(60)])
            .width(this.blockWidths[1])
            .height(this.blockHieghts[1])
            .horizAlignment(SGHorizontalAlignment.Center)
            .vertAlignment(SGVerticalAlignment.Bottom),
        ]).translation([600, 120]),

        Group([
          Label().fontKey('Smallest,30').text('horiz - right, vert - top'),
          Label().fontKey('Smallest,30').text(`width - ${this.blockWidths[2]}, height - ${this.blockHieghts[2]}`).translation([0, 40]),
        ]).translation([0, 230]),
        Group([
          Rectangle().color('#999999').width(this.blockWidths[2]).height(this.blockHieghts[2]).opacity(0.2),
          HGroup([Rectangle().color('#FF0000').width(400).height(30), Rectangle().color('#FFFF00').width(200).height(80), Rectangle().color('#FF00FF').width(90).height(60)])
            .width(this.blockWidths[2])
            .height(this.blockHieghts[2])
            .horizAlignment(SGHorizontalAlignment.Right)
            .vertAlignment(SGVerticalAlignment.Top),
        ]).translation([600, 230]),
      ]).translation([20, 540]),
    ];
  }
}
