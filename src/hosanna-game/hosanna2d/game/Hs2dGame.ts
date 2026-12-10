import type { GameInput } from '../../core/GameInput';
import type { GameController, GameScreen } from '../../core/types';
import { Hs2dOverlayScene } from './Hs2dOverlayScene';
import type { Hs2dScene } from './Hs2dScene';

export class Hs2dGame implements GameController {
  private readonly scenes: Hs2dScene[] = [];

  replaceScene(scene: Hs2dScene): void {
    while (this.scenes.length > 0) {
      this.exitAndDisposeScene(this.scenes.pop() as Hs2dScene);
    }
    this.scenes.push(scene);
    scene.onEnter(this);
  }

  pushScene(scene: Hs2dScene): void {
    this.scenes.push(scene);
    scene.onEnter(this);
  }

  popScene(): Hs2dScene | undefined {
    const scene = this.scenes.pop();
    if (!scene) {
      return undefined;
    }
    this.exitAndDisposeScene(scene);
    return scene;
  }

  getCurrentScene(): Hs2dScene | undefined {
    return this.scenes[this.scenes.length - 1];
  }

/** @hotPath — scene-stack update; must not allocate (C2). */
  update(deltaMs: number, inputs: GameInput[]): void {
    const startIndex = this.getFirstUpdatingSceneIndex();
    // Capture the count: a scene pushed during this frame must not receive the
    // same frame's inputs (e.g. the pause press that opened it would also close
    // it again). A scene popping itself mid-frame ends the loop early instead.
    const sceneCount = this.scenes.length;
    for (let i = startIndex; i < sceneCount; i++) {
      if (i >= this.scenes.length) break;
      this.scenes[i].update(deltaMs, inputs);
    }
  }

/** @hotPath — scene-stack render; must not allocate (C2). */
  render(screen: GameScreen): void {
    for (let i = 0; i < this.scenes.length; i++) {
      this.scenes[i].render(screen);
    }
  }

  getHs2dDebugSnapshot(): unknown {
    const scene = this.getCurrentScene();
    if (scene && scene.getHs2dDebugSnapshot) {
      return scene.getHs2dDebugSnapshot();
    }
    return undefined;
  }

  shouldPlayDefaultMusic(): boolean {
    const scene = this.getCurrentScene();
    if (scene && scene.shouldPlayDefaultMusic) {
      return scene.shouldPlayDefaultMusic();
    }
    return true;
  }

  isCollisionDebugRenderingHandled(): boolean {
    const scene = this.getCurrentScene();
    if (scene && scene.isCollisionDebugRenderingHandled) {
      return scene.isCollisionDebugRenderingHandled();
    }
    return false;
  }

  dispose(): void {
    while (this.scenes.length > 0) {
      this.exitAndDisposeScene(this.scenes.pop() as Hs2dScene);
    }
  }

  private getFirstUpdatingSceneIndex(): number {
    for (let i = this.scenes.length - 1; i > 0; i--) {
      const scene = this.scenes[i];
      if (scene instanceof Hs2dOverlayScene && scene.pauseBelow) {
        return i;
      }
    }
    return 0;
  }

  private exitAndDisposeScene(scene: Hs2dScene): void {
    scene.onExit(this);
    scene.dispose();
  }
}
