export class GameCanvas<TBitmap = unknown> {
  bitmap: TBitmap;
  offset_x = 0;
  offset_y = 0;
  scale_x = 1;
  scale_y = 1;
  private width: number;
  private height: number;

  constructor(options: { bitmap: TBitmap; width: number; height: number }) {
    this.bitmap = options.bitmap;
    this.width = options.width;
    this.height = options.height;
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  setOffset(x: number, y: number): void {
    this.offset_x = x;
    this.offset_y = y;
  }

  setScale(x: number, y: number): void {
    this.scale_x = x;
    this.scale_y = y;
  }

  getWidth(): number {
    return this.width;
  }

  getHeight(): number {
    return this.height;
  }

  getOffset(): { x: number; y: number } {
    return { x: this.offset_x, y: this.offset_y };
  }

  getScale(): { x: number; y: number } {
    return { x: this.scale_x, y: this.scale_y };
  }
}
