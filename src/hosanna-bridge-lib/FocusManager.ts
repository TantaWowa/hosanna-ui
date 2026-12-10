import { ISGNRectangle, SGHorizontalAlignment, SGVerticalAlignment } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { IIdentifiable } from '@hs-src/hosanna-bridge-core/brs-api';
import type { ISGNGroup, ISGNLabel, ISGNNode } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { INotification, INotificationCenter } from '@hs-src/hosanna-ui/lib/notification-api';
import { DebugErrorFieldOwner } from '@hs-src/hosanna-bridge-targets/common/debug/debug-utils-api';
import { createOperationResult, OperationReason, SystemNotificationType } from '@hs-src/hosanna-ui/hosanna-api';
import type { IOperationResult, ITextToSpeechManager } from '@hs-src/hosanna-ui/hosanna-api';
import { NextViewFocus } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { FocusChangeSource, IHosannaView, ViewState, FocusChildChangeEvent } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { IFocusManager, IFocusable, INextFocusResolutionEvent as INextFocusResolutionEvent } from './IFocusManager';
import { Direction, Key } from '@hs-src/hosanna-bridge-core/api';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { isRemoteDebugRecordingRelayEnabled, relayFocusedViewSnapshot as emitFocusSnapshotRelay } from '@hs-src/hosanna-bridge-core/focus-dev-relay';
import { HsInputEventType, KeyState } from '@hs-src/hosanna-ui/lib/input/input-api';
import type { HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import type { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';

/**
 * `FocusManager` is responsible for managing focus within the application.
 * It handles input events, focus transitions, and focus locking mechanisms.
 */
export class FocusManager implements IFocusManager {
  navigationRepeatIntervalMs = 180;

  private lastNavigationRepeatAt = 0;
  private lastNavigationRepeatKey = Key.None;

  /**
   * The current normalized input event being dispatched.
   */
  inputEvent: HsInputEvent = {
    type: HsInputEventType.Key,
    key: Key.None,
    keyState: KeyState.None,
    direction: Direction.None,
    isKeyPress: false,
    isKeyRelease: false,
    timestamp: 0,
    preventDefault: false,
    sourceAdapter: 'focusManager',
    sceneX: 0,
    sceneY: 0,
    consumed: false,
    isInputCancelled: false,
    view: undefined as unknown as IHosannaView<ViewState>,
  };
  private inputEventNotification: INotification<HsInputEvent> = {
    name: SystemNotificationType.KeyEvent,
    data: this.inputEvent,
  };

  @inject({ eager: true }) textToSpeechManager!: ITextToSpeechManager;

  /**
   * The currently focused view.
   */
  focusedView?: IFocusable;

  /**
   * The last view that was focused.
   */
  lastFocusedView: IFocusable | undefined;

  /**
   * Indicates whether focus is currently locked.
   */
  isFocusLocked = false;

  /**
   * A mapping of keys to navigation directions.
   */
  private keyToDirectionMap: Record<string, Direction> = {
    'Up': Direction.Up,
    'up': Direction.Up,
    'Down': Direction.Down,
    'down': Direction.Down,
    'Left': Direction.Left,
    'left': Direction.Left,
    'Right': Direction.Right,
    'right': Direction.Right,
    'Ok': Direction.None,
    'ok': Direction.None,
    'Back': Direction.None,
    'back': Direction.None,
    'Rewind': Direction.None,
    'rewind': Direction.None,
    'FastForward': Direction.None,
    'fastForward': Direction.None,
    'Play': Direction.None,
    'play': Direction.None,
  };

  /**
   * Debug rectangle for visualizing focus.
   */
  focusDebugRect?: ISGNRectangle;

  /**
   * Debug group for visualizing focus.
   */
  focusDebugGroup?: ISGNGroup;

  /**
   * Debug label for visualizing focus.
   */
  focusDebugLabel?: ISGNLabel;

  /**
   * The view on which focus is locked.
   */
  focusLockedView?: IFocusable;

  isAppLaunching = false;

  /**
   * The native SceneGraph node that currently has platform focus (e.g. Roku focusedChild).
   * May differ from focusedView.renderer when focus is locked on a native renderer.
   */
  nativeFocusedRenderer?: ISGNNode;
  private focusSource: FocusChangeSource = 'programmatic';

  /**
   * Constructs a new `FocusManager` instance.
   */
  constructor() {
    console.info('Created FocusManager');
  }

  /**
   * Indicates whether the focus is locked on the native renderer.
   */
  isLockedOnNativeRenderer: boolean = false;

  /**
   * Focuses on the next control in the specified direction.
   * @param direction - The direction to navigate.
   * @returns True if focus was successfully moved, false otherwise.
   */
  focusOnNextControlInDirection(direction: Direction) {
    if (this.inputEvent.keyState !== KeyState.Press &&
      this.inputEvent.keyState !== KeyState.LongPress &&
      this.inputEvent.keyState !== KeyState.LongPressUpdate) {
      return false;
    }
    //FIXME - we should not elect a view that is not visible!!
    this.inputEvent.direction = direction;
    this.inputEvent.key = direction as unknown as Key;
    // this.inputEvent.isFocusHandledByView = false;

    const event: INextFocusResolutionEvent = {
      direction: direction,
      originView: this.focusedView!,
      previousView: this.focusedView,
      sourceInputEvent: this.inputEvent,
    };

    let nextView = this.focusedView;
    while (nextView) {
      if (nextView) {
        nextView.onInputEvent?.(this.inputEvent);
        if (this.inputEvent.preventDefault) {
          return;
        }
      }
      let nextFocusable: IFocusable | NextViewFocus | undefined = undefined;
      event.view = nextView as IHosannaView<ViewState>;

      if (nextView.canReceiveFocus && (nextView as IHosannaView<ViewState>).visible) {
        nextFocusable = nextView?.findNextFocusable?.(event);
      }
      if (nextFocusable) {
        const focusableType = typeof nextFocusable;
        if (focusableType === 'string') {
          if (nextFocusable === NextViewFocus.Maintain) {
            // this.inputEvent.isFocusHandledByView = true;
            // nextView?.onInputEvent?.(this.inputEvent);
            return;

          } else if (nextFocusable === NextViewFocus.Exit) {
            // console.debug('F>>> 6');
            //TODO we need to jump out of this view altogether
            //how to do that?
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            event.previousView = (nextView as any).viewOwner as IFocusable;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            nextView = (event.previousView as any)?.parent as IFocusable;
            // nextView?.onInputEvent?.(this.inputEvent);
            // if (this.inputEvent.preventDefault) {
            //   return;
            // }
            continue;

          } else if (nextFocusable === NextViewFocus.None) {
            event.previousView = nextView as IFocusable;
            nextView = event.previousView!.parent as IFocusable;
            // nextView?.onInputEvent?.(this.inputEvent);
            // if (this.inputEvent.preventDefault) {
            //   return;
            // }
            continue;
          }

        } else if (focusableType === 'object') {
          nextView = nextFocusable as IFocusable;
          const focusEntryTarget = (nextView as unknown as { resolveFocusEntryTarget?: (event: INextFocusResolutionEvent) => IFocusable | undefined }).resolveFocusEntryTarget?.(event);
          if (focusEntryTarget) {
            nextView = focusEntryTarget;
          }
          // this.inputEvent.isFocusHandledByView = true;
          // nextView?.onInputEvent?.(this.inputEvent);
          // if (this.inputEvent.preventDefault) {
          //   return;
          // }

          this.setFocus(nextView, false, 'key');
          return;

        } else {
          console.warn('could not resolve next focusable');
          nextView = undefined;
        }

        // nextParent!.onFocusedChildChange((nextView as any).id);
      } else if (nextView) {

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        event.previousView = nextView as any;
        nextView = nextView.parent;

      }


    }
  }

  _tick(): void {
    // Input state is processed by platform input adapters.
  }

  setNavigationRepeatInterval(intervalMs: number): void {
    this.navigationRepeatIntervalMs = Number.isFinite(intervalMs) ? Math.max(0, intervalMs) : 0;
  }

  handleInputEvent(event: HsInputEvent): boolean {
    if (event.type !== HsInputEventType.Key) return false;
    if (event.key === Key.None) return false;
    if (this.isAppLaunching) {
      return event.key !== Key.Back;
    }
    this.copyInputEvent(event);
    const result = this.reportInputEvent();
    this.copyInputEventBack(event);
    return result;
  }

  private copyInputEvent(event: HsInputEvent): void {
    this.inputEvent.type = event.type;
    this.inputEvent.key = event.key;
    this.inputEvent.rawKey = event.rawKey;
    this.inputEvent.keyState = event.keyState;
    this.inputEvent.phase = event.phase;
    this.inputEvent.direction = event.direction;
    this.inputEvent.isKeyPress = event.isKeyPress;
    this.inputEvent.isKeyRelease = event.isKeyRelease;
    this.inputEvent.timestamp = event.timestamp;
    this.inputEvent.preventDefault = event.preventDefault;
    this.inputEvent.sourceAdapter = event.sourceAdapter;
    this.inputEvent.sceneX = event.sceneX;
    this.inputEvent.sceneY = event.sceneY;
    this.inputEvent.consumed = event.consumed;
    this.inputEvent.isInputCancelled = event.isInputCancelled ?? false;
    this.inputEvent.longPress = event.longPress;
    this.inputEvent.target = event.target;
    this.inputEvent.isFocusHandledByView = event.isFocusHandledByView;
    this.inputEvent.isNavigationFocusResolution = false;
    this.inputEvent.view = event.view;
  }

  private copyInputEventBack(event: HsInputEvent): void {
    event.preventDefault = this.inputEvent.preventDefault;
    event.consumed = this.inputEvent.consumed;
    event.isInputCancelled = this.inputEvent.isInputCancelled;
    event.phase = this.inputEvent.phase;
    event.longPress = this.inputEvent.longPress;
    event.target = this.inputEvent.target;
    event.isFocusHandledByView = this.inputEvent.isFocusHandledByView;
    event.view = this.inputEvent.view;
  }

  private reportInputEvent(): boolean {
    this.inputEvent.isKeyPress = this.inputEvent.keyState === KeyState.Press ||
      this.inputEvent.keyState === KeyState.LongPress;
    this.inputEvent.isKeyRelease = this.inputEvent.keyState === KeyState.Release || this.inputEvent.keyState === KeyState.LongPressEnd;
    if (this.focusedView) {
      let view: IFocusable | undefined = this.focusedView;
      this.inputEvent.preventDefault = false;
      this.inputEvent.view = this.focusedView as IHosannaView<ViewState>;

      this.sendInputEventNotification();

      if (this.inputEvent.preventDefault) {
        return true;
      }

      if (!view.parent) {
        console.warn('No parent view found for focused view, returning focus to main app');
        view = HosannaAppUtils.getApp().restoreLostFocus();
        this.setFocus(view, true);
      }

      const direction = this.keyToDirectionMap[this.inputEvent.key as string];
      const isDirectionKey = direction === Direction.Up || direction === Direction.Down ||
        direction === Direction.Left || direction === Direction.Right;

      if (isDirectionKey && this.shouldHandleNavigationInput()) {
        this.inputEvent.isNavigationFocusResolution = true;
        this.focusOnNextControlInDirection(direction);
        this.inputEvent.isNavigationFocusResolution = false;
      } else {
        this.inputEvent.isNavigationFocusResolution = false;
        // Bubble onInputEvent up the chain (includes release and long-press update events for direction keys)
        while (view) {
          view.onInputEvent?.(this.inputEvent);
          if (this.inputEvent.preventDefault) {
            break;
          }
          view = view.parent;
        }
      }
    } else {
      console.warn('No focused view');
    }
    return true;
  }

  private shouldHandleNavigationInput(): boolean {
    const key = this.inputEvent.key;
    const timestamp = this.inputEvent.timestamp;

    if (this.inputEvent.keyState === KeyState.Press ||
      this.inputEvent.keyState === KeyState.LongPress) {
      this.lastNavigationRepeatKey = key;
      this.lastNavigationRepeatAt = timestamp;
      return true;
    }

    if (this.inputEvent.keyState === KeyState.Release ||
      this.inputEvent.keyState === KeyState.LongPressEnd) {
      this.lastNavigationRepeatKey = Key.None;
      this.lastNavigationRepeatAt = 0;
      return false;
    }

    if (this.inputEvent.keyState !== KeyState.LongPressUpdate) {
      return false;
    }

    if (this.lastNavigationRepeatKey !== key) {
      this.lastNavigationRepeatKey = key;
      this.lastNavigationRepeatAt = timestamp;
      return true;
    }

    if (timestamp - this.lastNavigationRepeatAt < this.navigationRepeatIntervalMs) {
      return false;
    }

    this.lastNavigationRepeatAt = timestamp;
    return true;
  }

  private sendInputEventNotification() {
    if (this.inputEvent.view) {
      this.inputEventNotification.data = this.inputEvent;
      const notificationCenter = AppUtils.resolve<INotificationCenter>('notificationCenter');
      notificationCenter.dispatch(this.inputEventNotification);
    }
  }

  /**
   * Returns whether `possibleAncestor` contains `focusTarget` in the focus hierarchy.
   *
   * Walking upwards avoids recursively searching every sibling subtree. The check
   * is deliberately performed each time it is needed so hierarchy changes made
   * by focus callbacks are observed by the remainder of the transition.
   */
  private containsFocusTarget(possibleAncestor: IFocusable, focusTarget: IFocusable): boolean {
    // Keep this typed as IHosannaView so hsc lowers the @state id read to
    // getField("id") on Roku instead of emitting a direct AA field access.
    const ancestorView = possibleAncestor as IHosannaView<ViewState>;
    const targetView = focusTarget as IHosannaView<ViewState>;
    let current = targetView.parent;
    while (current) {
      if (ancestorView.id === current.id &&
        ancestorView._hid === current._hid) {
        return true;
      }
      current = current.parent;
    }

    current = targetView.viewOwner;
    while (current) {
      if (ancestorView.id === current.id &&
        ancestorView._hid === current._hid) {
        return true;
      }
      current = current.parent;
    }
    return false;
  }

  /**
   * Sets focus to the specified view.
   * @param newFocus - The view to focus on.
   * @param forced - Whether to force the focus change (default: false).
   * @returns An operation result indicating success or failure.
   */
  setFocus(newFocus: IFocusable, forced: boolean = false, focusSource: FocusChangeSource = 'programmatic'): IOperationResult {
    // hs:disable-next-line HS-1054
    if (this.focusedView === newFocus) {
      this.inputEvent.keyState = KeyState.None;
      return createOperationResult(true);
    }

    // if (this.isAppLaunching) {
    //   console.warn('Cannot set focus while app is launching');
    //   this.registerError('Cannot set focus while app is launching', newFocus);
    //   return createOperationResult(false, OperationReason.AppLaunching, `Cannot set focus while app is launching`);
    // }

    if (!newFocus) {
      if (this.lastFocusedView) {
        this.registerError('Cannot set focus to undefined', this.lastFocusedView);
      }
      console.error('Cannot set focus to undefined');
      return createOperationResult(false, OperationReason.UndefinedView, `Cannot set focus to undefined`);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if ((this.isFocusLocked && !forced) && !(newFocus as any).isDescendantOf(this.focusLockedView)) {
      this.inputEvent.keyState = KeyState.None;
      this.registerError('Focus is locked', newFocus);
      return createOperationResult(false, OperationReason.LockedFocus, `Focus is locked on ${this.focusLockedView?.id}`);
    }

    this.lastFocusedView = this.focusedView;
    this.focusSource = focusSource;

    if (isRemoteDebugRecordingRelayEnabled()) {
      this.relayFocusedViewSnapshot(newFocus as IHosannaView<ViewState>);
    }

    if (this.focusedView) {
      this.focusedView.isFocused = false;

      if (
        (this.focusedView as IHosannaView<ViewState>)
          .containsChild(newFocus as IHosannaView<ViewState>)
      ) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (this.focusedView as any)._isInFocusChain = true;
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (this.focusedView as any)._isInFocusChain = false;
        this.focusedView.onBlur();
      }
      if (this.focusedView.canReceiveFocus && this.isLockedOnNativeRenderer) {
        this.setNativeFocus(undefined);
      }
      // Notify parent if focus moves out of the hierarchy
      let parent: IFocusable | undefined = this.focusedView?.parent;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const focusedViewIsInFocusChain = (this.focusedView as any)._isInFocusChain;
      let sharesDirectParent = false;
      if (parent) {
        // The view cast is required for hsc to emit getField("id") on Roku.
        const targetView = newFocus as IHosannaView<ViewState>;
        const directTarget =
          (parent as BaseView<ViewState>)
            .getChildView<IHosannaView<ViewState>>(targetView.id);
        sharesDirectParent =
          directTarget !== undefined &&
          directTarget._hid ===
            targetView._hid;
      }
      if (!sharesDirectParent) {
        while (parent && !focusedViewIsInFocusChain) {
          // console.info(`Checking parent ${parent.constructor.name} ${(parent as IHosannaView<ViewState>).id} contains child`);
          if (!this.containsFocusTarget(parent, newFocus)) {
            // console.info('it does contain child!')
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (parent as any)._isInFocusChain = false;
            parent.onBlur();
          } else {
            // console.info('it does not contain child, breaking');
            break;
          }
          parent = parent.parent;
        }
      }
    }
    this.focusedView = newFocus;
    this.focusedView.isFocused = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this.focusedView as any)._isInFocusChain = true;
    this.focusedView.onFocus();
    this.textToSpeechManager.sayAudioItem((this.focusedView as IHosannaView<ViewState>).getAudioGuideItem?.());
    this.notifyParentsFocusedChildChange(this.focusedView);
    return createOperationResult(true);
  }

  /**
   * Registers an error for the specified view.
   * @param message - The error message.
   * @param view - The view associated with the error.
   */
  private registerError(message: string, view: IFocusable) {
    if (!view) {
      return;
    }
    const errorField = {
      [DebugErrorFieldOwner.Hosanna]: 'focusId',
      [DebugErrorFieldOwner.SG]: 'focusable',
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (view as any).registerControlWithKnownError(message, errorField);
  }


  /**
   * Notifies parent views of a focused child change event.
   * @param child - The child view that triggered the event.
   */
  private notifyParentsFocusedChildChange(child: IFocusable & IIdentifiable) {
    //work up from child, checking for eventHAndler for this.eventHandlers['onFocusedChildChange']), and notify each until parent is this
    const ownner = (child as IHosannaView<ViewState>).viewOwner;
    if (!ownner) {
      return;
    }
    const event: FocusChildChangeEvent = {
      type: 'focusedChildChange',
      view: child as IHosannaView<ViewState>,
      focusTarget: child as IHosannaView<ViewState>,
      isOwner: false,
      focusSource: this.focusSource,
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let parent = child.parent as any;
    while (parent) { // TODO - how far up should we go??... && parent !== ownner) {//} && parent.notifyOnFocusedChildChange) {
      parent._isInFocusChain = true;
      parent.notifyOnFocusedChildChange(event);
      if (event.preventDefault === true) {
        break;
      }
      event.view = parent;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      parent = parent?.parent as any;
    }
    event.isOwner = true;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (child as any).viewOwner.notifyOnFocusedChildChange(event);
  }

  /**
 * Resets the focus state.
 * @throws Error if not implemented.
 */
  resetFocus(): void {
    throw new Error('Method not implemented.');
  }

  /**
   * Locks focus on the specified view.
   * @param view - The view to lock focus on.
   */
  _setFocusLocked(view: IFocusable): void {
    console.info('Locked focus on', view.id);
    this.focusLockedView = view;
    this.isFocusLocked = true;
  }

  /**
   * Unlocks focus.
   */
  _setFocusUnlocked(): void {
    this.isFocusLocked = false;
    this.focusLockedView = undefined;
  }

  /**
   * Adds a debug view for visualizing focus.
   */
  addDebugView() {
    if (this.focusDebugGroup) {
      console.warn('Debug view already exists, skipping creation');
      return;
    }

    const scene = GetGlobalAA().scene;
    this.focusDebugGroup = scene.createChild('Group') as ISGNGroup;
    this.focusDebugGroup.visible = false;
    this.focusDebugRect = this.focusDebugGroup.createChild('Rectangle') as ISGNRectangle;
    this.focusDebugRect.update({
      width: 200,
      height: 80,
      color: '#ffffff',
      opacity: 0.05,
    });
    this.focusDebugLabel = this.focusDebugGroup.createChild('Label') as ISGNLabel;
    this.focusDebugLabel.update({
      horizAlign: SGHorizontalAlignment.Right,
      translation: [10, 10],
      font: 'font:SmallestSystemFont',
      vertAlign: SGVerticalAlignment.Bottom,
    });

  }

  /**
   * Toggles the visibility of the debug view.
   */
  _toggleDebugView() {
    if (this.focusDebugGroup) {
      this.focusDebugGroup.visible = !this.focusDebugGroup.visible;
    }
  }

  /**
   * Sets the native focus on the specified renderer or the global scene.
   * @param renderer - The renderer to set focus on (optional).
   */
  setNativeFocus(renderer?: ISGNNode): void {
    if (renderer !== undefined) {
      this.isLockedOnNativeRenderer = true;
      this.nativeFocusedRenderer = renderer;
      renderer.setFocus(true);
    } else {
      this.isLockedOnNativeRenderer = false;
      if (this.nativeFocusedRenderer) {
        this.nativeFocusedRenderer?.setFocus(false);
        this.nativeFocusedRenderer = undefined;
      }
      GetGlobalAA().scene.setFocus(true);
    }
  }

  /** Dev relay only — implementation is registered from app bootstrap (e.g. BaseApp). */
  private relayFocusedViewSnapshot(focusedView: IHosannaView<ViewState>): void {
    emitFocusSnapshotRelay({
      id: focusedView.id,
      _hid: focusedView?._hid ?? '',
      name: focusedView.constructor.name,
    });
  }

}
