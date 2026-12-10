// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { RectangleRigViewStruct, RectangleRig } from '@hs-generated/hosanna-ui-examples/rigs/sceneGraph/RectangleRig-generated-struct';

import { ISGNGroup, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';


export { RectangleRigViewStruct, RectangleRig }
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface RectangleRigState extends ViewState {}

@view('RectangleRig')
export class RectangleRigView extends BaseExampleScreenView<RectangleRigState> {
  protected override createRenderer(): ISGNGroup {
    return this.createRectangles();
  }

  createRectangles() {
    const group = CreateObject<ISGNGroup>('roSGNode', 'Group');
    const blueRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    blueRectangle.color = '#0000FF';
    blueRectangle.width = 70;
    blueRectangle.height = 120;
    blueRectangle.translation = [320, 150];
    blueRectangle.opacity = 0.4;
    blueRectangle.rotation = 45;
    group.appendChild(blueRectangle);

    const redRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    redRectangle.color = '#FF0000';
    redRectangle.width = 100;
    redRectangle.height = 100;
    redRectangle.translation = [200, 150];
    group.appendChild(redRectangle);

    const greenRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    greenRectangle.color = '#00FF00';
    greenRectangle.width = 100;
    greenRectangle.height = 100;
    greenRectangle.translation = [250, 150];
    greenRectangle.scale = [0.5, 1.5];
    greenRectangle.visible = true;
    group.appendChild(greenRectangle);

    const backgroundRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    backgroundRectangle.color = '#0000FF'; // Solid blue
    backgroundRectangle.width = 200;
    backgroundRectangle.height = 200;
    backgroundRectangle.translation = [250, 10];
    group.appendChild(backgroundRectangle);

    const blendedRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    blendedRectangle.color = 'rgba(255, 0, 0, 0.3)'; // 50% transparent red
    blendedRectangle.width = 150;
    blendedRectangle.height = 150;
    blendedRectangle.translation = [300, 50];
    blendedRectangle.blendingEnabled = true;
    group.appendChild(blendedRectangle);

    return group;
  }
}
