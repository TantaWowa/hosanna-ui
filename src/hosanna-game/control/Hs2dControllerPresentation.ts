export type Hs2dControllerState = Record<string, string | number | boolean>;
export type Hs2dControllerStateResolver = (playerIndex: number) => Hs2dControllerState;

/**
 * Presentation supplied by a game for its paired controllers.
 *
 * The control transport deliberately remains game-agnostic: controls are sent
 * as strings and the receiving game can inspect `GameInput.control`.
 * Browser popups render the supplied HTML, while hosted/mobile controller
 * pages use the presentation id and state to select their touch-first theme.
 */
export interface Hs2dControllerPresentation {
  id: string;
  /** Returns the body placed inside the controller popup for this player. */
  renderHtml: (playerIndex: number, sessionToken: string) => string;
  /** Lightweight values written into matching `[data-hs2d-state]` elements on every controller client. */
  getState?: Hs2dControllerStateResolver;
  /** Enables the generic phone controller's motion/joystick steering toggle. */
  motion?: Hs2dControllerMotionPresentation;
  /** Labels applied by hosted phone controllers to their standard buttons. */
  buttonLabels?: Record<string, string>;
}

export interface Hs2dControllerPresentationPayload {
  id: string;
  state: Hs2dControllerState;
  motion?: Hs2dControllerMotionPresentation;
  buttonLabels?: Record<string, string>;
}

/** Declarative motion mapping understood by all paired-controller clients. */
export interface Hs2dControllerMotionPresentation {
  /** Game-defined control name emitted in `GameInput.control`. */
  control: string;
  /** Wheel movement from centre that maps to a full -1..1 axis. */
  rangeDegrees?: number;
  /** Reverses the normalized horizontal axis. */
  invertX?: boolean;
  enableLabel?: string;
  disableLabel?: string;
}

export interface Hs2dCharacterStat {
  label: string;
  value: string | number;
}

export interface Hs2dCharacterDefinition {
  id: string;
  name: string;
  portraitUri?: string;
  weaponLabel?: string;
  stats?: readonly Hs2dCharacterStat[];
  color?: number;
}

export type Hs2dControllerSource =
  | { kind: 'remote'; id: 'remote'; label: 'R' }
  | { kind: 'paired'; id: string; label: string; controllerSlot: number };

export interface Hs2dPlayerAssignment {
  playerIndex: number;
  characterId: string;
  controller: Hs2dControllerSource;
}
