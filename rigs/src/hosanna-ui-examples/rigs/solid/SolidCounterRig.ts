// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { SolidCounterRig, SolidCounterRigViewStruct } from '@hs-generated/hosanna-ui-examples/rigs/solid/SolidCounterRig-generated-struct';

export { SolidCounterRig, SolidCounterRigViewStruct };

import { TaskIdRigCommands } from '@hs-generated-async/AsyncManagerCommands';
import { Counter } from '@hs-generated/solid/Counter';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { SolidScreen } from '@hs-src/hosanna-solid/SolidScreen';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Rectangle } from '@hs-src/hosanna-ui/views/primitives/Rectangle';
import type { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { Dialog } from '@hs-src/hosanna-ui/views/dialogs/Dialog';

export interface SolidCounterRigState extends ViewState {
  cover?: boolean;
}

@view('SolidCounterRig')
export class SolidCounterRigView extends BaseExampleScreenView<SolidCounterRigState> {
  @state cover = false;
  @state summary = '';
  private counts: Record<string, number> = {};
  private timer?: number;
  private generation = 0;

  override onFirstAppear(): void {
    super.onFirstAppear();
    if (this.cover) return;
    this.counts = { mount: 0, timer: 0, press: 0, update: 0, settled: 0, cleanup: 0 };
    this.timer = AppUtils.setTimer(() => { if (this.isPresented) this.openCounter(); }, 1);
  }

  override onUnmount(): void {
    if (this.timer !== undefined) AppUtils.clearInterval(this.timer);
    this.timer = undefined;
    this.generation++;
    super.onUnmount();
  }

  private record(event: string): void {
    const counts = this.counts;
    counts[event] += 1;
    this.summary = `Mounts ${counts.mount}   Timers ${counts.timer}   Presses ${counts.press}   Settled ${counts.settled}   Updates ${counts.update}   Cleanups ${counts.cleanup}`;
    console.info('[SolidCounter]', event, this.summary);
  }

  private openCounter(): void {
    const nav = this.getNavController();
    this.present(SolidScreen({
      id: 'solidScreen',
      component: screen => Counter({
        ...screen,
        report: event => this.record(event),
        // The Task outlives the Solid screen. Only its original host may count the result.
        load: (count: number) => new Promise<string>((resolveTitle: (title: string) => void, reject: (reason?: unknown) => void) => {
          const generation = this.generation;
          const command = count > 1 ? TaskIdRigCommands.Wait3Seconds : TaskIdRigCommands.GetTaskId;
          this.dispatch<{ taskId: string }>(command).then(result => {
            if (generation === this.generation) this.record('settled');
            resolveTitle('Resource title ' + count + ' from Task ' + result.taskId);
          }, reject);
        }),
        cover: () => nav?.push(SolidCounterRig({ cover: true }), false),
        dialog: () => this.showDialog(Dialog({
          title: 'Hosanna dialog',
          message: 'Close to return to Solid',
          buttonTexts: ['OK'],
        }), { animated: false }),
      }),
    }), { animated: false });
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      Rectangle({ width: 1920, height: 1080, color: '#091521' }).canReceiveFocus(false),
      Label({ text: 'HOSANNA   /   SCREEN', color: '#67DDC0' }).translation([380, 318]),
      Label({ text: this.cover ? 'The Solid screen is hidden' : 'The Solid screen was released' }).translation([380, 410]),
      Label({ id: 'solidSummary', text: this.summary }).translation([380, 490]),
      Button({
        id: this.cover ? 'solidReveal' : 'solidReturn',
        text: this.cover ? 'Resume Solid' : 'Open fresh screen',
        width: 420,
        height: 76,
        onClick: () => {
          if (this.cover) this.dismiss({ animated: false });
          else this.openCounter();
        },
      }).translation([380, 630]).isInitialFocus(),
    ];
  }
}
