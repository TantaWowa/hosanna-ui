// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { TimerRigViewStruct, TimerRig } from '@hs-generated/hosanna-ui-examples/rigs/async/TimerRig-generated-struct';

export { TimerRigViewStruct, TimerRig };



import type { roLongInteger } from '@hs-src/hosanna-bridge-core/brs-api';
import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

export interface TimerRigState extends ViewState {
  timeoutStatus: string;
  intervalStatus: string;
  intervalCounter: number;
}

@view('TimerRig')
export class TimerRigView extends BaseExampleScreenView<TimerRigState> {

  @state timeoutStatus: string = 'Idle';
  @state intervalStatus: string = 'Idle';
  @state intervalCounter: number = 0;

  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Timer Rig: setTimeout vs setInterval',
          styleKey: 'controls.Label.default',
          width: 1000
        }),
        Spacer({ height: 30 }),
        HGroup([
          Button({
            text: 'Trigger setTimeout (3s)',
            styleKey: 'controls.Button.primary',
            width: 300,
            height: 50
          }).onClick(() => {
            this.timeoutStatus = 'Waiting 3 seconds...';
            if (this.timeoutId) clearTimeout(this.timeoutId);
            // A delay derived from an epoch timestamp can still be LongInteger on Roku.
            this.timeoutId = setTimeout(() => {
              this.timeoutStatus = 'Timeout complete!';
              this.timeoutId = null;
            }, 3000 as roLongInteger);
          }),
          Button({
            text: 'Cancel Timeout',
            styleKey: 'controls.Button.primary',
            width: 350,
            height: 50
          }).onClick(() => {
            if (this.timeoutId) {
              clearTimeout(this.timeoutId);
              this.timeoutId = null;
              this.timeoutStatus = 'Timeout canceled';
            }
          }),
          Button({
            text: 'Start setInterval (1s)',
            styleKey: 'controls.Button.primary',
            width: 300,
            height: 50
          }).onClick(() => {
            this.intervalStatus = 'Interval running...';
            this.intervalCounter = 0;
            if (this.intervalId) clearInterval(this.intervalId);
            this.intervalId = setInterval(() => {
              this.intervalCounter++;
              this.intervalStatus = `Interval tick: ${this.intervalCounter}`;
              if (this.intervalCounter >= 5) {
                if (this.intervalId !== null) {
                  clearInterval(this.intervalId);
                }
                this.intervalId = null;
                this.intervalStatus = 'Interval finished after 5 ticks.';
              }
            }, 1000);
          }),
          Button({
            text: 'Cancel Interval',
            styleKey: 'controls.Button.primary',
            width: 350,
            height: 50
          }).onClick(() => {
            if (this.intervalId) {
              clearInterval(this.intervalId);
              this.intervalId = null;
              this.intervalStatus = 'Interval canceled';
            }
          })
        ]),

        Spacer({ height: 20 }),

        Label({ text: `setTimeout Status: ${this.timeoutStatus}`, width: 800 }),
        Label({ text: `setInterval Status: ${this.intervalStatus}`, width: 800 }),
      ]),
    ];
  }
}
