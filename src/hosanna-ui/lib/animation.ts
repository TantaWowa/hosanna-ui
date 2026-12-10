import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { ISGROTimespan } from '@hs-src/hosanna-bridge-core/brs-api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { ITickable, JsonData } from '../async/AsyncApi';
import { interpolate, isHexColor } from './animation-utils';
import { blendColors, colorToHex, colorsEqual } from '../../hosanna-bridge-core/color';
import type { IHosannaView, ViewState } from '../views/lib/view-api';
import type { BaseView } from '../views/lib/BaseView';

export enum AnimState {
  Stopped = 'stopped',
  Running = 'running',
  Paused = 'paused',
}
/**
 * Options for configuring an animation.
 */
export interface AnimationOptions {
  /** Duration of the animation in milliseconds. */
  duration: number;
  /** Delay before the animation starts, in milliseconds. */
  delay?: number;
  /** Whether to use the current state of the view as the starting point. */
  useCurrentState?: boolean;
  /** Whether to repeat the animation after each cycle. */
  repeat?: boolean;
  /** Whether to reverse the animation after each cycle. */
  reverse?: boolean;
}

/**
 * Interface for animation description.
 * Describes items that need to be animated. Contains a map of view ids, to a map of view properties.
 */
export interface IAnimationValues {
  /** Map of view IDs to their property values. */
  [key: string]: JsonData;
}

/**
 * Map of view IDs to their ISGNGroup instances.
 */
export interface IAnimationViewMap {
  [key: string]: ISGNGroup;
}

/**
 * Describes a renderer field binding for an animatable state property.
 */
export interface AnimationFieldBinding {
  /** The renderer node whose field should be animated. */
  renderer?: ISGNGroup;
  /** The field name. If renderer is provided, this is the renderer field. If view is provided, this is the logical state property to resolve. */
  field?: string;
  /** Optional: a view to cascade/resolve into renderer bindings using the given field name. */
  view?: IHosannaView<ViewState>;
}

/**
 * Interface for views that can provide animation bindings for logical state properties.
 */
export interface IAnimationProvider {
  /**
   * Returns one or more renderer bindings that implement the given logical state property.
   * Return [] or undefined if unsupported.
   */
  getAnimationPropsForStateProperty(prop: string): AnimationFieldBinding[] | AnimationFieldBinding | undefined;
}

/**
 * Animation spec: viewId -> { stateProp: targetValue }
 */
export interface AnimationSpec {
  [viewId: string]: JsonData;
}

/**
 * Animates properties of multiple views using JSON-based value maps.
 * Implements the ITickable interface for timer-based updates.
 */
export class ViewJsonAnimator implements ITickable {
  /** Initial values for the animation. */
  private fromValues!: IAnimationValues;
  /** Start values for the current animation run. */
  private startValues!: IAnimationValues;
  /** Target values for the animation. */
  private toValues!: IAnimationValues;
  /** Map of view IDs to their corresponding view objects. */
  private viewMap!: IAnimationViewMap;
  /** Whether this animator is registered with the timer service. */
  private isRegistered = false;
  /** Whether the animation is currently running in reverse. */
  private isReversed = false;
  /** Tracks the current duration of the animation. */
  private runDuration = 0;
  private lastElapsedSample = 0;
  private nextFrameAt = 0;
  /** Whether the animation completed naturally (reached fraction 1.0) rather than being stopped. */
  protected completedNaturally = false;

  state = AnimState.Stopped;

  /** Animation options (duration, repeat, reverse, etc). */
  options: Required<AnimationOptions>;
  /** Unique identifier for this animator instance. */
  id = `${hs_GetRandomUUID()}`;

  /** Timer service for scheduling animation ticks. */
  @inject({ eager: true }) private timerService!: TimerService;
  /**
   * Measures progress since start/resume. Updates target 60Hz on the app loop.
   */
  frameTimer!: ISGROTimespan;

  /**
   * Creates a new ViewJsonAnimator.
   * @param viewMap - Map of view IDs to view objects.
   * @param fromValues - Initial values for the animation.
   * @param toValues - Target values for the animation.
   * @param options - Animation options.
   */
  constructor(
    viewMap: IAnimationViewMap,
    fromValues: IAnimationValues = {},
    toValues: IAnimationValues = {},
    options: Partial<AnimationOptions> = { duration: 1000, repeat: false, reverse: false, delay: 0, useCurrentState: false }
  ) {
    this.fromValues = fromValues;
    this.toValues = toValues;
    this.frameTimer = CreateObject<ISGROTimespan>("roTimespan");
    this.frameTimer.Mark();

    this.options = {
      duration: options.duration ?? 1000,
      delay: options.delay ?? 0,
      useCurrentState: options.useCurrentState ?? false,
      repeat: options.repeat ?? false,
      reverse: options.reverse ?? false,
    };
    this.viewMap = viewMap;
  }

  /**
   * Determines if a property field represents a color value.
   * @param fieldName - The name of the property field.
   * @returns True if the field represents a color property.
   */
  private isColorProperty(fieldName: string): boolean {
    switch (fieldName) {
      case 'color':
      case 'backgroundColor':
      case 'borderColor':
      case 'tintColor':
      case 'textColor':
      case 'hintTextColor':
      case 'fillColor':
      case 'strokeColor':
      case 'blendColor':
        return true;
      default:
        return false;
    }
  }

  /**
   * Called on each animation tick to update the animation state.
   * @param _delta - Timer-service delta; the frame timer measures elapsed animation time.
   */
  _tick(_delta: number): void {
    if (this.state !== AnimState.Running) {
      return;
    }
    const elapsed = this.frameTimer.TotalMilliseconds();
    const elapsedSinceLastSample = elapsed - this.lastElapsedSample;
    const duration = this.options.duration;
    if (elapsedSinceLastSample <= 0 && duration > 0) return;
    let elapsedProgress = elapsedSinceLastSample;
    if (elapsedProgress < 0) elapsedProgress = 0;
    const nextRunDuration = this.runDuration + elapsedProgress;
    // Keep a stable deadline phase; 1ms accounts for the clock's granularity.
    // A late tick writes only the current position, never historical frames.
    const frameInterval = 1000 / 60;
    const clockTolerance = 1;
    const toleranceAdjustedElapsed = elapsed + clockTolerance;
    if (toleranceAdjustedElapsed < this.nextFrameAt && nextRunDuration < duration) return;
    if (toleranceAdjustedElapsed >= this.nextFrameAt) {
      const passedDeadlines = Math.floor((toleranceAdjustedElapsed - this.nextFrameAt) / frameInterval) + 1;
      this.nextFrameAt += passedDeadlines * frameInterval;
    }
    this.lastElapsedSample = elapsed;
    this.runDuration = nextRunDuration;

    let fraction = 1;
    if (duration !== 0) {
      if (this.options.reverse && this.isReversed) {
        fraction = 1 - nextRunDuration / duration;
        if (fraction < 0) fraction = 0;
      } else {
        fraction = nextRunDuration / duration;
        if (fraction > 1) fraction = 1;
      }
    }

    for (const id in this.toValues) {
      const view = this.viewMap[id];
      const toJson = this.toValues[id];
      const fromJson = this.startValues[id];
      for (const field in toJson) {
        const toVal = toJson[field];
        const fromVal = fromJson?.[field];
        // Fallback to target value if starting value is undefined to avoid flicker.
        const safeFrom = fromVal === undefined ? toVal : fromVal;
        let value: unknown;
        if (this.isColorProperty(field)) {
          value = blendColors(safeFrom as number | string, toVal as number | string, fraction);
          if (__ROKU__) {
            // SceneGraph color fields accept hex strings; roLongInteger samples are rejected.
            value = colorToHex(value as number);
          }
        } else if (typeof safeFrom === 'number' && typeof toVal === 'number') {
          value = safeFrom + (toVal - safeFrom) * fraction;
        } else if (Array.isArray(safeFrom) && Array.isArray(toVal)
          && safeFrom.length === 2 && toVal.length === 2
          && typeof safeFrom[0] === 'number' && typeof safeFrom[1] === 'number'
          && typeof toVal[0] === 'number' && typeof toVal[1] === 'number') {
          // A fresh sample is required for renderer field-change observation.
          value = [
            safeFrom[0] + (toVal[0] - safeFrom[0]) * fraction,
            safeFrom[1] + (toVal[1] - safeFrom[1]) * fraction,
          ];
        } else {
          value = interpolate(safeFrom, toVal, fraction, { isColorProperty: false });
        }
        (view as JsonData)[field] = value;
      }
    }

    if (fraction >= 1 && !this.options.reverse) {
      if (this.options.repeat) {
        this.runDuration = 0;
      } else {
        this.completedNaturally = true;
        this.cleanup();
      }
    } else if (this.options.reverse) {
      if (fraction >= 1 && !this.isReversed) {
        this.isReversed = true;
        this.runDuration = 0;
      } else if (fraction <= 0 && this.isReversed) {
        this.isReversed = false;
        this.runDuration = 0;
        if (!this.options.repeat) {
          this.completedNaturally = true;
          this.cleanup();
        }
      }
    }
  }

  /**
   * Starts the animation.
   * @param resume - If true, resumes from the current state; otherwise, restarts.
   * @param useCurrentState - If true, uses the current view state as the start values.
   */
  start(resume = false, useCurrentState = false) {
    if (!this.isRegistered) {
      this.timerService.registerTickable(this);
      this.isRegistered = true;
    }

    if (!resume) {
      this.runDuration = 0;
      this.isReversed = false;
      this.completedNaturally = false;
    }

    if (!resume || !this.startValues) {
      if (useCurrentState) {
        this.startValues = this.getStartValuesFromView();
      } else {
        this.startValues = this.fromValues;
      }
    }
    this.frameTimer.Mark();
    this.lastElapsedSample = 0;
    this.nextFrameAt = 0;
    this.state = AnimState.Running;
  }

  /**
   * Pauses the animation (unregisters tickable, keeps state).
   */
  pause() {
    if (this.isRegistered) {
      this.timerService.unregisterTickable(this);
      this.isRegistered = false;
    }
    this.state = AnimState.Paused;
  }

  /**
   * Resumes the animation from the current state.
   * If not started, starts with resume=true.
   */
  resume() {
    this.start(true);
  }

  /**
   * Stops the animation and cleans up resources.
   */
  stop() {
    this.completedNaturally = false;
    this.cleanup();
  }

  /**
   * Animates to new target values with a specified duration and options.
   * @param values - Target values for the animation.
   * @param duration - Duration of the animation in milliseconds.
   * @param options - Additional animation options.
   */
  animateTo(values: IAnimationValues, duration: number, options: Partial<AnimationOptions> = {}) {
    const normalizedOptions = options ?? {};
    this.toValues = values;
    this.options.duration = duration;
    this.options.repeat = normalizedOptions.repeat ?? this.options.repeat;
    this.options.reverse = normalizedOptions.reverse ?? this.options.reverse;
    this.start(false, true);
  }

  /**
   * Cleans up the animation, unregistering from the timer service.
   * Resets registration and reverse state.
   */
  /**
   * Hook for subclasses to perform work upon animation completion/stop.
   */
  protected onCompleted(): void { /* intentional no-op */ }

  /** The logical endpoint reached by a naturally completed run. */
  protected getCompletedValues(): IAnimationValues {
    return this.options.reverse ? this.startValues : this.toValues;
  }

  protected cleanup() {
    console.info(`ViewJsonAnimator.cleanup: Unregistering ${this.id}`);
    // Set state to Stopped first to prevent re-entrant calls to onCompleted()
    // when stop() is called from within the callback (e.g., when chaining animations)
    const wasRunning = this.state === AnimState.Running;
    const wasCompletedNaturally = this.completedNaturally;
    this.state = AnimState.Stopped;

    // Allow subclasses to react to completion before unregistering
    // Only call onCompleted if we were running (prevents double invocation)
    if (wasRunning) {
      // Temporarily restore completedNaturally flag so onCompleted() can check it
      this.completedNaturally = wasCompletedNaturally;
      this.onCompleted();
    }

    this.timerService.unregisterTickable(this);
    this.isRegistered = false;
    this.isReversed = false;
    // Reset flag after onCompleted() so subclasses can check it during onCompleted()
    this.completedNaturally = false;
  }

  /**
   * Retrieves the current values from the views as the starting values for animation.
   * @returns The current values of all animated properties.
   */
  private getStartValuesFromView(): IAnimationValues {
    const startValues = {} as IAnimationValues;
    for (const id in this.viewMap) {
      const view = this.viewMap[id];
      const values = {} as JsonData;
      startValues[id] = values;
      for (const field in this.toValues[id]) {
        values[field] = (view as JsonData)[field];
      }
    }
    return startValues;
  }
}

interface ResolvedViewAnimationBinding {
  owner: BaseView<ViewState>;
  property: string;
  view?: BaseView<ViewState>;
  views: BaseView<ViewState>[];
  stateProperty: string;
  renderer: ISGNGroup;
  field: string;
  target: unknown;
  expectedOwnerValue: unknown;
  expectedViewValue: unknown;
}

/** Owns logical state animations and their renderer presentation until cleanup. */
export class HosannaViewAnimator extends ViewJsonAnimator {
  private bindings: ResolvedViewAnimationBinding[] = [];
  private ownedViews: BaseView<ViewState>[] = [];
  private attached = false;
  private commitOnCompletion = true;
  private onCompletedCallback?: () => void;

  /**
   * Prepare presentation before the caller applies destination state. The caller
   * commits that state and then calls startPrepared(), so styles cannot replace
   * the captured start sample. Imperative calls use the same preparation path.
   * @internal
   */
  static prepare(
    view: BaseView<ViewState>, targets: JsonData, duration: number,
  ): HosannaViewAnimator | undefined {
    if (!Number.isFinite(duration) || duration <= 0) return undefined;
    const bindings = HosannaViewAnimator.resolveTargets(view, targets, false);
    if (bindings.length === 0) return undefined;
    return HosannaViewAnimator.prepareBindings(bindings, [view], duration, false);
  }

  /**
   * Animate logical properties from current presentation. Logical targets and
   * the completion callback are committed only on natural completion.
   * `duration` and current-renderer sampling override the corresponding options.
   */
  static animateViews(
    root: BaseView<ViewState>,
    anims: AnimationSpec,
    duration: number,
    onCompleted?: () => void,
    animOptions?: Partial<AnimationOptions>
  ): HosannaViewAnimator {
    const bindings: ResolvedViewAnimationBinding[] = [];
    const views: BaseView<ViewState>[] = [];
    for (const viewId in anims) {
      let view = root.getSubView<BaseView<ViewState>>(viewId, true);
      if (!view && root.id === viewId) view = root;
      if (!view || !view.renderer) {
        console.info(`[HosannaViewAnimator] Skipping unknown or unmounted viewId '${viewId}'`);
        continue;
      }
      views.push(view);
      bindings.push(...HosannaViewAnimator.resolveTargets(view, anims[viewId] ?? {}, true));
    }
    const animator = HosannaViewAnimator.prepareBindings(bindings, views, duration, true, animOptions);
    animator.onCompletedCallback = onCompleted;
    animator.startPrepared();
    return animator;
  }

  private static valuesEqual(left: unknown, right: unknown, field: string): boolean {
    if ((field === 'color' || field === 'blendColor')
      && (typeof left === 'number' || typeof left === 'string')
      && (typeof right === 'number' || typeof right === 'string')) return colorsEqual(left, right);
    if (Array.isArray(left) && Array.isArray(right)) {
      if (left.length !== right.length) return false;
      for (let i = 0; i < left.length; i++) {
        if (left[i] !== right[i]) return false;
      }
      return true;
    }
    // The generic animator also accepts non-interpolated values by identity.
    // eslint-disable-next-line @hosanna-eslint/no-basic-type-binary-comparison
    return left === right;
  }

  private static isPresentationValue(value: unknown, field: string): boolean {
    if (field === 'opacity') return typeof value === 'number' && Number.isFinite(value);
    if (field === 'color' || field === 'blendColor') {
      return (isHexColor(value) && value.startsWith('#')) || (typeof value === 'number' && Number.isFinite(value));
    }
    return (field === 'scale' || field === 'translation') && Array.isArray(value) && value.length === 2
      && typeof value[0] === 'number' && Number.isFinite(value[0])
      && typeof value[1] === 'number' && Number.isFinite(value[1]);
  }

  private static sameRenderer(left: ISGNGroup, right: ISGNGroup): boolean {
    return left.isSameNode(right);
  }

  private static semanticValue(view: BaseView<ViewState>, property: string): unknown {
    return view.getField?.(property as keyof ViewState);
  }

  private static resolveTargets(
    owner: BaseView<ViewState>, targets: JsonData, commitOnCompletion: boolean,
  ): ResolvedViewAnimationBinding[] {
    const result: ResolvedViewAnimationBinding[] = [];
    for (const property in targets) {
      const target = targets[property];
      const resolved = HosannaViewAnimator.resolveBindings(owner, property);
      if (resolved.length === 0 && owner.renderer) {
        resolved.push({ renderer: owner.renderer, field: property, view: owner, views: [owner], stateProperty: property });
      }
      for (const binding of resolved) {
        const current = (binding.renderer as JsonData)[binding.field];
        if (!commitOnCompletion && (!HosannaViewAnimator.isPresentationValue(target, binding.field)
          || !HosannaViewAnimator.isPresentationValue(current, binding.field)
          || HosannaViewAnimator.valuesEqual(current, target, binding.field))) continue;
        let expectedOwnerValue = target;
        let expectedViewValue = target;
        if (commitOnCompletion) {
          expectedOwnerValue = HosannaViewAnimator.semanticValue(owner, property);
          if (binding.view) expectedViewValue = HosannaViewAnimator.semanticValue(binding.view, binding.stateProperty);
        }
        result.push({
          ...binding, owner, property, target,
          expectedOwnerValue, expectedViewValue,
        });
      }
    }
    return result;
  }

  /** Retain the concrete view at each provider cascade instead of only its node. */
  private static resolveBindings(
    view: BaseView<ViewState>, property: string,
    ancestors: BaseView<ViewState>[] = [], ancestorProperties: string[] = [],
  ): { renderer: ISGNGroup; field: string; view?: BaseView<ViewState>; views: BaseView<ViewState>[]; stateProperty: string }[] {
    for (let i = 0; i < ancestors.length; i++) {
      if (ancestors[i]._hid === view._hid && ancestorProperties[i] === property) return [];
    }
    const views = [...ancestors, view];
    const properties = [...ancestorProperties, property];
    const provided = (view as unknown as IAnimationProvider).getAnimationPropsForStateProperty?.(property);
    const bindings = provided ? (Array.isArray(provided) ? provided : [provided]) : [{ renderer: view.renderer, field: property }];
    const result: { renderer: ISGNGroup; field: string; view?: BaseView<ViewState>; views: BaseView<ViewState>[]; stateProperty: string }[] = [];
    // Match the existing resolver's stack order for multi-binding properties.
    for (let i = bindings.length - 1; i >= 0; i--) {
      const binding = bindings[i];
      if (!binding.field) continue;
      if (binding.renderer) {
        let boundView: BaseView<ViewState> | undefined;
        if (view.renderer && HosannaViewAnimator.sameRenderer(binding.renderer, view.renderer)) boundView = view;
        result.push({ renderer: binding.renderer, field: binding.field, view: boundView, views, stateProperty: property });
      } else if (binding.view) {
        result.push(...HosannaViewAnimator.resolveBindings(binding.view as BaseView<ViewState>, binding.field, views, properties));
      }
    }
    return result;
  }

  private static prepareBindings(
    resolved: ResolvedViewAnimationBinding[], views: BaseView<ViewState>[], duration: number,
    commitOnCompletion: boolean, options?: Partial<AnimationOptions>,
  ): HosannaViewAnimator {
    const viewMap: IAnimationViewMap = {};
    const fromValues: IAnimationValues = {};
    const toValues: IAnimationValues = {};
    const bindings = resolved;
    for (let index = 0; index < bindings.length; index++) {
      const binding = bindings[index];
      const key = `${index}`;
      viewMap[key] = binding.renderer;
      const fromFields: JsonData = {};
      fromFields[binding.field] = (binding.renderer as JsonData)[binding.field];
      fromValues[key] = fromFields;
      const toFields: JsonData = {};
      toFields[binding.field] = binding.target;
      toValues[key] = toFields;
    }
    const animator = new HosannaViewAnimator(viewMap, fromValues, toValues, { ...options, duration, useCurrentState: true });
    animator.bindings = bindings;
    animator.commitOnCompletion = commitOnCompletion;
    for (const view of views) animator.addOwnedView(view);
    for (const binding of bindings) {
      animator.addOwnedView(binding.owner);
      for (const view of binding.views) animator.addOwnedView(view);
    }
    for (const view of animator.ownedViews) {
      const previous = view.activeAnimation;
      if (previous) previous.handoff(viewMap, toValues);
      view.activeAnimation = animator;
    }
    animator.attached = true;
    return animator;
  }

  private addOwnedView(view: BaseView<ViewState>): void {
    for (const owned of this.ownedViews) {
      if (owned._hid === view._hid) return;
    }
    this.ownedViews.push(view);
  }

  /** Start from the samples captured before the destination's render. @internal */
  startPrepared(): void {
    if (this.attached) this.start(false, false);
  }

  /** Transfer overlapping fields without a jump; settle unclaimed committed state. */
  handoff(viewMap: IAnimationViewMap, targets: IAnimationValues): void {
    this.stop();
    if (this.commitOnCompletion) return;
    for (const binding of this.bindings) {
      let replaced = false;
      for (const key in viewMap) {
        if (HosannaViewAnimator.sameRenderer(viewMap[key], binding.renderer) && targets[key]?.hasOwnProperty(binding.field)) {
          replaced = true;
          break;
        }
      }
      if (!replaced) (binding.renderer as JsonData)[binding.field] = binding.target;
    }
  }

  /** Settle committed presentation on surviving nodes before a view loses its renderer. */
  releaseView(view: BaseView<ViewState>): void {
    this.stop();
    if (this.commitOnCompletion) return;
    for (const binding of this.bindings) {
      let departing = false;
      for (const boundView of binding.views) {
        if (boundView._hid === view._hid) departing = true;
      }
      if (departing || !binding.view?.renderer) continue;
      if (!HosannaViewAnimator.sameRenderer(binding.renderer, binding.view.renderer)) continue;
      // Explicit semantic changes take precedence over the abandoned destination.
      if (!HosannaViewAnimator.valuesEqual(HosannaViewAnimator.semanticValue(binding.owner, binding.property),
        binding.expectedOwnerValue, binding.field)) continue;
      (binding.renderer as JsonData)[binding.field] = binding.target;
    }
  }

  ownsField(view: BaseView<ViewState>, field: string): boolean {
    for (const binding of this.bindings) {
      if (binding.view?._hid === view._hid && (binding.field === field || binding.stateProperty === field)) return true;
    }
    return false;
  }

  /** An explicit semantic change cancels; unrelated renders keep presentation. */
  reconcile(view: BaseView<ViewState>): boolean {
    for (const binding of this.bindings) {
      let changed = false;
      if (view._hid === binding.owner._hid) {
        changed = !HosannaViewAnimator.valuesEqual(
          HosannaViewAnimator.semanticValue(view, binding.property), binding.expectedOwnerValue, binding.field);
      }
      if (view._hid === binding.view?._hid
        && (view._hid !== binding.owner._hid || binding.stateProperty !== binding.property)) {
        // Completion can queue the logical owner's state immediately before a
        // callback starts its successor. Accept that pending owner value when
        // it subsequently reaches the child through ordinary reconciliation.
        const current = HosannaViewAnimator.semanticValue(view, binding.stateProperty);
        if (this.commitOnCompletion && HosannaViewAnimator.valuesEqual(current, binding.expectedOwnerValue, binding.field)) {
          binding.expectedViewValue = current;
        }
        if (!HosannaViewAnimator.valuesEqual(current, binding.expectedViewValue, binding.field)) changed = true;
      }
      if (changed) {
        this.stop();
        for (const affected of this.bindings) affected.view?.invalidateAnimationPresentation();
        return true;
      }
    }
    return false;
  }

  /** Release all known logical and concrete views before persistence/callbacks. */
  protected override cleanup(): void {
    this.attached = false;
    for (const view of this.ownedViews) {
      if (view.activeAnimation?.id === this.id) view.activeAnimation = undefined;
    }
    super.cleanup();
  }

  protected override onCompleted(): void {
    if (!this.completedNaturally) return;
    if (this.commitOnCompletion) {
      const patchesByHid: Record<string, JsonData> = {};
      const viewsByHid: Record<string, BaseView<ViewState>> = {};
      const completedValues = this.getCompletedValues();
      for (let i = 0; i < this.bindings.length; i++) {
        const binding = this.bindings[i];
        const value = completedValues[`${i}`]?.[binding.field];
        if (value === undefined) continue;
        const hid = binding.owner._hid;
        if (!hid) continue;
        let patch = patchesByHid[hid];
        if (!patch) {
          patch = {};
          patchesByHid[hid] = patch;
        }
        patch[binding.property] = value;
        viewsByHid[hid] = binding.owner;
      }
      for (const hid in patchesByHid) viewsByHid[hid].setState(patchesByHid[hid]);
    }
    if (this.onCompletedCallback) {
      try {
        this.onCompletedCallback();
      } catch (error) {
        console.error('Error in onCompletedCallback:', error);
      }
    }
  }
}

/**
 * Convenience animator for a single view.
 * Extends ViewJsonAnimator to animate a single ISGNGroup instance.
 */
export class ViewAnimator extends ViewJsonAnimator {
  /**
   * Creates a new ViewAnimator for a single view.
   * @param view - The view to animate.
   * @param toValues - Target values for the animation.
   * @param fromValues - Initial values for the animation.
   * @param options - Animation options.
   */
  constructor(view: ISGNGroup, toValues: JsonData = {}, fromValues: JsonData = {}, options: AnimationOptions = { duration: 1000 }) {
    super({ view }, { view: fromValues }, { view: toValues }, options);
  }

  /**
   * Animates the single view to new target values.
   * @param values - Target values for the animation.
   * @param duration - Duration of the animation in milliseconds.
   * @param options - Additional animation options.
   */
  override animateTo(values: JsonData, duration: number, options: Partial<AnimationOptions> = { repeat: false, reverse: false }): void {
    super.animateTo({ view: values }, duration, options);
  }
}
