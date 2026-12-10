import { GameInput, type GameButton } from '../../core/GameInput';
import type { GameInputAdapterContext, IGameInputAdapter, GameInputAdapterManager } from '../GameInputAdapterManager';

const DEFAULT_DEADZONE = 0.35;
const GAMEPAD_BUTTONS: Record<number, GameButton> = {
  0: 'a',
  1: 'b',
  2: 'x',
  3: 'y',
  4: 'leftShoulder',
  5: 'rightShoulder',
  6: 'leftTrigger',
  7: 'rightTrigger',
  8: 'select',
  9: 'start',
  10: 'leftStick',
  11: 'rightStick',
  12: 'up',
  13: 'down',
  14: 'left',
  15: 'right',
};

const GAMEPAD_BUTTON_CODES: Record<GameButton, number> = {
  back: 0,
  up: 2,
  down: 3,
  left: 4,
  right: 5,
  ok: 6,
  replay: 7,
  rewind: 8,
  fastForward: 9,
  options: 10,
  play: 13,
  a: 100,
  b: 101,
  x: 102,
  y: 103,
  leftShoulder: 104,
  rightShoulder: 105,
  leftTrigger: 106,
  rightTrigger: 107,
  select: 108,
  start: 109,
  leftStick: 110,
  rightStick: 111,
  unknown: -1,
};

type GamepadButtonState = {
  pressed: boolean;
  touched?: boolean;
  value: number;
};

type GamepadLike = {
  id: string;
  index: number;
  buttons: GamepadButtonState[];
  axes: number[];
};

type PressedState = {
  pressedAt: number;
  buttonCode: number;
  button: GameButton;
  deviceId: string;
  playerIndex: number;
  axisName?: string;
  axisValue?: number;
  x?: number;
  y?: number;
};

export class WebGamepadInputAdapter implements IGameInputAdapter {
  readonly name = 'webGamepadInput';
  enabled = true;
  private manager?: GameInputAdapterManager;
  private navigator?: GameInputAdapterContext['navigator'];
  private now: () => number = () => 0;
  private readonly pressed = new Map<string, PressedState>();

  constructor(private readonly deadzone = DEFAULT_DEADZONE) {
  }

  attach(manager: GameInputAdapterManager, context?: GameInputAdapterContext): void {
    this.manager = manager;
    this.navigator = context?.navigator;
    this.now = context?.now ?? this.now;
  }

  detach(): void {
    this.manager = undefined;
    this.navigator = undefined;
    this.pressed.clear();
  }

  _tick(_deltaMs: number): void {
    if (!this.manager || !this.navigator?.getGamepads) return;
    const timestamp = this.now();
    const seen = new Set<string>();
    for (const gamepad of this.navigator.getGamepads()) {
      if (!gamepad) continue;
      this.pollButtons(gamepad as GamepadLike, timestamp, seen);
      this.pollLeftStick(gamepad as GamepadLike, timestamp, seen);
    }
    this.releaseMissingInputs(seen, timestamp);
  }

  private pollButtons(gamepad: GamepadLike, timestamp: number, seen: Set<string>): void {
    for (let index = 0; index < gamepad.buttons.length; index += 1) {
      const sourceButton = gamepad.buttons[index];
      const button = GAMEPAD_BUTTONS[index] ?? 'unknown';
      const buttonCode = GAMEPAD_BUTTON_CODES[button];
      const key = `${gamepad.index}:button:${index}`;
      if (sourceButton.pressed) {
        seen.add(key);
        this.dispatchActive(key, {
          pressedAt: timestamp,
          buttonCode,
          button,
          deviceId: gamepad.id,
          playerIndex: gamepad.index,
        }, timestamp);
      }
    }
  }

  private pollLeftStick(gamepad: GamepadLike, timestamp: number, seen: Set<string>): void {
    const x = gamepad.axes[0] ?? 0;
    const y = gamepad.axes[1] ?? 0;
    this.pollAxisDirection(gamepad, 'leftStickX-', 'left', x < -this.deadzone, x, x, y, timestamp, seen);
    this.pollAxisDirection(gamepad, 'leftStickX+', 'right', x > this.deadzone, x, x, y, timestamp, seen);
    this.pollAxisDirection(gamepad, 'leftStickY-', 'up', y < -this.deadzone, y, x, y, timestamp, seen);
    this.pollAxisDirection(gamepad, 'leftStickY+', 'down', y > this.deadzone, y, x, y, timestamp, seen);
  }

  private pollAxisDirection(
    gamepad: GamepadLike,
    axisName: string,
    button: GameButton,
    active: boolean,
    axisValue: number,
    x: number,
    y: number,
    timestamp: number,
    seen: Set<string>,
  ): void {
    if (!active) return;
    const key = `${gamepad.index}:axis:${axisName}`;
    seen.add(key);
    this.dispatchActive(key, {
      pressedAt: timestamp,
      buttonCode: GAMEPAD_BUTTON_CODES[button],
      button,
      deviceId: gamepad.id,
      playerIndex: gamepad.index,
      axisName,
      axisValue,
      x,
      y,
    }, timestamp);
  }

  private dispatchActive(key: string, nextState: PressedState, timestamp: number): void {
    const existing = this.pressed.get(key);
    if (!existing) {
      this.pressed.set(key, { ...nextState, pressedAt: timestamp });
      this.dispatch(nextState, { press: true, timestamp });
      return;
    }
    const state = { ...existing, axisValue: nextState.axisValue, x: nextState.x, y: nextState.y };
    this.pressed.set(key, state);
    this.dispatch(state, { held: true, heldTimeMs: timestamp - existing.pressedAt, timestamp });
  }

  private releaseMissingInputs(seen: Set<string>, timestamp: number): void {
    for (const [key, state] of [...this.pressed.entries()]) {
      if (seen.has(key)) continue;
      this.dispatch(state, { release: true, heldTimeMs: timestamp - state.pressedAt, timestamp });
      this.pressed.delete(key);
    }
  }

  private dispatch(state: PressedState, flags: { press?: boolean; held?: boolean; release?: boolean; heldTimeMs?: number; timestamp: number }): void {
    this.manager?.dispatchInput(new GameInput({
      buttonCode: state.buttonCode,
      button: state.button,
      press: flags.press,
      held: flags.held,
      release: flags.release,
      heldTimeMs: flags.heldTimeMs,
      x: state.x,
      y: state.y,
      sourceAdapter: this.name,
      deviceType: 'gamepad',
      deviceId: state.deviceId,
      playerIndex: state.playerIndex,
      timestamp: flags.timestamp,
      axis: state.axisName === undefined ? undefined : {
        name: state.axisName,
        value: state.axisValue ?? 0,
        x: state.x,
        y: state.y,
      },
    }));
  }
}
