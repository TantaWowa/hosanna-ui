import { HsSelection, SelectionAction } from './Selection';
import { SelectionState } from './Selection';
import { ISelectionManager } from './ISelectionManager';

/**
 * SelectionManager manages the lifecycle and handling of selection actions.
 *
 * @remarks
 * - Validates, handles, manages, and cancels selections.
 * - Designed to be extended for custom selection handling logic.
 * - Supports actions such as display, play, play live, focus, blur, and click.
 */
export class SelectionManager implements ISelectionManager {
  //This might end up being a multi selection object..
  protected selection?: HsSelection;

  /**
   * Handles an incoming selection by validating, cancelling any pending selection,
   * and managing the new selection.
   *
   * @param selection The selection to handle.
   * @returns `true` if the selection was handled, otherwise `false`.
   */
  handleSelection(selection: HsSelection): boolean {
    console.info("Handling selection", selection);

    if (!this.isSelectionValid(selection)) {
      console.error("Cannot process this selection", selection);
      selection.state = SelectionState.Error;
      return true;
    }

    if (this.selection) {
      this.cancelPendingSelection(this.selection);
    }
    this.selection = selection;

    // Additional handling logic here
    return this.manageSelection();
  }

  /**
   * Checks if the provided selection is valid.
   * @param selection The selection to validate.
   * @returns `true` if the selection is valid, otherwise `false`.
   */
  isSelectionValid(selection: HsSelection): boolean {
    console.info("Checking if selection is valid", selection);
    if (!selection || (!selection.currentItem && !selection.targetScreen)) {
      console.error("Invalid selection or current item");
      return false;
    }
    return true;
  }

  /**
   * Cancels a pending selection if it is in the pending state.
   * @param selection The selection to cancel.
   */
  cancelPendingSelection(selection: HsSelection | null): void {
    if (selection && selection.state === "pending") {
      console.info("Cancelling pending selection", selection);
      // Cancel logic here
    }
  }

  /**
   * Manages the current selection by dispatching to the appropriate handler.
   * @returns `true` if the selection was handled, otherwise `false`.
   */
  manageSelection(): boolean {
    console.info("Managing selection", this.selection);
    if (!this.selection) {
      console.error("No selection to manage");
      return false;
    }

    switch (this.selection.action) {
      case SelectionAction.Display:
        this.displaySelection();
        break;
      case SelectionAction.Play:
        this.playSelection();
        break;
      case SelectionAction.PlayLive:
        this.playLiveSelection();
        break;
      case SelectionAction.ContentFocusIn:
        this.contentFocusInSelection();
        break;
      case SelectionAction.ContentBlur:
        this.contentBlurSelection();
        break;
      case SelectionAction.ContentClick:
        this.contentClickSelection();
        break;
      default:
        console.error("Unknown selection action", this.selection.action);
    }

    return true;
  }

  /**
   * Handles the Play selection action.
   * Override this method to provide custom logic.
   */
  playSelection() {
    // override me
  }

  /**
   * Handles the Display selection action.
   * Override this method to provide custom logic.
   */
  displaySelection() {
    // override me
  }

  /**
   * Handles the PlayLive selection action.
   * Override this method to provide custom logic.
   */
  playLiveSelection() {
    // override me
  }

  /**
   * Handles the ContentFocusIn selection action.
   * Override this method to provide custom logic.
   */
  contentFocusInSelection() {
    // override me
  }

  /**
   * Handles the ContentBlur selection action.
   * Override this method to provide custom logic.
   */
  contentBlurSelection() {
    // override me
  }

  /**
   * Handles the ContentClick selection action.
   * Override this method to provide custom logic.
   */
  contentClickSelection() {
    // override me
  }
}
