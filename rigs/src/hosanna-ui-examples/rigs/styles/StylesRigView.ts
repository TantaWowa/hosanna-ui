// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { StylesRigViewViewStruct, StylesRigView } from '@hs-generated/hosanna-ui-examples/rigs/styles/StylesRigView-generated-struct';

import { view, state } from '@hs-src/hosanna-ui/lib/decorators';


export { StylesRigViewViewStruct, StylesRigView }
import { FocusChildChangeEvent, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewStatus } from '@hs-src/hosanna-ui/hosanna-api';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface StylesRigViewState extends ViewState {
  name?: string;
  isActive?: boolean;
  showFirstLabel?: boolean;
  count?: number;
  subStatus?: ViewStatus;
  // rectangleHeight?: string;
}

@view('StylesRigView')
export class StylesRigViewView extends BaseExampleScreenView<StylesRigViewState> {

  @state subStatus = ViewStatus.Normal;
  @state isShowingRect2 = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    const rectStyle = {
      normal: {
        color: '#ffffff',
        height: 100,
        width: 700,
      },
      focused: {
        color: '#ff0000',
        height: 300,
        width: 100,
      },
      selected: {
        color: '#00ff00',
        height: 100,
        width: 200,
      },
      disabled: {
        color: '#0000ff',
        height: 100,
        width: 300,
      },
    };
    const buttonStyle = {
      normal: {
        color: '~theme.colors.white',
        backgroundColor: '#00ff00',
        height: 50,
        width: 300,
      },
      focused: {
        backgroundColor: '#00ffff',
        color: '#ffffff',
        height: 50,
        width: 800,
      },
      selected: {
        backgroundColor: '#ffffff',
        color: '#ffffff',
        height: 50,
        width: 500,
      },
      disabled: {
        backgroundColor: '#aaaaaa',
        color: '#ffffff',
        height: 50,
        width: 50,
      },
    };
    return [
      VGroup([
        Rectangle({ id: 'rectangle1' }).viewStatus(this.subStatus).style(rectStyle),
        Spacer({ height: 40 }),
        Rectangle({ id: 'rectangle2' })
          .viewStatus(this.subStatus)
          .style(rectStyle)
          .hidden(this.isShowingRect2)
          .height(this.focusId === 'rectangle2' ? 200 : 100),
        Spacer({ height: 40 }),
        Button({
          id: 'button2',
          styleKey: 'controls.Button.testButton',
        })
          .viewStatus(this.subStatus)
          .styleKey('controls.Button.testButton'),
        Spacer({ height: 40 }),
        Button({
          id: 'button1',
          text: 'First button',
        })
          .viewStatus(this.subStatus)
          // .styleKey('controls.Button.testButton')
          .style(buttonStyle)
          // .isInitialFocus() // this.focusId = 'button1'
          .onClick(() => {
            if (this.subStatus === ViewStatus.Focused) {
              this.subStatus = ViewStatus.Selected;
            } else if (this.subStatus === ViewStatus.Selected) {
              this.subStatus = ViewStatus.Disabled;
            } else if (this.subStatus === ViewStatus.Normal) {
              this.subStatus = ViewStatus.Focused;
            } else {
              this.subStatus = ViewStatus.Normal;
            }
            console.info(` set subStatus to ${this.subStatus}`);
          }),
      ]).onFocusedChildChange((event: FocusChildChangeEvent) => {
        console.info('focused child changed', event.view.id);
        this.isShowingRect2 = event.view.id === 'button1';
      })
      ,
    ];
  }

  protected override getInitialFocusId() {
    return 'button1';
  }
}
