// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { GroupsOnKeyEventIssueViewStruct, GroupsOnKeyEventIssue } from '@hs-generated/hosanna-ui-examples/rigs/onKeyEventIssue/GroupsOnKeyEventIssue-generated-struct';

export { GroupsOnKeyEventIssueViewStruct, GroupsOnKeyEventIssue };


import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface GroupsOnKeyEventIssueState extends ViewState {
}

@view('GroupsOnKeyEventIssue')
export class GroupsOnKeyEventIssueView extends BaseView<GroupsOnKeyEventIssueState> {
  // We can easelly reproduce the issue by changing the HGroup to GridGroup, VGroup, Group or HGroup
  // The issue is that the onInputEvent is not being called when we press the arrow keys on the buttons at certain conditions: we are on the edhge of the 'group' and next press will move the focus outside of the 'group'

  // The cause of the problem is the reportInputEvent() method in FocusManager.ts: the isKeyHandledByNavigation parameter should not be true for any arrow key press, but should be set to the result of the focusOnNextControlInDirection() method.

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      // chnage to GridGroup, VGroup, Group or HGroup to see the issue
      HGroup([
        Button({
          id: 'button1',
          text: 'Button 1',
        }),

        Button({
          id: 'button2',
          text: 'Button 2',
        }),

        Button({
          id: 'button3',
          text: 'Button 3',
        }),
      ])
        .isInitialFocus()
        .translation([300, 300])
    ];
  }

  override onInputEvent(event: HsInputEvent): void {
    console.info('screen onInputEvent, key: ', event.key);
    return super.onInputEvent(event);
  }
}
