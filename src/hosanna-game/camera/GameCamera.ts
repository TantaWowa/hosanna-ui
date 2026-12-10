import type { GameBitmapSource, GameCompositor, GameRegionSource, GameScreen } from '../core/types';

export interface GameCameraOptions {
  x: number;
  y: number;
  viewportWidth: number;
  viewportHeight: number;
  scale?: number;
}

export interface GameCameraBounds {
  width: number;
  height: number;
}

type RenderSurface = GameBitmapSource & {
  Clear?(color?: number): void;
  DrawObject?(x: number, y: number, source: unknown): boolean;
  DrawScaledObject?(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRotatedObject?(x: number, y: number, angle: number, source: unknown): boolean;
  DrawText?(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect?(x: number, y: number, width: number, height: number, color: number): boolean;
};

export interface GameCameraSurfaceLayerOptions {
  surface?: RenderSurface;
  source?: GameBitmapSource;
  clearColor?: number;
}

export interface GameCameraParallaxLayerOptions {
  id: string;
  layerY: number;
  layerHeight: number;
  source: GameBitmapSource;
  parallaxX: number;
  parallaxY: number;
  cameraOriginX?: number;
  cameraOriginY?: number;
  zIndex?: number;
  verticalPad?: number;
}

export interface GameCameraRendererOptions {
  createSurface?: (id: string, width: number, height: number, alphaEnabled: boolean) => RenderSurface;
  createCompositor?: (id: string) => GameCompositor;
  createRegion?: (source: GameBitmapSource, x: number, y: number, width: number, height: number) => GameRegionSource;
  sky?: GameCameraSurfaceLayerOptions;
  foreground?: GameCameraSurfaceLayerOptions;
  parallaxLayers?: readonly GameCameraParallaxLayerOptions[];
}

export interface GameCameraRenderCallbacks {
  drawForeground?: (screen: GameScreen) => void;
  drawHud?: (screen: GameScreen) => void;
}

interface CameraRenderSurface {
  id: string;
  surface: RenderSurface;
  compositor: GameCompositor;
  clearColor: number;
}

interface CameraParallaxLayer extends CameraRenderSurface {
  drawY: number;
  parallaxX: number;
  parallaxY: number;
  cameraOriginX: number;
  cameraOriginY: number;
  baseSpriteX: number;
  baseSpriteY: number;
  lastSpriteX?: number;
  lastSpriteY?: number;
  isDirty: boolean;
  sprite: ReturnType<GameCompositor['NewSprite']>;
}

export class GameCamera {
  x = 0;
  y = 0;
  viewportWidth = 0;
  viewportHeight = 0;
  scale = 1;
  private renderer?: {
    sky: CameraRenderSurface;
    foreground: CameraRenderSurface;
    parallaxLayers: CameraParallaxLayer[];
    foregroundScreen: GameScreen;
  };

  constructor(options?: GameCameraOptions) {
    if (options) {
      this.update(options);
    }
  }

  update(options: GameCameraOptions): this {
    this.x = options.x;
    this.y = options.y;
    this.viewportWidth = options.viewportWidth;
    this.viewportHeight = options.viewportHeight;
    this.scale = options.scale ?? 1;
    return this;
  }

  toScreenX(worldX: number): number {
    return (worldX - this.x) * this.scale;
  }

  toScreenY(worldY: number): number {
    return (worldY - this.y) * this.scale;
  }

  worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: this.toScreenX(worldX),
      y: this.toScreenY(worldY),
    };
  }

  toScreenSize(worldSize: number): number {
    return worldSize * this.scale;
  }

  clampToBounds(bounds: GameCameraBounds): this {
    // The visible WORLD extent is viewport/scale: clamping with raw screen
    // pixels over-restricts when zoomed in (sprites then project past the
    // viewport-sized layer surfaces) and under-restricts when zoomed out.
    // Keep this scalar: the Roku compiler lowers Math.max rest arguments via a
    // temporary spread array, and every Hs2dWorld clamps once per frame.
    let scale = this.scale;
    if (scale < 0.1) scale = 0.1;
    let maxX = bounds.width - this.viewportWidth / scale;
    let maxY = bounds.height - this.viewportHeight / scale;
    if (maxX < 0) maxX = 0;
    if (maxY < 0) maxY = 0;
    this.x = clamp(this.x, 0, maxX);
    this.y = clamp(this.y, 0, maxY);
    return this;
  }

  isRectVisible(x: number, y: number, width: number, height: number, padding = 0): boolean {
    let scale = this.scale;
    if (scale < 0.1) scale = 0.1;
    return x <= this.x + this.viewportWidth / scale + padding
      && x + width >= this.x - padding
      && y <= this.y + this.viewportHeight / scale + padding
      && y + height >= this.y - padding;
  }

  configureRenderer(options: GameCameraRendererOptions = {}): this {
    const createSurface = options.createSurface ?? createRoBitmapSurface;
    const createCompositor = options.createCompositor ?? createRoCompositor;
    const createRegion = options.createRegion ?? createRoRegion;
    const width = Math.max(1, this.viewportWidth);
    const height = Math.max(1, this.viewportHeight);
    const skySurface = options.sky?.surface ?? createSurface('sky', width, height, false);
    const foregroundSurface = options.foreground?.surface ?? createSurface('foreground', width, height, true);
    const sky = this.createSurfaceLayer('sky', skySurface, createCompositor('sky'), options.sky?.clearColor ?? 0x000000ff);
    const foreground = this.createSurfaceLayer(
      'foreground',
      foregroundSurface,
      createCompositor('foreground'),
      options.foreground?.clearColor ?? 0x00000000
    );
    const parallaxLayers = (options.parallaxLayers ?? []).map((layer) => {
      const verticalPad = layer.verticalPad ?? 48;
      const surfaceHeight = layer.layerHeight + verticalPad * 2;
      const surface = createSurface(layer.id, width, surfaceHeight, true);
      const compositor = createCompositor(layer.id);
      const clearColor = 0x00000000;
      const region = createRegion(layer.source, 0, 0, layer.source.GetWidth(), layer.source.GetHeight());
      const baseSpriteX = -480;
      const baseSpriteY = 0;
      const sprite = compositor.NewSprite(baseSpriteX, baseSpriteY, region, layer.zIndex ?? 0);
      compositor.SetDrawTo(surface, clearColor);
      return {
        id: layer.id,
        surface,
        compositor,
        clearColor,
        drawY: layer.layerY - verticalPad,
        parallaxX: layer.parallaxX,
        parallaxY: layer.parallaxY,
        cameraOriginX: layer.cameraOriginX ?? 0,
        cameraOriginY: layer.cameraOriginY ?? 0,
        baseSpriteX,
        baseSpriteY,
        isDirty: true,
        sprite,
      };
    });
    sky.compositor.SetDrawTo(sky.surface, sky.clearColor);
    if (options.sky?.source) {
      const source = options.sky.source;
      const region = createRegion(source, 0, 0, source.GetWidth(), source.GetHeight());
      sky.compositor.NewSprite(0, 0, region, 0);
    }
    foreground.compositor.SetDrawTo(foreground.surface, foreground.clearColor);
    this.renderer = {
      sky,
      foreground,
      parallaxLayers,
      foregroundScreen: new SurfaceGameScreen(foreground.surface, foreground.compositor),
    };
    return this;
  }

  getForegroundScreen(): GameScreen | undefined {
    return this.renderer?.foregroundScreen;
  }

  renderFrame(screen: GameScreen, callbacks: GameCameraRenderCallbacks = {}): void {
    if (!this.renderer) {
      callbacks.drawHud?.(screen);
      return;
    }

    this.clearSurface(this.renderer.sky);
    this.renderer.sky.compositor.Draw();
    for (let i = 0; i < this.renderer.parallaxLayers.length; i++) {
      const layer = this.renderer.parallaxLayers[i];
      this.updateParallaxLayer(layer);
      if (layer.isDirty) {
        this.clearSurface(layer);
        layer.compositor.Draw();
        layer.isDirty = false;
      }
    }
    this.clearSurface(this.renderer.foreground);
    callbacks.drawForeground?.(this.renderer.foregroundScreen);
    this.renderer.foreground.compositor.Draw();

    screen.Clear(0x000000ff);
    screen.DrawObject(0, 0, this.renderer.sky.surface);
    for (let i = 0; i < this.renderer.parallaxLayers.length; i++) {
      const layer = this.renderer.parallaxLayers[i];
      screen.DrawObject(0, layer.drawY, layer.surface);
    }
    screen.DrawObject(0, 0, this.renderer.foreground.surface);
    callbacks.drawHud?.(screen);
  }

  private createSurfaceLayer(id: string, surface: RenderSurface, compositor: GameCompositor, clearColor: number): CameraRenderSurface {
    return { id, surface, compositor, clearColor };
  }

  private clearSurface(layer: CameraRenderSurface): void {
    layer.surface.Clear?.(layer.clearColor);
    layer.compositor.SetDrawTo(layer.surface, layer.clearColor);
  }

  private updateParallaxLayer(layer: CameraParallaxLayer): void {
    const nextX = floorToInt(layer.baseSpriteX - (this.x - layer.cameraOriginX) * layer.parallaxX);
    const nextY = floorToInt(layer.baseSpriteY - (this.y - layer.cameraOriginY) * layer.parallaxY);
    if (layer.lastSpriteX === nextX && layer.lastSpriteY === nextY) {
      return;
    }
    layer.sprite.MoveTo(nextX, nextY);
    layer.lastSpriteX = nextX;
    layer.lastSpriteY = nextY;
    layer.isDirty = true;
  }

}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}

function createRoBitmapSurface(id: string, width: number, height: number, alphaEnabled: boolean): RenderSurface {
  void id;
  // @ts-expect-error - Roku roBitmap accepts a size/options associative array, but the shared CreateObject overload is narrower.
  return CreateObject<RenderSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled });
}

function createRoCompositor(id: string): GameCompositor {
  void id;
  return CreateObject<GameCompositor>('roCompositor');
}

function createRoRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}

class SurfaceGameScreen implements GameScreen {
  constructor(private readonly surface: RenderSurface, private readonly compositor: GameCompositor) {}

  Clear(color?: number): void {
    this.surface.Clear?.(color);
  }

  DrawObject(x: number, y: number, source: GameBitmapSource | GameRegionSource): boolean {
    return this.surface.DrawObject?.(x, y, source) ?? false;
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: GameBitmapSource | GameRegionSource): boolean {
    return this.surface.DrawScaledObject?.(x, y, scaleX, scaleY, source) ?? false;
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: GameBitmapSource | GameRegionSource): boolean {
    return this.surface.DrawRotatedObject?.(x, y, angle, source) ?? false;
  }

  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean {
    return this.surface.DrawText?.(text, x, y, color, font) ?? false;
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    return this.surface.DrawRect?.(x, y, width, height, color) ?? false;
  }

  GetCompositor(): GameCompositor {
    return this.compositor;
  }

  GetWidth(): number {
    return this.surface.GetWidth();
  }

  GetHeight(): number {
    return this.surface.GetHeight();
  }
}

export class GameCameraCuller {
  private left = 0;
  private top = 0;
  private right = 0;
  private bottom = 0;

  constructor(camera?: GameCameraOptions, padding = 0) {
    if (camera) {
      this.update(camera, padding);
    }
  }

  update(camera: GameCameraOptions, padding = 0): this {
    // viewportWidth/Height are screen pixels (camera contract); the culled
    // world extent is viewport/scale.
    let scale = camera.scale ?? 1;
    if (scale < 0.1) scale = 0.1;
    this.left = camera.x - padding;
    this.top = camera.y - padding;
    this.right = camera.x + camera.viewportWidth / scale + padding;
    this.bottom = camera.y + camera.viewportHeight / scale + padding;
    return this;
  }

  isRectVisible(x: number, y: number, width: number, height: number): boolean {
    return x <= this.right
      && x + width >= this.left
      && y <= this.bottom
      && y + height >= this.top;
  }

  isPointVisible(x: number, y: number, radius = 0): boolean {
    return x >= this.left - radius
      && x <= this.right + radius
      && y >= this.top - radius
      && y <= this.bottom + radius;
  }
}

export interface ParallaxLayerOptions {
  bitmap: GameBitmapSource | undefined;
  cameraX: number;
  cameraY?: number;
  screenX?: number;
  screenY?: number;
  screenWidth: number;
  screenHeight: number;
  tileWidth?: number;
  tileHeight?: number;
  scrollFactorX?: number;
  scrollFactorY?: number;
  renderScale?: number;
}

export function drawTiledParallaxLayer(screen: GameScreen, options: ParallaxLayerOptions): number {
  const bitmap = options.bitmap;
  if (!bitmap) {
    return 0;
  }
  const scale = options.renderScale ?? 1;
  const tileWidth = (options.tileWidth ?? bitmap.GetWidth()) * scale;
  const tileHeight = (options.tileHeight ?? bitmap.GetHeight()) * scale;
  if (tileWidth <= 0 || tileHeight <= 0) {
    return 0;
  }
  const screenX = options.screenX ?? 0;
  const screenY = options.screenY ?? 0;
  const scrollX = positiveModulo((options.cameraX * (options.scrollFactorX ?? 1) * scale), tileWidth);
  const scrollY = positiveModulo(((options.cameraY ?? 0) * (options.scrollFactorY ?? 1) * scale), tileHeight);
  const startX = screenX - scrollX;
  const startY = screenY - scrollY;
  const endX = screenX + options.screenWidth;
  const endY = screenY + options.screenHeight;
  let draws = 0;
  let y = startY;
  while (y < endY) {
    let x = startX;
    while (x < endX) {
      if (scale === 1) {
        screen.DrawObject(x, y, bitmap);
      } else {
        screen.DrawScaledObject(x, y, scale, scale, bitmap);
      }
      draws++;
      x += tileWidth;
    }
    y += tileHeight;
  }
  return draws;
}

function positiveModulo(value: number, divisor: number): number {
  const result = value % divisor;
  return result < 0 ? result + divisor : result;
}
