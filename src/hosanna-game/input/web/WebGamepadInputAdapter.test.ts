import { describe, expect, it } from 'vitest';
import { GameInputAdapterManager } from '../GameInputAdapterManager';
import { WebGamepadInputAdapter } from './WebGamepadInputAdapter';

function button(pressed: boolean) {
  return { pressed, touched: pressed, value: pressed ? 1 : 0 };
}

describe('WebGamepadInputAdapter', () => {
  it('emits button press, held, and release from gamepad snapshots', () => {
    let now = 0;
    let pressed = true;
    const navigator = {
      getGamepads: () => [{
        id: 'pad',
        index: 0,
        buttons: [button(pressed)],
        axes: [0, 0],
      }],
    };
    const manager = new GameInputAdapterManager({ navigator, now: () => now });
    manager.registerAdapter(new WebGamepadInputAdapter());

    manager._tick(16);
    now = 50;
    manager._tick(16);
    pressed = false;
    now = 75;
    manager._tick(16);

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'a', press: true, deviceType: 'gamepad', deviceId: 'pad', playerIndex: 0 }),
      expect.objectContaining({ button: 'a', held: true, heldTimeMs: 50, deviceType: 'gamepad' }),
      expect.objectContaining({ button: 'a', release: true, heldTimeMs: 75, deviceType: 'gamepad' }),
    ]);
  });

  it('emits directional axis input across the deadzone and release when centered', () => {
    let now = 0;
    let x = 0.7;
    const navigator = {
      getGamepads: () => [{
        id: 'pad',
        index: 0,
        buttons: [],
        axes: [x, 0],
      }],
    };
    const manager = new GameInputAdapterManager({ navigator, now: () => now });
    manager.registerAdapter(new WebGamepadInputAdapter(0.35));

    manager._tick(16);
    now = 20;
    manager._tick(16);
    x = 0;
    now = 40;
    manager._tick(16);

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'right', press: true, axis: expect.objectContaining({ name: 'leftStickX+', value: 0.7 }) }),
      expect.objectContaining({ button: 'right', held: true, heldTimeMs: 20, axis: expect.objectContaining({ name: 'leftStickX+' }) }),
      expect.objectContaining({ button: 'right', release: true, heldTimeMs: 40, axis: expect.objectContaining({ name: 'leftStickX+' }) }),
    ]);
  });

  it('releases active inputs when a gamepad disappears', () => {
    let connected = true;
    const navigator = {
      getGamepads: () => connected
        ? [{ id: 'pad', index: 0, buttons: [button(true)], axes: [0, 0] }]
        : [null],
    };
    const manager = new GameInputAdapterManager({ navigator, now: () => 0 });
    manager.registerAdapter(new WebGamepadInputAdapter());

    manager._tick(16);
    connected = false;
    manager._tick(16);

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'a', press: true }),
      expect.objectContaining({ button: 'a', release: true }),
    ]);
  });
});
