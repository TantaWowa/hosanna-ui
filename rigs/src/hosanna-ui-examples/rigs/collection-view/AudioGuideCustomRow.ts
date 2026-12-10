// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AudioGuideCustomRowViewStruct, AudioGuideCustomRow } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/AudioGuideCustomRow-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AudioGuideCustomRowState } from '@hs-generated/hosanna-ui-examples/rigs/collection-view/AudioGuideCustomRow-generated-struct';
export { AudioGuideCustomRowViewStruct, AudioGuideCustomRow };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

/** Child controls own speech when the framework CustomViewRow receives focus. */
@view('AudioGuideCustomRow')
export class AudioGuideCustomRowView extends BaseView<AudioGuideCustomRowState> {
  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Button({ id: 'audioGuideCustomFirstAction', text: 'First hero action', width: 420, height: 64 })
          .isInitialFocus()
          .nextFocusMap({ right: 'audioGuideCustomSecondAction' }),
        Button({ id: 'audioGuideCustomSecondAction', text: 'Second hero action', width: 420, height: 64 })
          .translation([460, 0])
          .nextFocusMap({ left: 'audioGuideCustomFirstAction' }),
      ]).width(1600).height(200),
    ];
  }
}
