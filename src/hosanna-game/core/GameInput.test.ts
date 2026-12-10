import { describe, expect, it } from 'vitest';
import { GameInput } from './GameInput';

describe('GameInput', () => {
  it('normalizes button state and helpers', () => {
    const input = new GameInput({ buttonCode: 2, press: true, heldTimeMs: 50 });

    expect(input.button).toBe('up');
    expect(input.isButton('up')).toBe(true);
    expect(input.isDirectionalArrow()).toBe(true);
    expect(input.heldTimeMs).toBe(50);
  });

  it('maps Roku options key code to the options button', () => {
    const input = new GameInput({ buttonCode: 10, press: true });

    expect(input.button).toBe('options');
    expect(input.isButton('options')).toBe(true);
  });

  it('preserves gamepad metadata and explicit canonical buttons', () => {
    const input = new GameInput({
      buttonCode: 100,
      button: 'a',
      press: true,
      sourceAdapter: 'webGamepadInput',
      deviceType: 'gamepad',
      deviceId: 'standard-gamepad',
      playerIndex: 1,
      timestamp: 25,
    });

    expect(input.button).toBe('a');
    expect(input.deviceType).toBe('gamepad');
    expect(input.sourceAdapter).toBe('webGamepadInput');
    expect(input.deviceId).toBe('standard-gamepad');
    expect(input.playerIndex).toBe(1);
    expect(input.timestamp).toBe(25);
  });

  it('maps roUniversalControlEvent key state with adapter metadata', () => {
    const input = GameInput.fromRoEvent({
      GetInt: () => 1002,
      GetKey: () => 2,
      IsPress: () => false,
      IsHeld: () => true,
      IsRelease: () => false,
    }, {
      sourceAdapter: 'rokuGameInput',
      timestamp: 12,
    });

    expect(input.button).toBe('up');
    expect(input.held).toBe(true);
    expect(input.deviceType).toBe('remote');
    expect(input.sourceAdapter).toBe('rokuGameInput');
    expect(input.timestamp).toBe(12);
  });
});
