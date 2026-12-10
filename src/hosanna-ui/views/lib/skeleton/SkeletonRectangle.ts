// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { SkeletonRectangleViewStruct, SkeletonRectangle } from '@hs-generated/hosanna-ui/views/lib/skeleton/SkeletonRectangle-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { SkeletonRectangleState } from '@hs-generated/hosanna-ui/views/lib/skeleton/SkeletonRectangle-generated-struct';
export { SkeletonRectangleViewStruct, SkeletonRectangle };

import { state, view } from '../../../lib/decorators';
import { BaseView } from '../BaseView';
import { SKELETON_DEFAULT_COLOR } from '../view-api';
import { ViewJsonAnimator } from '../../../lib/animation';
import { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * SkeletonRectangleView is a primitive view for displaying an animated skeleton rectangle placeholder.
 *
 * @remarks
 * - Used for loading states where a rectangular skeleton is needed.
 * - Supports color customization.
 * - Handles animation lifecycle and renderer updates.
 *
 * @example
 * SkeletonRectangle({ translation: [0, 300], width: 500, height: 300 })
 */
@view('SkeletonRectangle')
export class SkeletonRectangleView<T extends SkeletonRectangleState = SkeletonRectangleState, R extends ISGNRectangle = ISGNRectangle> extends BaseView<T, R> {
  /** The color of the skeleton rectangle. */
  @state color?: string;

  /** Indicates this is not a composite view. */
  compositeView = false;

  /** Animator instance for skeleton animation. */
  private animator!: ViewJsonAnimator;

  /**
   * Creates and initializes the renderer for the skeleton rectangle.
   * @returns The renderer instance.
   */
  protected createRenderer(): R {
    const renderer = this.reserveRenderer('Rectangle') as R;;
    // this.animator = new ViewAnimator(renderer, SKELETON_DEFAULT_TOVALUES, SKELETON_DEFAULT_FROMVALUES, SKELETON_DEFAULT_ANIMATION_OPTIONS);
    // this.animator.start();
    return renderer;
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
   * Renders the skeleton rectangle with the given changes.
   * @param changes The state changes to apply.
   */
  override render(changes: Partial<T>): void {
    if (!this.renderer) {
      console.error('Renderer not initialized for SkeletonView');
      return;
    }
    super.render(changes);
    this.renderer.update({
      width: changes.width,
      height: changes.height,
      color: changes.color ?? SKELETON_DEFAULT_COLOR,
      translation: changes.translation,
    });
  }
}