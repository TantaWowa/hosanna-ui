import type { GameInput } from '../core/GameInput';
import { createGameFont } from '../core/GameFont';
import type { GameScreen } from '../core/types';
import { Hs2dOverlayScene } from '../hosanna2d/game/Hs2dOverlayScene';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import type { Hs2dControlPlayer } from './Hs2dControlProtocol';

/** Keep this constructor as one object so HSC's cross-module scene factory has the same ABI. */
export interface Hs2dControlInputManagerSceneOptions {
  controlManager: Hs2dControlInputManager;
  screenWidth?: number;
  screenHeight?: number;
}

export class Hs2dControlInputManagerScene extends Hs2dOverlayScene {
  private selectedPlayerIndex = 0;
  private readonly titleFont = createGameFont(30, true);
  private readonly bodyFont = createGameFont(19);
  private readonly controlManager: Hs2dControlInputManager;

  constructor(private readonly options: Hs2dControlInputManagerSceneOptions) {
    super({ pauseBelow: false });
    this.controlManager = options.controlManager;
  }

  override update(_deltaMs: number, inputs: GameInput[]): void {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release || input.held) continue;
      if (input.isButton('up')) this.selectedPlayerIndex = Math.max(0, this.selectedPlayerIndex - 1);
      if (input.isButton('down')) this.selectedPlayerIndex = Math.min(3, this.selectedPlayerIndex + 1);
      if (input.isButton('ok')) this.selectPlayerSlot();
      if (input.isButton('back') && this.game) this.game.popScene();
    }
  }

  override render(screen: GameScreen): void {
    const players = this.controlManager.getPlayers();
    const screenWidth = this.options.screenWidth ?? 1280;
    const panelWidth = Math.min(450, Math.max(360, screenWidth - 96));
    const x = Math.max(48, Math.floor((screenWidth - panelWidth) / 2));
    const y = 76;
    screen.DrawRect(x, y, panelWidth, 390, 0x020617dd);
    screen.DrawText('Controllers', x + 24, y + 28, 0xffffffff, this.titleFont);
    for (let index = 0; index < 4; index++) {
      let player: Hs2dControlPlayer | undefined = undefined;
      for (let i = 0; i < players.length; i++) {
        if (players[i].playerIndex === index) {
          player = players[i];
          break;
        }
      }
      const top = y + 86 + index * 62;
      screen.DrawRect(x + 24, top, panelWidth - 52, 46, index === this.selectedPlayerIndex ? 0x1d4ed8ff : 0x0f172aff);
      screen.DrawText('P' + String(index + 1) + '  ' + (player ? player.label : 'Open'), x + 42, top + 13, 0xe2e8f0ff, this.bodyFont);
    }
  }

  override getHs2dDebugSnapshot(): unknown {
    return {
      controllerPairing: this.controlManager.getPairingState(),
      selectedPlayerIndex: this.selectedPlayerIndex,
    };
  }

  private selectPlayerSlot(): void {
    if (__WEB__) {
      this.controlManager.openControllerPopup(this.selectedPlayerIndex);
      return;
    }
    this.controlManager.removePlayer(this.selectedPlayerIndex);
  }
}
