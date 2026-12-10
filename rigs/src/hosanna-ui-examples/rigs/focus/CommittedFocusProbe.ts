// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { CommittedFocusProbeViewStruct, CommittedFocusProbe } from '@hs-generated/hosanna-ui-examples/rigs/focus/CommittedFocusProbe-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { CommittedFocusProbeState } from '@hs-generated/hosanna-ui-examples/rigs/focus/CommittedFocusProbe-generated-struct';

export { CommittedFocusProbeViewStruct, CommittedFocusProbe };

import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { view } from '@hs-src/hosanna-ui/lib/decorators';
import { VGroup } from '@hs-src/hosanna-ui/views/groups/VGroup';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Label } from '@hs-src/hosanna-ui/views/primitives/Label';
import { BaseExampleScreenView } from '../BaseExampleScreen';

@view('CommittedFocusProbe')
export class CommittedFocusProbeView
  extends BaseExampleScreenView<CommittedFocusProbeState> {
  @inject() private timerService!: TimerService;

  private rawFocusCount = 0;
  private committedFocusCount = 0;
  private refreshTimer = 0;

  override onFocus(): void {
    this.rawFocusCount++;
    this.reportFocusCounts('onFocus');
    super.onFocus();
  }

  protected override onDidFocus(): void {
    this.committedFocusCount++;
    this.reportFocusCounts('onDidFocus');
    this.clearRefreshTimer();
    this.refreshTimer = this.timerService.setTimeout(() => {
      this.refreshTimer = 0;
      this.viewManager.forceInvalidateViewState(this);
    }, 0);
  }

  override onDisappear(): void {
    this.clearRefreshTimer();
    super.onDisappear();
  }

  override onUnmount(): void {
    this.clearRefreshTimer();
    super.onUnmount();
  }

  protected override getViews(): ViewStruct<ViewState>[] {
    return [
      VGroup([
        Label({
          text: 'Committed focus hook proof',
          width: 1200,
          height: 72,
        }),
        Label({
          id: 'rawFocusCount',
          text: `Legacy onFocus calls: ${this.rawFocusCount}`,
          width: 1200,
          height: 64,
        }),
        Label({
          id: 'committedFocusCount',
          text: `Committed onDidFocus calls: ${this.committedFocusCount}`,
          width: 1200,
          height: 64,
        }),
        Label({
          text: this.rawFocusCount > this.committedFocusCount && this.committedFocusCount === 1
            ? 'PASS: deferred request was ignored; committed focus ran once'
            : 'WAITING: select this tab from the side menu',
          width: 1400,
          height: 64,
        }),
      ])
        .id('committedFocusHookProof')
        .canReceiveFocus(true)
        .isInitialFocus()
        .itemSpacing(28)
        .translation([520, 240]),
    ];
  }

  private reportFocusCounts(source: string): void {
    console.info(
      `COMMITTED_FOCUS_HOOK_PROOF source=${source} raw=${this.rawFocusCount} committed=${this.committedFocusCount}`,
    );
  }

  private clearRefreshTimer(): void {
    if (this.refreshTimer !== 0) {
      this.timerService.clearTimeout(this.refreshTimer);
      this.refreshTimer = 0;
    }
  }
}
