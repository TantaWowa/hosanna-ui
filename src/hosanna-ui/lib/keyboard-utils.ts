// import { inject } from '../../hosanna-bridge-core/decorators';
import { IROSGNodeEvent, ISGNScene, ISGNStandardKeyboardDialog } from '@hs-src/hosanna-bridge-targets/common/sg-api';

/**
 * Callback type for keyboard dialog events.
 */
export type KeyboardDialogCallback = (event: KeyboardDialogEvent) => void;

/**
 * Enum representing the roles of buttons in the keyboard dialog.
 */
export enum KeyboardDialogButtonRole {
  Continue = 'continue',
  Cancel = 'cancel',
  Clear = 'clear',
  Reset = 'reset',
  ShowHidePassword = 'showHidePassword',
};

/**
 * Mapping of button text to their roles.
 */
export type ButtonRoleMap = {
  [key: string]: KeyboardDialogButtonRole;
}

/**
 * Enum representing the result of a keyboard dialog.
 */
export enum KeyboardDialogResult {
  Continue = 'continue',
  Cancel = 'cancel',
}

/**
 * Interface representing a keyboard dialog event.
 */
export interface KeyboardDialogEvent {
  /** The dialog instance. */
  dialog: ISGNStandardKeyboardDialog;
  /** The text entered in the dialog. */
  text: string;
  /** The result of the dialog (Continue or Cancel). */
  result: KeyboardDialogResult;
}

/**
 * Utility class for managing standard keyboard dialogs.
 */
export class KeyboardDialogUtil {
  /** The current keyboard dialog instance, or null if none is open. */
  public dialog: ISGNStandardKeyboardDialog | null = null;

  /** The callback to invoke when the dialog is closed or a button is selected. */
  private callback?: KeyboardDialogCallback;
  /** Reference to the global scene object. */
  private scene: { dialog?: ISGNScene['dialog'] | null } = GetGlobalAA().scene;

  //+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
  /**
   * Shows a standard keyboard dialog with the specified options.
   * @param title - The title of the dialog.
   * @param message - The message or instructions to display.
   * @param text - The initial text in the input box.
   * @param callback - Callback to invoke when the dialog is closed or a button is selected.
   * @param isSecure - If true, enables secure (password) input mode.
   * @param buttons - Optional array of button labels.
   * @param buttonRoles - Optional mapping of button labels to their roles.
   * @returns The created keyboard dialog instance.
   */
  showKeyboardDialog(
    title: string,
    message: string[], // this field was absent in the original snippet
    text: string,
    callback?: KeyboardDialogCallback,
    isSecure = false,
    buttons: string[] | undefined = undefined,
    buttonRoles?: ButtonRoleMap,
  ) {
    const currentsSceneDialog = this.scene.dialog;
    if (currentsSceneDialog) {
      currentsSceneDialog.close = true;
      currentsSceneDialog.wasClosed = {};
      this.scene.dialog = null;
    }
    if (!buttons) {
      buttons = ['Continue', 'Clear', 'Back'];
      if (isSecure) {
        buttons.push('Show/Hide password');
      }
    }

    if (!buttonRoles) {
      buttonRoles = {
        'Continue': KeyboardDialogButtonRole.Continue,
        'Clear': KeyboardDialogButtonRole.Clear,
        'Back': KeyboardDialogButtonRole.Cancel,
        'Show/Hide password': KeyboardDialogButtonRole.ShowHidePassword
      };
    }

    this.dialog = CreateObject('roSGNode', 'StandardKeyboardDialog');
    if (this.dialog) {
      const textEditBox = this.dialog.textEditBox;
      if (textEditBox) {
        if (isSecure) {
          textEditBox.secureMode = true;
        }
      }
      this.dialog.buttons = buttons;

      this.dialog.addFields({
        isSecure: isSecure,
        buttonRoles: buttonRoles,
      });

      this.callback = callback;

      this.dialog.title = title;
      this.dialog.message = message;

      this.dialog.observeFieldScoped('buttonSelected', this.onKeyboardDialogButtonSelected.bind(this));
      this.dialog.observeFieldScoped('wasClosed', this.onDialogClose.bind(this));

      this.dialog.text = text;
      if (textEditBox) {
        textEditBox.cursorPosition = text.length;
      }

      this.scene.dialog = this.dialog;
      if ((this.dialog as unknown as { _inputElement: HTMLInputElement })._inputElement) {
        (this.dialog as unknown as { _inputElement: HTMLInputElement })._inputElement.focus();
      }
    }
    return this.dialog;
  }

  //+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++
  //++ Keyboard Dialog Callbacks
  //+++++++++++++++++++++++++++++++++++++++++++++++++++++++++++++

  /**
   * Handles the dialog close event.
   * @param event - The event object.
   */
  private onDialogClose(event: IROSGNodeEvent<number>) {
    this.closeDialog(KeyboardDialogButtonRole.Cancel);
  }

  /**
   * Handles the button selected event in the keyboard dialog.
   * @param event - The event object containing the selected button index.
   */
  private onKeyboardDialogButtonSelected(event: IROSGNodeEvent<number>) {
    const selectedButton = event.getData();
    const dialog = event.getRoSGNode() as ISGNStandardKeyboardDialog & { buttonRoles: ButtonRoleMap };
    const selectedButtonText = dialog.buttons?.[selectedButton] ?? 'back';
    console.info('keyboard button selected: ', selectedButtonText, ', text ', dialog.text);

    const buttonRoles = dialog.buttonRoles;
    const role = buttonRoles[selectedButtonText];
    if (role === KeyboardDialogButtonRole.ShowHidePassword && dialog.textEditBox) {
      dialog.textEditBox.secureMode = !dialog.textEditBox.secureMode;
      dialog.text = `${dialog.text}`;
    } else if (role === KeyboardDialogButtonRole.Continue || role === KeyboardDialogButtonRole.Cancel) {
      this.closeDialog(role)
    } else if (role === KeyboardDialogButtonRole.Clear) {
      dialog.text = '';
    }
  }

  /**
   * Retires this utility's keyboard dialog without notifying its owner.
   * Lifecycle owners use this when the associated input is unmounted, since
   * invoking its result callback after disposal can mutate a retired screen.
   */
  dismissKeyboardDialog(): void {
    this.closeDialog(KeyboardDialogButtonRole.Cancel, false);
  }

  /**
   * Closes the dialog and invokes the callback with the result.
   * @param role - The role of the button that triggered the close.
   * @param notifyCallback - Whether the owning input should receive a result.
   */
  protected closeDialog(role: KeyboardDialogButtonRole, notifyCallback = true) {

    if (this.dialog) {
      const dialog = this.dialog;
      dialog.unobserveFieldScoped('wasClosed');
      dialog.unobserveFieldScoped('buttonSelected');
      if (notifyCallback && this.callback) {
        this.callback({
          dialog,
          text: dialog.text ?? '',
          result: role === KeyboardDialogButtonRole.Continue ? KeyboardDialogResult.Continue : KeyboardDialogResult.Cancel,
        });
      }
      this.callback = undefined;
      this.dialog = null;

      if (dialog.close === false) {
        dialog.close = true;
      }
      if (this.scene.dialog?.id === dialog.id) {
        this.scene.dialog = null;
      }
      dialog.wasClosed = {};
      return;
    }
    this.callback = undefined;
    this.dialog = null;
  }
}
