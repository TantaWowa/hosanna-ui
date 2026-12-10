// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import { DialogManagerViewStruct, DialogManager } from '@hs-generated/hosanna-ui/views/dialogs/DialogManager-generated-struct';
// eslint-disable-next-line @hosanna-eslint/hosanna-import-prefix,@hosanna-eslint/no-hosanna-generated-imports
import type { DialogManagerState } from '@hs-generated/hosanna-ui/views/dialogs/DialogManager-generated-struct';
export { DialogManagerViewStruct, DialogManager };

import { BaseApp } from '../../lib/BaseApp';
import { NavController, NavControllerView } from '../aggregate-views/NavController';
import { view, state } from '../../lib/decorators';
import { BaseView } from '../lib/BaseView';
import { IHosannaView, INavigationPresentationOptions, ViewState, ViewStruct } from '../lib/view-api';
import { Group } from '../groups/Group';
import { Rectangle } from '../primitives/Rectangle';
import type { HsInputEvent } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { IHosannaDeviceLayoutInfo, Key } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * Interface for dialog views managed by {@link DialogManagerView}.
 */
export interface IDialogView<T> extends IHosannaView<ViewState> {
  /** The selected value from the dialog. */
  selectedValue: T;
  /** Callback invoked when the dialog is dismissed with a value. */
  onDismissed: DialogDismissedWithValueCallback<T>;
}

/** Callback type for dialog dismissed with a value. */
export type DialogDismissedWithValueCallback<T> = (value: T) => void;
/** Callback type for dialog dismissed. */
export type DialogDismissedCallback = (value: IDialogView<ViewState>) => void;
/** Callback type for dialog presented. */
export type DialogPresentedCallback = (value: IDialogView<ViewState>) => void;

interface PendingDialog {
  dialog: ViewStruct<ViewState>;
  options: INavigationPresentationOptions;
}

/**
 * DialogManagerView is a composite view for managing dialogs in an overlay stack.
 *
 * @remarks
 * - Handles dialog presentation, dismissal, and focus management.
 * - Uses a NavController for dialog navigation.
 */
@view('DialogManager')
export class DialogManagerView<T extends DialogManagerState = DialogManagerState, R extends ISGNGroup = ISGNGroup> extends BaseView<T, R> {
  @inject({ eager: true }) private deviceLayout!: IHosannaDeviceLayoutInfo;

  private pendingDialogs: PendingDialog[] = [];
  private pendingDialogFlushScheduled = false;
  private pendingDialogFlushAttempts = 0;

  /** Fullscreen dimmer color behind the dialog stack. */
  @state backgroundColor = '#00ff00ff';

  //Note - that the style for a dialog manager is a bit different from other controls because it is created so early on in the lifecycle
  protected override defaultStyleKey = 'controls.DialogManager.default';

  /** Callback invoked when a dialog is dismissed. */
  @state onDialogDismissed?: DialogDismissedCallback;
  /** Callback invoked when a dialog is presented. */
  @state onDialogPresented?: DialogPresentedCallback;
  /** Callback invoked when the last dialog is dismissed. */
  @state onLastDialogDismissed?: () => void;

  /**
   * Returns the view structure for rendering the dialog manager.
   * @returns An array containing the background and NavController.
   */
  protected override getViews(): ViewStruct<ViewState>[] {
    const backgroundColor = this.getStyle('controls.DialogManager.default.normal.backgroundColor') as string ?? `#000000cc`;
    return [
      Group([
        Rectangle({ id: 'background' })
          .color(backgroundColor)
          .height(1080)
          .width(1920)
          .opacity(1),
        NavController({ id: 'dialogNavController' })
          .width(this.width || this.deviceLayout?.designWidth || 1920)
          .height(this.height || this.deviceLayout?.designHeight || 1080)
          .isInitialFocus()
          .onViewRemoved((view: IHosannaView<ViewState>) => {
            console.info('[DialogManager] Dialog removed', view);
            // A private navigation page was removed, but the dialog remains
            // modal while another page is still on its stack. Reasserting the
            // lock also repairs focus managers that cleared it during the pop.
            if ((this.getDialogNavController()?.numberOfViews ?? 0) > 0) {
              this.focusManager._setFocusLocked(this);
            }
            this?.state?.onDialogDismissed?.(view as IDialogView<ViewState>);
          })
          .onLastViewRemoved(() => {
            console.info('[DialogManager] Last dialog removed');
            this.focusManager._setFocusUnlocked();
            this?.state?.onLastDialogDismissed?.();
          })
          .onViewAdded((view: IHosannaView<ViewState>) => {
            console.info('[DialogManager] Dialog added', view);
            this.focusManager._setFocusLocked(this);
            this.onDialogPresented?.(view as IDialogView<ViewState>);
            this.schedulePendingDialogFlush();
          })
      ])
    ];
  }

  /**
   * Adds a dialog to the dialog stack.
   * @param dialog The dialog view structure to add.
   * @param options Transition options for the dialog presentation.
   */
  addDialog(dialog: ViewStruct<ViewState>, options: INavigationPresentationOptions = {}): void {
    console.info('[DialogManager] pushing to my nav controller', dialog);
    // The nav controller is nested inside the dialog manager's root Group, so
    // a shallow subview lookup cannot find it on native targets.
    const navController = this.getDialogNavController();
    if (!navController) {
      this.pendingDialogs.push({ dialog, options });
      this.schedulePendingDialogFlush();
      return;
    }
    this.pushDialog(navController, dialog, options);
  }

  private pushDialog(navController: NavControllerView, dialog: ViewStruct<ViewState>, options: INavigationPresentationOptions): void {
    this.setShowOnScreen(true);
    this.focusManager.setFocus(navController);
    this.focusManager._setFocusLocked(this);
    navController.push(dialog, options.animated ?? true, options.transitionStyleKey);
    this.focusManager.setFocus(navController, true);
  }

  private schedulePendingDialogFlush(): void {
    if (this.pendingDialogs.length === 0 || this.pendingDialogFlushScheduled) {
      return;
    }
    this.pendingDialogFlushScheduled = true;
    setTimeout(() => {
      this.pendingDialogFlushScheduled = false;
      if (this.pendingDialogs.length === 0) {
        this.pendingDialogFlushAttempts = 0;
        return;
      }
      const navController = this.getDialogNavController();
      if (!navController) {
        this.pendingDialogFlushAttempts++;
        if (this.pendingDialogFlushAttempts < 5) {
          this.schedulePendingDialogFlush();
        } else {
          console.error('[DialogManager] Cannot present queued dialogs because the nav controller is unavailable');
          this.pendingDialogs = [];
          this.pendingDialogFlushAttempts = 0;
        }
        return;
      }

      this.pendingDialogFlushAttempts = 0;
      const presentation = this.pendingDialogs.shift();
      if (presentation) {
        this.pushDialog(navController, presentation.dialog, presentation.options);
      }
    }, 0);
  }

  /**
   * Clears the dialog stack by resetting the internal {@link NavController}.
   *
   * @remarks
   * Uses {@link NavController.reset}, which may not mirror every callback fired by sequential `pop`
   * (for example the nav `onLastViewRemoved` path). This method does not invoke {@link onLastDialogDismissed};
   * use {@link removeAllDialogsAndHide} when the app must hide the overlay and restore focus like a normal last dismiss.
   *
   * @returns `true` if the reset ran; `false` if it was skipped (e.g. a transition is already in progress).
   */
  removeAllDialogs(): boolean {
    console.info('[DialogManager] removing all dialogs');
    const navController = this.getSubView<NavControllerView>('dialogNavController')!;
    return navController.reset();
  }

  /**
   * Clears all dialogs, then—only when the reset succeeds—unlocks focus and calls {@link onLastDialogDismissed}.
   * Typical apps set that callback in {@link BaseApp.addDialogManager} to hide the dialog overlay and refocus the root.
   *
   * @remarks
   * {@link removeAllDialogs} relies on {@link NavController.reset}, which does not go through the same hooks as
   * popping the last view; invoking {@link onLastDialogDismissed} here aligns programmatic clears with interactive teardown.
   *
   * @returns `true` if {@link removeAllDialogs} succeeded and follow-up ran; `false` if reset was skipped (no callback, no extra focus work).
   */
  removeAllDialogsAndHide(): boolean {
    console.info('[DialogManager] removing all dialogs and hiding dialog manager');
    const result = this.removeAllDialogs();
    if (result) {
      this.focusManager._setFocusUnlocked();
      this.onLastDialogDismissed?.();
    }
    return result;
  }

  /**
   * Returns the dialog nav controller.
   * @returns The dialog nav controller, or undefined if not found.
   */
  getDialogNavController(): NavControllerView | undefined {
    return this.getSubView<NavControllerView>('dialogNavController', true);
  }

  getIsShowingDialog() {
    const navController = this.getDialogNavController();
    if (!navController) {
      return false;
    }
    return navController.numberOfViews > 0;
  }

  /**
   * Handles key events for the dialog manager (e.g., Back key to dismiss dialogs).
   * @param keyEvent The key event.
   */
  onInputEvent(keyEvent: HsInputEvent): void {
    if (keyEvent.key === Key.Back && keyEvent.isKeyPress) {
      console.info('[DialogManager] Back key pressed');
      const navController = this.getDialogNavController();
      if (navController && navController.numberOfViews > 0) {
        console.info('[DialogManager] popping dialog');
        navController.pop();
      }
    }
  }

  /**
   * Ensures style from `defaultStyleKey` is merged when this view is created with `new DialogManagerView()`
   * (not via {@link DialogManager} struct), matching {@link BaseView.buildView}'s `applyInitialState` path.
   */
  override onMount(parent: IHosannaView<ViewState> | BaseApp, childIndex = -1): void {
    super.onMount(parent, childIndex);
    if (!this.activeStyleKey && this.defaultStyleKey) {
      this.applyInitialState({ styleKey: this.defaultStyleKey } as Partial<T>);
    }
  }
}
