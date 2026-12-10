// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CommittedFocusHookRigViewStruct, CommittedFocusHookRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/CommittedFocusHookRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CommittedFocusHookRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/CommittedFocusHookRig-generated-struct';

export { CommittedFocusHookRigViewStruct, CommittedFocusHookRig };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { TabController } from '@hs-src/hosanna-ui/views/aggregate-views/TabController';
import { ITabControllerTab, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ExampleSideMenu } from '../navigation/ExampleSideMenu';
import { SimpleTabChildView } from '../navigation/SimpleTabChildView';
import { CommittedFocusProbe } from './CommittedFocusProbe';

@view('CommittedFocusHookRig')
export class CommittedFocusHookRigView
  extends BaseExampleScreenView<CommittedFocusHookRigState> {
  @state private selectedTabId = 'instructions';

  private tabs: ITabControllerTab[] = [
    {
      id: 'instructions',
      title: 'Instructions',
      view: SimpleTabChildView({
        id: 'committedFocusInstructions',
        title: 'Select Focus proof from the side menu',
      }),
    },
    {
      id: 'proof',
      title: 'Focus proof',
      view: CommittedFocusProbe({ id: 'committedFocusProbe' }),
    },
  ];

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      TabController({
        id: 'committedFocusTabController',
        tabs: this.tabs,
        selectedTab: this.selectedTabId,
      }).nextFocusMap({ left: 'committedFocusSideMenu' }),
      ExampleSideMenu({
        id: 'committedFocusSideMenu',
        tabs: this.tabs,
        selectedButtonId: this.selectedTabId,
      })
        .isInitialFocus()
        .onSelectTab((tabId: string) => {
          this.selectedTabId = tabId;
        })
        .nextFocusMap({ right: 'committedFocusTabController' }),
    ];
  }
}
