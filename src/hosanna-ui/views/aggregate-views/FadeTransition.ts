import { AggregateViewTransition } from './AggregateViewTransition';
import { ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { INodePool } from '../../lib/NodePool';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { BaseAggregateViewView } from './BaseAggregateView';
import { IHosannaView, ViewState } from '../lib/view-api';
import { TransitionState } from './TransitionState';
import { clamp } from '@hs-src/hosanna-list/ListUtil';

/**
 * Parameters for configuring a fade transition effect.
 *
 * @property color - Optional. The color to use for the fade effect (e.g., "#000000" for black).
 * @property duration - Optional. The duration of the fade effect in milliseconds.
 */
export interface IFadeTransitionParams {
  color?: string; // Color of the fade effect
  duration?: number; // Duration of the fade effect in milliseconds
}

/**
 * FadeTransition provides a fade-in/fade-out animation for aggregate view transitions.
 *
 * @remarks
 * - Uses a black rectangle overlay to perform the fade effect.
 * - Handles transition between source and target views with a timed opacity animation.
 * - Integrates with the node pool for efficient rectangle management.
 */
export class FadeTransition extends AggregateViewTransition {
  /** Rectangle used for the fade overlay effect. */
  private fadeRectangle?: ISGNRectangle;

  /** Node pool for rectangle allocation and release. */
  @inject({ eager: true }) private nodePool!: INodePool;

  private fadeInterval?: ReturnType<typeof setInterval>;
  private fadeColor = '#000000'; // Default fade color
  private animationDuration = 1000; // Default duration for fade effect in milliseconds

  /**
   * Initializes a new instance of the FadeTransition class.
   */
  constructor(params?: IFadeTransitionParams) {
    super();
    if (params?.color) this.fadeColor = params.color;
    if (params?.duration) this.animationDuration = params.duration;
  }

  /**
   * Begins the fade transition.
   * - Creates and appends the fade rectangle.
   * - Starts the fade-in/fade-out animation.
   * - Switches the view at the midpoint of the animation.
   * - Supports one-sided first-presentation and final-dismissal fades.
  */
  protected begin(): void {
    if (!this.source && !this.target) {
      this.finish();
      return;
    }

    this.fadeRectangle = this.nodePool.get<ISGNRectangle>('Rectangle', {
      id: 'transitionFadeRectangle',
      color: this.fadeColor,
      width: 1920,
      height: 1080,
      opacity: 0,
      translation: [0, 0],
      scale: [1, 1],
      visible: true,
    });

    const renderer = (this.owner as IHosannaView<ViewState>).renderer;

    if (!this.owner || !renderer) {
      console.error('FadeTransition requires an owner and a renderer to execute.');
      this.clearReferences();
      return;
    }

    renderer.appendChild(this.fadeRectangle);

    this.finishFadeRectangleMount(this.fadeRectangle);

    this.state = TransitionState.InProgress;

    this.fadeInOut(this.animationDuration); // Duration in milliseconds
  }

  private finishFadeRectangleMount(fadeRectangle: ISGNRectangle) {
    // Ensure the fade rectangle is mounted correctly
    hs_native_roku('return invalid');
    // we need this logic for the web only
    if (fadeRectangle) {
      fadeRectangle.mount();
    }
  }

  /**
   * Finishes the fade transition and releases the fade rectangle.
   */
  override finish() {
    if (this.fadeInterval !== undefined) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = undefined;
    }
    if (this.fadeRectangle) {
      this.nodePool.release(this.fadeRectangle);
      this.fadeRectangle = undefined;
    }
    super.finish();
  }

  override clearReferences(): void {
    if (this.fadeInterval !== undefined) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = undefined;
    }
    if (this.fadeRectangle) {
      const renderer = (this.owner as IHosannaView<ViewState> | undefined)?.renderer;
      if (renderer) {
        renderer.removeChild(this.fadeRectangle);
      }
      this.nodePool.release(this.fadeRectangle);
      this.fadeRectangle = undefined;
    }
    super.clearReferences();
  }

  private currentStep = 0;
  /**
   * Performs the fade-in and fade-out animation.
   * @param duration Duration of the fade effect in milliseconds.
   */
  private fadeInOut(duration: number): void {
    if (!this.fadeRectangle) return;

    const steps = 20;
    const halfDuration = duration / 2;
    const interval = halfDuration / steps;

    this.fadeIn(steps, interval, () => {
      this.onFadeInOutMiddle();
      this.fadeOut(steps, interval);
    });
  }

  private fadeIn(steps: number, interval: number, onComplete: () => void): void {
    this.currentStep = 0;
    this.fadeInterval = setInterval(() => {
      if (this.fadeRectangle) {
        this.currentStep++;
        this.fadeRectangle.opacity = this.currentStep / steps;
        this.progress = clamp(this.currentStep / (2 * steps), 0, 1);
        if (this.currentStep >= steps) {
          clearInterval(this.fadeInterval);
          this.fadeInterval = undefined;
          onComplete();
        }
      }
    }, interval);
  }

  private fadeOut(steps: number, interval: number): void {
    this.currentStep = 0;
    this.fadeInterval = setInterval(() => {
      if (this.fadeRectangle) {
        this.currentStep++;
        this.fadeRectangle.opacity = 1 - (this.currentStep / steps);
        this.progress = clamp((steps + this.currentStep) / (2 * steps), 0, 1);
        if (this.currentStep >= steps) {
          clearInterval(this.fadeInterval);
          this.fadeInterval = undefined;
          const renderer = (this.owner as IHosannaView<ViewState>).renderer;
          if (renderer && this.fadeRectangle) {
            renderer.removeChild(this.fadeRectangle);
          }
          this.finish();
        }
      }
    }, interval);
  }

  private onFadeInOutMiddle() {
    if (this.source && this.source?._hid === this.target?._hid) {
      console.warn('Source and target views are the same, skipping insertion target view.');
      return;
    }
    if (this.target) {
      // Insert the target view into the aggregate view at the end
      // addSubView() and addChild() methods cannot be used here coz
      // we have fadeRecrangle as a child of the owner view's renderer, and
      // this fadeRecrangle is not a subView of the owner.
      const childCount = (this.owner as BaseAggregateViewView<ViewState>).children.length;
      (this.owner as BaseAggregateViewView<ViewState>)!.insertSubView(this.target, childCount);
      (this.owner as BaseAggregateViewView<ViewState>)!.insertChild(this.target, this.owner, childCount);
    }
    this.prepareTargetToShow();
    this.prepareSourceToHide();
  }

  private prepareTargetToShow() {
    if (this.target) {
      // set the target view to fully visible and opaque
      // setting the visible field to true is necessary to ensure the view is displayed
      // because the view could be hidden by setting the visible field to false by another transition
      // or without any transition (when transitionWithoutAnimation() method is used to switch between views -
      // see AggregateViewTransition.transitionWithoutAnimation())
      this.target.setState({ opacity: 1, visible: true });
    }
  }

  private prepareSourceToHide() {
    if (this.source) {
      this.source.setState({ opacity: 0 });
    }
  }
}
