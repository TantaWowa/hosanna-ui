// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { SkeletonCircleViewStruct, SkeletonCircle } from '@hs-generated/hosanna-ui/views/lib/skeleton/SkeletonCircle-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { SkeletonCircleState } from '@hs-generated/hosanna-ui/views/lib/skeleton/SkeletonCircle-generated-struct';
export { SkeletonCircleViewStruct, SkeletonCircle };

import { state, view } from '../../../lib/decorators';
import { BaseView } from '../BaseView';
import { SKELETON_DEFAULT_COLOR } from '../view-api';
import { ViewJsonAnimator } from '../../../lib/animation';
import { ISGNPoster } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * SkeletonCircleView is a primitive view for displaying an animated skeleton circle placeholder.
 *
 * @remarks
 * - Used for loading states where a circular skeleton is needed.
 * - Supports color and radius customization.
 * - Handles animation lifecycle and renderer updates.
 *
 * @example
 * SkeletonCircle({ translation: [0, 300], radius: 60 })
 */
@view('SkeletonCircle')
export class SkeletonCircleView<T extends SkeletonCircleState = SkeletonCircleState, R extends ISGNPoster = ISGNPoster> extends BaseView<T, R> {
  /** The color of the skeleton circle. */
  @state color?: string;

  /** The radius of the skeleton circle. */
  @state radius?: number = 0;

  /** Indicates this is not a composite view. */
  compositeView = false;

  /** The URI for the circle image asset. */
  private circleUrl = 'pkg:/assets/images/circle_120.png';

  /** Animator instance for skeleton animation. */
  private animator!: ViewJsonAnimator;

  /**
   * Creates and initializes the renderer for the skeleton circle.
   * @returns The renderer instance.
   */
  protected createRenderer(): R {
    const renderer = this.reserveRenderer('Poster') as R;
    // this.animator = new ViewAnimator(renderer, SKELETON_DEFAULT_TOVALUES, SKELETON_DEFAULT_FROMVALUES, SKELETON_DEFAULT_ANIMATION_OPTIONS);
    // this.animator.start();
    return renderer;
  }

  protected override onReleaseRenderer(renderer: R): void {
    renderer.uri = '';
  }

  /**
   * Called when the view is unmounted. Stops the animator and calls the base implementation.
   */
  override onUnmount(): void {
    //FIXME - this is not called, so the animator is not stopped. A fix for this will be handled soon
    if (this.animator) {
      this.animator.stop();
    }
    super.onUnmount();
  }

  /**
   * Renders the skeleton circle with the given changes.
   * @param changes The state changes to apply.
   */
  override render(changes: Partial<T>): void {
    if (!this.renderer) {
      console.error('Renderer not initialized for SkeletonView');
      return;
    }
    super.render(changes);
    this.renderer.update({
      uri: this.circleUrl,
      width: 2 * (changes.radius ?? 0),
      height: 2 * (changes.radius ?? 0),
      blendColor: changes.color ?? SKELETON_DEFAULT_COLOR,
      translation: changes.translation,
    });
  }
}