// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { AnimatedRectangleViewStruct, AnimatedRectangle } from '@hs-generated/hosanna-ui-examples/rigs/animation/AnimatedRectangle-generated-struct';
// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import type { AnimatedRectangleState } from '@hs-generated/hosanna-ui-examples/rigs/animation/AnimatedRectangle-generated-struct';
export { AnimatedRectangleViewStruct, AnimatedRectangle };


import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { AnimationOptions, ViewAnimator, ViewJsonAnimator } from '@hs-src/hosanna-ui/lib/animation';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { BaseExampleScreenView } from '../BaseExampleScreen';


@view('AnimatedRectangle')
export class AnimatedRectangleView extends BaseExampleScreenView<AnimatedRectangleState> {
  @state color: string = '#000000';

  private animator: ViewJsonAnimator | undefined = undefined;

  canReceiveFocus = false;
  compositeView = false

  protected override createRenderer(): ISGNRectangle {
    return this.reserveRenderer('Rectangle') as ISGNRectangle;
  }

  override layoutAt(x: number, y: number, parentWidth: number, parentHeight: number) {
    super.layoutAt(x, y, parentWidth, parentHeight);
  }

  startAnimation() {
    if (!this.animator) {
      this.initDefaultAnimator();
    }
    if (this.animator) {
      this.animator.start();
    }
  }

  stopAnimation() {
    if (this.animator) {
      this.animator.stop();
    }
  }

  animateTo(values: JsonData, duration: number, options?: Partial<AnimationOptions>) {
    if (!this.animator) {
      this.initDefaultAnimator();
    }
    if (this.animator) {
      this.animator.animateTo(values, duration, options);
    }
  }

  private initDefaultAnimator() {
    if (!this.animator && this.renderer) {
      this.animator = new ViewAnimator(this.renderer, {}, {}, { duration: 1000 });
    }
  }

  initAnimator(toValues: JsonData = {}, fromValues: JsonData = {}, options: AnimationOptions = { duration: 1000 }): void {
    if (!this.animator && this.renderer) {
      this.animator = new ViewAnimator(this.renderer, toValues, fromValues, options);
    }
  };
}