// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ObserveSGNodeFieldRigViewStruct, ObserveSGNodeFieldRig } from '@hs-generated/hosanna-ui-examples/data/ObserveSGNodeFieldRig-generated-struct';

export { ObserveSGNodeFieldRigViewStruct, ObserveSGNodeFieldRig };



import { IROSGNodeEvent, ISGNPoster, SGImageLoadStatus } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ObserveSGNodeFieldRigState extends ViewState {
}

@view('ObserveSGNodeFieldRig')
export class ObserveSGNodeFieldRigView extends BaseExampleScreenView<ObserveSGNodeFieldRigState> {
  private posterNode: ISGNPoster
  @state loadStatus: SGImageLoadStatus = SGImageLoadStatus.None;

  constructor() {
    super();
    this.posterNode = CreateObject<ISGNPoster>('roSGNode', 'Poster');
    this.posterNode.translation = [400, 400];
    this.posterNode.observeField('loadStatus', this.onLoadStatus.bind(this));
  }
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ color: '#00ff00' })
          .size(1920, 1080),
        Label({ text: `Poster load status is ${this.loadStatus}`, translation: [200, 200] }),
        Button({
          text: "Set poster image",
          width: 500
        })
          .isInitialFocus()
          .onClick(() => {
            this.posterNode.uri = 'https://placebear.com/200/300'
          }),
      ])
    ];
  }


  private onLoadStatus(event: IROSGNodeEvent<SGImageLoadStatus>) {
    this.loadStatus = event.getData();
  }
}
