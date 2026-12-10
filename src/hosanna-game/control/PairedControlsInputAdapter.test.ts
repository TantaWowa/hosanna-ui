import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import { GameInputAdapterManager } from '../input/GameInputAdapterManager';
import { PairedControlsInputAdapter } from './PairedControlsInputAdapter';

describe('PairedControlsInputAdapter', () => {
  it('starts the control manager and forwards drained input into the game queue', () => {
    const controlManager = {
      start: vi.fn(),
      stop: vi.fn(),
      _tick: vi.fn(),
      drainInputs: vi.fn(() => [new GameInput({ buttonCode: 6, button: 'ok', press: true, playerIndex: 1 })]),
      isSelectingPlayers: vi.fn(() => false),
      getGamePlayerIndexForControllerSlot: vi.fn(() => 1),
      hasPlayerAssignments: vi.fn(() => true),
    };
    const inputManager = new GameInputAdapterManager();

    inputManager.registerAdapter(new PairedControlsInputAdapter(controlManager as never));
    inputManager._tick(16);

    expect(controlManager.start).toHaveBeenCalled();
    expect(controlManager._tick).toHaveBeenCalledWith(16);
    expect(inputManager.drainInputs()).toEqual([expect.objectContaining({ button: 'ok', playerIndex: 1 })]);
  });

  it('forwards paired navigation before characters have been assigned', () => {
    const controlManager = {
      start: vi.fn(), stop: vi.fn(), _tick: vi.fn(),
      drainInputs: vi.fn(() => [new GameInput({ buttonCode: 0, button: 'back', press: true, playerIndex: 0 })]),
      isSelectingPlayers: vi.fn(() => false),
      getGamePlayerIndexForControllerSlot: vi.fn(() => undefined),
      hasPlayerAssignments: vi.fn(() => false),
    };
    const inputManager = new GameInputAdapterManager();
    inputManager.registerAdapter(new PairedControlsInputAdapter(controlManager as never));

    inputManager._tick(16);

    expect(inputManager.drainInputs()).toEqual([expect.objectContaining({ button: 'back', playerIndex: 0 })]);
  });

  it('stops the control manager when detached', () => {
    const controlManager = {
      start: vi.fn(),
      stop: vi.fn(),
      _tick: vi.fn(),
      drainInputs: vi.fn(() => []),
    };
    const inputManager = new GameInputAdapterManager();

    inputManager.registerAdapter(new PairedControlsInputAdapter(controlManager as never));
    inputManager.unregisterAdapter('pairedControlsInput');

    expect(controlManager.stop).toHaveBeenCalled();
  });
});
