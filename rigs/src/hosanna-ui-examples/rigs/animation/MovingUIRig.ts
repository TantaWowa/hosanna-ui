// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { MovingUIRigViewStruct, MovingUIRig } from '@hs-generated/hosanna-ui-examples/rigs/animation/MovingUIRig-generated-struct';

export { MovingUIRigViewStruct, MovingUIRig };


import { ISGNGroup, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MovingUIRigState extends ViewState {}

@view('MovingUIRig')
export class MovingUIRigView extends BaseExampleScreenView<MovingUIRigState> {


  protected override createRenderer(): ISGNGroup {
    return this.createMovingUIScene();
  }

  createMovingUIScene() {
    const backgroundRectangle = CreateObject<ISGNRectangle>(
      'roSGNode',
      'Rectangle'
    );
    backgroundRectangle.color = '#000000'; // Solid blue
    backgroundRectangle.width = 1920;
    backgroundRectangle.height = 1080;
    backgroundRectangle.translation = [0, 0];

    const topRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    topRectangle.color = '#ffffff'; // Solid blue
    topRectangle.width = 400;
    topRectangle.height = 200;
    topRectangle.translation = [0, 0];

    const timerB = AppUtils.setTimer(
      () =>
        topRectangle.translation = [
          30,
          topRectangle.translation[1] + 1,
        ],
      30,
      true
    );
    AppUtils.setTimer(
      () =>
        topRectangle.translation = [
          30,
          topRectangle.translation[1] + 1,
        ],
      10,
      true
    );
    AppUtils.setTimer(() => AppUtils.clearInterval(timerB), 300);
    return backgroundRectangle;
  }
}
