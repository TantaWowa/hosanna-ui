// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { NavigationChildViewViewStruct, NavigationChildView } from '@hs-generated/hosanna-ui-examples/rigs/navigation/NavigationChildView-generated-struct';

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';


export { NavigationChildViewViewStruct, NavigationChildView }
import { FocusChildChangeEvent, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { getRandomColor } from '@hs-src/hosanna-ui/views/lib/ComponentUtils';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';

interface NavigationControllerCommands {
  push(view: ViewStruct<ViewState>): void;
  pop(): void;
}

export interface NavigationChildViewState extends ViewState {
  viewIndex?: number;
}

@view('NavigationChildView')
export class NavigationChildViewView extends BaseExampleScreenView<NavigationChildViewState> {

  @state viewIndex = 0;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle()
          .color(this.viewIndex === 0 ? '#ffee00' : getRandomColor())
          .translation([0, 0])
          .canReceiveFocus(false)
          .size(1920, 800),
        VGroup([
          Label({ id: `navigationChildTitle-${this.viewIndex}`, text: `Navigation Child View Index ${this.viewIndex}` }).color('#000000'),
          Rectangle().size(0, 100),
          Button({
            id: 'Button2',
            text: 'Pop',
          })
            .isInitialFocus()
            .styleKey('controls.Button.primary')
            .onFocus(() => console.info('focused on button2'))
            .onClick(() => {
              (this.parent as unknown as NavigationControllerCommands).pop();
            }),
          Button({
            id: 'Button1',
            text: 'Push',
          })
            .styleKey('controls.Button.primary')
            .onFocus(() => console.info('focused on button1'))
            .onClick(() => {
              console.info('pushing view');
              const nextView = NavigationChildView({ viewIndex: this.viewIndex + 1 });
              (this.parent as unknown as NavigationControllerCommands).push(nextView);
            }),
        ]).onFocusedChildChange((event: FocusChildChangeEvent) => {
          console.info('focused id has changed', event.view.id);
        }),
      ]),
    ];
  }


  override onDidAddToAggregateView(view: IAggregateView): void {
    super.onDidAddToAggregateView(view);
    console.info('NavigationChildViewView.onDidAddToAggregateView', this.id);
  }

  override onDidRemoveFromAggregateView(view: IAggregateView): void {
    super.onDidRemoveFromAggregateView(view);
    console.info('NavigationChildViewView.onDidRemoveFromAggregateView', this.id);
  }

  override onWillAddToAggregateView(view: IAggregateView): void {
    super.onWillAddToAggregateView(view);
    console.info('NavigationChildViewView.onWillAddToAggregateView', this.id);
  }

  override onWillRemoveFromAggregateView(view: IAggregateView): void {
    super.onWillRemoveFromAggregateView(view);
    console.info('NavigationChildViewView.onWillRemoveFromAggregateView', this.id);
  }

  override onDidAppearInAggregateView(view: IAggregateView): void {
    super.onDidAppearInAggregateView(view);
    console.info('NavigationChildViewView.onDidAppearInAggregateView', this.id);
  }

  override onDidReappearInAggregateView(view: IAggregateView): void {
    super.onDidReappearInAggregateView(view);
    console.info('NavigationChildViewView.onDidReappearInAggregateView', this.id);
  }

  override onDisappearFromAggregateView(view: IAggregateView): void {
    super.onDisappearFromAggregateView(view);
    console.info('NavigationChildViewView.onDisappearFromAggregateView', this.id);
  }

}
