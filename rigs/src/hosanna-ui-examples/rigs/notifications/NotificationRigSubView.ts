// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NotificationRigSubViewViewStruct, NotificationRigSubView } from '@hs-generated/hosanna-ui-examples/rigs/notifications/NotificationRigSubView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { NotificationRigSubViewState } from '@hs-generated/hosanna-ui-examples/rigs/notifications/NotificationRigSubView-generated-struct';
export { NotificationRigSubViewViewStruct, NotificationRigSubView };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HsNotification, onNotification } from '@hs-src/hosanna-ui/lib/notification-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';

enum SampleNotificationType {
  Left = 'left',
  Right = 'right',
};

@view('NotificationRigSubView')
export class NotificationRigSubViewView extends BaseView<NotificationRigSubViewState> {

  @state isLeft?: boolean = false;
  @state numberOfNotificationsSent = 0;
  @state numberOfLeftNotificationsRecieved = 0;
  @state numberOfRightNotificationsRecieved = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: `${this.isLeft ? 'Left' : 'Right'}`,
          fontKey: "theme.fonts.heading-40",
        }),
        Spacer({ height: 40 }),
        Label({
          text: `Number of notifications sent?: ${this.numberOfNotificationsSent}`,
        }),
        Label({
          text: `Number of left notifications received?: ${this.numberOfLeftNotificationsRecieved}`,
        }),
        Label({
          text: `Number of right notifications received?: ${this.numberOfRightNotificationsRecieved}`,
        }),
        Button({
          text: 'Send Notification',
        }).onClick((event) => {
          this.numberOfNotificationsSent++;
          new HsNotification<JsonData>(this.isLeft ? SampleNotificationType.Left : SampleNotificationType.Right).dispatch();
        })
      ]).width(1000)
        .itemSpacing(20)
    ];
  }

  @onNotification(SampleNotificationType.Left)
  onLeftNotification(notification: HsNotification<JsonData>) {
    this.numberOfLeftNotificationsRecieved++;
    console.info('Left notification received:', notification);
  }

  @onNotification(SampleNotificationType.Right)
  onRightNotification(notification: HsNotification<JsonData>) {
    this.numberOfRightNotificationsRecieved++;
    console.info('Right notification received:', notification);
  }
}