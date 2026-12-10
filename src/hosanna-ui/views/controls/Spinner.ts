// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { Spinner, SpinnerViewStruct } from '@hs-generated/hosanna-ui/views/controls/Spinner-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { SpinnerState } from '@hs-generated/hosanna-ui/views/controls/Spinner-generated-struct';
export { Spinner, SpinnerViewStruct };

import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { state, view } from '../../lib/decorators';
import { ViewAnimator } from '../../lib/animation';
import { ViewPhase } from '../../lib/renderer-api';
import { BaseView } from '../lib/BaseView';
import { ViewState, ViewStruct } from '../lib/view-api';
import { Image } from '../primitives/Image';

@view('Spinner')
export class SpinnerView extends BaseView<SpinnerState, ISGNGroup> {
  @state active = true;
  @state color = '';
  @state imageUri = 'pkg:/assets/images/loading-spinner@res.png';
  @state duration = 1000;

  protected defaultStyleKey = 'controls.Spinner.default';
  canReceiveFocus = false;
  compositeView = false;
  private animator?: ViewAnimator;
  private animationDuration = 0;

  protected override getViews(): ViewStruct<ViewState>[] | undefined {
    this.synchronizeAnimation();
    return [Image({
      id: 'spinnerImage',
      imageUri: this.imageUri,
      color: this.color,
      width: this.width,
      height: this.height,
      scaleRotateCenter: [this.width / 2, this.height / 2],
      visible: this.active,
    })];
  }

  override layoutChildren(): void {
    super.layoutChildren();
    // Initial composition can mount this view before its image has a renderer.
    this.synchronizeAnimation();
  }

  protected override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted) this.synchronizeAnimation();
    if (phase === ViewPhase.Hibernating || phase === ViewPhase.Unmounted) this.stopAnimation();
  }

  protected override releaseRenderer(): void {
    this.stopAnimation();
    super.releaseRenderer();
  }

  private synchronizeAnimation(): void {
    if (!this.active) {
      this.stopAnimation();
      return;
    }
    const duration = Math.max(1, this.duration);
    if (this.animator && this.animationDuration === duration) return;
    this.stopAnimation();
    const renderer = this.getSubViewRenderer('spinnerImage');
    if (!renderer) return;
    this.animationDuration = duration;
    this.animator = new ViewAnimator(renderer, { rotation: 0 }, { rotation: Math.PI * 2 }, { duration, repeat: true });
    this.animator.start();
  }

  private stopAnimation(): void {
    this.animator?.stop();
    this.animator = undefined;
  }
}
