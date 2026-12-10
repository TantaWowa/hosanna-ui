// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LongPressInputRigViewStruct, LongPressInputRig } from '@hs-generated/hosanna-ui-examples/rigs/focus/LongPressInputRig-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LongPressInputRigState } from '@hs-generated/hosanna-ui-examples/rigs/focus/LongPressInputRig-generated-struct';
export { LongPressInputRigViewStruct, LongPressInputRig };

import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { HsInputEvent, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import { HGroup } from '@hs-src/hosanna-ui/views/groups/HGroup';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('LongPressInputRig')
export class LongPressInputRigView extends BaseExampleScreenView<LongPressInputRigState> {
  @state key = Key.None;
  @state keyState = KeyState.None;
  @state updates = 0;
  @state cancelled = 0;
  @state releases = 0;
  @state elapsedMs = 0;
  @state progress = 0;
  @state cancelReason = '';
  @state cancelMode = 'no cancel';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        HGroup([
          Button({ id: 'longPressObserveButton' })
            .text('Observe OK')
            .width(260)
            .height(64)
            .onInputEvent((event: HsInputEvent) => {
              if (this.recordInputEvent(event, false)) {
                event.preventDefault = true;
              }
            }),
          Button({ id: 'longPressCancelButton' })
            .text(this.cancelMode)
            .width(320)
            .height(64)
            .onInputEvent((event: HsInputEvent) => {
              if (this.recordInputEvent(event, true)) {
                event.preventDefault = true;
              }
            }),
        ]).itemSpacing(30),
        Label({ text: `Key: ${this.key}`, width: 900, height: 48 }),
        Label({ text: `State: ${this.keyState}`, width: 900, height: 48 }),
        Label({ text: `Updates: ${this.updates}`, width: 900, height: 48 }),
        Label({ text: `Elapsed: ${this.elapsedMs}ms`, width: 900, height: 48 }),
        Label({ text: `Progress: ${this.progress}%`, width: 900, height: 48 }),
        Label({ text: `Cancelled: ${this.cancelled}`, width: 900, height: 48 }),
        Label({ text: `Releases: ${this.releases}`, width: 900, height: 48 }),
        Label({ text: `Mode: ${this.cancelMode}`, width: 900, height: 48 }),
        Label({ text: `Cancel reason: ${this.cancelReason}`, width: 900, height: 48 }),
      ])
        .translation([420, 220])
        .itemSpacing(18)
        .onInputEvent((event: HsInputEvent) => {
          if (event.direction !== Direction.None) return;
          this.recordInputEvent(event, false);
        }),
    ];
  }

  private recordInputEvent(event: HsInputEvent, cancelLongPress: boolean): boolean {
    if (event.key !== Key.Ok) return false;

    if (cancelLongPress && event.key === Key.Ok && event.keyState === KeyState.Press) {
      this.cycleCancelMode();
      event.preventDefault = true;
      return true;
    }

    this.key = event.key;
    this.keyState = event.keyState;
    this.elapsedMs = Math.floor(event.longPress?.elapsedMs ?? 0);
    this.progress = Math.floor((event.longPress?.progress ?? 0) * 100);
    this.cancelReason = event.longPress?.cancelReason ?? '';

    if (event.keyState === KeyState.LongPressUpdate) {
      this.updates++;
    }
    if (event.keyState === KeyState.LongPressEnd && event.longPress?.isCancelled) {
      this.cancelReason = event.longPress.cancelReason ?? 'manual';
    }
    if (event.keyState === KeyState.LongPressEnd || event.keyState === KeyState.Release) {
      this.releases++;
    }
    const cancelThresholdMs = this.getCancelThresholdMs();
    if (
      cancelThresholdMs > 0 &&
      event.key === Key.Ok &&
      event.keyState === KeyState.LongPressUpdate &&
      this.elapsedMs >= cancelThresholdMs
    ) {
      event.isInputCancelled = true;
      event.preventDefault = true;
      this.cancelled++;
      this.cancelReason = 'manual';
    }
    return true;
  }

  private cycleCancelMode(): void {
    if (this.cancelMode === 'no cancel') {
      this.cancelMode = 'cancel at 1s';
    } else if (this.cancelMode === 'cancel at 1s') {
      this.cancelMode = 'cancel at 2s';
    } else if (this.cancelMode === 'cancel at 2s') {
      this.cancelMode = 'cancel at 5s';
    } else if (this.cancelMode === 'cancel at 5s') {
      this.cancelMode = 'cancel at 10s';
    } else {
      this.cancelMode = 'no cancel';
    }
  }

  private getCancelThresholdMs(): number {
    if (this.cancelMode === 'cancel at 1s') return 1000;
    if (this.cancelMode === 'cancel at 2s') return 2000;
    if (this.cancelMode === 'cancel at 5s') return 5000;
    if (this.cancelMode === 'cancel at 10s') return 10000;
    return 0;
  }
}
