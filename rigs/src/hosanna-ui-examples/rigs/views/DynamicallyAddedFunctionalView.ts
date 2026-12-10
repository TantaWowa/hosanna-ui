// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DynamicallyAddedFunctionalViewViewStruct, DynamicallyAddedFunctionalView } from '@hs-generated/hosanna-ui-examples/rigs/views/DynamicallyAddedFunctionalView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DynamicallyAddedFunctionalViewState } from '@hs-generated/hosanna-ui-examples/rigs/views/DynamicallyAddedFunctionalView-generated-struct';
export { DynamicallyAddedFunctionalViewViewStruct, DynamicallyAddedFunctionalView };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('DynamicallyAddedFunctionalView')
export class DynamicallyAddedFunctionalViewView extends BaseExampleScreenView<DynamicallyAddedFunctionalViewState> {
  @state flag = false;
  @state whatShouldWeSee = 'Red rect, Blue label, Green Rect';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          width: 1920,
          height: 1080,
          color: '#000000',
        }),
        Button({
          text: 'Toggle Flag'
        })
          .isInitialFocus()
          .translation([300, 300])
          .onClick(() => {
            this.flag = !this.flag;
            this.whatShouldWeSee = this.flag ? 'Should see: Red rect, blue rect, Green Rect' : 'Red rect, Blue label, Green Rect';
          }),

        VGroup([
          Label({ text: this.whatShouldWeSee }),
          Rectangle({
            width: 100,
            height: 100,
            color: '#ff0000',
          })
            .translation([300, 400]),
          Rectangle({
            width: 100,
            height: 50,
            color: '#ffffff',
          }),

          this.getMainView()
            .id('mainView'),

          Rectangle({
            width: 100,
            height: 50,
            color: '#ffffff',
          }),
          Rectangle({
            width: 100,
            height: 100,
            color: '#0000ff',
          })
        ])
          .translation([600, 400])
      ])
    ];
  }

  private getMainView() {
    if (this.flag) {
      return Rectangle({
        id: 'mainView1',
        width: 100,
        height: 100,
        color: '#00ff00',
      })
    } else {
      return Label({
        id: 'mainView2',
        text: 'Hello World',
        width: 100,
        height: 100,
        color: '#0000ff',
      })
    }
  }
}