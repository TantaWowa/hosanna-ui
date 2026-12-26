// hs:exclude-from-platform roku

import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IDebugErrorFieldMap } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import type { IOperationResult } from '@hs-src/hosanna-ui/hosanna-api';
import type { FocusChangeSource, FocusChildChangeEvent, IHosannaView, NextViewFocus, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { Direction } from '@hs-src/hosanna-bridge-core/api';

export { KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
export type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';

/**
 * Interface representing the focus manager, responsible for managing focus transitions,
 * handling key events, and providing debug utilities for focus management.
 */
export interface IFocusManager {
  /**
   * Indicates whether the focus is locked on the native renderer.
   */
  isLockedOnNativeRenderer: boolean;
  isAppLaunching: boolean;

  /**
   * Minimum interval between repeated directional focus moves during a long press.
   */
  navigationRepeatIntervalMs: number;

  /**
   * The currently focused view.
   */
  focusedView?: IFocusable;

  /**
   * The native SceneGraph node that currently has platform focus (e.g. Roku focusedChild).
   * Optional; not all implementations may expose this.
   */
  nativeFocusedRenderer?: ISGNNode;

  /**
   * Adds a debug view for visualizing focus transitions and states.
   */
  addDebugView(): void;

  /**
   * Internal method to handle periodic updates for focus management.
   */
  _tick(): void;

  /**
   * Sets focus to the specified focusable element.
   * @param newFocus - The element to focus on.
   * @param forced - Whether to force the focus change, even if focus is locked (default: false).
   * @returns An operation result indicating success or failure.
   */
  setFocus(newFocus: IFocusable, forced?: boolean, focusSource?: FocusChangeSource): IOperationResult;

  /**
   * Resets the focus state to its initial state.
   */
  resetFocus(): void;

  handleInputEvent(event: HsInputEvent): boolean;

  /**
   * Configures the minimum interval between repeated directional focus moves during a long press.
   * @param intervalMs - The interval in milliseconds. Values below 0 are treated as 0.
   */
  setNavigationRepeatInterval(intervalMs: number): void;

  /**
   * Locks focus on the specified focusable element (internal use only).
   * @param newFocus - The element to lock focus on.
   */
  _setFocusLocked(newFocus: IFocusable): void;

  /**
   * Unlocks focus, allowing focus transitions (internal use only).
   */
  _setFocusUnlocked(): void;

  /**
   * Toggles the visibility of the debug view (internal use only).
   */
  _toggleDebugView(): void;

  /**
   * Sets the native focus on the specified renderer.
   * @param renderer - The renderer to set focus on.
   */
  setNativeFocus(renderer?: ISGNNode): void;

}

/**
 * Interface representing an event for resolving the next focusable element.
 */
export interface INextFocusResolutionEvent {
  /**
   * The view to which the focus is moving.
   */
  view?: IHosannaView<ViewState>;

  /**
   * The direction in which the focus is moving.
   */
  direction: Direction;

  /**
   * The view from which the focus is moving.
   */
  originView: IFocusable;

  /**
   * The parent of the view from which the focus is moving.
   */
  previousView?: IFocusable | undefined;

  /**
   * The last input event that triggered the focus change.
   */
  sourceInputEvent?: HsInputEvent;
}

/**
 * Interface representing a focusable element.
 */
export interface IFocusable extends IIdentifiable {
  /**
   * Indicates whether the element can receive focus.
   */
  canReceiveFocus: boolean;

  /**
   * Indicates whether the element is currently focused.
   */
  isFocused: boolean;

  /**
   * The parent focusable element, if any.
   */
  parent?: IFocusable;
  viewOwner?: IFocusable;
  _isInFocusChain?: boolean;
  isDescendantOf?(view: IFocusable | undefined): boolean;
  registerControlWithKnownError?(message: string, errorField: IDebugErrorFieldMap): void;
  notifyOnFocusedChildChange?(event: FocusChildChangeEvent): void;

  /**
   * Called when a child element's focus state changes.
   * @param childId - The ID of the child element.
   */
  onFocusedChildChange?(childId: string): void;

  /**
   * Called when the element receives focus.
   * @param event - The event associated with the focus change.
   */
  onFocus(event?: INextFocusResolutionEvent): void;

  /**
   * Called when the element loses focus.
   */
  onBlur(): void;

  /**
   * Resolves the next focusable element in the given direction.
   * @param event - The event containing details about the focus transition.
   * @returns The next focusable element, or undefined if none exists.
   */
  findNextFocusable?(event: INextFocusResolutionEvent): IFocusable | undefined | NextViewFocus;

  /**
   * Handles an input event.
   */
  onInputEvent?(inputEvent: HsInputEvent): void;
}

/**
 * Interface representing a focus resolver, responsible for determining the next focusable element.
 */
export interface IFocusResolver {
  /**
   * Resolves the next focusable element in the specified direction.
   * @param direction - The direction in which to resolve the next focusable element.
   * @param fromView - The view from which the focus transition is initiated.
   * @returns The next focusable element, or undefined if none exists.
   */
  focusOnNextControlInDirection(direction: Direction, fromView?: IFocusable): IFocusable | undefined | NextViewFocus;
}
