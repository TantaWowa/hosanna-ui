// eslint-disable-next-line @hosanna-eslint/no-hosanna-generated-imports
import { BaseExampleScreenViewStruct, BaseExampleScreen } from '@hs-generated/hosanna-ui-examples/rigs/BaseExampleScreen-generated-struct';

export { BaseExampleScreenViewStruct, BaseExampleScreen };

import { state, view } from '@hs-src/hosanna-ui/lib/decorators';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { IHosannaView, ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import { Button } from '@hs-src/hosanna-ui/views/controls/Button';
import {
  IHosannaDevice,
  IHosannaInsets,
  Key,
} from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import type { IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import { inject } from '@hs-src/hosanna-bridge-lib/decorators';
import {
  HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
  HosannaDeviceMetricsChangeEvent,
} from '@hs-src/hosanna-ui/lib/device-metrics-api';
import { INotification, onNotification } from '@hs-src/hosanna-ui/lib/notification-api';
import {
  decorateSafeAreaScreenViews,
  SafeAreaPresentation,
} from '@hs-src/hosanna-ui/views/screens/SafeAreaScreen';

@view('BaseExampleScreen')
export class BaseExampleScreenView<T extends ViewState> extends BaseView<T> {
  @inject('hosannaDevice') private rigHosannaDevice!: IHosannaDevice;

  @state handleBackButton: boolean = true;

  /** Developer-only labels can opt into this shared presentation switch. */
  @state showDeveloperBadge: boolean = true;

  /** Set false on a rig that draws its own back affordance to suppress the
   *  universal one (avoids a duplicate). */
  protected showUniversalBackButton: boolean = true;

  protected safeAreaPresentation?: SafeAreaPresentation;
  protected safeAreaUnsafeRegionColor = '#000000';

  protected override getViews(): ViewStruct<ViewState>[] {
    return [];
  }

  /**
   * Append a universal "← Back" button (top-left) to example rigs when a touch
   * input adapter is active, so they can always be escaped by tap — no more getting
   * stuck (a focused CollectionView can swallow the hardware back key on touch).
   * Rendered last so it sits on top and is tappable. Skipped when input is remote-
   * driven (Roku, web Roku-emulation), in skeleton mode, when a rig opts out via
   * showUniversalBackButton, or when this screen is nested inside another example
   * screen (e.g. an embedded SmallKeyboard) — only the outermost one renders it, so
   * there is never a duplicate.
   */
  protected override decorateViews(
    views: ViewStruct<ViewState>[] | undefined,
    isSkeletonMode: boolean
  ): ViewStruct<ViewState>[] | undefined {
    if (!views) {
      return undefined;
    }

    let decoratedViews = views;
    const isNested = this.isNestedInExampleScreen();
    if (
      this.showUniversalBackButton &&
      !isSkeletonMode &&
      this.isTouchInputActive() &&
      !isNested
    ) {
      decoratedViews = [
        ...decoratedViews,
        Button({ id: 'exampleRigUniversalBackButton', text: '← Back' })
          .styleKey('controls.Button.primary')
          .width(176)
          .height(52)
          .translation([20, 16])
          .onClick(() => this.handleBackAction()),
      ];
    }

    // Embedded example screens must preserve their intrinsic host layout.
    // The outermost screen owns both the universal Back control and the
    // physical-device safe-area presentation.
    if (isNested) {
      return decoratedViews;
    }

    return decorateSafeAreaScreenViews(decoratedViews, {
      presentation: this.getSafeAreaPresentation(),
      unsafeAreaColor: this.safeAreaUnsafeRegionColor,
    });
  }

  @onNotification(HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION)
  protected onDeviceMetricsDidChange(notification: INotification<HosannaDeviceMetricsChangeEvent>): void {
    this.handleDeviceMetricsDidChange(notification.data);
  }

  protected handleDeviceMetricsDidChange(_event: HosannaDeviceMetricsChangeEvent): void {
    if (!this.isPresented) {
      return;
    }
    this.viewManager.forceInvalidateViewState(this);
    this.viewManager.invalidateViewLayout(this);
  }

  /**
   * True when a touch input adapter is registered and enabled. Independent of screen
   * form factor so `?adapters=touch` (touch input on a web TV layout) is honored,
   * while remote-driven sessions (Roku, web Roku-emulation) report false. The touch
   * adapter registers as 'touch'; 'webMouseTouch' is the browser
   * mouse-as-touch emulation adapter.
   */
  protected isTouchInputActive(): boolean {
    const manager = AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false);
    if (!manager) {
      return false;
    }
    const touch = manager.getAdapter('touch');
    const mouseTouch = manager.getAdapter('webMouseTouch');
    return touch?.enabled === true || mouseTouch?.enabled === true;
  }

  /**
   * True when an ancestor in the parent chain is itself a BaseExampleScreenView.
   * Embedded example screens (e.g. a SmallKeyboard hosted inside a search screen)
   * must not append their own universal back button — the outermost screen already
   * renders one, and two would overlap/duplicate.
   */
  protected isNestedInExampleScreen(): boolean {
    let ancestor: IHosannaView<ViewState> | undefined = this.parent;
    while (ancestor !== undefined) {
      if (ancestor instanceof BaseExampleScreenView) {
        return true;
      }
      ancestor = ancestor.parent;
    }
    return false;
  }

  protected getSafeAreaPresentation(): SafeAreaPresentation {
    return this.safeAreaPresentation ?? SafeAreaPresentation.FullBleed;
  }

  protected getRigDesignWidth(): number {
    const width = this.getRigHosannaDevice()?.resolutionInfo?.width || 1920;
    if (this.getSafeAreaPresentation() === SafeAreaPresentation.FullBleed) {
      return width;
    }
    const insets = this.getRigInteractionInsets();
    return Math.max(0, width - insets.left - insets.right);
  }

  protected getRigDesignHeight(): number {
    const height = this.getRigHosannaDevice()?.resolutionInfo?.height || 1080;
    if (this.getSafeAreaPresentation() === SafeAreaPresentation.FullBleed) {
      return height;
    }
    const insets = this.getRigInteractionInsets();
    return Math.max(0, height - insets.top - insets.bottom);
  }

  protected getRigInteractionInsets(): IHosannaInsets {
    const screenInfo = this.getRigHosannaDevice()?.screenInfo;
    return screenInfo?.interactionInsets ?? screenInfo?.safeAreaInsets ?? {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    };
  }

  /**
   * View construction can run before decorator-backed field injection has
   * populated this instance. Resolve the already-configured device directly in
   * that narrow window so the first frame uses the configured Roku layout.
   */
  private getRigHosannaDevice(): IHosannaDevice | undefined {
    return AppUtils.resolve<IHosannaDevice>('hosannaDevice', false) ??
      this.rigHosannaDevice;
  }

  override onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Back && this.handleBackButton && keyEvent.isKeyPress) {
      keyEvent.preventDefault = true;
      this.handleBackAction();
    }
    super.onInputEvent(keyEvent);
  }

  /**
   * Shared Back action for remote, keyboard and the universal touch control.
   * Stateful rigs can override this to unwind an in-screen mode before the
   * default screen dismissal without duplicating input-adapter logic.
   */
  protected handleBackAction(): void {
    this.dismiss();
  }
}
