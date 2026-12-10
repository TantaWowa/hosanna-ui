export type GameButton =
  | 'back'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'ok'
  | 'replay'
  | 'rewind'
  | 'fastForward'
  | 'options'
  | 'play'
  | 'a'
  | 'b'
  | 'x'
  | 'y'
  | 'leftShoulder'
  | 'rightShoulder'
  | 'leftTrigger'
  | 'rightTrigger'
  | 'start'
  | 'select'
  | 'leftStick'
  | 'rightStick'
  | 'unknown';

export type GameInputDeviceType = 'remote' | 'keyboard' | 'gamepad' | 'mouse' | 'touch' | 'unknown';

export interface GameInputAxis {
  name: string;
  value: number;
  x?: number;
  y?: number;
}

/** Raw motion sample supplied by a motion-capable paired controller. */
export interface GameInputMotion {
  orientationAlpha?: number;
  orientationBeta?: number;
  orientationGamma?: number;
  rotationAlpha?: number;
  rotationBeta?: number;
  rotationGamma?: number;
  accelerationX?: number;
  accelerationY?: number;
  accelerationZ?: number;
  accelerationIncludingGravityX?: number;
  accelerationIncludingGravityY?: number;
  accelerationIncludingGravityZ?: number;
  interval?: number;
  screenOrientation?: number;
}

export interface GameInputOptions {
  buttonCode: number;
  button?: GameButton;
  press?: boolean;
  held?: boolean;
  release?: boolean;
  heldTimeMs?: number;
  x?: number;
  y?: number;
  sourceAdapter?: string;
  deviceType?: GameInputDeviceType;
  deviceId?: string;
  playerIndex?: number;
  timestamp?: number;
  axis?: GameInputAxis;
  /** Raw gyroscope/orientation sample, when this input came from device motion. */
  motion?: GameInputMotion;
  /** Original game-defined controller control name, when one was supplied. */
  control?: string;
}

const BUTTONS: Record<string, GameButton> = {
  0: 'back',
  2: 'up',
  3: 'down',
  4: 'left',
  5: 'right',
  6: 'ok',
  7: 'replay',
  8: 'rewind',
  9: 'fastForward',
  10: 'options',
  13: 'play',
};

export class GameInput {
  readonly button: GameButton;
  readonly buttonCode: number;
  readonly press: boolean;
  readonly held: boolean;
  readonly release: boolean;
  readonly heldTimeMs: number;
  readonly x: number;
  readonly y: number;
  readonly sourceAdapter: string;
  readonly deviceType: GameInputDeviceType;
  readonly deviceId?: string;
  playerIndex?: number;
  readonly timestamp: number;
  readonly axis?: GameInputAxis;
  readonly motion?: GameInputMotion;
  readonly control: string;

  constructor(options: GameInputOptions) {
    this.buttonCode = options.buttonCode;
    this.button = options.button ?? BUTTONS[String(options.buttonCode)] ?? 'unknown';
    this.press = options.press ?? false;
    this.held = options.held ?? false;
    this.release = options.release ?? false;
    this.heldTimeMs = options.heldTimeMs ?? 0;
    this.x = options.x ?? 0;
    this.y = options.y ?? 0;
    this.sourceAdapter = options.sourceAdapter ?? '';
    this.deviceType = options.deviceType ?? 'unknown';
    this.deviceId = options.deviceId;
    this.playerIndex = options.playerIndex;
    this.timestamp = options.timestamp ?? 0;
    this.axis = options.axis;
    this.motion = options.motion;
    this.control = options.control ?? this.button;
  }

  static fromRoEvent(
    event: { GetInt(): number; GetKey?: () => number; IsPress?: () => boolean; IsHeld?: () => boolean; IsRelease?: () => boolean },
    options: Pick<GameInputOptions, 'sourceAdapter' | 'deviceType' | 'deviceId' | 'playerIndex' | 'timestamp'> = {},
  ): GameInput {
    const buttonCode = event.GetKey?.() ?? event.GetInt();
    return new GameInput({
      buttonCode,
      press: event.IsPress?.() ?? true,
      held: event.IsHeld?.() ?? false,
      release: event.IsRelease?.() ?? false,
      sourceAdapter: options.sourceAdapter,
      deviceType: options.deviceType ?? 'remote',
      deviceId: options.deviceId,
      playerIndex: options.playerIndex,
      timestamp: options.timestamp,
    });
  }

  isButton(button: GameButton): boolean {
    return this.button === button;
  }

  isControl(control: string): boolean {
    return this.control === control;
  }

  isDirectionalArrow(): boolean {
    return this.button === 'up' || this.button === 'down' || this.button === 'left' || this.button === 'right';
  }
}
