// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { ToastManagerViewStruct, ToastManager } from '@hs-generated/hosanna-ui/views/toasts/ToastManager-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { ToastManagerState } from '@hs-generated/hosanna-ui/views/toasts/ToastManager-generated-struct';
export { ToastManagerViewStruct, ToastManager };

import { IHosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-core/api';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

import { HosannaViewAnimator } from '../../lib/animation';
import type { AnimationSpec } from '../../lib/animation';
import { view } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IScreenDismissOptions, ViewState, ViewStruct } from '../lib/view-api';

export enum ToastDisplayMode {
  Single = 'Single',
  Stack = 'Stack',
}

export enum ToastScreenPosition {
  Top = 'Top',
  Center = 'Center',
  Bottom = 'Bottom',
}

export type ToastHandle = string;

export interface ToastManagerOptions {
  displayMode?: ToastDisplayMode;
  maxVisibleToasts?: number;
  screenPosition?: ToastScreenPosition;
}

export interface ToastOptions {
  autoDismissEnabled?: boolean;
  autoDismissTimeMs?: number;
  transitionStyleKey?: string;
}

export interface ToastTransitionStyle {
  presentationDurationMs?: number;
  dismissalDurationMs?: number;
  repositionDurationMs?: number;
}

type ToastEntryState = 'Pending' | 'Measuring' | 'Entering' | 'Visible' | 'Exiting';

interface NormalizedToastOptions {
  autoDismissEnabled: boolean;
  autoDismissTimeMs: number;
  transitionStyleKey: string;
}

interface ToastEntry {
  handle: ToastHandle;
  generation: number;
  state: ToastEntryState;
  struct?: ViewStruct<ViewState>;
  view?: BaseView<ViewState>;
  timerId: number;
  animator?: HosannaViewAnimator;
  options: NormalizedToastOptions;
}

interface ToastLayoutTarget {
  handle: ToastHandle;
  x: number;
  y: number;
}

const DEFAULT_MAX_VISIBLE_TOASTS = 3;
const DEFAULT_AUTO_DISMISS_TIME_MS = 5000;
const DEFAULT_TRANSITION_STYLE_KEY = 'controls.ToastManager.transition.default';
const DEFAULT_PRESENTATION_DURATION_MS = 250;
const DEFAULT_DISMISSAL_DURATION_MS = 200;
const DEFAULT_REPOSITION_DURATION_MS = 200;

/**
 * Owns non-modal toast queuing, layout, timing, animation, and cleanup.
 * Toast content is passive: this view never participates in focus or input.
 */
@view('ToastManager')
export class ToastManagerView<T extends ToastManagerState = ToastManagerState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  @inject({ eager: true }) private timerService!: TimerService;
  @inject({ eager: true }) private deviceLayout!: IHosannaDeviceLayoutInfo;

  canReceiveFocus = false;

  private displayMode = ToastDisplayMode.Single;
  private maxVisibleToasts = DEFAULT_MAX_VISIBLE_TOASTS;
  private screenPosition = ToastScreenPosition.Bottom;
  private pendingHandles: ToastHandle[] = [];
  private visibleHandles: ToastHandle[] = [];
  private entries: Record<string, ToastEntry | undefined> = {};
  private nextHandle = 0;
  private isTearingDown = false;

  protected override createRenderer(): R {
    return this.reserveRenderer('Group') as R;
  }

  /** Changes manager-wide behavior only while no toast is owned by the manager. */
  configure(options: ToastManagerOptions): boolean {
    if (!this.isIdle()) {
      return false;
    }

    if (options.displayMode !== undefined) {
      this.displayMode = options.displayMode;
    }
    if (options.screenPosition !== undefined) {
      this.screenPosition = options.screenPosition;
    }
    if (options.maxVisibleToasts !== undefined) {
      this.maxVisibleToasts = this.normalizeVisibleLimit(options.maxVisibleToasts);
    }
    return true;
  }

  /** Takes ownership of a fresh toast struct and returns its stable dismissal handle. */
  present(toast: ViewStruct<ViewState>, options: ToastOptions = {}): ToastHandle {
    this.nextHandle++;
    const handle = `toast-${this.nextHandle}`;
    const entry: ToastEntry = {
      handle,
      generation: 0,
      state: 'Pending',
      struct: toast,
      timerId: -1,
      options: this.normalizeToastOptions(options),
    };
    this.entries[handle] = entry;
    this.pendingHandles.push(handle);
    this.promoteNextToast();
    return handle;
  }

  override dismiss(options?: IScreenDismissOptions): void;
  dismiss(handle: ToastHandle, animated?: boolean): boolean;
  /** Dismisses pending or on-screen work. Repeated and unknown handles return false. */
  override dismiss(handleOrOptions?: ToastHandle | IScreenDismissOptions, animated = true): boolean | void {
    if (typeof handleOrOptions !== 'string') {
      super.dismiss(handleOrOptions);
      return;
    }
    const handle = handleOrOptions;
    const entry = this.entries[handle];
    if (!entry || entry.state === 'Exiting') {
      return false;
    }

    entry.generation++;
    this.clearEntryTimer(entry);
    this.stopEntryAnimator(entry);

    if (entry.state === 'Pending') {
      this.removeHandle(this.pendingHandles, handle);
      this.releaseEntryStruct(entry);
      delete this.entries[handle];
      this.promoteNextToast();
      return true;
    }

    if (entry.state === 'Measuring') {
      this.removeHandle(this.pendingHandles, handle);
      this.releaseEntryView(entry);
      delete this.entries[handle];
      this.promoteNextToast();
      return true;
    }

    entry.state = 'Exiting';
    if (!animated) {
      this.finishDismissal(handle, entry.generation);
      return true;
    }

    const duration = this.getTransitionStyle(entry.options.transitionStyleKey).dismissalDurationMs;
    if (duration <= 0 || !entry.view) {
      this.finishDismissal(handle, entry.generation);
      return true;
    }

    const targetY = this.getExitY(entry.view);
    const generation = entry.generation;
    const dismissalAnimation: AnimationSpec = {};
    dismissalAnimation[entry.view.id] = { opacity: 0, translation: [entry.view.translation[0], targetY] };
    entry.animator = HosannaViewAnimator.animateViews(
      this,
      dismissalAnimation,
      duration,
      () => this.finishDismissal(handle, generation),
    );
    return true;
  }

  /** Dismisses and releases every owned struct and view. */
  dismissAll(animated = true): void {
    const handles: ToastHandle[] = [];
    for (const handle in this.entries) {
      if (this.entries[handle]) {
        handles.push(handle);
      }
    }
    for (let i = 0; i < handles.length; i++) {
      this.dismiss(handles[i], animated);
    }
  }

  override layoutChildren(): void {
    if (!this.hasActiveTransition()) {
      this.layoutVisibleEntries(false);
    }
    this.promoteNextToast();
  }

  protected override measure(): void {
    this.calculatedWidth = this.getDesignWidth();
    this.calculatedHeight = this.getDesignHeight();
  }

  override onUnmount(): void {
    this.isTearingDown = true;
    const handles: ToastHandle[] = [];
    for (const handle in this.entries) {
      if (this.entries[handle]) {
        handles.push(handle);
      }
    }
    for (let i = 0; i < handles.length; i++) {
      const entry = this.entries[handles[i]];
      if (!entry) {
        continue;
      }
      entry.generation++;
      this.clearEntryTimer(entry);
      this.stopEntryAnimator(entry);
      this.releaseEntryStruct(entry);
      this.releaseEntryView(entry);
      delete this.entries[handles[i]];
    }
    this.pendingHandles = [];
    this.visibleHandles = [];
    this.entries = {};
    super.onUnmount();
  }

  private isIdle(): boolean {
    for (const handle in this.entries) {
      if (this.entries[handle]) {
        return false;
      }
    }
    return true;
  }

  private normalizeVisibleLimit(value: number): number {
    if (!Number.isFinite(value) || value < 1) {
      return 1;
    }
    return Math.max(1, Math.floor(value));
  }

  private normalizeToastOptions(options: ToastOptions): NormalizedToastOptions {
    const requestedTime = options.autoDismissTimeMs;
    const autoDismissTimeMs = requestedTime !== undefined && Number.isFinite(requestedTime)
      ? Math.max(0, requestedTime)
      : DEFAULT_AUTO_DISMISS_TIME_MS;
    return {
      autoDismissEnabled: options.autoDismissEnabled ?? true,
      autoDismissTimeMs,
      transitionStyleKey: options.transitionStyleKey ?? DEFAULT_TRANSITION_STYLE_KEY,
    };
  }

  private getEffectiveCapacity(): number {
    return this.displayMode === ToastDisplayMode.Single ? 1 : this.maxVisibleToasts;
  }

  private hasActiveTransition(): boolean {
    for (let i = 0; i < this.visibleHandles.length; i++) {
      if (this.entries[this.visibleHandles[i]]?.animator) {
        return true;
      }
    }
    return false;
  }

  private promoteNextToast(): boolean {
    if (this.isTearingDown || this.visibleHandles.length >= this.getEffectiveCapacity()) {
      return false;
    }
    const handle = this.pendingHandles[0];
    if (!handle) {
      return false;
    }
    const entry = this.entries[handle];
    if (!entry) {
      this.pendingHandles.shift();
      return this.promoteNextToast();
    }

    if (!entry.view) {
      const struct = entry.struct;
      if (!struct) {
        this.pendingHandles.shift();
        delete this.entries[handle];
        return this.promoteNextToast();
      }
      struct.state.id = `hs_${handle}`;
      struct.state.canReceiveFocus = false;
      struct.state.opacity = 0;
      struct.state.visible = false;
      entry.state = 'Measuring';
      entry.view = this.buildView(struct, this) as BaseView<ViewState> | undefined;
      this.releaseEntryStruct(entry);
      entry.view?.applyStateChanges();
      entry.view?.performViewManagerLayoutChildren();
    }

    const view = entry.view;
    if (!view || !this.canFitWithCandidate(handle)) {
      return false;
    }

    this.pendingHandles.shift();
    this.visibleHandles.push(handle);
    entry.state = 'Entering';
    view.visible = true;
    view.opacity = 0;
    this.layoutVisibleEntries(true, handle);

    const target = this.findLayoutTarget(handle);
    if (!target) {
      return true;
    }
    const initialY = this.getEntryY(view, target.y);
    view.translation = [target.x, initialY];
    view.layoutAt(target.x, initialY, this.getDesignWidth(), this.getDesignHeight());

    entry.generation++;
    const generation = entry.generation;
    const duration = this.getTransitionStyle(entry.options.transitionStyleKey).presentationDurationMs;
    if (duration <= 0) {
      view.opacity = 1;
      view.translation = [target.x, target.y];
      view.layoutAt(target.x, target.y, this.getDesignWidth(), this.getDesignHeight());
      this.finishPresentation(handle, generation);
      return true;
    }
    const presentationAnimation: AnimationSpec = {};
    presentationAnimation[view.id] = { opacity: 1, translation: [target.x, target.y] };
    entry.animator = HosannaViewAnimator.animateViews(
      this,
      presentationAnimation,
      duration,
      () => this.finishPresentation(handle, generation),
    );
    return true;
  }

  private finishPresentation(handle: ToastHandle, generation: number): void {
    const entry = this.entries[handle];
    if (!entry || entry.generation !== generation || entry.state !== 'Entering') {
      return;
    }
    entry.animator = undefined;
    entry.state = 'Visible';
    if (entry.options.autoDismissEnabled) {
      entry.timerId = this.timerService.setTimeout(
        () => this.onAutoDismiss(handle, generation),
        entry.options.autoDismissTimeMs,
      );
    }
    this.promoteNextToast();
  }

  private onAutoDismiss(handle: ToastHandle, generation: number): void {
    const entry = this.entries[handle];
    if (!entry || entry.generation !== generation || entry.state !== 'Visible') {
      return;
    }
    entry.timerId = -1;
    this.dismiss(handle, true);
  }

  private finishDismissal(handle: ToastHandle, generation: number): void {
    const entry = this.entries[handle];
    if (!entry || entry.generation !== generation || entry.state !== 'Exiting') {
      return;
    }
    entry.animator = undefined;
    this.removeHandle(this.visibleHandles, handle);
    this.releaseEntryView(entry);
    delete this.entries[handle];
    if (!this.isTearingDown && !this.promoteNextToast()) {
      this.layoutVisibleEntries(true);
    }
  }

  private clearEntryTimer(entry: ToastEntry): void {
    if (entry.timerId !== -1) {
      this.timerService.clearTimeout(entry.timerId);
      entry.timerId = -1;
    }
  }

  private stopEntryAnimator(entry: ToastEntry): void {
    if (entry.animator) {
      entry.animator.stop();
      entry.animator = undefined;
    }
  }

  private releaseEntryStruct(entry: ToastEntry): void {
    if (entry.struct) {
      this.instancePool.release(entry.struct);
      entry.struct = undefined;
    }
  }

  private releaseEntryView(entry: ToastEntry): void {
    const view = entry.view;
    if (!view) {
      return;
    }
    this.stopEntryAnimator(entry);
    view.opacity = 0;
    view.visible = false;
    view.applyStateChanges();
    this.detachRendererChildren(view);
    this.removeChild(view);
    this.removeSubView(view);
    view.release();
    entry.view = undefined;
  }

  private detachRendererChildren(view: BaseView<ViewState>): void {
    const renderer = view.renderer;
    if (!renderer) {
      return;
    }
    while (renderer.getChildCount() > 0) {
      const child = renderer.getChild(0);
      if (!child) {
        return;
      }
      renderer.removeChild(child);
    }
  }

  private removeHandle(handles: ToastHandle[], handle: ToastHandle): void {
    const index = handles.indexOf(handle);
    if (index !== -1) {
      handles.splice(index, 1);
    }
  }

  private canFitWithCandidate(candidateHandle: ToastHandle): boolean {
    const candidateView = this.entries[candidateHandle]?.view;
    if (this.getViewWidth(candidateView) <= 0 || this.getViewHeight(candidateView) <= 0) {
      return false;
    }
    const handles = this.visibleHandles.slice();
    handles.push(candidateHandle);
    const targets = this.calculateLayoutTargets(handles);
    if (targets.length !== handles.length) {
      return false;
    }
    const safeTop = this.getSafeTop();
    const safeBottom = this.getSafeBottom();
    const safeLeft = this.deviceLayout?.safeAreaLeft || 0;
    const safeRight = this.getDesignWidth() - (this.deviceLayout?.safeAreaRight || 0);
    for (let i = 0; i < targets.length; i++) {
      const entry = this.entries[targets[i].handle];
      const width = this.getViewWidth(entry?.view);
      const height = this.getViewHeight(entry?.view);
      if (
        targets[i].x < safeLeft ||
        targets[i].x + width > safeRight ||
        targets[i].y < safeTop ||
        targets[i].y + height > safeBottom
      ) {
        return false;
      }
    }
    return true;
  }

  private layoutVisibleEntries(animated: boolean, excludedHandle?: ToastHandle): void {
    const targets = this.calculateLayoutTargets(this.visibleHandles);
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      if (target.handle === excludedHandle) {
        continue;
      }
      const entry = this.entries[target.handle];
      const view = entry?.view;
      if (!entry || !view || entry.state === 'Exiting') {
        continue;
      }
      const targetHandle = target.handle;
      let generation = entry.generation;
      const duration = this.getTransitionStyle(entry.options.transitionStyleKey).repositionDurationMs;
      if (animated && entry.state === 'Entering') {
        this.stopEntryAnimator(entry);
        entry.generation++;
        generation = entry.generation;
        if (duration > 0) {
          const enteringRepositionAnimation: AnimationSpec = {};
          enteringRepositionAnimation[view.id] = {
            opacity: 1,
            translation: [target.x, target.y],
          };
          entry.animator = HosannaViewAnimator.animateViews(
            this,
            enteringRepositionAnimation,
            duration,
            () => this.finishPresentation(targetHandle, generation),
          );
        } else {
          view.opacity = 1;
          view.translation = [target.x, target.y];
          view.layoutAt(target.x, target.y, this.getDesignWidth(), this.getDesignHeight());
          this.finishPresentation(targetHandle, generation);
        }
        continue;
      }
      if (animated && duration > 0) {
        this.stopEntryAnimator(entry);
        const repositionAnimation: AnimationSpec = {};
        repositionAnimation[view.id] = { translation: [target.x, target.y] };
        entry.animator = HosannaViewAnimator.animateViews(
          this,
          repositionAnimation,
          duration,
          () => this.finishReposition(targetHandle, generation),
        );
      } else {
        view.translation = [target.x, target.y];
        view.layoutAt(target.x, target.y, this.getDesignWidth(), this.getDesignHeight());
      }
    }
  }

  private finishReposition(handle: ToastHandle, generation: number): void {
    const entry = this.entries[handle];
    if (!entry || entry.generation !== generation || entry.state === 'Exiting') {
      return;
    }
    entry.animator = undefined;
  }

  private calculateLayoutTargets(handles: ToastHandle[]): ToastLayoutTarget[] {
    const targets: ToastLayoutTarget[] = [];
    if (handles.length === 0) {
      return targets;
    }
    const spacing = this.getManagerMetric('controls.ToastManager.default.normal.spacing', 16);
    let cursor: number;
    if (this.screenPosition === ToastScreenPosition.Top) {
      cursor = this.getSafeTop();
      for (let i = handles.length - 1; i >= 0; i--) {
        const entry = this.entries[handles[i]];
        const view = entry?.view;
        if (!view) continue;
        targets.push({ handle: handles[i], x: this.getToastX(view), y: cursor });
        cursor += this.getViewHeight(view) + spacing;
      }
      return targets;
    }

    if (this.screenPosition === ToastScreenPosition.Center) {
      const newestHandle = handles[handles.length - 1];
      const newestView = this.entries[newestHandle]?.view;
      if (!newestView) return targets;
      cursor = (this.getSafeTop() + this.getSafeBottom() - this.getViewHeight(newestView)) / 2;
      targets.push({ handle: newestHandle, x: this.getToastX(newestView), y: cursor });
      for (let i = handles.length - 2; i >= 0; i--) {
        const view = this.entries[handles[i]]?.view;
        if (!view) continue;
        cursor -= this.getViewHeight(view) + spacing;
        targets.push({ handle: handles[i], x: this.getToastX(view), y: cursor });
      }
      return targets;
    }

    cursor = this.getSafeBottom();
    for (let i = handles.length - 1; i >= 0; i--) {
      const entry = this.entries[handles[i]];
      const view = entry?.view;
      if (!view) continue;
      cursor -= this.getViewHeight(view);
      targets.push({ handle: handles[i], x: this.getToastX(view), y: cursor });
      cursor -= spacing;
    }
    return targets;
  }

  private findLayoutTarget(handle: ToastHandle): ToastLayoutTarget | undefined {
    const targets = this.calculateLayoutTargets(this.visibleHandles);
    for (let i = 0; i < targets.length; i++) {
      if (targets[i].handle === handle) {
        return targets[i];
      }
    }
    return undefined;
  }

  private getTransitionStyle(styleKey: string): Required<ToastTransitionStyle> {
    const style = this.appConfig.get<ToastTransitionStyle | undefined>(styleKey);
    return {
      presentationDurationMs: this.normalizeDuration(style?.presentationDurationMs, DEFAULT_PRESENTATION_DURATION_MS),
      dismissalDurationMs: this.normalizeDuration(style?.dismissalDurationMs, DEFAULT_DISMISSAL_DURATION_MS),
      repositionDurationMs: this.normalizeDuration(style?.repositionDurationMs, DEFAULT_REPOSITION_DURATION_MS),
    };
  }

  private normalizeDuration(value: number | undefined, fallback: number): number {
    if (value !== undefined && Number.isFinite(value)) {
      return Math.max(0, value);
    }
    return fallback;
  }

  private getManagerMetric(key: string, fallback: number): number {
    const value = this.appConfig.get<number | undefined>(key);
    if (value !== undefined && Number.isFinite(value)) {
      return Math.max(0, value);
    }
    return fallback;
  }

  private getDesignWidth(): number {
    return this.deviceLayout?.designWidth || 1920;
  }

  private getDesignHeight(): number {
    return this.deviceLayout?.designHeight || 1080;
  }

  private getSafeTop(): number {
    return (this.deviceLayout?.safeAreaTop || 0)
      + this.getManagerMetric('controls.ToastManager.default.normal.topEdgeInset', 24);
  }

  private getSafeBottom(): number {
    return this.getDesignHeight()
      - (this.deviceLayout?.safeAreaBottom || 0)
      - this.getManagerMetric('controls.ToastManager.default.normal.bottomEdgeInset', 24);
  }

  private getToastX(view: BaseView<ViewState>): number {
    const left = this.deviceLayout?.safeAreaLeft || 0;
    const right = this.deviceLayout?.safeAreaRight || 0;
    const safeWidth = this.getDesignWidth() - left - right;
    return left + (safeWidth - this.getViewWidth(view)) / 2;
  }

  private getViewWidth(view: BaseView<ViewState> | undefined): number {
    return view?.calculatedWidth || view?.width || 0;
  }

  private getViewHeight(view: BaseView<ViewState> | undefined): number {
    return view?.calculatedHeight || view?.height || 0;
  }

  private getEntryY(view: BaseView<ViewState>, targetY: number): number {
    if (this.screenPosition === ToastScreenPosition.Top) {
      return targetY - this.getViewHeight(view);
    }
    return targetY + this.getViewHeight(view);
  }

  private getExitY(view: BaseView<ViewState>): number {
    if (this.screenPosition === ToastScreenPosition.Top) {
      return view.translation[1] - this.getViewHeight(view);
    }
    return view.translation[1] + this.getViewHeight(view);
  }
}
