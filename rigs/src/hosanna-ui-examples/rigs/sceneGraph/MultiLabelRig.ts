// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MultiLabelRigViewStruct, MultiLabelRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/MultiLabelRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { MultiLabelRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/MultiLabelRig-generated-struct';
export { MultiLabelRigViewStruct, MultiLabelRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { GridGroup } from '@hs-src/hosanna-ui/views/groups/GridGroup';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Color } from '@hs-src/hosanna-ui/hosanna-api';
import { SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { UnderlineButton } from '../../../hosanna-ui-examples/rigs/measurements/UnderlineButton';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('MultiLabelRig')
export class MultiLabelRigView extends BaseExampleScreenView<MultiLabelRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    const contentWidth = 1500;

    return [
      VGroup([
        Label({ text: 'Hosanna UI Core Demo - MultiLabelRig View', width: contentWidth, wrap: false }),

        Label({ text: 'Illustrating usage of GridGroups with Labels and multi-column arrangements.', width: contentWidth, wrap: false }),
        // Privacy Settings section using GridGroup
        GridGroup(this.createPrivacySettingsContent(contentWidth))
          .isInitialFocus()
          .columns([1, 1, 3, 1, 3])
          .width(contentWidth)
          .horizAlignment(SGHorizontalAlignment.Center)
          .vertAlignment(SGVerticalAlignment.Center),

        Label({ text: 'Left Top Align', width: contentWidth }),
        // Three GridGroups with different alignment settings
        GridGroup(this.makeRectangles())
          .columns([1, 3, 2])
          .width(contentWidth)
          .horizAlignment(SGHorizontalAlignment.Left)
          .vertAlignment(SGVerticalAlignment.Top),

        Label({ text: 'Center, Aligned with BG', width: contentWidth }),
        GridGroup(this.makeRectangles())
          .columns([5, 5])
          // .height(500)
          .width(contentWidth)
          .horizAlignment(SGHorizontalAlignment.Center)
          .vertAlignment(SGVerticalAlignment.Center),

        Label({ text: 'Center Vertically', fontKey: 'Small,20', width: contentWidth }),
        GridGroup(this.makeRectangles())
          .columns([2, 2, 2, 2, 2])
          .height(500)
          .width(contentWidth)
          .horizAlignment(SGHorizontalAlignment.Center)
          .vertAlignment(SGVerticalAlignment.Center),

      ]).itemSpacing(20)
    ];
  }

  // Function to create Privacy Settings content with Labels and Buttons
  createPrivacySettingsContent(contentWidth: number) {
    const buttonWidth = 200;

    return [
      // Title
      Label({
        text: 'Privacy Settings',
        fontKey: 'LargeBold,32',
        width: contentWidth,
        wrap: false
      }),

      // Description text with underlined buttons
      Label({
        text: 'By continuing to use our site and services, you agree to our',
        fontKey: 'Medium,24',
        width: contentWidth,
        wrap: false
      }),
      UnderlineButton({
        text: 'Privacy Policy',
        color: '#ffffff',
        underlineColor: '#ffffff'
      }),
      Label({
        text: ' and ',
        fontKey: 'Medium,24',
        width: contentWidth,
        wrap: false
      }),
      UnderlineButton({
        text: 'Terms of Use',
        color: '#ffffff',
        underlineColor: '#ffffff'
      }),
      Label({
        text: ', including mandatory arbitration of disputes, as well as the use of tracking technologies based on your preferences below.',
        fontKey: 'Medium,24',
        width: contentWidth,
        wrap: false
      }),

      // Bottom row of buttons
      Button({
        text: 'Allow All',
        backgroundColor: '#000000',
        color: '#ffffff',
        width: buttonWidth,
        height: 50
      }),
      Button({
        text: 'Decline All',
        backgroundColor: '#000000',
        color: '#ffffff',
        width: buttonWidth,
        height: 50
      }),
      Button({
        text: 'Privacy Settings',
        backgroundColor: '#000000',
        color: '#ffffff',
        width: buttonWidth,
        height: 50
      })
    ];
  }

  // Helper function to generate rectangles from color/size map
  makeRectangles() {
    const colorSizeMap: Array<{ color: Color; width: number }> = [
      { color: Color.Red, width: 100 },
      { color: Color.Green, width: 120 },
      { color: Color.Blue, width: 140 },
      { color: Color.Yellow, width: 160 },
      { color: Color.Orange, width: 180 },
      { color: Color.Purple, width: 200 },
      { color: Color.Cyan, width: 220 },
      { color: Color.Pink, width: 240 },
      { color: Color.LightGray, width: 260 },
      { color: Color.Black, width: 280 },
    ];
    return colorSizeMap.map(({ color, width }) =>
      Rectangle({
        color,
        height: 40,
        width: width,
      })
    );
  }
}
