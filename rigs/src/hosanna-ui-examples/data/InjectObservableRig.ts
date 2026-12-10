// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { InjectObservableRigViewStruct, InjectObservableRig } from '@hs-generated/hosanna-ui-examples/data/InjectObservableRig-generated-struct';

export { InjectObservableRigViewStruct, InjectObservableRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { SimpleObservable } from './SimpleObservable';
import { injectObservable } from '@hs-src/hosanna-bridge-core/decorators';


// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface InjectObservableRigState extends ViewState {
}

@view('InjectObservableRig')
export class InjectObservableRigView extends BaseExampleScreenView<InjectObservableRigState> {
  @injectObservable() myObservable!: SimpleObservable;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Counter: ' + this.myObservable.counter,
        }),
        Spacer({ height: 40 }),
        HGroup([

          Button({
            text: 'Increment',
          })
            .onClick(() => this.myObservable.counter++),
          Button({
            text: 'Decrement',
          })
            .onClick(() => this.myObservable.counter--),
          Button({
            text: this.myObservable.name,
          })
            .onClick(() => this.myObservable.name = this.myObservable.name === 'John Doe' ? 'Jane Doe' : 'John Doe'),

        ])
      ])
    ];
  }
}
