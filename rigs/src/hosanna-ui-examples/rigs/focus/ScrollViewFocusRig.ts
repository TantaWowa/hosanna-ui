// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScrollViewFocusRigViewStruct, ScrollViewFocusRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/ScrollViewFocusRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ScrollViewFocusRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/ScrollViewFocusRig-generated-struct';
export { ScrollViewFocusRigViewStruct, ScrollViewFocusRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { ScrollView } from '@hs-src/hosanna-ui/views/controls/ScrollView';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';

@view('ScrollViewFocusRig')
export class ScrollViewFocusRigView extends BaseExampleScreenView<ScrollViewFocusRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      ScrollView([
        Button({
          id: 'scroll-to-top',
          text: 'Top Button'
        })
          .isInitialFocus()
          .nextFocusMap({
            down: 'scroll-to-bottom'
          }),

        Button({
          id: 'scroll-to-bottom',
          text: 'Bottom Button',
        })
          .translation([0, 100])
          .nextFocusMap({
            up: 'scroll-to-top'
          }),

      ])
        .id('scroll-view')
        .translation([300, 300])
        .nextFocusMap({
          right: 'right-button'
        }),

        Button({
          id: 'right-button',
          text: 'Right Button'
        })
          .translation([1000, 360])
          .nextFocusMap({
            left: 'scroll-view',
          })
    ];
  }
}