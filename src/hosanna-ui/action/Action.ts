import { JsonData } from '../async/AsyncApi';
import { HsObservable } from '../hosanna-api';
import { observableField } from '../lib/decorators';
import { ActionState, IActionOptions, BaseActionType, IHsAction } from './action-api';


/**
 *
 * @template T - The type of the action, defaults to `BaseActionType`.
 * @extends HsObservable
 * @implements IHsAction<T>
 *
 * @property {T} actionType - The type of the action. Defaults to `BaseActionType.None`.
 * @property {JsonData} [payload] - Optional payload data associated with the action.
 * @property {ActionState} state - The current state of the action. Defaults to `ActionState.Pending`.
 *
 * @constructor
 * @param {IActionOptions<T>} options - Options to initialize the action instance.
 *
 * @method setState
 * Sets the state of the action if it is currently pending.
 * @param {ActionState} state - The new state to set.
 */

/**
 * The `HsAction` class represents an action in the system.
 * It extends the `HsObservable` class and implements the `IHsAction` interface.
 * The class provides a way to manage the state and type of actions within the application.
 * It includes properties for the action type, payload, and current state.
 */
export class HsAction<T = BaseActionType> extends HsObservable implements IHsAction<T> {
  actionType: T = BaseActionType.None as T;
  payload?: JsonData;

  @observableField
  state = ActionState.Pending;

  @observableField
  finishState = ActionState.Pending;

  constructor(options: IActionOptions<T>) {
    super();
    Object.assign(this, options);
  }

  setState(state: ActionState) {
    if (this.state === ActionState.Pending) {
      this.state = state;
    }
  }

  setFinishState(state: ActionState) {
    if (this.finishState === ActionState.Pending) {
      this.finishState = state;
    }
  }
}
