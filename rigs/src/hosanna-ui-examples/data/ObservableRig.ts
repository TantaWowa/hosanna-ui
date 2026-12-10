// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ObservableRigViewStruct, ObservableRig } from '@hs-generated/hosanna-ui-examples/data/ObservableRig-generated-struct';

import { observable, view } from '@hs-src/hosanna-ui/lib/decorators';


export { ObservableRigViewStruct, ObservableRig }
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { SimpleObservable } from './SimpleObservable';
import { ObservableSubView } from './ObservableSubView';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { InjectObservableRig } from '@hs-src/hosanna-ui-examples/data/InjectObservableRig';


export interface ObservableRigState extends ViewState {
  myObservable?: SimpleObservable;
}

@view('ObservableRig')
export class ObservableRigView extends BaseExampleScreenView<ObservableRigState> {
  @observable() myObservable = new SimpleObservable();

  protected override getViews(): ViewStruct<ViewState>[] {
    const name = this.myObservable.name;
    console.info(`ObservableRigView: ${name} - ${this.myObservable.counter}`);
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
          Button({
            text: 'Injected Observable',
          })
            .onClick(() => {
              AppUtils.register('myObservable', this.myObservable);
              this.present(InjectObservableRig());
            })
        ]),
        Spacer({ height: 100 }),
        ObservableSubView({
          myObservable: this.myObservable,
        })
      ])
    ];
  }
}
