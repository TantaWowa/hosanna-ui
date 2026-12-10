// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LoadingSpinnerRigViewStruct, LoadingSpinnerRig } from '@hs-generated/hosanna-ui-examples/controls/LoadingSpinnerRig-generated-struct';

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';

export { LoadingSpinnerRigViewStruct, LoadingSpinnerRig }

import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../rigs/BaseExampleScreen';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Spinner } from '@hs-src/hosanna-ui/views/controls/Spinner';
import { Picker } from '@hs-src/hosanna-ui/views/controls/Picker';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LoadingSpinnerRigState extends ViewState {
}

@view('LoadingSpinnerRig')
export class LoadingSpinnerRigView extends BaseExampleScreenView<LoadingSpinnerRigState> {
  @state isSpinnerActive = true;
  @state pickerItems = ['First option', 'Second option', 'Third option'];
  @state selectedIndex = 1;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Spacer({ height: 50 }),
        Label({
          text: 'Spinner and Picker',
          color: '#ffffff'
        }),
        Spacer({ height: 50 }),

        // Loading Spinner
        Spinner({
          id: 'spinner',
          active: this.isSpinnerActive,
          width: 70,
          height: 70,
        }),
        Spacer({ height: 50 }),
        // Control Buttons
        Label({
          text: 'Spinner Controls:',
          color: '#cccccc'
        }),
        Spacer({ height: 20 }),

        HGroup([
          Button({
            text: 'Start',
            width: 150,
            height: 50
          }).onClick(() => {
            this.isSpinnerActive = true;
          }),

          Spacer({ width: 20 }),

          Button({
            text: 'Stop',
            width: 150,
            height: 50
          }).onClick(() => {
            this.isSpinnerActive = false;
          }),
        ]),

        Spacer({ height: 50 }),
        Picker({
          id: 'picker',
          items: this.pickerItems,
          selectedIndex: this.selectedIndex,
          width: 320,
          height: 200,
          onSelectionChange: (event) => { this.selectedIndex = event.index; },
        }),
        Label({ text: `Selected: ${this.pickerItems[this.selectedIndex] ?? ''}` }),
        Button({ text: 'Replace options', width: 320, height: 50 }).onClick(() => {
          this.pickerItems = this.pickerItems[0] === 'First option'
            ? ['Updated first', 'Updated second', 'Updated third']
            : ['First option', 'Second option', 'Third option'];
        }),

      ])
    ];
  }
}
