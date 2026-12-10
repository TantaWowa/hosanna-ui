import { colorToRgba } from '@hs-src/hosanna-game/color';
import { createGameFont } from '@hs-src/hosanna-game/core/GameFont';
import type { GameInput } from '@hs-src/hosanna-game/core/GameInput';
import type { GameScreen } from '@hs-src/hosanna-game/core/types';
import { Hs2dWorld } from '@hs-src/hosanna-game/hosanna2d/Hs2dWorld';
import { Hs2dLevelScene, type Hs2dLevelSceneOptions } from '@hs-src/hosanna-game/hosanna2d/game/Hs2dLevelScene';
import { NumberGame } from '@hs-src/app/NumberGame';

export class GuessingScene extends Hs2dLevelScene {
  private readonly white = colorToRgba('#FFFFFF');
  private readonly muted = colorToRgba('#C8D3E5');
  private readonly accent = colorToRgba('#8AE4C2');
  private readonly model = new NumberGame();
  private readonly titleFont = createGameFont(64, true);
  private readonly bodyFont = createGameFont(36);
  private readonly numberFont = createGameFont(120, true);
  private guessText = '5';
  private scoreText = 'Score: 0';

  constructor(options: Hs2dLevelSceneOptions) {
    super(options);
  }

  protected override buildWorld(): Hs2dWorld {
    return Hs2dWorld.create({
      viewportWidth: this.screenWidth,
      viewportHeight: this.screenHeight,
      worldWidth: this.screenWidth,
      worldHeight: this.screenHeight,
      clearColor: 0x101827ff,
    }).addHud(this);
  }

  protected override handleInputs(inputs: GameInput[]): boolean {
    for (const input of inputs) {
      if (input.release) continue;
      if (input.isButton('left')) this.model.move(-1);
      if (input.isButton('right')) this.model.move(1);
      if (input.isButton('ok') && !input.held) this.model.submit();
    }
    if (inputs.length > 0) {
      this.guessText = String(this.model.guess);
      this.scoreText = 'Score: ' + String(this.model.score);
    }
    return false;
  }

  override drawHud(screen: GameScreen): void {
    this.drawCachedText(screen, 'title', '__APP_DISPLAY_NAME__', 160, 150, this.white, this.titleFont);
    this.drawCachedText(screen, 'help', 'Left / Right: choose a number. OK / Enter: submit.', 160, 280, this.muted, this.bodyFont);
    this.drawCachedText(screen, 'guess', this.guessText, 160, 400, this.accent, this.numberFont);
    this.drawCachedText(screen, 'hint', this.model.message, 160, 600, this.white, this.bodyFont);
    this.drawCachedText(screen, 'score', this.scoreText, 160, 710, this.accent, this.bodyFont);
  }

  override dispose(): void {
    this.world?.dispose();
    this.world = undefined;
    super.dispose();
  }
}
