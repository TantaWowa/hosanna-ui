import { WebDrawableSource } from './draw2d/WebDraw2D';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoBitmap } from './WebRoBitmap';

export class WebRoRegion extends WebBrsComponent implements WebDrawableSource {
  private offsetX = 0;
  private offsetY = 0;
  private pretranslationX = 0;
  private pretranslationY = 0;
  private wrap = false;
  private collisionType = 0;
  private timeMs = 16;
  private collisionRectangle?: { x: number; y: number; width: number; height: number };
  private collisionCircle?: { x: number; y: number; radius: number };

  constructor(
    private readonly bitmap: WebRoBitmap,
    private readonly x: number,
    private readonly y: number,
    private width: number,
    private height: number
  ) {
    super('roRegion');
  }

  GetWidth(): number {
    return this.width;
  }

  GetHeight(): number {
    return this.height;
  }

  SetOffset(x: number, y: number): void {
    this.offsetX = x;
    this.offsetY = y;
  }

  Offset(x: number, y: number, width = 0, height = 0): void {
    this.offsetX += x;
    this.offsetY += y;
    this.width += width;
    this.height += height;
  }

  GetOffset(): { x: number; y: number } {
    return { x: this.offsetX, y: this.offsetY };
  }

  SetPretranslation(x: number, y: number): void {
    this.pretranslationX = x;
    this.pretranslationY = y;
  }

  GetPretranslation(): { x: number; y: number } {
    return { x: this.pretranslationX, y: this.pretranslationY };
  }

  SetWrap(wrap: boolean): void {
    this.wrap = wrap;
  }

  GetWrap(): boolean {
    return this.wrap;
  }

  SetTime(time: number): void {
    this.timeMs = time;
  }

  GetTime(): number {
    return this.timeMs;
  }

  SetCollisionType(type: number): void {
    this.collisionType = type;
  }

  GetCollisionType(): number {
    return this.collisionType;
  }

  SetCollisionRectangle(x: number, y: number, width: number, height: number): void {
    this.collisionRectangle = { x, y, width, height };
    this.collisionType = 1;
  }

  SetCollisionCircle(x: number, y: number, radius: number): void {
    this.collisionCircle = { x, y, radius };
    this.collisionType = 2;
  }

  getBitmap(): WebRoBitmap {
    return this.bitmap;
  }

  getSourceRect(): { x: number; y: number; width: number; height: number } {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }

  getCollisionBounds(): { x: number; y: number; width: number; height: number } {
    if (this.collisionType === 1 && this.collisionRectangle) {
      return { ...this.collisionRectangle };
    }
    if (this.collisionType === 2 && this.collisionCircle) {
      return {
        x: this.collisionCircle.x - this.collisionCircle.radius,
        y: this.collisionCircle.y - this.collisionCircle.radius,
        width: this.collisionCircle.radius * 2,
        height: this.collisionCircle.radius * 2,
      };
    }
    return { x: 0, y: 0, width: this.width, height: this.height };
  }

  getDrawSource() {
    return {
      image: this.bitmap.getCanvas(),
      sx: this.x + this.offsetX,
      sy: this.y + this.offsetY,
      sw: this.width,
      sh: this.height,
      dx: this.pretranslationX,
      dy: this.pretranslationY,
    };
  }
}
