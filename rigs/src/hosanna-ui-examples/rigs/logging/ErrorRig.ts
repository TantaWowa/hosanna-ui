// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { ErrorRigViewStruct, ErrorRig } from '@hs-generated/hosanna-ui-examples/rigs/logging/ErrorRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { ErrorRigState } from '@hs-generated/hosanna-ui-examples/rigs/logging/ErrorRig-generated-struct';
export { ErrorRigViewStruct, ErrorRig };

import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';

@view('ErrorRig')
export class ErrorRigView extends BaseExampleScreenView<ErrorRigState> {

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({ text: 'Error & Trace Logging Rig', fontKey: 'LargeBold,40' }),
        Label({ text: 'Test console.trace and console.error. For Roku: errors must be THROWN to populate stack.', fontKey: 'Medium,20', color: '#cccccc' }),

        Label({ text: 'console.trace:', fontKey: 'Medium,28', color: '#aaaaaa' }),
        Button({ text: 'trace() - no args' }).onClick(() => this.onTraceNoArgs()),
        Button({ text: 'trace(msg, obj) - with args' }).onClick(() => this.onTraceWithArgs()),
        Button({ text: 'trace with thrown Error (stack populated)' }).onClick(() => this.onTraceWithThrownError()),
        Button({ text: 'trace(msg, thrown Error) - args + error' }).onClick(() => this.onTraceWithArgsAndError()),

        Label({ text: 'console.error:', fontKey: 'Medium,28', color: '#aaaaaa' }),
        Button({ text: 'error() - no args' }).onClick(() => this.onErrorNoArgs()),
        Button({ text: 'error(msg, obj) - with args' }).onClick(() => this.onErrorWithArgs()),
        Button({ text: 'error with thrown Error (stack populated)' }).onClick(() => this.onErrorWithThrownError()),
        Button({ text: 'error(msg, thrown Error) - args + error' }).onClick(() => this.onErrorWithArgsAndError()),
      ])
        .translation([50, 50])
        .itemSpacing(20),
    ];
  }

  private onTraceNoArgs(): void {
    console.trace();
  }

  private onTraceWithArgs(): void {
    console.trace('Trace with args', { foo: 'bar', count: 42 });
  }

  private onTraceWithThrownError(): void {
    try {
      throw new Error('Test error for console.trace (stack from throw)');
    } catch (e) {
      console.trace(e);
    }
  }

  private onTraceWithArgsAndError(): void {
    try {
      throw new Error('Test error for trace with args (stack from throw)');
    } catch (e) {
      console.trace('Trace message with error', e);
    }
  }

  private onErrorNoArgs(): void {
    console.error();
  }

  private onErrorWithArgs(): void {
    console.error('Error with args', { code: 'ERR_TEST', detail: 'Something went wrong' });
  }

  private onErrorWithThrownError(): void {
    try {
      throw new Error('Test error for console.error (stack from throw)');
    } catch (e) {
      console.error(e);
    }
  }

  private onErrorWithArgsAndError(): void {
    try {
      throw new Error('Test error for error with args (stack from throw)');
    } catch (e) {
      console.error('Error message with thrown error', e);
    }
  }
}
