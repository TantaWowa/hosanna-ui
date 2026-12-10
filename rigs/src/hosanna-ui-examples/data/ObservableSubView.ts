// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ObservableSubViewViewStruct, ObservableSubView } from '@hs-generated/hosanna-ui-examples/data/ObservableSubView-generated-struct';

export { ObservableSubViewViewStruct, ObservableSubView };


import { observable, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { SimpleObservable } from './SimpleObservable';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';


export interface ObservableSubViewState extends ViewState {
  myObservable?: SimpleObservable;
}

@view('ObservableSubView')
export class ObservableSubViewView extends BaseExampleScreenView<ObservableSubViewState> {
  @observable() myObservable = new SimpleObservable();

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          color: '#00ffff',
          width: 1920,
          height: 1080,
        }),
        VGroup([
          Label({
            color: '#000000',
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
      ])
    ];
  }
}
