// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MonoSpaceLabelRigViewStruct, MonoSpaceLabelRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/MonoSpaceLabelRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { MonoSpaceLabelRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/MonoSpaceLabelRig-generated-struct';

export { MonoSpaceLabelRigViewStruct, MonoSpaceLabelRig };

import { ISGNGroup, ISGNMonoSpaceLabel, ISGNRectangle, SGHorizontalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
export type { MonoSpaceLabelRigState };

@view('MonoSpaceLabelRig')
export class MonoSpaceLabelRigView extends BaseExampleScreenView<MonoSpaceLabelRigState> {
  protected override createRenderer(): ISGNGroup {
    return this.createMonoSpaceLabels();
  }

  createMonoSpaceLabels(): ISGNRectangle {
    const labelWidth = 420;

    const col1 = CreateObject<ISGNMonoSpaceLabel>('roSGNode', 'MonoSpaceLabel');
    col1.width = labelWidth;
    col1.height = 44;
    col1.text = 'MonoSpaceLabel: aligned columns\nAAAA    12:34:56\nBBBB    01:02:03';
    col1.color = '#ffffff';
    col1.wrap = true;
    col1.translation = [10, 20];

    const col2 = CreateObject<ISGNMonoSpaceLabel>('roSGNode', 'MonoSpaceLabel');
    col2.width = 280;
    col2.height = 40;
    col2.text = 'Single line with ellipsis when width is tight and wrap is false';
    col2.color = '#cccccc';
    col2.wrap = false;
    col2.translation = [10, 120];

    const col3 = CreateObject<ISGNMonoSpaceLabel>('roSGNode', 'MonoSpaceLabel');
    col3.width = 200;
    col3.height = 36;
    col3.text = '0123456789 repeated 0123456789';
    col3.color = '#88ccff';
    col3.horizAlign = SGHorizontalAlignment.Right;
    col3.translation = [10, 180];

    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    rectangle.color = '#2a2a2a';
    rectangle.id = 'monoSpaceLabelRigBackground';
    rectangle.width = 560;
    rectangle.height = 400;

    rectangle.appendChild(col1);
    rectangle.appendChild(col2);
    rectangle.appendChild(col3);
    return rectangle;
  }

}
