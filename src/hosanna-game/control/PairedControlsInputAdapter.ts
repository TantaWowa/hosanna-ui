import type { GameInputAdapterContext, GameInputAdapterManager, IGameInputAdapter } from '../input/GameInputAdapterManager';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import { PAIRED_CONTROLS_SOURCE_ADAPTER } from './Hs2dControlProtocol';

export class PairedControlsInputAdapter implements IGameInputAdapter {
  readonly name = PAIRED_CONTROLS_SOURCE_ADAPTER;
  enabled = true;
  private manager?: GameInputAdapterManager;

  constructor(private readonly controlManager: Hs2dControlInputManager) {
  }

  attach(manager: GameInputAdapterManager, _context?: GameInputAdapterContext): void {
    this.manager = manager;
    this.controlManager.start();
  }

  detach(): void {
    this.controlManager.stop();
    this.manager = undefined;
  }

  _tick(deltaMs: number): void {
    if (!this.manager) return;
    this.controlManager._tick(deltaMs);
    const inputs = this.controlManager.drainInputs();
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      const controllerSlot = input.playerIndex;
      if (controllerSlot !== undefined) {
        if (this.controlManager.isSelectingPlayers()) {
          this.manager.dispatchInput(input);
          continue;
        }
        const gamePlayerIndex = this.controlManager.getGamePlayerIndexForControllerSlot(controllerSlot);
        if (gamePlayerIndex === undefined) {
          // Before character assignment, paired controllers still participate
          // in title/pause menus. Once assignments exist, unclaimed devices
          // are isolated from gameplay and menus until they claim a character.
          if (this.controlManager.hasPlayerAssignments()) continue;
        } else {
          input.playerIndex = gamePlayerIndex;
        }
      }
      this.manager.dispatchInput(input);
    }
  }
}
