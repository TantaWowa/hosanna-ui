// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LabelRigViewStruct, LabelRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/LabelRig-generated-struct';

export { LabelRigViewStruct, LabelRig };

import { ISGNGroup, ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LabelRigState extends ViewState {}

@view('LabelRig')
export class LabelRigView extends BaseExampleScreenView<LabelRigState> {

  protected override createRenderer(): ISGNGroup {
    return this.createLabels();
  }

  createLabels() {
    const contentWidth = 550;
    const labelWidth = 450;

    const label2 = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label2.width = 300;
    label2.height = 50;
    label2.text =
      'This is a sample text for label 2 with ellipsis on the end part';
    label2.color = '#ffffff';
    label2.isTextEllipsized = true;
    label2.translation = [10, 20];

    const label3 = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label3.width = 350;
    label3.height = 50;
    label3.text = 'Truncate On Space, Here We Have Lots Of Spaces';
    label3.color = '#ffffff';
    label3.truncateOnDelimiter = ' ';
    label3.translation = [10, 70];

    const label4 = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label4.width = labelWidth;
    label4.height = 50;
    label4.color = '#ffffff';
    label4.text =
      'Leading ellipsis (in front of the text) example for long text';
    label4.leadingEllipsis = true;
    label4.translation = [10, 120];

    const label5 = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label5.text = 'This is a bold label';
    // label5.whiteSpace = 'normal'; //whitespace needs to be defined
    label5.width = 300;
    label5.height = 50;
    label5.translation = [10, 170];
    // label5.fontWeight = 'bold';
    label5.color = '#ffffff';

    const label6 = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label6.isTextEllipsized = true;
    label6.text =
      'This label has wrapping enabled. It should wrap to the next line when the text is too long for the container.';
    label6.width = 350;
    label6.height = 50;
    label6.color = '#ffffff';
    label6.translation = [10, 220];
    label6.wrap = true;
    // label6.whiteSpace = 'normal';

    const label7 = CreateObject<ISGNLabel>('roSGNode', 'Label');
    label7.isTextEllipsized = false;
    label7.wrap = false;
    label7.color = '#ffffff';
    label7.text =
      'If the text is too long, it will be truncated. And it will probably not show this part';
    label7.width = labelWidth;
    label7.height = 50;
    label7.translation = [10, 270];

    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    rectangle.color = '#ded4d4';
    rectangle.id = 'testRectangle';
    rectangle.width = contentWidth;
    rectangle.height = 1700;

    rectangle.appendChild(label2);
    rectangle.appendChild(label3);
    rectangle.appendChild(label4);
    rectangle.appendChild(label5);
    rectangle.appendChild(label6);
    rectangle.appendChild(label7);
    return rectangle;
  }
}
