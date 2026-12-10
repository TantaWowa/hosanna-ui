import { Hs2dScene } from './Hs2dScene';

export interface Hs2dOverlaySceneOptions {
  pauseBelow?: boolean;
}

export abstract class Hs2dOverlayScene extends Hs2dScene {
  readonly pauseBelow: boolean;

  constructor(options: Hs2dOverlaySceneOptions = {}) {
    super();
    this.pauseBelow = options.pauseBelow !== false;
  }
}
