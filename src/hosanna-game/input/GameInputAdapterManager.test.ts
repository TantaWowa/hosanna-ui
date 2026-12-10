import { describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import { GameInputAdapterManager, type IGameInputAdapter } from './GameInputAdapterManager';

function createAdapter(name: string): IGameInputAdapter {
  return {
    name,
    enabled: true,
    attach: vi.fn(),
    detach: vi.fn(),
    _tick: vi.fn(),
  };
}

describe('GameInputAdapterManager', () => {
  it('registers, ticks enabled adapters, and drains queued input', () => {
    const manager = new GameInputAdapterManager();
    const adapter = createAdapter('testAdapter');

    manager.registerAdapter(adapter);
    manager.dispatchInput(new GameInput({ buttonCode: 6, press: true }));
    manager._tick(16);

    expect(adapter.attach).toHaveBeenCalledWith(manager, {});
    expect(adapter._tick).toHaveBeenCalledWith(16);
    const activeDrain = manager.drainInputs();
    expect(activeDrain).toEqual([expect.objectContaining({ buttonCode: 6 })]);
    const firstIdleDrain = manager.drainInputs();
    const secondIdleDrain = manager.drainInputs();
    expect(firstIdleDrain).toEqual([]);
    expect(secondIdleDrain).toBe(activeDrain);
    expect(secondIdleDrain).toEqual([]);
    const thirdIdleDrain = manager.drainInputs();
    expect(thirdIdleDrain).toBe(firstIdleDrain);
    expect(thirdIdleDrain).toEqual([]);
  });

  it('swaps two retained buffers for active input without splice allocations', () => {
    const manager = new GameInputAdapterManager();
    manager.dispatchInput(new GameInput({ buttonCode: 6, press: true }));
    const first = manager.drainInputs();
    manager.dispatchInput(new GameInput({ buttonCode: 4, press: true }));
    const second = manager.drainInputs();
    manager.dispatchInput(new GameInput({ buttonCode: 2, press: true }));
    const third = manager.drainInputs();

    expect(first).not.toBe(second);
    expect(third).toBe(first);
    expect(third).toEqual([expect.objectContaining({ buttonCode: 2 })]);
  });

  it('can disable and unregister adapters', () => {
    const manager = new GameInputAdapterManager();
    const adapter = createAdapter('testAdapter');

    manager.registerAdapter(adapter);
    manager.setAdapterEnabled('testAdapter', false);
    manager._tick(16);
    manager.unregisterAdapter('testAdapter');

    expect(adapter._tick).not.toHaveBeenCalled();
    expect(adapter.detach).toHaveBeenCalled();
    expect(manager.getAdapter('testAdapter')).toBeUndefined();
  });

  it('ticks only the latest adapter registered under a name', () => {
    const manager = new GameInputAdapterManager();
    const first = createAdapter('testAdapter');
    const replacement = createAdapter('testAdapter');

    manager.registerAdapter(first);
    manager.registerAdapter(replacement);
    manager._tick(20);

    expect(first.detach).toHaveBeenCalled();
    expect(first._tick).not.toHaveBeenCalled();
    expect(replacement._tick).toHaveBeenCalledWith(20);
  });
});
