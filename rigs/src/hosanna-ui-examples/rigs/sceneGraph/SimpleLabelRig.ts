// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleLabelRigViewStruct, SimpleLabelRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/SimpleLabelRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SimpleLabelRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/SimpleLabelRig-generated-struct';

export { SimpleLabelRigViewStruct, SimpleLabelRig };

import { SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { SimpleLabel } from '@hs-src/hosanna-ui/views/primitives/SimpleLabel';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export type { SimpleLabelRigState };

@view('SimpleLabelRig')
export class SimpleLabelRigView extends BaseExampleScreenView<SimpleLabelRigState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    const contentWidth = 420;
    const primaryFontSize = 36;
    const secondaryFontSize = 33;

    return [
      VGroup([
        SimpleLabel({
          id: 'simpleLabel1',
          width: contentWidth,
          height: 44,
          text: 'SimpleLabel: single line (device); fontUri + fontSize + origins',
          color: '#ffffff',
          fontUri: 'font:MediumBoldSystemFont',
          fontSize: primaryFontSize,
          horizOrigin: SGSimpleLabelHorizOrigin.Left,
          vertOrigin: SGSimpleLabelVertOrigin.Top,
        }),
        SimpleLabel({
          id: 'simpleLabel2',
          width: 280,
          height: 40,
          text: 'Long line truncates with ellipsis when width is tight',
          color: '#cccccc',
          fontUri: 'font:SmallSystemFont',
          fontSize: secondaryFontSize,
          horizOrigin: SGSimpleLabelHorizOrigin.Left,
          vertOrigin: SGSimpleLabelVertOrigin.Center,
        }),
        SimpleLabel({
          id: 'simpleLabel3',
          width: 200,
          height: 36,
          text: 'Right origin',
          color: '#88ccff',
          fontUri: 'font:MediumSystemFont',
          fontSize: primaryFontSize,
          horizOrigin: SGSimpleLabelHorizOrigin.Right,
          vertOrigin: SGSimpleLabelVertOrigin.Baseline,
        }),
      ])
        .itemSpacing(56)
        .translation([300, 90]),
    ];
  }
}
