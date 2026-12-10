import { describe, expect, it, vi } from 'vitest';
import { GameInputAdapterManager } from './GameInputAdapterManager';
import { RokuGameInputAdapter } from './RokuGameInputAdapter';

describe('RokuGameInputAdapter', () => {
  it('drains roUniversalControlEvent-style messages into normalized game input', () => {
    const press = { GetInt: () => 6 };
    const release = { GetInt: () => 106 };
    const secondPress = { GetInt: () => 2 };
    const pendingMessage = { message: press as unknown };
    const port = { GetMessage: vi.fn().mockReturnValueOnce(release).mockReturnValueOnce(secondPress).mockReturnValueOnce(null) };
    const manager = new GameInputAdapterManager({ pendingMessage, messagePort: port, now: () => 42 });
    const adapter = new RokuGameInputAdapter();

    manager.registerAdapter(adapter);
    manager._tick(16);

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'ok', press: true, sourceAdapter: 'rokuGameInput', deviceType: 'remote', timestamp: 42 }),
      expect.objectContaining({ button: 'ok', press: false, release: true, sourceAdapter: 'rokuGameInput', deviceType: 'remote', timestamp: 42 }),
      expect.objectContaining({ button: 'up', press: true, sourceAdapter: 'rokuGameInput', deviceType: 'remote', timestamp: 42 }),
    ]);
    expect(adapter.getLastInputLabel()).toBe('key 2');
  });

  it('normalizes release-only remote tool messages and dispatches paired releases', () => {
    const adapter = new RokuGameInputAdapter();
    const manager = new GameInputAdapterManager({ now: () => 99 });
    manager.registerAdapter(adapter);

    adapter.processMessage({ GetInt: () => 106 });
    adapter.processMessage({ GetInt: () => 6 });
    adapter.processMessage({ GetInt: () => 106 });

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'ok', buttonCode: 6, press: false, release: true, timestamp: 99 }),
      expect.objectContaining({ button: 'ok', buttonCode: 6, press: true, timestamp: 99 }),
      expect.objectContaining({ button: 'ok', buttonCode: 6, press: false, release: true, timestamp: 99 }),
    ]);
  });

  it('marks raw release codes as releases', () => {
    const adapter = new RokuGameInputAdapter();
    const manager = new GameInputAdapterManager({ now: () => 7 });
    manager.registerAdapter(adapter);

    adapter.processMessage({ GetInt: () => 104 });

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'left', buttonCode: 4, press: false, release: true, timestamp: 7 }),
    ]);
  });

  it('maps Roku transport and options key codes into canonical game buttons', () => {
    const adapter = new RokuGameInputAdapter();
    const manager = new GameInputAdapterManager({ now: () => 8 });
    manager.registerAdapter(adapter);

    adapter.processMessage({ GetInt: () => 7 });
    adapter.processMessage({ GetInt: () => 8 });
    adapter.processMessage({ GetInt: () => 9 });
    adapter.processMessage({ GetInt: () => 10 });

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'replay', buttonCode: 7, press: true, timestamp: 8 }),
      expect.objectContaining({ button: 'rewind', buttonCode: 8, press: true, timestamp: 8 }),
      expect.objectContaining({ button: 'fastForward', buttonCode: 9, press: true, timestamp: 8 }),
      expect.objectContaining({ button: 'options', buttonCode: 10, press: true, timestamp: 8 }),
    ]);
  });

  it('uses roUniversalControlEvent key-state helpers when available', () => {
    const adapter = new RokuGameInputAdapter();
    const manager = new GameInputAdapterManager({ now: () => 12 });
    manager.registerAdapter(adapter);

    adapter.processMessage({
      GetInt: () => 1006,
      GetKey: () => 6,
      IsPress: () => false,
      IsHeld: () => true,
      IsRelease: () => false,
    });

    expect(manager.drainInputs()).toEqual([
      expect.objectContaining({ button: 'ok', buttonCode: 6, press: false, held: true, release: false, timestamp: 12 }),
    ]);
  });
});
