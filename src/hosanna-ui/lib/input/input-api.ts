import type { IHosannaView, ViewEvent, ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import type { Direction, Key } from '@hs-src/hosanna-bridge-core/api';

export enum HsInputEventType {
  Key = 'key',
  Pointer = 'pointer',
  PointerDown = 'pointerDown',
  PointerUp = 'pointerUp',
  PointerDrag = 'pointerDrag',
  Scroll = 'scroll',
  Click = 'click',
}

export enum KeyState {
  Release = 'release',
  Press = 'press',
  LongPressRequest = 'longPressRequest',
  LongPress = 'longPress',
  LongPressUpdate = 'longPressUpdate',
  LongPressEnd = 'longPressEnd',
  None = "None"
}

export type HsInputCancelReason = 'keyChanged' | 'releaseBeforeThreshold' | 'preventDefault' | 'adapterDisabled' | 'blur' | 'manual';
export type HsInputPhase = 'start' | 'repeat' | 'finish' | 'cancel';

export interface HsLongPressInfo {
  id: string;
  thresholdMs: number;
  elapsedMs: number;
  progress: number;
  completed: boolean;
  isCancelled?: boolean;
  cancelReason?: HsInputCancelReason;
}

export interface HsBaseInputEvent {
  type: HsInputEventType | string;
  timestamp: number;
  phase?: HsInputPhase;
  sceneX?: number;
  sceneY?: number;
  sourceAdapter?: string;
  nativeEvent?: unknown;
  pointerId?: number;
  pointerType?: string;
  consumed?: boolean;
  isInputCancelled?: boolean;
}

export interface HsNativeInputEvent {
  type: HsInputEventType;
  timestamp: number;
  sourceAdapter: string;
  nativeEvent?: unknown;
  rawKey?: string;
  pressed?: boolean;
  phase?: HsInputPhase;
  sceneX?: number;
  sceneY?: number;
}

export interface HsInputEvent<T extends IHosannaView<ViewState> = IHosannaView<ViewState>> extends HsBaseInputEvent, ViewEvent<T> {
  type: HsInputEventType.Key | string;
  isFocusHandledByView?: boolean;
  /** True only while FocusManager is resolving a globally paced directional navigation tick. */
  isNavigationFocusResolution?: boolean;
  key: Key;
  rawKey?: string;
  keyState: KeyState;
  phase?: HsInputPhase;
  target?: IHosannaView<ViewState>;
  direction: Direction;
  isKeyPress?: boolean;
  isKeyRelease?: boolean;
  longPress?: HsLongPressInfo;
}

export interface HsScrollEvent extends HsBaseInputEvent {
  type: HsInputEventType.Scroll;
  deltaX: number;
  deltaY: number;
}

export interface HsDragEvent extends HsBaseInputEvent {
  type: HsInputEventType.PointerDrag;
  totalDeltaX: number;
  totalDeltaY: number;
  frameDeltaX: number;
  frameDeltaY: number;
  velocityX: number;
  velocityY: number;
}

export interface HsClickEvent extends HsBaseInputEvent {
  type: HsInputEventType.Click;
  targetView?: IHosannaView<ViewState>;
}

export interface HsPointerEvent extends HsBaseInputEvent {
  type: HsInputEventType.Pointer | HsInputEventType.PointerDown | HsInputEventType.PointerUp;
}

export type HsAnyInputEvent = HsInputEvent | HsScrollEvent | HsDragEvent | HsClickEvent | HsPointerEvent;

/** A single process-level key capture that runs before FocusManager dispatch. */
export type HsSystemKeyHandler = (event: HsInputEvent) => boolean;

export interface IUIInputAdapter {
  readonly name: string;
  attach(manager: IInputAdapterManager): void;
  detach(): void;
  onEnabledChanged?(enabled: boolean): void;
  _tick?(delta: number): void;
  enabled: boolean;
}

export interface IInputAdapterManager {
  registerAdapter(adapter: IUIInputAdapter): void;
  unregisterAdapter(name: string): void;
  getAdapter<T extends IUIInputAdapter>(name: string): T | undefined;
  setAdapterEnabled(name: string, enabled: boolean): void;
  /** Replaces the current pre-Focus key handler and returns its registration id, or clears it when omitted. */
  setSystemKeyHandler?(handler: HsSystemKeyHandler | undefined): number | undefined;
  /** Removes the handler only when the id still names the current registration. */
  removeSystemKeyHandler?(registrationId: number): void;
  /** Marks whether the process-level handler currently owns remote-style key ingress. */
  setSystemKeyCaptureActive?(active: boolean): void;
  /** Read by host adapters that must intercept keys before native/DOM controls. */
  isSystemKeyCaptureActive?(): boolean;
  dispatchInputEvent(event: HsAnyInputEvent): void;
  _tick(delta: number): void;
}

export interface IScrollable {
  applyScrollDelta(deltaX: number, deltaY: number): void;
  getScrollBounds(): { minX: number; maxX: number; minY: number; maxY: number };
  isScrolling: boolean;
}
