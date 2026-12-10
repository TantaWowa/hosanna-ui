// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { DocsNotificationListenerSubViewViewStruct, DocsNotificationListenerSubView } from '@hs-generated/hosanna-ui-examples/rigs/notifications/DocsNotificationListenerSubView-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { DocsNotificationListenerSubViewState } from '@hs-generated/hosanna-ui-examples/rigs/notifications/DocsNotificationListenerSubView-generated-struct';
export { DocsNotificationListenerSubViewViewStruct, DocsNotificationListenerSubView };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { HsNotification, onNotification } from '@hs-src/hosanna-ui/lib/notification-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

enum SampleNotificationType {
  First = 'first',
  Second = 'second',
};

@view('DocsNotificationListenerSubView')
export class DocsNotificationListenerSubViewView extends BaseExampleScreenView<DocsNotificationListenerSubViewState> {
  @state numberOfFirstNotificationsReceived = 0;
  @state numberOfSecondNotificationsReceived = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: `First notifications received: ${this.numberOfFirstNotificationsReceived}`,
        }),
        Label({
          text: `Second notifications received: ${this.numberOfSecondNotificationsReceived}`,
        }),
      ])
        .itemSpacing(20)
        .translation([50, 0])
    ];
  }

  @onNotification(SampleNotificationType.First)
  onFirstNotification(notification: HsNotification<JsonData>) {
    this.numberOfFirstNotificationsReceived++;
    console.info('First notification received:', notification);
  }

  @onNotification(SampleNotificationType.Second)
  onSecondNotification(notification: HsNotification<JsonData>) {
    this.numberOfSecondNotificationsReceived++;
    console.info('Second notification received:', notification);
  }
}