import { IIdentifiable, JsonIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import { JsonData } from '../async/AsyncApi';
import { HsObservable } from '../hosanna-api';
import { IHosannaView, ViewState, ViewStruct } from '../views/lib/view-api';

/**
 * Enum representing possible actions for a selection.
 */
export enum SelectionAction {
  None = 'none',
  Display = 'display',
  Play = 'play',
  PlayLive = 'playLive',
  ContentFocusIn = 'contentFocusIn',
  ContentBlur = 'contentBlur',
  ContentClick = 'contentClick',
}

/**
 * Enum representing the state of a selection.
 */
export enum SelectionState {
  Pending = 'pending',
  Completed = 'completed',
  Failed = 'failed',
  Error = 'error',
}

/**
 * Options for initializing an HsSelection instance.
 */
export type ISelectionOptions = {
  /** The initial item to select. */
  initialItem?: JsonIdentifiable;
  /** The parent collection of selectable items. */
  parentCollection?: IIdentifiable[];
  /** The currently selected item. */
  currentItem?: IIdentifiable;
  /** The action to perform on selection. */
  action?: SelectionAction;
  /** Additional information about the action. */
  actionInfo?: JsonData;
  /** The originating view for the selection. */
  origin?: IHosannaView<ViewState>;
  /** Additional context for the selection. */
  context?: JsonData;
  /** The target screen or view for the selection. */
  targetScreen?: IHosannaView<ViewState> | ViewStruct<ViewState>;
}

/**
 * HsSelection manages the state and navigation of a selection within a collection.
 *
 * @remarks
 * - Supports navigation to next/previous items.
 * - Tracks selection state, action, and context.
 * - Notifies observers on changes.
 */
export class HsSelection extends HsObservable {
  /** The initial item to select. */
  initialItem?: IIdentifiable;
  /** The parent collection of selectable items. */
  parentCollection?: IIdentifiable[];
  /** The currently selected item. */
  currentItem?: IIdentifiable;
  /** The action to perform on selection. */
  action = SelectionAction.None;
  /** Additional information about the action. */
  actionInfo: JsonData = {};
  /** The originating view for the selection. */
  origin?: IHosannaView<ViewState>;
  /** Additional context for the selection. */
  context: JsonData = {};
  /** The current state of the selection. */
  state = SelectionState.Pending;
  /** The result of the selection operation. */
  result: unknown;
  /** The target screen or view for the selection. */
  targetScreen?: IHosannaView<ViewState> | ViewStruct<ViewState>;
  /** The completion state for the selected item. */
  itemCompletionState = SelectionState.Pending;

  /**
   * Constructs a new HsSelection instance.
   * @param options The selection options.
   */
  constructor(options: ISelectionOptions) {
    super();
    Object.assign(this, options);
    this.currentItem = this.initialItem;
  }

  /**
   * Gets the next item in the parent collection after the current item.
   * @returns The next item, or undefined if at the end or no collection.
   */
  getNextItem(): IIdentifiable | undefined {
    return this.parentCollection && this.currentItem ? this.parentCollection[this.parentCollection.indexOf(this.currentItem) + 1] : undefined;
  }

  /**
   * Gets the previous item in the parent collection before the current item.
   * @returns The previous item, or undefined if at the start or no collection.
   */
  getPreviousItem(): IIdentifiable | undefined {
    return this.parentCollection && this.currentItem ? this.parentCollection[this.parentCollection.indexOf(this.currentItem) - 1] : undefined;
  }

  /**
   * Moves the selection to the next item in the parent collection.
   */
  moveToNextItem() {
    const nextItem = this.getNextItem();
    if (nextItem) {
      this.currentItem = nextItem;
    }
  }

  /**
   * Moves the selection to the previous item in the parent collection.
   */
  moveToPreviousItem() {
    const prevItem = this.getPreviousItem();
    if (prevItem) {
      this.currentItem = prevItem;
    }
  }

  /**
   * Gets the index of the specified item in the parent collection.
   * @param item The item to find.
   * @returns The index of the item, or -1 if not found or no collection.
   */
  getItemIndex(item: IIdentifiable): number {
    return this.parentCollection ? this.parentCollection.indexOf(item) : -1;
  }

  /**
   * Sets the completion state for the selected item if it is still pending.
   * @param state The new completion state.
   */
  setCompletionState(state: SelectionState) {
    if (this.itemCompletionState === SelectionState.Pending) {
      this.itemCompletionState = state;
    }
  }
}
