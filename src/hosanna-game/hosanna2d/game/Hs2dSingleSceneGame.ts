import { Hs2dGame } from './Hs2dGame';
import type { Hs2dScene } from './Hs2dScene';

export class Hs2dSingleSceneGame extends Hs2dGame {
  constructor(scene: Hs2dScene) {
    super();
    this.replaceScene(scene);
  }
}
