import { HsAction } from './Action';
import { ActionState, IActionManager, BaseActionType } from './action-api';

/**
 * Manages the lifecycle and handling of actions of type `HsAction<T>`.
 *
 * This class provides methods to validate, handle, manage, and cancel actions.
 * It is designed to be extended, with specific action handling logic implemented
 * by overriding the provided handler methods.
 *
 * @typeParam T - The type of action, extending `BaseActionType`.
 */
export class ActionManager<T = BaseActionType> implements IActionManager<T> {
  /**
   * The currently managed action.
   */
  protected action?: HsAction<T>;

  /**
   * Handles an incoming action by validating, cancelling any pending action,
   * and managing the new action.
   *
   * @param action - The action to handle.
   * @returns `true` if the action was handled, otherwise `false`.
   */
  handleAction(action: HsAction<T>): boolean {
    console.info("Handling action", action);

    if (!this.isActionValid(action)) {
      console.error("Cannot process this action", action);
      action.state = ActionState.Error;
      return true;
    }

    if (this.action) {
      this.cancelPendingAction(this.action);
    }
    this.action = action;

    // Additional handling logic here
    return this.manageAction();
  }

  /**
   * Validates the given action.
   *
   * @param action - The action to validate.
   * @returns `true` if the action is valid, otherwise `false`.
   */
  isActionValid(action: HsAction<T>): boolean {
    console.info("Checking if action is valid", action);
    if (!action || (!action.actionType)) {
      console.error("Invalid action");
      return false;
    }
    return true;
  }

  /**
   * Cancels a pending action if it is in the `Pending` state.
   *
   * @param action - The action to cancel, or `null`.
   */
  cancelPendingAction(action: HsAction<T> | null): void {
    if (action && action.state === ActionState.Pending) {
      console.info("Cancelling pending action", action);
      // Cancel logic here
    }
  }

  /**
   * Manages the current action by dispatching to the appropriate handler
   * based on the action type.
   *
   * @returns `true` if the action was managed, otherwise `false`.
   */
  manageAction(): boolean {
    console.info("Managing action", this.action);
    if (!this.action) {
      console.error("No action to manage");
      return false;
    }

    switch (this.action.actionType) {
      case BaseActionType.DisplayAndPlay:
        this.handleDisplayAction();
        return true;
      case BaseActionType.Display:
        this.handleDisplayAction();
        return true;
      case BaseActionType.Play:
        this.handlePlayAction();
        return true;
      case BaseActionType.PlayLive:
        this.handlePlayLiveAction();
        return true;
      case BaseActionType.ContentFocusIn:
        this.handleContentFocusInAction();
        return true;
      case BaseActionType.ContentBlur:
        this.handleContentBlurAction();
        return true;
      case BaseActionType.ContentClick:
        this.handleContentClickAction();
        return true;
      default:
        console.error("Unknown action type", this.action.actionType);
        this.action.setState(ActionState.Error);
        this.action.setFinishState(ActionState.Error);

        return false;
    }
  }

  /**
   * Handles actions of type `Play`.
   * Override this method to implement custom play action logic.
   */
  handlePlayAction() {
    //override me
  }

  /**
   * Handles actions of type `Display`.
   * Override this method to implement custom display action logic.
   */
  handleDisplayAction() {
    //override me
  }

  /**
   * Handles actions of type `PlayLive`.
   * Override this method to implement custom play live action logic.
   */
  handlePlayLiveAction() {
    //override me
  }

  /**
   * Handles actions of type `ContentFocusIn`.
   * Override this method to implement custom content focus in logic.
   */
  handleContentFocusInAction() {
    //override me
  }

  /**
   * Handles actions of type `ContentBlur`.
   * Override this method to implement custom content blur logic.
   */
  handleContentBlurAction() {
    //override me
  }

  /**
   * Handles actions of type `ContentClick`.
   * Override this method to implement custom content click logic.
   */
  handleContentClickAction() {
    //override me
  }
}
