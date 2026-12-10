import { GameCamera, type GameCameraBounds, type GameCameraOptions } from './GameCamera';

export class Hs2dCamera extends GameCamera {
  constructor(options?: GameCameraOptions) {
    super(options);
  }

  setPosition(x: number, y: number): this {
    this.x = x;
    this.y = y;
    return this;
  }

  moveBy(dx: number, dy: number): this {
    this.x += dx;
    this.y += dy;
    return this;
  }

  setScale(scale: number): this {
    this.scale = scale;
    return this;
  }

  setViewport(width: number, height: number): this {
    this.viewportWidth = width;
    this.viewportHeight = height;
    return this;
  }

  screenToWorldX(screenX: number): number {
    return this.x + this.screenPixelsToWorld(screenX);
  }

  screenToWorldY(screenY: number): number {
    return this.y + this.screenPixelsToWorld(screenY);
  }

  screenPixelsToWorld(screenPixels: number): number {
    return screenPixels / this.safeScale();
  }

  worldPixelsToScreen(worldPixels: number): number {
    return worldPixels * this.scale;
  }

  clampToWorld(bounds: GameCameraBounds): this {
    this.clampToBounds(bounds);
    return this;
  }

  private safeScale(): number {
    if (this.scale < 0.1) return 0.1;
    return this.scale;
  }
}
