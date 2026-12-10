// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { KeyPressRigViewStruct, KeyPressRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/KeyPressRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { KeyPressRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/KeyPressRig-generated-struct';
export { KeyPressRigViewStruct, KeyPressRig };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';

import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';

@view('KeyPressRig')
export class KeyPressRigView extends BaseExampleScreenView<KeyPressRigState> {
  @state key: string = '';
  @state keyDirection: string = '';
  @state keyState: string = '';
  @state keyTimestamp: string = '';
  @state isKeyPress: boolean = false;
  @state isKeyRelease: boolean = false;

  private prevKey: string = '';
  private prevKeyDirection: string = '';
  private prevKeyState: string = '';
  private prevKeyTimestamp: string = '';
  private prevIsKeyPress: boolean = false;
  private prevIsKeyRelease: boolean = false;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: '       prev  -->  current',
          width: 1000,
          height: 100,
        }),
        Label({
          text: `Key:   ${this.prevKey}  -->  ${this.key}`,
        }),
        Label({
          text: `Direction:   ${this.prevKeyDirection}  -->  ${this.keyDirection}`,
        }),
        Label({
          text: `State:   ${this.prevKeyState}  -->  ${this.keyState}`,
        }),
        Label({
          text: `IsKeyPress:   ${this.prevIsKeyPress}  -->  ${this.isKeyPress}`,
        }),
        Label({
          text: `IsKeyRelease:   ${this.prevIsKeyRelease}  -->  ${this.isKeyRelease}`,
        }),
        Label({
          text: `Timestamp:   ${this.prevKeyTimestamp}  -->  ${this.keyTimestamp}`,
        })
      ])
        .isInitialFocus()
        .itemSpacing(20)
        .translation([600, 300])
        .onInputEvent((event: HsInputEvent) => {
          this.prevKey = this.key;
          this.prevKeyDirection = this.keyDirection;
          this.prevKeyState = this.keyState;
          this.prevKeyTimestamp = this.keyTimestamp;
          this.prevIsKeyPress = this.isKeyPress;
          this.prevIsKeyRelease = this.isKeyRelease;

          this.key = event.key;
          this.keyDirection = event.direction;
          this.keyState = event.keyState;
          this.isKeyPress = event.isKeyPress ?? false;
          this.isKeyRelease = event.isKeyRelease ?? false;
          this.keyTimestamp = String(event.timestamp);
        })
    ];
  }
}
