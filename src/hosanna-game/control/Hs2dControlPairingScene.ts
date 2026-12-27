import type { GameInput } from '../core/GameInput';
import { createGameFont } from '../core/GameFont';
import type { GameScreen } from '../core/types';
import type { Hs2dGame } from '../hosanna2d/game/Hs2dGame';
import { Hs2dOverlayScene } from '../hosanna2d/game/Hs2dOverlayScene';
import { Hs2dControlInputManager } from './Hs2dControlInputManager';
import type { Hs2dControlPlayer } from './Hs2dControlProtocol';
import { createHs2dQrMatrix } from './Hs2dQrCode';

/** Keep this constructor as one object so HSC's cross-module scene factory has the same ABI. */
export interface Hs2dControlPairingSceneOptions {
  controlManager: Hs2dControlInputManager;
  onDone?: () => void;
  clearColor?: number;
}

export class Hs2dControlPairingScene extends Hs2dOverlayScene {
  private selectedPlayerIndex = 0;
  private readonly titleFont = createGameFont(38, true);
  private readonly bodyFont = createGameFont(22);
  private readonly smallFont = createGameFont(17);
  private readonly controlManager: Hs2dControlInputManager;
  private urlLogElapsedMs = 0;
  private lastLoggedUrl = '';

  constructor(private readonly options: Hs2dControlPairingSceneOptions) {
    super({ pauseBelow: true });
    this.controlManager = options.controlManager;
  }

  override onEnter(game: Hs2dGame): void {
    super.onEnter(game);
    this.controlManager.start();
    this.logControllerUrl(true);
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.urlLogElapsedMs += deltaMs;
    if (this.urlLogElapsedMs >= 3000) {
      this.logControllerUrl(false);
    }
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      if (input.release || input.held) continue;
      if (input.isButton('up')) this.selectedPlayerIndex = Math.max(0, this.selectedPlayerIndex - 1);
      if (input.isButton('down')) this.selectedPlayerIndex = Math.min(3, this.selectedPlayerIndex + 1);
      if (input.isButton('ok')) this.selectPlayerSlot();
      if (input.isButton('back') || input.isButton('play')) this.close();
    }
  }

  override render(screen: GameScreen): void {
    screen.Clear(this.options.clearColor ?? 0x07111fff);
    const pairingUrl = this.controlManager.getPairingUrl();
    const screenWidth = screen.GetWidth?.() ?? 1280;
    const screenHeight = screen.GetHeight?.() ?? 720;
    const marginX = screenWidth >= 1600 ? 72 : 48;
    const titleY = screenHeight >= 900 ? 70 : 44;
    const bodyY = titleY + 54;
    const qrX = marginX + 8;
    const qrY = screenHeight >= 900 ? 190 : 148;
    const moduleSize = screenHeight >= 900 ? 10 : 7;
    const qrSize = this.drawQr(screen, pairingUrl, qrX, qrY, moduleSize);
    const playersX = Math.min(qrX + qrSize + 110, Math.max(qrX + qrSize + 32, screenWidth - 650));
    const playersY = qrY + 2;

    screen.DrawText('Pair Controllers', marginX, titleY, 0xffffffff, this.titleFont);
    screen.DrawText('Scan with an iPhone, or open from the game debugger.', marginX, bodyY, 0xcbd5e1ff, this.bodyFont);
    this.drawPairingUrl(screen, pairingUrl, marginX, qrY + qrSize + 24, Math.min(qrSize + 180, screenWidth - marginX * 2));
    this.drawPlayers(screen, playersX, playersY);
    let selectAction = 'remove';
    if (__WEB__) {
      selectAction = 'open controller';
    }
    screen.DrawText('Up/Down choose slot  OK ' + selectAction + '  Back close', playersX, playersY + 328, 0x94a3b8ff, this.smallFont);
  }

  override getHs2dDebugSnapshot(): unknown {
    return {
      controllerPairing: this.controlManager.getPairingState(),
      selectedPlayerIndex: this.selectedPlayerIndex,
    };
  }

  private close(): void {
    if (this.options.onDone) {
      this.options.onDone();
      return;
    }
    if (this.game) {
      this.game.popScene();
    }
  }

  private selectPlayerSlot(): void {
    if (__WEB__) {
      this.controlManager.openControllerPopup(this.selectedPlayerIndex);
      return;
    }
    this.controlManager.removePlayer(this.selectedPlayerIndex);
  }

  private logControllerUrl(force: boolean): void {
    const url = this.controlManager.getPairingUrl();
    if (!force && url === this.lastLoggedUrl && this.urlLogElapsedMs < 3000) {
      return;
    }
    this.urlLogElapsedMs = 0;
    this.lastLoggedUrl = url;
    console.warn('[Hs2dControls] COPY CONTROLLER URL: ' + url);
  }

  private drawQr(screen: GameScreen, value: string, x: number, y: number, moduleSize: number): number {
    const matrix = createHs2dQrMatrix(value);
    const quiet = moduleSize * 4;
    const size = matrix.size * moduleSize + quiet * 2;
    screen.DrawRect(x, y, size, size, 0xffffffff);
    for (let row = 0; row < matrix.size; row++) {
      for (let col = 0; col < matrix.size; col++) {
        if (matrix.modules[row][col]) {
          screen.DrawRect(x + quiet + col * moduleSize, y + quiet + row * moduleSize, moduleSize, moduleSize, 0x020617ff);
        }
      }
    }
    return size;
  }

  private drawPairingUrl(screen: GameScreen, value: string, x: number, y: number, width: number): void {
    const lineHeight = 24;
    const lines = this.wrapUrl(value, Math.max(20, Math.floor((width - 32) / 9)));
    const height = 22 + lines.length * lineHeight;
    screen.DrawRect(x, y, width, height, 0x0f172aff);
    screen.DrawText('Controller URL', x + 16, y + 8, 0x94a3b8ff, this.smallFont);
    for (let i = 0; i < lines.length; i++) {
      screen.DrawText(lines[i], x + 16, y + 30 + i * lineHeight, 0xf8fafcff, this.smallFont);
    }
  }

  private wrapUrl(value: string, maxChars: number): string[] {
    if (value.length <= maxChars) {
      return [value];
    }
    const lines: string[] = [];
    let remaining = value;
    while (remaining.length > maxChars) {
      let splitAt = maxChars;
      for (let i = maxChars; i > Math.max(0, maxChars - 18); i--) {
        const char = remaining.charAt(i);
        if (char === '/' || char === '?' || char === '&' || char === '-' || char === '=') {
          splitAt = i + 1;
          break;
        }
      }
      lines.push(remaining.substring(0, splitAt));
      remaining = remaining.substring(splitAt);
    }
    if (remaining.length > 0) {
      lines.push(remaining);
    }
    return lines;
  }

  private drawPlayers(screen: GameScreen, x: number, y: number): void {
    const players = this.controlManager.getPlayers();
    screen.DrawText('Players', x, y - 44, 0xffffffff, this.titleFont);
    for (let index = 0; index < 4; index++) {
      let player: Hs2dControlPlayer | undefined = undefined;
      for (let i = 0; i < players.length; i++) {
        if (players[i].playerIndex === index) {
          player = players[i];
          break;
        }
      }
      const top = y + index * 74;
      const isSelected = index === this.selectedPlayerIndex;
      screen.DrawRect(x, top, 560, 58, isSelected ? 0x1d4ed8ff : 0x0f172aff);
      screen.DrawRect(x + 14, top + 14, 30, 30, player?.color ?? 0x334155ff);
      const label = player ? player.label + (player.connected ? ' connected' : ' disconnected') : 'Open slot';
      screen.DrawText('P' + String(index + 1) + '  ' + label, x + 62, top + 16, 0xe2e8f0ff, this.bodyFont);
    }
  }
}
