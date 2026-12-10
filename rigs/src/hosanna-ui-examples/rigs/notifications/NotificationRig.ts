// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NotificationRigViewStruct, NotificationRig } from '@hs-generated/hosanna-ui-examples/rigs/notifications/NotificationRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { NotificationRigState } from '@hs-generated/hosanna-ui-examples/rigs/notifications/NotificationRig-generated-struct';
export { NotificationRigViewStruct, NotificationRig };


import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { NotificationRigSubView } from './NotificationRigSubView';

@view('NotificationRig')
export class NotificationRigView extends BaseExampleScreenView<NotificationRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Notifications',
          fontKey: "theme.fonts.heading-40",
        }),
        Spacer({ height: 20 }),
        HGroup([
          NotificationRigSubView({
            isLeft: true,
          }),
          NotificationRigSubView({
            isLeft: false
          }),
        ])
      ])
    ];
  }
}