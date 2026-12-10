// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { LoadingSpinnerViewStruct, LoadingSpinner } from '@hs-generated/hosanna-ui-examples/controls/LoadingSpinner-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { LoadingSpinnerState } from '@hs-generated/hosanna-ui-examples/controls/LoadingSpinner-generated-struct';
export { LoadingSpinnerViewStruct, LoadingSpinner };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewStruct, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Group } from '@hs-src/hosanna-ui/views/groups/Group';
import { Image } from '@hs-src/hosanna-ui/views/primitives/Image';
import { ViewAnimator, ViewJsonAnimator } from '@hs-src/hosanna-ui/lib/animation';
import { ViewPhase } from '@hs-src/hosanna-ui/lib/renderer-api';

@view('LoadingSpinner')
export class LoadingSpinnerView extends BaseView<LoadingSpinnerState> {
  @state active = true;

  private animator?: ViewJsonAnimator;
  private debounceTimer?: ReturnType<typeof setTimeout>; // holds the timeout handle

  protected override getViews(): ViewStruct<ViewState>[] {
    this.updateAnimationState(this.active);
    return [
      Group([
        Image({
          id: 'loadingSpinner',
          imageUri: 'pkg:/assets/images/loading-spinner@res.png',
          width: 70,
          height: 70,
          scaleRotateCenter: [35, 35],
        })
      ])
    ];
  }

  override onViewPhaseChange(phase: ViewPhase): void {
    super.onViewPhaseChange(phase);
    if (phase === ViewPhase.Mounted) {
      this.updateAnimationState(this.active);
    } else if (phase === ViewPhase.Unmounted) {
      this.setAnimationActive(false);
    }
  }

  override onUnmount(): void {
    this.setAnimationActive(false);
    super.onUnmount();
  }

  private updateAnimationState(active: boolean): void {
    const renderer = this.getSubViewRenderer('loadingSpinner');

    // clear any pending debounce
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }

    if (renderer) {
      renderer.visible = false;
    }

    if (active) {
      if (renderer) {
        renderer.visible = false;
      }

      // debounce before starting animation
      this.debounceTimer = setTimeout(() => {
        if (!this.active) return;

        if (renderer) {
          renderer.visible = true;
        }

        this.setAnimationActive(true);
      }, 0);
    } else {
      if (renderer) {
        renderer.rotation = 0;
        renderer.visible = false;
      }
      this.setAnimationActive(false);
    }
  }

  private setAnimationActive(active: boolean, cleanup = true): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = undefined;
    }
    if (this.animator) {
      if (active) {
        this.animator.resume();
      } else {
        if (cleanup) {
          this.animator.stop();
          this.animator = undefined;
        } else {
          this.animator.pause();
        }
      }
    } else if (active) {
      const renderer = this.getSubViewRenderer('loadingSpinner');

      const duration = 100000; // duration in milliseconds
      // hack for animation time - they are different times on device to web!!
      // hs_native_roku(`duration = 1000000`);

      if (renderer) {
        this.animator = new ViewAnimator(renderer, {
          rotation: renderer.rotation
        }, {
          rotation: -360
        }, { duration: duration, repeat: true });
        this.animator.start();
      }
    }
  }
}
