// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ExampleSideMenuViewStruct, ExampleSideMenu } from '@hs-generated/hosanna-ui-examples/rigs/navigation/ExampleSideMenu-generated-struct';

import { Group } from '@hs-src/hosanna-ui/views/groups/Group';


export { ExampleSideMenuViewStruct, ExampleSideMenu }
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ITabControllerTab, NextViewFocus, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button, ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';
import { DeeplinkMediaType, ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { injectObservable } from '@hs-src/hosanna-bridge-core/decorators';
import { SharedDeeplinkInfo } from '@hs-src/hosanna-ui/deeplinking/SharedDeeplinkInfo';

export enum SideMenuStatus {
  closed = 'closed',
  open = 'open',
}

export interface ExampleSideMenuState extends ViewState {
  tabs: ITabControllerTab[];
  selectedButtonId?: string;
  menuStatus?: SideMenuStatus;
  onSelectTab?: (tabId: string) => void;
}

@view('ExampleSideMenu')
export class ExampleSideMenuView extends BaseExampleScreenView<ExampleSideMenuState> {

  @state selectedButtonId: string = 'home';
  @state tabs: ITabControllerTab[] = [];
  @state onSelectTab?: (tabId: string) => void;
  @state menuStatus = SideMenuStatus.open;
  @state focusId = 'menuGroup';
  @injectObservable() sharedDeeplinkInfo!: SharedDeeplinkInfo;

  protected getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        VGroup([
          ...this.tabs.filter((ti) => !ti.isHiddenTab).map((tabItem) =>
            Button({
              id: tabItem.id,
              text: tabItem.title,
              width: 200,
            })
              .styleKey('controls.Button.sideMenu')
              .onClick((event: ButtonEvent) => {
                this.onSelectTab?.(event.view.id);
              })
              .viewStatus(tabItem.id === this.selectedButtonId ? ViewStatus.Selected : ViewStatus.Normal),
          ),
          Button({
            text: 'Deeplink Episode',
          })
            .styleKey('controls.Button.sideMenu')
            .onClick(() => {
              this.sharedDeeplinkInfo.configure({
                contentId: 'example-media-id',
                mediaType: DeeplinkMediaType.Episode,
              })
            }),
          Button({
            text: 'Deeplink Series',
          })
            .styleKey('controls.Button.sideMenu')
            .onClick(() => {
              this.sharedDeeplinkInfo.configure({
                contentId: 'example-series-id',
                mediaType: DeeplinkMediaType.Series,
              })
            }),
          Button({
            text: 'Deeplink Movie',
          })
            .styleKey('controls.Button.sideMenu')
            .onClick(() => {
              this.sharedDeeplinkInfo.configure({
                contentId: 'example-movie-id',
                mediaType: DeeplinkMediaType.Movie,
              })
            }),
        ])
          .id('menuGroup')

          .translation([0, 300]),
      ]).nextFocusMap({
        right: NextViewFocus.Exit,
        up: NextViewFocus.Exit,
        down: NextViewFocus.Exit,
        default: NextViewFocus.Maintain,
      }),
    ];
  }

  protected override getInitialFocusId() {
    return 'menuGroup';
  }

  onFocus(): void {
    super.onFocus();
    console.info('focused on simple view');
    this.menuStatus = SideMenuStatus.open;
  }

  onBlur(): void {
    super.onBlur();
    console.info('blurred on simple view');
    this.menuStatus = SideMenuStatus.closed;
  }
}
