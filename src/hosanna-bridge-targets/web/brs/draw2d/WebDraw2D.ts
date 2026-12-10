import { WebRoFont } from '../WebRoFont';

export interface WebDrawSource {
  image: CanvasImageSource;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx?: number;
  dy?: number;
}

export interface WebDrawableSource {
  GetWidth(): number;
  GetHeight(): number;
  getDrawSource(): WebDrawSource;
}

type WebDraw2DColorFormat = 'argb' | 'rgba';

function colorToCss(color: number, format: WebDraw2DColorFormat): string {
  const a = format === 'rgba' ? color & 0xff : (color >>> 24) & 0xff;
  const r = format === 'rgba' ? (color >>> 24) & 0xff : (color >>> 16) & 0xff;
  const g = format === 'rgba' ? (color >>> 16) & 0xff : (color >>> 8) & 0xff;
  const b = format === 'rgba' ? (color >>> 8) & 0xff : color & 0xff;
  return `rgba(${r}, ${g}, ${b}, ${a / 255})`;
}

export class WebDraw2D {
  private alphaEnabled = false;

  constructor(private readonly context: CanvasRenderingContext2D, private readonly colorFormat: WebDraw2DColorFormat = 'argb') {
  }

  Clear(color?: number): void {
    const width = this.GetWidth();
    const height = this.GetHeight();
    if (color === undefined) {
      this.context.clearRect(0, 0, width, height);
      return;
    }

    this.context.save();
    this.context.clearRect(0, 0, width, height);
    if (alphaChannel(color, this.colorFormat) !== 0) {
      this.context.fillStyle = colorToCss(color, this.colorFormat);
      this.context.fillRect(0, 0, width, height);
    }
    this.context.restore();
  }

  DrawObject(x: number, y: number, source: WebDrawableSource): boolean {
    return this.drawSource(x, y, source.GetWidth(), source.GetHeight(), source);
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: WebDrawableSource): boolean {
    return this.drawSource(x, y, source.GetWidth() * scaleX, source.GetHeight() * scaleY, source);
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: WebDrawableSource): boolean {
    const drawSource = source.getDrawSource();
    const drawX = x + (drawSource.dx ?? 0);
    const drawY = y + (drawSource.dy ?? 0);
    const width = source.GetWidth();
    const height = source.GetHeight();
    this.context.save();
    this.context.translate(drawX + width / 2, drawY + height / 2);
    this.context.rotate(angle * Math.PI / 180);
    if (!this.alphaEnabled) {
      this.context.clearRect(-width / 2, -height / 2, width, height);
    }
    this.context.drawImage(
      drawSource.image,
      drawSource.sx,
      drawSource.sy,
      drawSource.sw,
      drawSource.sh,
      -width / 2,
      -height / 2,
      width,
      height
    );
    this.context.restore();
    return true;
  }

  DrawText(text: string, x: number, y: number, color: number, font: WebRoFont): boolean {
    this.context.save();
    this.context.fillStyle = colorToCss(color, this.colorFormat);
    this.context.font = font.toFontString();
    this.context.textBaseline = 'alphabetic';
    this.context.fillText(text, x, y + font.GetAscent());
    this.context.restore();
    return true;
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    this.context.save();
    // Roku disables source-alpha blending when SetAlphaEnable(false) is set on
    // the destination. Clear the rectangle first so Canvas stores the source
    // RGBA exactly, including fully transparent replacement pixels.
    if (!this.alphaEnabled) {
      this.context.clearRect(x, y, width, height);
    }
    this.context.fillStyle = colorToCss(color, this.colorFormat);
    this.context.fillRect(x, y, width, height);
    this.context.restore();
    return true;
  }

  Finish(): void {
  }

  GetWidth(): number {
    return this.context.canvas.width;
  }

  GetHeight(): number {
    return this.context.canvas.height;
  }

  SetAlphaEnable(enabled: boolean): void {
    this.alphaEnabled = enabled;
  }

  GetAlphaEnable(): boolean {
    return this.alphaEnabled;
  }

  private drawSource(x: number, y: number, width: number, height: number, source: WebDrawableSource): boolean {
    const drawSource = source.getDrawSource();
    const offsetX = (drawSource.dx ?? 0) * (width / source.GetWidth());
    const offsetY = (drawSource.dy ?? 0) * (height / source.GetHeight());
    if (width < 0 || height < 0) {
      const targetWidth = Math.abs(width);
      const targetHeight = Math.abs(height);
      this.context.save();
      this.context.translate(x + offsetX, y + offsetY);
      this.context.scale(width < 0 ? -1 : 1, height < 0 ? -1 : 1);
      if (!this.alphaEnabled) {
        this.context.clearRect(0, 0, targetWidth, targetHeight);
      }
      this.context.drawImage(
        drawSource.image,
        drawSource.sx,
        drawSource.sy,
        drawSource.sw,
        drawSource.sh,
        0,
        0,
        targetWidth,
        targetHeight
      );
      this.context.restore();
      return true;
    }
    const targetX = x + offsetX;
    const targetY = y + offsetY;
    if (!this.alphaEnabled) {
      this.context.clearRect(targetX, targetY, width, height);
    }
    this.context.drawImage(
      drawSource.image,
      drawSource.sx,
      drawSource.sy,
      drawSource.sw,
      drawSource.sh,
      targetX,
      targetY,
      width,
      height
    );
    return true;
  }
}

function alphaChannel(color: number, format: WebDraw2DColorFormat): number {
  return format === 'rgba' ? color & 0xff : (color >>> 24) & 0xff;
}
