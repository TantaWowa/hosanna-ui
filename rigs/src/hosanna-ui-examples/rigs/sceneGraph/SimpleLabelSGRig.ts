// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SimpleLabelSGRigViewStruct, SimpleLabelSGRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/SimpleLabelSGRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { SimpleLabelSGRigState } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/SimpleLabelSGRig-generated-struct';

export { SimpleLabelSGRigViewStruct, SimpleLabelSGRig };

import { ISGNGroup, ISGNRectangle, ISGNSimpleLabel, SGSimpleLabelHorizOrigin, SGSimpleLabelVertOrigin } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
export type { SimpleLabelSGRigState };

@view('SimpleLabelSGRig')
export class SimpleLabelSGRigView extends BaseExampleScreenView<SimpleLabelSGRigState> {
  protected override createRenderer(): ISGNGroup {
    return this.createSimpleLabels();
  }

  createSimpleLabels(): ISGNRectangle {
    const labelWidth = 420;
    const primaryFontSize = 36;
    const secondaryFontSize = 33;

    const col1 = CreateObject<ISGNSimpleLabel>('roSGNode', 'SimpleLabel');
    col1.width = labelWidth;
    col1.height = 44;
    col1.text = 'SimpleLabel: single line (device); fontUri + fontSize + origins';
    col1.color = '#ffffff';
    col1.fontUri = 'font:MediumBoldSystemFont';
    col1.fontSize = primaryFontSize;
    col1.horizOrigin = SGSimpleLabelHorizOrigin.Left;
    col1.vertOrigin = SGSimpleLabelVertOrigin.Top;
    col1.translation = [10, 20];

    const col2 = CreateObject<ISGNSimpleLabel>('roSGNode', 'SimpleLabel');
    col2.width = 280;
    col2.height = 40;
    col2.text = 'Long line truncates with ellipsis when width is tight';
    col2.color = '#cccccc';
    col2.fontUri = 'font:SmallSystemFont';
    col2.fontSize = secondaryFontSize;
    col2.horizOrigin = SGSimpleLabelHorizOrigin.Left;
    col2.vertOrigin = SGSimpleLabelVertOrigin.Center;
    col2.translation = [10, 120];

    const col3 = CreateObject<ISGNSimpleLabel>('roSGNode', 'SimpleLabel');
    col3.width = 200;
    col3.height = 36;
    col3.text = 'Right origin';
    col3.color = '#88ccff';
    col3.fontUri = 'font:MediumSystemFont';
    col3.fontSize = primaryFontSize;
    col3.horizOrigin = SGSimpleLabelHorizOrigin.Right;
    col3.vertOrigin = SGSimpleLabelVertOrigin.Baseline;
    col3.translation = [10, 180];

    const rectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    rectangle.color = '#2a2a2a';
    rectangle.id = 'simpleLabelSGRigBackground';
    rectangle.width = 560;
    rectangle.height = 400;

    rectangle.appendChild(col1);
    rectangle.appendChild(col2);
    rectangle.appendChild(col3);
    return rectangle;
  }
}
