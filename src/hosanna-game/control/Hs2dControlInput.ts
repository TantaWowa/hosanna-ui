import type { GameButton, GameInput } from '../core/GameInput';

export function isHs2dGameplayInputForPlayer(input: GameInput, playerIndex: number, allowUnassigned: boolean): boolean {
  if (input.playerIndex === playerIndex) {
    return true;
  }
  return allowUnassigned && input.playerIndex === undefined;
}

export function isHs2dSinglePlayerInput(input: GameInput): boolean {
  return isHs2dGameplayInputForPlayer(input, 0, true);
}

export function hs2dInputButton(input: GameInput): GameButton {
  if (input.button === 'a') return 'ok';
  if (input.button === 'start') return 'play';
  return input.button;
}

export function isHs2dInputButton(input: GameInput, button: GameButton): boolean {
  return hs2dInputButton(input) === button;
}

export function getHs2dInputAxisDirection(input: GameInput, threshold = 0.35): { x: number; y: number } {
  if (input.axis && input.axis.name === 'leftStick') {
    const x = input.axis.x ?? input.x;
    const y = input.axis.y ?? input.y;
    return {
      x: Math.abs(x) >= threshold ? (x < 0 ? -1 : 1) : 0,
      y: Math.abs(y) >= threshold ? (y < 0 ? -1 : 1) : 0,
    };
  }
  if (input.button === 'left') return { x: input.release ? 0 : -1, y: 0 };
  if (input.button === 'right') return { x: input.release ? 0 : 1, y: 0 };
  if (input.button === 'up') return { x: 0, y: input.release ? 0 : -1 };
  if (input.button === 'down') return { x: 0, y: input.release ? 0 : 1 };
  return { x: 0, y: 0 };
}

/** Returns a normalized motion axis for a game-defined motion control. */
export function getHs2dMotionAxis(input: GameInput, control: string): { x: number; y: number } | undefined {
  if (!input.axis || input.control !== control) return undefined;
  return {
    x: input.axis.x ?? input.x,
    y: input.axis.y ?? input.y,
  };
}
