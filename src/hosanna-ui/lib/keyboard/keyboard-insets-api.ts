/**
 * Keyboard insets API — exposes software-keyboard visibility/height to the framework,
 * mirroring how safe-area insets are surfaced.
 *
 * Roku and its browser simulator use dialog keyboards and the zero-inset adapter.
 */

export const HOSANNA_KEYBOARD_INSETS_DID_CHANGE_NOTIFICATION = 'HosannaKeyboardInsetsDidChange';

export interface HosannaKeyboardInsets {
  bottom: number;
}

export interface HosannaKeyboardState {
  visible: boolean;
  /** Keyboard height in design units (0 when hidden). */
  height: number;
  /** Insets in design units — bottom equals height today; structural for parity with safeArea. */
  insets: HosannaKeyboardInsets;
}

export interface HosannaKeyboardChangeEvent {
  previous: HosannaKeyboardState;
  current: HosannaKeyboardState;
  /** Platform animation duration hint in ms; -1 when unknown. */
  animationDurationMs: number;
}

/**
 * Minimal view surface the avoidance logic needs — kept structural so the service can accept
 * the focused input from focusManager or an explicit TextInput registration.
 */
export interface IKeyboardAvoidanceView {
  getBoundsInApp?(): { x: number; y: number; width: number; height: number } | undefined;
}

export interface IKeyboardInsetsService {
  readonly state: HosannaKeyboardState;
  start(): void;
  /**
   * Platform adapters push normalized state here. Height is in design units.
   * @param animationDurationMs platform animation hint in ms; -1 (default) when unknown.
   */
  setKeyboardState(heightDesignUnits: number, visible: boolean, animationDurationMs?: number): void;
  /**
   * TextInput views register here while their edit box is actively editing, so avoidance can
   * target the real input even when native first-responder focus diverges from focusManager.
   * Pass undefined to clear.
   */
  setActiveTextInput(view: IKeyboardAvoidanceView | undefined): void;
}

export interface IKeyboardInsetsPlatformAdapter {
  start(service: IKeyboardInsetsService): void;
}
