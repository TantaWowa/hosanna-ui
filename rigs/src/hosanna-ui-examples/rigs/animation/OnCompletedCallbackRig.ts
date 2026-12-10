// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { OnCompletedCallbackRigViewStruct, OnCompletedCallbackRig } from '@hs-generated/hosanna-ui-examples/rigs/animation/OnCompletedCallbackRig-generated-struct';

export { OnCompletedCallbackRigViewStruct, OnCompletedCallbackRig };


import { view, state } from '@hs-src/hosanna-ui/lib/decorators';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { Spacer } from '@hs-src/hosanna-ui/views/groups/Spacer';
import { BaseExampleScreenView } from '../BaseExampleScreen';
import { ButtonEvent } from '@hs-src/hosanna-ui/views/controls/Button';
import { HosannaViewAnimator } from '@hs-src/hosanna-ui/lib/animation';
import { AnimState } from '@hs-src/hosanna-ui/lib/animation';


export interface OnCompletedCallbackRigState extends ViewState {
  callbackStatus: string;
  callbackCount: number;
}

@view('OnCompletedCallbackRig')
export class OnCompletedCallbackRigView extends BaseExampleScreenView<OnCompletedCallbackRigState> {
  @state callbackStatus: string = 'No animation started';
  @state callbackCount: number = 0;

  private currentAnimator: HosannaViewAnimator | undefined;
  private animationDuration = 2000; // 2 seconds for easy testing

  protected override getViews(): ViewStruct<ViewState>[] {
    const titleLabel = Label({
      id: 'title',
      text: 'onCompleted() Callback Test Rig',
    });

    const statusLabel = Label({
      id: 'statusLabel',
      text: this.callbackStatus,
      color: '#000000',
    });

    const countLabel = Label({
      id: 'countLabel',
      text: `Callback invoked: ${this.callbackCount} time(s)`,
      color: '#000000',
    });

    const testBox = Label({
      id: 'testBox',
      text: 'Animation Target',
      width: 400,
      height: 200,
      color: '#ffffff',
    });

    const controlButtons = HGroup([
      Button({ id: 'startBtn', text: 'Start Animation', width: 200, height: 60 })
        .onClick(this.onStart.bind(this)),
      Button({ id: 'pauseBtn', text: 'Pause', width: 200, height: 60 })
        .onClick(this.onPause.bind(this)),
      Button({ id: 'resumeBtn', text: 'Resume', width: 200, height: 60 })
        .onClick(this.onResume.bind(this)),
      Button({ id: 'stopBtn', text: 'Stop', width: 200, height: 60 })
        .onClick(this.onStop.bind(this)),
    ]).itemSpacing(20).vertAlignment(SGVerticalAlignment.Center);

    const infoLabel = Label({
      id: 'infoLabel',
      text: 'Start: Begin animation | Pause: Pause mid-animation | Resume: Continue | Stop: Stop prematurely',
      color: '#888888',
    });

    return [
      VGroup([
        titleLabel,
        Spacer({ height: 20 }),
        statusLabel,
        Spacer({ height: 10 }),
        countLabel,
        Spacer({ height: 30 }),
        testBox,
        Spacer({ height: 30 }),
        controlButtons,
        Spacer({ height: 20 }),
        infoLabel,
      ])
        .translation([60, 60])
        .itemSpacing(15),
    ];
  }

  private onStart(_event: ButtonEvent) {
    // Stop any existing animation first
    if (this.currentAnimator) {
      this.currentAnimator.stop();
    }

    this.callbackStatus = 'Animation started... (wait for completion or use controls)';

    // Start animation with onCompleted callback
    this.currentAnimator = this.animateViews(
      {
        testBox: {
          backgroundColor: '#00ff00',
          translation: [100, 0],
        } as unknown as Partial<ViewState>,
      },
      this.animationDuration,
      () => {
        // This callback should ONLY be called when animation completes naturally
        this.callbackCount++;
        this.callbackStatus = '✓ Callback invoked - Animation completed naturally!';
        console.info('[OnCompletedCallbackRig] onCompleted callback invoked! Count:', this.callbackCount);
      }
    );

    console.info('[OnCompletedCallbackRig] Animation started');
  }

  private onPause(_event: ButtonEvent) {
    if (this.currentAnimator && this.currentAnimator.state === AnimState.Running) {
      this.currentAnimator.pause();
      this.callbackStatus = 'Animation paused (callback should NOT be called)';
      console.info('[OnCompletedCallbackRig] Animation paused');
    } else {
      this.callbackStatus = 'No running animation to pause';
    }
  }

  private onResume(_event: ButtonEvent) {
    if (this.currentAnimator && this.currentAnimator.state === AnimState.Paused) {
      this.currentAnimator.resume();
      this.callbackStatus = 'Animation resumed...';
      console.info('[OnCompletedCallbackRig] Animation resumed');
    } else {
      this.callbackStatus = 'No paused animation to resume';
    }
  }

  private onStop(_event: ButtonEvent) {
    if (this.currentAnimator && this.currentAnimator.state !== AnimState.Stopped) {
      const previousCount = this.callbackCount;
      this.currentAnimator.stop();
      // Check if count changed (it shouldn't)
      const countChanged = this.callbackCount !== previousCount;
      this.callbackStatus = `Animation stopped prematurely (callback should NOT be called). Count: ${previousCount} → ${this.callbackCount} ${countChanged ? '⚠️ CALLBACK WAS CALLED (BUG!)' : '✓ Correct'}`;
      console.info('[OnCompletedCallbackRig] Animation stopped prematurely. Count:', previousCount, '→', this.callbackCount);
    } else {
      this.callbackStatus = 'No active animation to stop';
    }
  }
}
