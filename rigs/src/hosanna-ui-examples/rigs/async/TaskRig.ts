// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TaskRigViewStruct, TaskRig } from '@hs-generated/hosanna-ui-examples/rigs/async/TaskRig-generated-struct';

export { TaskRigViewStruct, TaskRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';

import { Http } from '@hs-generated-async/AsyncManagerCommands';
import { IHsFetchResponse } from '@hs-src/hosanna-bridge-core/api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface TaskRigState extends ViewState {
  loadingState: 'idle' | 'loading' | 'loaded';
  result: string;
}

@view('TaskRig')
export class TaskRigView extends BaseExampleScreenView<TaskRigState> {

  @state loadingState = 'idle';
  @state result = '';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Simple Task Rig'
        }),
        Spacer({
          height: 100
        }),
        Button({
          text: 'Load some data',
          styleKey: 'controls.Button.primary',
          width: 300,
          height: 50
        }).isInitialFocus()
          .onClick(() => {
            console.info('[TaskRig] Button onClick handler called!');
            this.loadingState = 'loading';
            console.info('[TaskRig] Calling dispatch with Http.Get');
            const promise = this.dispatch<IHsFetchResponse>(Http.Get, {
              url: 'https://dummyjson.com/test'
            });
            console.info('[TaskRig] dispatch returned promise:', typeof promise);
            return promise
              .then<void>((response: IHsFetchResponse) => {
                console.info('[TaskRig] Promise resolved with response:', response);
                this.loadingState = 'loaded';
                this.result = JSON.stringify(response);
              })
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              .catch((reason: any): void => {
                console.error('[TaskRig] Promise rejected with reason:', reason);
                this.loadingState = 'error ' + reason;
              });
          }),
        Label({
          text: `State: ${this.loadingState}`
        }),
        Label({
          text: `Result: ${this.result}`
        })

      ])
    ];
  }
}