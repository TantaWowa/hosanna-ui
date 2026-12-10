// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DocsNotificationActionSubRigViewStruct, DocsNotificationActionSubRig } from '@hs-generated/hosanna-ui-examples/rigs/notifications/DocsNotificationActionSubRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DocsNotificationActionSubRigState } from '@hs-generated/hosanna-ui-examples/rigs/notifications/DocsNotificationActionSubRig-generated-struct';
export { DocsNotificationActionSubRigViewStruct, DocsNotificationActionSubRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { HsNotification } from '@hs-src/hosanna-ui/lib/notification-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';



enum SampleNotificationType {
  First = 'first',
  Second = 'second',
};

@view('DocsNotificationActionSubRig')
export class DocsNotificationActionSubRigView extends BaseExampleScreenView<DocsNotificationActionSubRigState> {
  @state numberOfNotificationsSent = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: `Notifications sent: ${this.numberOfNotificationsSent}`,
        }),
        Button({
          text: 'Send First Notification',
          width: 500
        }).onClick(() => {
          this.numberOfNotificationsSent++;
          new HsNotification<JsonData>(SampleNotificationType.First).dispatch();
        }),
        Button({
          text: 'Send Second Notification',
          width: 500
        }).onClick(() => {
          this.numberOfNotificationsSent++;
          new HsNotification<JsonData>(SampleNotificationType.Second).dispatch();
        }),
      ])
        .itemSpacing(20)
        .translation([50, 0])
    ];
  }
}