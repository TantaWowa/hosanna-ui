import type { GameInput } from '../../core/GameInput';
import type { GameController, GameScreen } from '../../core/types';
import { Hs2dScene } from './Hs2dScene';

export class Hs2dControllerScene extends Hs2dScene {
  constructor(private readonly controller: GameController) {
    super();
  }

  override update(deltaMs: number, inputs: GameInput[]): void {
    this.controller.update(deltaMs, inputs);
  }

  override render(screen: GameScreen): void {
    this.controller.render(screen);
  }

  override shouldPlayDefaultMusic(): boolean {
    if (this.controller.shouldPlayDefaultMusic) {
      return this.controller.shouldPlayDefaultMusic();
    }
    return true;
  }

  override isCollisionDebugRenderingHandled(): boolean {
    if (this.controller.isCollisionDebugRenderingHandled) {
      return this.controller.isCollisionDebugRenderingHandled();
    }
    return false;
  }

  override getHs2dDebugSnapshot(): unknown {
    if (this.controller.getHs2dDebugSnapshot) {
      return this.controller.getHs2dDebugSnapshot();
    }
    return undefined;
  }

  override dispose(): void {
    if (this.controller.dispose) {
      this.controller.dispose();
    }
  }
}
