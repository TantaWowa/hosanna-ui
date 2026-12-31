import { WebDraw2D, WebDrawableSource } from './draw2d/WebDraw2D';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoFont } from './WebRoFont';
import { WebRoMessagePort } from './WebRoMessagePort';
import { WebRoCompositor } from './WebRoCompositor';
import { WEB_RO_CONTROL_CODES, WebRoUniversalControlEvent } from './WebRoUniversalControlEvent';

export class WebRoScreen extends WebBrsComponent {
  private readonly visibleCanvas: HTMLCanvasElement;
  private readonly visibleContext: CanvasRenderingContext2D;
  private readonly backBuffer: HTMLCanvasElement;
  private readonly draw2d: WebDraw2D;
  private readonly compositor: WebRoCompositor;
  private messagePort?: WebRoMessagePort;
  private readonly keyDownListener = (event: KeyboardEvent) => this.handleKeyEvent(event, false);
  private readonly keyUpListener = (event: KeyboardEvent) => this.handleKeyEvent(event, true);

  constructor(width = 1280, height = 720, rootOrCanvas?: HTMLElement | HTMLCanvasElement) {
    super('roScreen');

    this.visibleCanvas = this.resolveVisibleCanvas(rootOrCanvas);
    this.visibleCanvas.id ||= 'hsGameCanvas';
    this.visibleCanvas.width = width;
    this.visibleCanvas.height = height;

    const visibleContext = this.visibleCanvas.getContext('2d');
    if (!visibleContext) {
      throw new Error('WebRoScreen could not create a visible 2D context');
    }
    this.visibleContext = visibleContext;

    this.backBuffer = document.createElement('canvas');
    this.backBuffer.width = width;
    this.backBuffer.height = height;
    const backContext = this.backBuffer.getContext('2d');
    if (!backContext) {
      throw new Error('WebRoScreen could not create a back-buffer 2D context');
    }
    this.draw2d = new WebDraw2D(backContext, 'rgba');
    // Hosanna's game screen composes transparent sprite and terrain layers.
    // Keep that explicit instead of inheriting roBitmap's replacement default.
    this.draw2d.SetAlphaEnable(true);
    this.compositor = new WebRoCompositor();
    this.compositor.SetDrawTo(this, 0x000000ff);

    window.addEventListener('keydown', this.keyDownListener);
    window.addEventListener('keyup', this.keyUpListener);
  }

  SetMessagePort(port: WebRoMessagePort): void {
    this.messagePort = port;
  }

  GetMessagePort(): WebRoMessagePort | undefined {
    return this.messagePort;
  }

  getDrawContext(): CanvasRenderingContext2D {
    return this.backBuffer.getContext('2d')!;
  }

  SwapBuffers(): void {
    this.visibleContext.drawImage(this.backBuffer, 0, 0);
  }

  GetCompositor(): WebRoCompositor {
    return this.compositor;
  }

  Present(): void {
    this.SwapBuffers();
  }

  Close(): void {
    window.removeEventListener('keydown', this.keyDownListener);
    window.removeEventListener('keyup', this.keyUpListener);
  }

  Clear(color?: number): void {
    this.draw2d.Clear(color);
  }

  DrawObject(x: number, y: number, source: WebDrawableSource): boolean {
    return this.draw2d.DrawObject(x, y, source);
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: WebDrawableSource): boolean {
    return this.draw2d.DrawScaledObject(x, y, scaleX, scaleY, source);
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: WebDrawableSource): boolean {
    return this.draw2d.DrawRotatedObject(x, y, angle, source);
  }

  DrawText(text: string, x: number, y: number, color: number, font: WebRoFont): boolean {
    return this.draw2d.DrawText(text, x, y, color, font);
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    return this.draw2d.DrawRect(x, y, width, height, color);
  }

  Finish(): void {
    this.draw2d.Finish();
  }

  GetWidth(): number {
    return this.draw2d.GetWidth();
  }

  GetHeight(): number {
    return this.draw2d.GetHeight();
  }

  SetAlphaEnable(enabled: boolean): void {
    this.draw2d.SetAlphaEnable(enabled);
  }

  GetAlphaEnable(): boolean {
    return this.draw2d.GetAlphaEnable();
  }

  private resolveVisibleCanvas(rootOrCanvas?: HTMLElement | HTMLCanvasElement): HTMLCanvasElement {
    if (rootOrCanvas && typeof (rootOrCanvas as HTMLCanvasElement).getContext === 'function') {
      return rootOrCanvas as HTMLCanvasElement;
    }

    const canvas = document.createElement('canvas');
    if (rootOrCanvas && typeof rootOrCanvas.appendChild === 'function') {
      rootOrCanvas.appendChild(canvas);
    }
    return canvas;
  }

  private handleKeyEvent(event: KeyboardEvent, isRelease: boolean): void {
    const baseCode = WEB_RO_CONTROL_CODES[event.key];
    if (baseCode === undefined || !this.messagePort) {
      return;
    }

    event.preventDefault();
    const code = isRelease ? baseCode + 100 : event.repeat ? baseCode + 1000 : baseCode;
    this.messagePort.pushMessage(new WebRoUniversalControlEvent(code));
  }
}
