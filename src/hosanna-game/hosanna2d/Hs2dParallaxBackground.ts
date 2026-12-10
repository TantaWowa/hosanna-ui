/* eslint-disable @hosanna-eslint/no-large-numeric-literals */
import type { GameCamera } from '../camera/GameCamera';
import type { GameBitmapSource, GameSpriteHandle } from '../core/types';
import { CompositorSurfaceLayer, type GameSceneRenderer } from '../scene';

export interface Hs2dParallaxBackgroundSpriteOptions {
  source: GameBitmapSource;
  x: number;
  y: number;
  parallaxX: number;
  z: number;
}

interface Hs2dParallaxBackgroundSprite {
  source: GameBitmapSource;
  x: number;
  y: number;
  parallaxX: number;
  z: number;
  lastX: number;
  sprite?: GameSpriteHandle;
  repeatSprite?: GameSpriteHandle;
}

export class Hs2dParallaxBackgroundLayer extends CompositorSurfaceLayer {
  private readonly sprites: Hs2dParallaxBackgroundSprite[] = [];
  private readonly screenWidth: number;

  constructor(id: string, width: number, height: number, background: GameBitmapSource, layers: Hs2dParallaxBackgroundSpriteOptions[], clearColor = 0xff050816) {
    super(id, width, height, true, clearColor);
    this.screenWidth = width;
    this.sprites.push({
      source: background,
      x: 0,
      y: 0,
      parallaxX: 0,
      z: 0,
      lastX: -999999,
    });
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      this.sprites.push({
        source: layer.source,
        x: layer.x,
        y: layer.y,
        parallaxX: layer.parallaxX,
        z: layer.z,
        lastX: -999999,
      });
    }
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    for (let i = 0; i < this.sprites.length; i++) {
      const entry = this.sprites[i];
      const region = scene.createRegion(entry.source, 0, 0, entry.source.GetWidth(), entry.source.GetHeight());
      entry.sprite = this.compositor.NewSprite(Math.round(entry.x), Math.round(entry.y), region, entry.z);
      if (entry.parallaxX > 0) {
        entry.repeatSprite = this.compositor.NewSprite(Math.round(entry.x + entry.source.GetWidth()), Math.round(entry.y), region, entry.z);
      }
      entry.lastX = Math.round(entry.x);
    }
    this.markDirty();
  }

  override update(camera: GameCamera): void {
    let didMove = false;
    for (let i = 1; i < this.sprites.length; i++) {
      const entry = this.sprites[i];
      if (!entry.sprite) {
        continue;
      }
      const nextX = entry.parallaxX > 0
        ? this.wrapX(Math.floor(entry.x - camera.x * entry.parallaxX), entry.source.GetWidth())
        : Math.round(entry.x);
      if (entry.lastX === nextX) {
        continue;
      }
      entry.sprite.MoveTo(nextX, Math.round(entry.y));
      if (entry.repeatSprite) {
        entry.repeatSprite.MoveTo(nextX + entry.source.GetWidth(), Math.round(entry.y));
        entry.repeatSprite.SetDrawableFlag(nextX + entry.source.GetWidth() < this.screenWidth);
      }
      entry.lastX = nextX;
      didMove = true;
    }
    if (didMove) {
      this.markDirty();
    }
  }

  private wrapX(x: number, sourceWidth: number): number {
    if (sourceWidth <= 0) {
      return x;
    }
    let nextX = x;
    while (nextX > 0) {
      nextX -= sourceWidth;
    }
    while (nextX <= -sourceWidth) {
      nextX += sourceWidth;
    }
    return nextX;
  }
}
