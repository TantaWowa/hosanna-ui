// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LoginScreenViewStruct, LoginScreen } from '@hs-generated/hosanna-ui-examples/rigs/views/LoginScreen-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LoginScreenState } from '@hs-generated/hosanna-ui-examples/rigs/views/LoginScreen-generated-struct';
export { LoginScreenViewStruct, LoginScreen };


import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { TextInput, TextInputType, TextInputEvent } from '@hs-src/hosanna-ui/views/controls/TextInput';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { BaseExampleScreenView } from '../BaseExampleScreen';


@view('LoginScreen')
export class LoginScreenView extends BaseExampleScreenView<LoginScreenState> {
  @state username = '';
  @state password = '';
  @state isLoading = false;
  @state isErrorVisible = false;
  @state errorText = '';

  private validateCredentials(): boolean {
    return this.username.trim() !== '' && this.password.trim() !== '';
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Group([
        Rectangle({ color: '#101010' }).size(1920, 1080),

        VGroup([
          Label({ text: 'Welcome to Hosanna', fontKey: 'MediumBold, 40', color: '#ffffff' }).height(60),

          TextInput({
            placeholderText: 'Username or email',
            inputType: TextInputType.Text,
            text: this.username,
            onTextChange: (event: TextInputEvent) => {
              this.username = event.text;
            },
          }).width(600).height(80),

          TextInput({
            placeholderText: 'Password',
            inputType: TextInputType.Password,
            text: this.password,
            iconUri: 'pkg:/images/lock.png',
            onTextChange: (event: TextInputEvent) => {
              this.password = event.text;
            },
          }).width(600).height(80),

          Button({
            id: 'loginButton',
            text: 'Log In',
            styleKey: 'controls.Button.default',
          }).onClick(() => {
            if (this.validateCredentials()) {
              this.isLoading = true;
              this.isErrorVisible = false;
              this.simulateLogin();
            } else {
              this.errorText = 'Please enter both username and password.';
              this.isErrorVisible = true;
            }
          }),

          Button({
            id: 'registerButton',
            text: 'Register',
            styleKey: 'controls.Button.primary',
          }).onClick(() => {
            console.info('Register action goes here');
          }),

          Button({
            id: 'forgotPasswordButton',
            text: 'Forgot Password',
            styleKey: 'controls.Button.primary',
          }).onClick(() => {
            console.info('Forgot password flow here');
          }),

          Label({
            text: this.errorText,
            color: '#ff5555',
            wrap: true,
          })
            .height(60)
            .hidden(!this.isErrorVisible),
        ])
          .itemSpacing(20)
          .translation([640, 300]),
      ]),
    ];
  }

  private simulateLogin() {
    setTimeout(() => {
      this.isLoading = false;
      this.isErrorVisible = false;
      console.info(`Logged in as: ${this.username}`);
    }, 2000);
  }

  protected override getInitialFocusId(): string {
    return 'loginButton';
  }
}
