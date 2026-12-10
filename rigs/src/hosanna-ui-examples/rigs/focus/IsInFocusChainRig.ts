// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { IsInFocusChainRigViewStruct, IsInFocusChainRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/IsInFocusChainRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { IsInFocusChainRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/IsInFocusChainRig-generated-struct';
export { IsInFocusChainRigViewStruct, IsInFocusChainRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';

@view('IsInFocusChainRig')
export class IsInFocusChainRigView extends BaseExampleScreenView<IsInFocusChainRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Button({
          id: 'button1',
          text: 'Button 1',
        })
          .translation([120, 120])
          .onBlur(() => {
            const button = this.getSubView('button1', true);
            if (button) {
              console.info('Button 1 blurred, isInFocusChain:', button.isInFocusChain());
            }
          })
          .onFocus(() => {
            const button = this.getSubView('button1', true);
            if (button) {
              console.info('Button 1 focused, isInFocusChain:', button.isInFocusChain());
            }
          }),

        Button({
          id: 'button2',
          text: 'Button 2',
        })
      ])
        .translation([120, 120])
        .itemSpacing(30)
    ];
  }
}