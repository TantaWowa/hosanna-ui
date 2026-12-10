import { Hs2dGame } from '@hs-src/hosanna-game/hosanna2d/game/Hs2dGame';
import { GuessingScene } from '@hs-src/app/GuessingScene';

export class StarterGame extends Hs2dGame {
  constructor() {
    super();
    this.replaceScene(new GuessingScene({ viewportWidth: 1920, viewportHeight: 1080 }));
  }
}
