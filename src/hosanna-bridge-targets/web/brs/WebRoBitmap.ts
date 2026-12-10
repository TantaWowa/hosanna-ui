import { WebDraw2D, WebDrawableSource } from './draw2d/WebDraw2D';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoFont } from './WebRoFont';
import { WebRoByteArray } from './WebRoByteArray';

interface BitmapSize {
  width: number;
  height: number;
  AlphaEnable?: boolean;
}

interface PreloadedImage {
  image: CanvasImageSource;
  width: number;
  height: number;
}

export class WebRoBitmap extends WebBrsComponent {
  private static preloadedImages = new Map<string, PreloadedImage>();
  private readonly canvas: CanvasImageSource;
  private readonly width: number;
  private readonly height: number;
  private readonly draw2d?: WebDraw2D;
  private alphaEnabled = false;

  constructor(uriOrSize: string | BitmapSize) {
    super('roBitmap');

    if (typeof uriOrSize === 'string') {
      const image = WebRoBitmap.preloadedImages.get(uriOrSize);
      if (!image) {
        throw new Error(`WebRoBitmap image "${uriOrSize}" was not preloaded`);
      }
      this.canvas = image.image;
      this.width = image.width;
      this.height = image.height;
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = uriOrSize.width;
    canvas.height = uriOrSize.height;
    this.canvas = canvas;
    this.width = uriOrSize.width;
    this.height = uriOrSize.height;
    this.alphaEnabled = uriOrSize.AlphaEnable ?? false;
    const context = canvas.getContext('2d');
    if (context) {
      this.draw2d = new WebDraw2D(context, 'rgba');
      this.draw2d.SetAlphaEnable(this.alphaEnabled);
    }
  }

  static setPreloadedImage(uri: string, image: CanvasImageSource, width: number, height: number): void {
    WebRoBitmap.preloadedImages.set(uri, { image, width, height });
  }

  static clearPreloadedImages(): void {
    WebRoBitmap.preloadedImages.clear();
  }

  GetWidth(): number {
    return this.width;
  }

  GetHeight(): number {
    return this.height;
  }

  GetPng(x: number, y: number, width: number, height: number): WebRoByteArray {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('WebRoBitmap.GetPng requires a 2D canvas context');
    }
    context.drawImage(this.canvas, x, y, width, height, 0, 0, width, height);
    const encoded = canvas.toDataURL('image/png').split(',')[1];
    return new WebRoByteArray(Uint8Array.from(atob(encoded), character => character.charCodeAt(0)));
  }

  getCanvas(): CanvasImageSource {
    return this.canvas;
  }

  getDrawSource() {
    return {
      image: this.canvas,
      sx: 0,
      sy: 0,
      sw: this.width,
      sh: this.height,
    };
  }

  Clear(color?: number): void {
    this.draw2d?.Clear(color);
  }

  DrawObject(x: number, y: number, source: WebDrawableSource): boolean {
    return this.draw2d?.DrawObject(x, y, source) ?? false;
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: WebDrawableSource): boolean {
    return this.draw2d?.DrawScaledObject(x, y, scaleX, scaleY, source) ?? false;
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    return this.draw2d?.DrawRect(x, y, width, height, color) ?? false;
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: WebDrawableSource): boolean {
    return this.draw2d?.DrawRotatedObject(x, y, angle, source) ?? false;
  }

  DrawText(text: string, x: number, y: number, color: number, font: WebRoFont): boolean {
    return this.draw2d?.DrawText(text, x, y, color, font) ?? false;
  }

  Finish(): void {
    this.draw2d?.Finish();
  }

  SetAlphaEnable(enabled: boolean): void {
    this.alphaEnabled = enabled;
    this.draw2d?.SetAlphaEnable(enabled);
  }

  GetAlphaEnable(): boolean {
    return this.draw2d?.GetAlphaEnable() ?? this.alphaEnabled;
  }
}

(globalThis as unknown as { WebRoBitmap?: typeof WebRoBitmap }).WebRoBitmap = WebRoBitmap;
