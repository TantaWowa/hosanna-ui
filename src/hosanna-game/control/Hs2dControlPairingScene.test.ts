import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameInput } from '../core/GameInput';
import type { GameScreen } from '../core/types';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import { Hs2dControlInputManagerScene } from './Hs2dControlInputManagerScene';
import { Hs2dControlPairingScene } from './Hs2dControlPairingScene';

const pairingUrl = 'http://localhost:5180/controller?session=test-session';

function createControlManager(): Hs2dControlInputManager {
  return {
    getPairingUrl: vi.fn(() => pairingUrl),
    getPlayers: vi.fn(() => []),
    openControllerPopup: vi.fn(() => true),
    removePlayer: vi.fn(() => true),
  } as unknown as Hs2dControlInputManager;
}

function okInput(): GameInput {
  return new GameInput({ buttonCode: 6, press: true });
}

describe('controller pairing scenes', () => {
  afterEach(() => {
    (globalThis as unknown as { __WEB__: boolean }).__WEB__ = true;
    vi.restoreAllMocks();
  });

  it('opens the selected controller slot in a web popup', () => {
    const controlManager = createControlManager();
    const scenes = [
      new Hs2dControlPairingScene({ controlManager }),
      new Hs2dControlInputManagerScene({ controlManager }),
    ];

    for (let i = 0; i < scenes.length; i++) {
      scenes[i].update(0, [okInput()]);
    }

    expect(controlManager.openControllerPopup).toHaveBeenCalledTimes(2);
    expect(controlManager.openControllerPopup).toHaveBeenCalledWith(0);
    expect(controlManager.removePlayer).not.toHaveBeenCalled();
  });

  it('retains slot removal outside the web runtime', () => {
    (globalThis as unknown as { __WEB__: boolean }).__WEB__ = false;
    const controlManager = createControlManager();
    const scenes = [
      new Hs2dControlPairingScene({ controlManager }),
      new Hs2dControlInputManagerScene({ controlManager }),
    ];

    for (let i = 0; i < scenes.length; i++) {
      scenes[i].update(0, [okInput()]);
    }

    expect(controlManager.removePlayer).toHaveBeenCalledTimes(2);
    expect(controlManager.removePlayer).toHaveBeenCalledWith(0);
  });

  it('routes callbacks and layout through one constructor options object', () => {
    const controlManager = createControlManager();
    const onDone = vi.fn();
    const pairingScene = new Hs2dControlPairingScene({ controlManager, onDone });
    const stateScene = new Hs2dControlInputManagerScene({ controlManager, screenWidth: 640, screenHeight: 360 });
    const target = {
      DrawRect: vi.fn(() => true),
      DrawText: vi.fn(() => true),
    } as unknown as GameScreen;

    pairingScene.update(0, [new GameInput({ buttonCode: 0, button: 'back', press: true })]);
    stateScene.render(target);

    expect(onDone).toHaveBeenCalledOnce();
    expect(target.DrawRect).toHaveBeenCalledWith(95, 76, 450, 390, 0x020617dd);
  });

  it('keeps the selected player separate from the next empty slot in both scenes', () => {
    const controlManager = createControlManager();
    vi.mocked(controlManager.getPlayers).mockReturnValue([{
      playerIndex: 0, deviceId: 'device', connectionId: 'connection', label: 'Ada',
      color: 0x123456ff, connected: true, pairedAt: 0, lastSeenAt: 0,
    }]);
    const labels: string[] = [];
    const screen = {
      Clear: vi.fn(),
      DrawRect: vi.fn(),
      DrawText: (text: string) => labels.push(text),
    } as unknown as GameScreen;

    new Hs2dControlPairingScene({ controlManager }).render(screen);
    expect(labels).toContain('P1  Ada connected');
    expect(labels).toContain('P2  Open slot');
    labels.length = 0;
    new Hs2dControlInputManagerScene({ controlManager }).render(screen);
    expect(labels).toContain('P1  Ada');
    expect(labels).toContain('P2  Open');
  });
});
