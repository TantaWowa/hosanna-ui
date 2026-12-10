import type { GameInput } from '../../core/GameInput';
import type { GameScreen } from '../../core/types';
import type { Hs2dGame } from './Hs2dGame';

export abstract class Hs2dScene {
  /** The owning game; set by the default onEnter. Overrides should call super.onEnter(game). */
  protected game: Hs2dGame | undefined;

  onEnter(game: Hs2dGame): void {
    this.game = game;
  }

  onExit(_game: Hs2dGame): void {
  }

  update(_deltaMs: number, _inputs: GameInput[]): void {
  }

  render(_screen: GameScreen): void {
  }

  /** Game-specific debug summary surfaced through the remote debug bridge. */
  getDebugSnapshot?(): Record<string, unknown>;

  getHs2dDebugSnapshot?(): unknown;

  shouldPlayDefaultMusic?(): boolean;

  isCollisionDebugRenderingHandled?(): boolean;

  dispose(): void {
  }
}
