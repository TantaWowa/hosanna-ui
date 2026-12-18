// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidCounterRig, SolidCounterRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidCounterRig-generated-struct';

export { SolidCounterRig, SolidCounterRigViewStruct };

import { Counter } from '@hs-generated/solid/Counter';
import { hsMount } from '@hs-src/hosanna-solid/bindings';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export type SolidCounterRigState = ViewState;

@view('SolidCounterRig')
export class SolidCounterRigView extends BaseExampleScreenView<SolidCounterRigState> {
  private dispose?: () => void;
  private increment?: () => void;

  override onAppear(): void {
    super.onAppear();
    if (this.renderer && !this.dispose) {
      this.dispose = hsMount(this.renderer, () => Counter({
        title: 'Typed signal counter',
        initial: 0,
        ready: increment => { this.increment = increment; },
      }), [], []);
    }
  }

  override onUnmount(): void {
    this.dispose?.();
    this.dispose = undefined;
    this.increment = undefined;
    super.onUnmount();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Button({ id: 'solidIncrement', text: 'OK   Increase', width: 300, height: 76 })
        .translation([480, 712])
        .onClick(() => this.increment?.())
        .isInitialFocus(),
    ];
  }
}
