import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IHosannaDevice, IHosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-core/api';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseView } from '../../views/lib/BaseView';
import { IHosannaView, ViewState } from '../../views/lib/view-api';
import { IViewManager } from '../IViewManager';
import { HsNotification } from '../notification-api';
import {
  HOSANNA_KEYBOARD_INSETS_DID_CHANGE_NOTIFICATION,
  HosannaKeyboardChangeEvent,
  HosannaKeyboardState,
  IKeyboardAvoidanceView,
  IKeyboardInsetsPlatformAdapter,
  IKeyboardInsetsService,
} from './keyboard-insets-api';

/** Structural view of the registered app — avoids importing BaseApp (heavy, and keeps this reusable in tests). */
interface IKeyboardInsetsAppHost {
  rootView?: BaseView<ViewState, ISGNGroup>;
}

/** Structural surface of views participating in avoidance (screen target + focused input). */
interface IKeyboardAvoidanceTarget {
  id: string;
  translation: number[];
  keyboardAvoidance?: 'auto' | 'none';
  animateViews?(anims: Record<string, Record<string, unknown>>, duration: number): unknown;
  getNavController?(): { currentView?: IHosannaView<ViewState>; currentTransition?: unknown } | undefined;
}

interface IKeyboardAvoidanceFocusManager {
  focusedView?: unknown;
}

/** Extra design-unit gap kept between the input's bottom edge and the keyboard. */
const KEYBOARD_AVOIDANCE_MARGIN = 24;
const DEFAULT_AVOIDANCE_ANIMATION_MS = 250;

/**
 * Default adapter for Roku and its browser simulator:
 * keyboards there are full-screen dialogs, so insets remain 0 and the service stays inert.
 */
export class UnsupportedKeyboardInsetsPlatformAdapter implements IKeyboardInsetsPlatformAdapter {
  start(_service: IKeyboardInsetsService): void {
    // no keyboard inset events on this platform
  }
}

function hiddenKeyboardState(): HosannaKeyboardState {
  return { visible: false, height: 0, insets: { bottom: 0 } };
}

export class KeyboardInsetsService implements IKeyboardInsetsService {
  state: HosannaKeyboardState = hiddenKeyboardState();

  private isStarted = false;
  private activeTextInput?: IKeyboardAvoidanceView;
  private avoidanceTarget?: IKeyboardAvoidanceTarget;
  private avoidanceBaseTranslation?: number[];

  start(): void {
    if (this.isStarted) {
      return;
    }
    this.isStarted = true;
    const adapter = resolveKeyboardInsetsPlatformAdapter();
    adapter.start(this);
  }

  setKeyboardState(heightDesignUnits: number, visible: boolean, animationDurationMs?: number): void {
    const height = visible && heightDesignUnits > 0 ? heightDesignUnits : 0;
    const isVisible = visible && height > 0;
    const previous = this.state;
    if (previous.visible === isVisible && previous.height === height) {
      return;
    }
    const current: HosannaKeyboardState = {
      visible: isVisible,
      height,
      insets: { bottom: height },
    };
    this.state = current;
    const event: HosannaKeyboardChangeEvent = {
      previous,
      current,
      animationDurationMs: animationDurationMs === undefined ? -1 : animationDurationMs,
    };
    try {
      new HsNotification(HOSANNA_KEYBOARD_INSETS_DID_CHANGE_NOTIFICATION, event).dispatch();
    } catch (error) {
      console.warn('[KeyboardInsetsService] Could not dispatch keyboard insets notification:', error);
    }
    this.invalidateVisibleViews();
    this.applyKeyboardAvoidance(event.animationDurationMs);
  }

  setActiveTextInput(view: IKeyboardAvoidanceView | undefined): void {
    this.activeTextInput = view;
    if (this.state.visible) {
      // keyboard already up and the editing field changed (field chaining) — re-evaluate
      this.applyKeyboardAvoidance(-1);
    }
  }

  getActiveTextInput(): IKeyboardAvoidanceView | undefined {
    return this.activeTextInput;
  }

  /**
   * Automatic keyboard avoidance: translates the visible screen so the focused/editing text
   * input stays above the keyboard (what adjustPan does natively), restoring on hide.
   * Opt out with `keyboardAvoidance = 'none'` on the screen or the input.
   */
  private applyKeyboardAvoidance(animationDurationMs: number): void {
    const target = this.resolveAvoidanceTarget();
    const durationMs = animationDurationMs > 0 ? animationDurationMs : DEFAULT_AVOIDANCE_ANIMATION_MS;
    if (!this.state.visible) {
      this.restoreAvoidance(durationMs);
      return;
    }
    if (!target) {
      return;
    }
    // skip while a screen transition is running — two animators must not fight over translation
    const navController = this.resolveRootView()?.getNavController?.() as { currentTransition?: unknown } | undefined;
    if (navController?.currentTransition) {
      return;
    }
    const input = this.resolveAvoidanceInput();
    if (!input) {
      // no editing input left while the keyboard is still up — never leave the screen shifted
      this.restoreAvoidance(durationMs);
      return;
    }
    if (target.keyboardAvoidance === 'none' || (input as IKeyboardAvoidanceTarget).keyboardAvoidance === 'none') {
      this.restoreAvoidance(durationMs);
      return;
    }
    const bounds = input.getBoundsInApp?.();
    if (!bounds) {
      this.restoreAvoidance(durationMs);
      return;
    }
    const resolutionHeight = this.resolveResolutionHeight();
    if (resolutionHeight <= 0) {
      return;
    }
    // measure against the un-shifted position: bounds reflect any active avoidance translation
    const base = this.avoidanceBaseTranslation ?? [target.translation[0] ?? 0, target.translation[1] ?? 0];
    const currentShift = this.avoidanceTarget === target && this.avoidanceBaseTranslation
      ? (target.translation[1] ?? 0) - this.avoidanceBaseTranslation[1]
      : 0;
    const unshiftedBottom = bounds.y + bounds.height - currentShift;
    const visibleBottom = resolutionHeight - this.state.height;
    let needed = unshiftedBottom + KEYBOARD_AVOIDANCE_MARGIN - visibleBottom;
    if (needed <= 0) {
      this.restoreAvoidance(durationMs);
      return;
    }
    // never shift further than the keyboard is tall
    needed = Math.min(needed, this.state.height);
    this.avoidanceTarget = target;
    this.avoidanceBaseTranslation = base;
    this.animateTranslation(target, [base[0], base[1] - needed], durationMs);
  }

  private restoreAvoidance(durationMs: number): void {
    const target = this.avoidanceTarget;
    const base = this.avoidanceBaseTranslation;
    this.avoidanceTarget = undefined;
    this.avoidanceBaseTranslation = undefined;
    if (!target || !base) {
      return;
    }
    this.animateTranslation(target, [base[0], base[1]], durationMs);
  }

  private animateTranslation(target: IKeyboardAvoidanceTarget, translation: number[], durationMs: number): void {
    if (target.animateViews) {
      const anims: Record<string, Record<string, unknown>> = {};
      anims[target.id] = { translation };
      try {
        target.animateViews(anims, durationMs);
        return;
      } catch (error) {
        console.warn('[KeyboardInsetsService] avoidance animation failed, applying directly:', error);
      }
    }
    target.translation = translation;
  }

  private resolveRootView(): IKeyboardAvoidanceTarget | undefined {
    let app: IKeyboardInsetsAppHost | undefined;
    try {
      app = AppUtils.resolve<IKeyboardInsetsAppHost>('rootView');
    } catch {
      app = undefined;
    }
    return app?.rootView as IKeyboardAvoidanceTarget | undefined;
  }

  private resolveAvoidanceTarget(): IKeyboardAvoidanceTarget | undefined {
    const rootView = this.resolveRootView();
    if (!rootView) {
      return undefined;
    }
    const visibleRoot = rootView.getNavController?.()?.currentView as unknown as IKeyboardAvoidanceTarget | undefined;
    return visibleRoot ?? rootView;
  }

  private resolveAvoidanceInput(): IKeyboardAvoidanceView | undefined {
    if (this.activeTextInput) {
      return this.activeTextInput;
    }
    let focusManager: IKeyboardAvoidanceFocusManager | undefined;
    try {
      focusManager = AppUtils.resolve<IKeyboardAvoidanceFocusManager>('focusManager');
    } catch {
      focusManager = undefined;
    }
    return focusManager?.focusedView as IKeyboardAvoidanceView | undefined;
  }

  private resolveResolutionHeight(): number {
    let layout: IHosannaDeviceLayoutInfo | undefined;
    let device: IHosannaDevice | undefined;
    try {
      layout = AppUtils.resolve<IHosannaDeviceLayoutInfo>('deviceLayout', false);
    } catch {
      layout = undefined;
    }
    try {
      device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
    } catch {
      device = undefined;
    }
    const height = layout?.designHeight ?? device?.layoutInfo?.designHeight ?? device?.resolutionInfo?.height;
    return typeof height === 'number' ? height : 0;
  }

  /**
   * Mirrors BaseApp.handleOrientationDidChange invalidation: keyboard insets feed
   * `keyboard.*` computed layout values, so the visible tree must re-layout when they change.
   */
  private invalidateVisibleViews(): void {
    const rootView = this.resolveRootView() as unknown as BaseView<ViewState, ISGNGroup> | undefined;
    if (!rootView) {
      return;
    }
    let viewManager: IViewManager | undefined;
    try {
      viewManager = AppUtils.resolve<IViewManager>('viewManager');
    } catch {
      viewManager = undefined;
    }
    if (!viewManager) {
      return;
    }
    const visibleRoot = rootView.getNavController?.()?.currentView ?? rootView;
    viewManager.forceInvalidateViewState(rootView);
    viewManager.invalidateViewLayout(rootView as IHosannaView<ViewState>);
    if (visibleRoot && visibleRoot !== rootView) {
      viewManager.forceInvalidateViewState(visibleRoot as BaseView<ViewState, ISGNGroup>);
      viewManager.invalidateViewLayout(visibleRoot);
    }
  }
}

function resolveKeyboardInsetsPlatformAdapter(): IKeyboardInsetsPlatformAdapter {
  // required resolve: only the required path consults the lazy IoC registry
  try {
    return (
      AppUtils.resolve<IKeyboardInsetsPlatformAdapter>('keyboardInsetsPlatformAdapter') ??
      new UnsupportedKeyboardInsetsPlatformAdapter()
    );
  } catch {
    return new UnsupportedKeyboardInsetsPlatformAdapter();
  }
}
