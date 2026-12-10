import { JsonData } from '../async/AsyncApi';
import { HsAction } from './Action';

/**
 * Interface for managing actions of type `HsAction<T>`.
 *
 * @typeParam T - The type of the payload or data associated with the action.
 */
export interface IActionManager<T> {
  /**
   * Handles the provided action.
   *
   * @param action - The action to handle.
   * @returns `true` if the action was handled successfully, otherwise `false`.
   */
  handleAction(action: HsAction<T>): boolean;

  /**
   * Checks if the provided action is valid.
   *
   * @param action - The action to validate.
   * @returns `true` if the action is valid, otherwise `false`.
   */
  isActionValid(action: HsAction<T>): boolean;

  /**
   * Cancels a pending action if one exists.
   *
   * @param action - The action to cancel, or `null` if there is no action to cancel.
   */
  cancelPendingAction(action: HsAction<T> | null): void;

  /**
   * Manages the current action.
   *
   * @returns `true` if the action was managed successfully, otherwise `false`.
   */
  manageAction(): boolean;
}


export enum BaseActionType {
  None = 'none',
  Display = 'display',
  DisplayAndPlay = 'displayAndPlay',
  Play = 'play',
  PlayLive = 'playLive',
  ContentFocusIn = 'contentFocusIn',
  ContentBlur = 'contentBlur',
  ContentClick = 'contentClick',
}

export enum ActionState {
  Pending = 'pending',
  Completed = 'completed',
  Failed = 'failed',
  Error = 'error',
}

export interface IActionOptions<T = BaseActionType> {
  actionType: T;
  payload?: JsonData;
}

export interface IHsAction<T = BaseActionType> extends IActionOptions<T> {
  state: ActionState;
  setState(state: ActionState): void;
}
