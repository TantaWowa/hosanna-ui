import type { Hs2dBitmapTextDrawOptions, Hs2dTextRenderer, Hs2dTextTarget } from './Hs2dTextRenderer';

export interface Hs2dTextSpriteCamera {
  x: number;
  y: number;
  toScreenX?: (worldX: number) => number;
  toScreenY?: (worldY: number) => number;
}

export interface Hs2dTextSpriteOptions extends Hs2dBitmapTextDrawOptions {
  visible?: boolean;
}

export class Hs2dTextSprite {
  private x: number;
  private y: number;
  private isWorldPosition = false;
  private isVisible: boolean;

  constructor(
    private readonly renderer: Hs2dTextRenderer,
    private readonly options: Hs2dTextSpriteOptions,
  ) {
    this.x = options.x;
    this.y = options.y;
    this.isVisible = options.visible !== false;
  }

  setPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.isWorldPosition = false;
  }

  setWorldPosition(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.isWorldPosition = true;
  }

  setVisible(isVisible: boolean): void {
    this.isVisible = isVisible;
  }

  setText(text: string): void {
    this.options.text = text;
  }

  setColor(color: number): void {
    this.options.color = color;
  }

  setCacheKey(cacheKey: string): void {
    this.options.cacheKey = cacheKey;
  }

  /** @hotPath — drawn per label per frame; must not allocate. */
  draw(target: Hs2dTextTarget, camera?: Hs2dTextSpriteCamera): void {
    if (!this.isVisible) {
      return;
    }
    let drawX = this.x;
    let drawY = this.y;
    if (this.isWorldPosition && camera) {
      drawX = camera.toScreenX ? camera.toScreenX(this.x) : this.x - camera.x;
      drawY = camera.toScreenY ? camera.toScreenY(this.y) : this.y - camera.y;
    }
    this.drawAt(target, drawX, drawY);
  }

  drawAt(target: Hs2dTextTarget, x: number, y: number): void {
    if (!this.isVisible) {
      return;
    }
    this.renderer.drawCachedBitmapText(
      target,
      this.options.cacheKey ?? this.options.key ?? this.options.text,
      this.options.text,
      x,
      y,
      this.options.color,
      this.options.font,
      this.options.cacheKey ?? this.options.key ?? this.options.text
    );
  }

  dispose(): void {
    this.setVisible(false);
  }
}
