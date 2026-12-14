// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ScreenPusherViewStruct, ScreenPusher } from '@hs-generated/hosanna-ui-examples/rigs/navigation/AggregateTransitionRigViews/ScreenPusher-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ScreenPusherState } from '@hs-generated/hosanna-ui-examples/rigs/navigation/AggregateTransitionRigViews/ScreenPusher-generated-struct';
export { ScreenPusherViewStruct, ScreenPusher };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../../BaseExampleScreen';

import { ViewStruct, ViewState, FocusChildChangeEvent, INavController } from '@hs-src/hosanna-ui/views/lib/view-api';

import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { getRandomColor } from '@hs-src/hosanna-ui/views/lib/ComponentUtils';

interface NavigationControllerCommands {
  push(view: ViewStruct<ViewState>, animated?: boolean, transitionStyleKey?: string): void;
  pop(animated?: boolean): void;
}

@view('ScreenPusher')
export class ScreenPusherView extends BaseExampleScreenView<ScreenPusherState> {
  @state viewIndex = 0;
  @state title = '';
  @state nestedPop = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({
          // color: '#777777',
          color: this.nestedPop ? '#b7dce8' : this.viewIndex === 0 ? '#ffee00' : getRandomColor(),
          translation: [0, 0],
          canReceiveFocus: false,
          width: 1920,
          height: 800,
        }),

        VGroup([
          Label({
            text: this.title,
            color: '#000000',
          }),

          Label({
            id: 'navigationDepth',
            text: `Navigation Child View Index ${this.viewIndex}`,
            color: '#000000',
          }),

          Button({
            id: 'Button2',
            text: 'Pop',
            styleKey: 'controls.Button.primary',
          })
            .isInitialFocus()
            .onFocus(() => console.info('focused on button2'))
            .onClick(() => {
              (this.parent as unknown as NavigationControllerCommands).pop(!this.nestedPop);
            }),

          Button({
            id: 'Button1',
            text: 'Push',
            styleKey: 'controls.Button.primary',
          })
            .onFocus(() => console.info('focused on button1'))
            .onClick(() => {
              console.info('pushing view');
              const nextView = ScreenPusher({ viewIndex: this.viewIndex + 1, title: this.nestedPop ? this.title : '', nestedPop: this.nestedPop });
              const navigationController = this.parent as unknown as NavigationControllerCommands;
              navigationController.push(nextView, !this.nestedPop, this.viewIndex === 2 ? 'controls.NavController.transition.fadeQuickBlack' : undefined);
            }),

        ])
          .translation([600, 300])
          .onFocusedChildChange((event: FocusChildChangeEvent) => {
            console.info('focused id has changed', event.view.id);
          }),
      ]),
    ];
  }

  override onDidAddToAggregateView(view: IAggregateView): void {
    super.onDidAddToAggregateView(view);
    console.info('ScreenPusher.onDidAddToAggregateView', this.id);
  }

  override onDidReappearInAggregateView(view: IAggregateView): void {
    super.onDidReappearInAggregateView(view);
    if (this.nestedPop && this.viewIndex === 1) {
      (view as INavController).pop(false);
    }
  }

  override onDidRemoveFromAggregateView(view: IAggregateView): void {
    super.onDidRemoveFromAggregateView(view);
    console.info('ScreenPusher.onDidRemoveFromAggregateView', this.id);
  }

  override onWillAddToAggregateView(view: IAggregateView): void {
    super.onWillAddToAggregateView(view);
    console.info('ScreenPusher.onWillAddToAggregateView', this.id);
  }
  override onWillRemoveFromAggregateView(view: IAggregateView): void {
    super.onWillRemoveFromAggregateView(view);
    console.info('ScreenPusher.onWillRemoveFromAggregateView', this.id);
  }

  override onAppear(): void {
    super.onAppear();
    console.info('ScreenPusher.onAppear', this.id);
  }

  override onDisappear(): void {
    super.onDisappear();
    console.info('ScreenPusher.onDisappear', this.id);
  }

}
