import { AggregateViewTransition } from './AggregateViewTransition';
import { TransitionState } from './TransitionState';
import { BaseAggregateViewView } from './BaseAggregateView';
import { IHosannaView, ViewState } from '../lib/view-api';
import { BaseView } from '../lib/BaseView';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { clamp } from '@hs-src/hosanna-list/ListUtil';

/**
 * Parameters for configuring a slide transition effect.
 *
 * @property duration - Optional. Duration of the slide in milliseconds. Defaults to 300.
 * @property parallax - Optional. Fraction of the slide width the outgoing (covered) view
 *   shifts in the opposite direction, using a push parallax. Defaults to 0.3.
 * @property width - Optional. Explicit slide distance in pixels. When omitted the owner
 *   aggregate view's calculated width is used (falling back to 1920).
 */
export interface ISlideTransitionParams {
  duration?: number;
  parallax?: number;
  width?: number;
}

/**
 * SlideTransition provides a push/pop animation for aggregate view
 * transitions (typically NavController):
 * - forward (push): the new view slides in from the right while the old view slides
 *   partially off to the left (parallax).
 * - backward (pop): the top view slides off to the right while the underlying view
 *   slides back in from its parallax offset.
 *
 * Direction comes from {@link AggregateViewTransition.navDirection}, which NavController
 * sets for push/pop/reset/replace. When no hint is present the transition runs forward.
 *
 * @remarks
 * - Endpoint positions are persisted via view state (`setState({ translation })`) so layout
 *   passes agree with the renderer; per-frame motion drives the renderer nodes directly.
 * - The source renderer translation is restored to its base value before `finish()` so
 *   transition hibernation does not capture a mid-slide position.
 */
export class SlideTransition extends AggregateViewTransition {
  private animationDuration = 300;
  private parallaxRatio = 0.3;
  private slideWidthOverride = 0;

  private slideInterval?: ReturnType<typeof setInterval>;
  private currentStep = 0;
  private totalSteps = 1;

  private sourceBase: number[] = [0, 0];
  private targetBase: number[] = [0, 0];
  private sourceFrom: number[] = [0, 0];
  private sourceTo: number[] = [0, 0];
  private targetFrom: number[] = [0, 0];
  private targetTo: number[] = [0, 0];

  /**
   * Initializes a new instance of the SlideTransition class.
   */
  constructor(params?: ISlideTransitionParams) {
    super();
    if (params?.duration !== undefined && params.duration > 0) this.animationDuration = params.duration;
    if (params?.parallax !== undefined && params.parallax >= 0) this.parallaxRatio = params.parallax;
    if (params?.width !== undefined && params.width > 0) this.slideWidthOverride = params.width;
  }

  /**
   * Begins the slide transition.
   * - With no source view, the first target uses the normal forward entrance.
   * - With no target view, the final source uses the normal backward exit.
   * - forward: mounts the target on top, offset one slide-width right, then animates
   *   target -> base and source -> parallax offset.
   * - backward: wakes/reveals the target beneath the source at its parallax offset, then
   *   animates source -> off right and target -> base.
   */
  protected begin(): void {
    if (!this.source && !this.target) {
      this.finish();
      return;
    }

    if (this.source && this.target && this.source._hid === this.target._hid) {
      console.warn('[SlideTransition] Source and target views are the same, skipping animation.');
      this.finish();
      return;
    }

    const slideWidth = this.resolveSlideWidth();
    const parallaxShift = slideWidth * this.parallaxRatio;
    const isBackward = this.navDirection === 'backward';

    this.sourceBase = this.getBaseTranslation(this.source);
    this.targetBase = this.getBaseTranslation(this.target);

    if (isBackward) {
      this.sourceFrom = [this.sourceBase[0], this.sourceBase[1]];
      this.sourceTo = [this.sourceBase[0] + slideWidth, this.sourceBase[1]];
      this.targetFrom = [this.targetBase[0] - parallaxShift, this.targetBase[1]];
      this.targetTo = [this.targetBase[0], this.targetBase[1]];
    } else {
      this.sourceFrom = [this.sourceBase[0], this.sourceBase[1]];
      this.sourceTo = [this.sourceBase[0] - parallaxShift, this.sourceBase[1]];
      this.targetFrom = [this.targetBase[0] + slideWidth, this.targetBase[1]];
      this.targetTo = [this.targetBase[0], this.targetBase[1]];
    }

    this.prepareTarget(isBackward);

    this.state = TransitionState.InProgress;
    this.animate();
  }

  /**
   * Mounts/wakes the target and places it at its starting offset.
   * forward: inserted as the topmost child. backward: woken (if hibernated) and kept
   * beneath the source so the source can slide away on top of it.
   */
  private prepareTarget(isBackward: boolean): void {
    if (!this.target) {
      return;
    }
    const owner = this.owner as BaseAggregateViewView<ViewState>;
    const targetView = this.target as BaseView<ViewState, ISGNGroup>;

    if (isBackward) {
      // The covered view normally stays a child of the owner after a push; re-insert is a
      // no-op for the same instance, but covers callers that removed it.
      owner.insertSubView(this.target);
      owner.insertChild(this.target, this.owner);
      targetView.wakeView();
    } else {
      const childCount = owner.children.length;
      owner.insertSubView(this.target, childCount);
      owner.insertChild(this.target, this.owner, childCount);
    }

    // Persist the start position in state (layout positions children from state translation)
    // and mirror it on the renderer immediately so there is no first-frame flash.
    this.target.setState({ opacity: 1, visible: true, translation: [this.targetFrom[0], this.targetFrom[1]] });
    this.applyRendererTranslation(this.target, this.targetFrom);

    if (isBackward && this.source) {
      // wakeView re-appends the renderer at the top; the source must stay above the
      // target so it can slide away over it.
      owner.sendChildBehindOtherChild(this.target, this.source);
    }
  }

  private animate(): void {
    this.totalSteps = Math.max(1, Math.round(this.animationDuration / 16));
    this.currentStep = 0;
    this.slideInterval = setInterval(() => {
      this.onSlideStep();
    }, 16);
  }

  private onSlideStep(): void {
    this.currentStep++;
    const fraction = clamp(this.currentStep / this.totalSteps, 0, 1);
    this.progress = fraction;
    // ease-out cubic for the platform-native deceleration feel
    const inverse = 1 - fraction;
    const eased = 1 - inverse * inverse * inverse;

    this.applyRendererTranslation(this.source, this.interpolateTranslation(this.sourceFrom, this.sourceTo, eased));
    this.applyRendererTranslation(this.target, this.interpolateTranslation(this.targetFrom, this.targetTo, eased));

    if (this.currentStep >= this.totalSteps) {
      clearInterval(this.slideInterval);
      this.slideInterval = undefined;
      this.completeSlide();
    }
  }

  private completeSlide(): void {
    // Persist the target's final position in state so the next layout pass agrees with
    // the renderer.
    if (this.target) {
      this.target.setState({ translation: [this.targetTo[0], this.targetTo[1]] });
      this.applyRendererTranslation(this.target, this.targetTo);
    }
    if (this.source) {
      // Hide the covered view (forward) before snapping its renderer back to base, so the
      // snap is never visible. Restoring base before finish() matters: transition
      // hibernation snapshots the renderer translation, and a pop must reveal the view at
      // its base position, not a mid-slide offset.
      if (this.navDirection !== 'backward') {
        this.source.setState({ visible: false });
      }
      this.applyRendererTranslation(this.source, this.sourceBase);
    }
    this.finish();
  }

  /**
   * Finishes the transition, stopping any in-flight animation interval.
   */
  override finish(): void {
    if (this.slideInterval) {
      clearInterval(this.slideInterval);
      this.slideInterval = undefined;
    }
    super.finish();
  }

  override clearReferences(): void {
    if (this.slideInterval !== undefined) {
      clearInterval(this.slideInterval);
      this.slideInterval = undefined;
    }
    super.clearReferences();
  }

  private resolveSlideWidth(): number {
    if (this.slideWidthOverride > 0) {
      return this.slideWidthOverride;
    }
    const ownerBase = this.owner as unknown as BaseView<ViewState, ISGNGroup> | undefined;
    if (ownerBase && ownerBase.calculatedWidth > 0) {
      return ownerBase.calculatedWidth;
    }
    if (ownerBase && ownerBase.width !== undefined && ownerBase.width > 0) {
      return ownerBase.width;
    }
    return 1920;
  }

  private getBaseTranslation(view: IHosannaView<ViewState> | undefined): number[] {
    const baseView = view as BaseView<ViewState, ISGNGroup> | undefined;
    const translation = baseView?.translation;
    if (translation !== undefined && translation.length >= 2) {
      return [translation[0], translation[1]];
    }
    return [0, 0];
  }

  private applyRendererTranslation(view: IHosannaView<ViewState> | undefined, translation: number[]): void {
    const renderer = view?.renderer;
    if (renderer && renderer.translation) {
      renderer.translation = [translation[0], translation[1]];
    }
  }

  private interpolateTranslation(fromValue: number[], toValue: number[], fraction: number): number[] {
    return [
      fromValue[0] + (toValue[0] - fromValue[0]) * fraction,
      fromValue[1] + (toValue[1] - fromValue[1]) * fraction,
    ];
  }
}
