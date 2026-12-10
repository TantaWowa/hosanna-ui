import { GameCamera, type GameCameraBounds, type GameCameraOptions } from '../camera/GameCamera';
import { Hs2dCamera } from '../camera/Hs2dCamera';
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';

export type SceneRenderSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawObject(x: number, y: number, source: unknown): boolean;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  DrawRotatedObject(x: number, y: number, angle: number, source: unknown): boolean;
  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

export interface GameSceneRendererOptions extends GameCameraOptions {
  clearColor?: number;
  /**
   * Clear the target before composing layers. Disable only when the first
   * layer guarantees opaque viewport coverage (and handles edge clearing).
   */
  clearScreen?: boolean;
}

export interface LayerZoomScaleOptions {
  zoomScaleRatio?: number;
  minScale?: number;
  maxScale?: number;
  isScaleFromTopLeft?: boolean;
}

export interface GameSceneLayer {
  readonly id: string;
  readonly isHudLayer: boolean;
  /**
   * True when this layer is safe as the first composed layer and either covers
   * the full target opaquely or clears any margins itself. The renderer can
   * then skip its otherwise redundant full-screen clear.
   */
  readonly ownsTargetClear?: boolean;
  attach(scene: GameSceneRenderer): void;
  update(camera: GameCamera): void;
  render(): void;
  compose(screen: GameScreen): void;
  dispose?(): void;
}

export abstract class BaseSceneLayer implements GameSceneLayer {
  readonly id: string;
  readonly isHudLayer: boolean = false;
  readonly ownsTargetClear: boolean = false;
  protected scene?: GameSceneRenderer;

  constructor(id: string) {
    this.id = id;
  }

  attach(scene: GameSceneRenderer): void {
    this.scene = scene;
  }

  update(_camera: GameCamera): void {}

  render(): void {}

  abstract compose(screen: GameScreen): void;

  protected requireScene(): GameSceneRenderer {
    if (!this.scene) {
      throw new Error(`Layer ${this.id} has not been attached to a GameSceneRenderer`);
    }
    return this.scene;
  }
}

export abstract class CompositorSurfaceLayer extends BaseSceneLayer {
  surface!: SceneRenderSurface;
  compositor!: GameCompositor;
  drawX = 0;
  drawY = 0;
  renderScale = 1;
  private zoomScaleRatio = 1;
  private minRenderScale = 0.1;
  private maxRenderScale = 4;
  private isScaleFromTopLeft = false;
  protected isDirty = true;

  constructor(
    id: string,
    protected readonly width: number,
    protected readonly height: number,
    protected readonly alphaEnabled: boolean,
    protected readonly clearColor: number,
  ) {
    super(id);
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    this.surface = scene.createSurface(this.id, this.width, this.height, this.alphaEnabled);
    this.compositor = scene.createCompositor(this.id);
    // clearColor is RGBA end-to-end (roScreen/roBitmap convention) — no conversion.
    this.compositor.SetDrawTo(this.surface, this.clearColor);
  }

  markDirty(): void {
    this.isDirty = true;
  }

  setZoomScale(options: LayerZoomScaleOptions): void {
    this.zoomScaleRatio = options.zoomScaleRatio ?? this.zoomScaleRatio;
    this.minRenderScale = options.minScale ?? this.minRenderScale;
    this.maxRenderScale = options.maxScale ?? this.maxRenderScale;
    this.isScaleFromTopLeft = options.isScaleFromTopLeft ?? this.isScaleFromTopLeft;
  }

  setRenderScale(scale: number): void {
    this.renderScale = clampScale(1 + (scale - 1) * this.zoomScaleRatio, this.minRenderScale, this.maxRenderScale);
  }

  getDebugSurfaceInfo(): { width: number; height: number; drawX: number; drawY: number; renderScale: number } {
    return {
      width: this.width,
      height: this.height,
      drawX: this.drawX,
      drawY: this.drawY,
      renderScale: this.renderScale,
    };
  }

  override render(): void {
    if (!this.isDirty) {
      return;
    }
    if (!this.surface) {
      this.isDirty = false;
      return;
    }
    this.surface.Clear(this.clearColor);
    this.compositor.SetDrawTo(this.surface, this.clearColor);
    this.compositor.Draw();
    this.isDirty = false;
  }

  dispose(): void {
    // Drop the cached surface + compositor so Roku reclaims the backing bitmap
    // and the compositor's sprites/back-buffer on the next switch.
    this.surface = undefined as unknown as SceneRenderSurface;
    this.compositor = undefined as unknown as GameCompositor;
  }

  override compose(screen: GameScreen): void {
    if (!this.surface) {
      return;
    }
    if (this.renderScale !== 1) {
      const x = this.isScaleFromTopLeft ? this.drawX : this.drawX + Math.floor((this.width - this.width * this.renderScale) / 2);
      const y = this.isScaleFromTopLeft ? this.drawY : this.drawY + Math.floor((this.height - this.height * this.renderScale) / 2);
      screen.DrawScaledObject(x, y, this.renderScale, this.renderScale, this.surface);
      return;
    }
    screen.DrawObject(this.drawX, this.drawY, this.surface);
  }
}

export interface SkyLayerOptions {
  id?: string;
  source: GameBitmapSource;
  clearColor?: number;
  zoomScaleRatio?: number;
  minScale?: number;
  maxScale?: number;
}

export class SkyLayer extends CompositorSurfaceLayer {
  private readonly source: GameBitmapSource;

  constructor(options: SkyLayerOptions) {
    super(options.id ?? 'sky', options.source.GetWidth(), options.source.GetHeight(), false, options.clearColor ?? 0x000000ff);
    this.source = options.source;
    this.setZoomScale({
      zoomScaleRatio: options.zoomScaleRatio ?? 0,
      minScale: options.minScale ?? 1,
      maxScale: options.maxScale ?? 1,
    });
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    const region = scene.createRegion(this.source, 0, 0, this.source.GetWidth(), this.source.GetHeight());
    this.compositor.NewSprite(0, 0, region, 0);
  }
}

export interface Hs2dParallaxLayerOptions {
  id: string;
  layerY?: number;
  layerHeight?: number;
  source: GameBitmapSource;
  parallaxX: number;
  parallaxY: number;
  cameraOriginX?: number;
  cameraOriginY?: number;
  zIndex?: number;
  verticalPad?: number;
  baseSpriteX?: number;
  baseSpriteY?: number;
  surfaceWidth?: number;
  surfaceHeight?: number;
  drawX?: number;
  drawY?: number;
  scrollSlack?: number;
  repeatHeight?: number;
  isSideLayer?: boolean;
  zoomScaleRatio?: number;
  minScale?: number;
  maxScale?: number;
  /**
   * Time-based auto-drift (px/sec) folded into the sprite offset on top of the
   * camera-driven parallax. Lets a layer (e.g. clouds) keep moving while the
   * camera is still. Advanced via {@link Hs2dParallaxLayer.advanceDrift}; wraps
   * seamlessly when {@link scrollSlack} / {@link repeatHeight} are set.
   */
  driftXPxPerSec?: number;
  driftYPxPerSec?: number;
}

export class Hs2dParallaxLayer extends CompositorSurfaceLayer {
  readonly verticalPad: number;
  readonly parallaxX: number;
  readonly parallaxY: number;
  private readonly source: GameBitmapSource;
  private readonly cameraOriginX: number;
  private readonly cameraOriginY: number;
  private readonly zIndex: number;
  private readonly baseSpriteX: number;
  private readonly baseSpriteY: number;
  private readonly scrollSlack: number | undefined;
  private readonly repeatHeight: number | undefined;
  private readonly isSideLayer: boolean;
  private readonly driftXPxPerSec: number;
  private readonly driftYPxPerSec: number;
  private driftOffsetX = 0;
  private driftOffsetY = 0;
  private sprite?: ReturnType<GameCompositor['NewSprite']>;
  private lastSpriteX?: number;
  private lastSpriteY?: number;

  constructor(options: Hs2dParallaxLayerOptions, viewportWidth: number) {
    // super() must be the first statement; in BrightScript it is hoisted above
    // any locals, so the surface height is inlined (referencing a pre-super
    // `const` here reads as uninitialized on device).
    super(
      options.id,
      options.surfaceWidth ?? viewportWidth,
      options.surfaceHeight ??
        (options.layerHeight ?? Math.max(0, (options.surfaceHeight ?? 0) - (options.verticalPad ?? 48) * 2)) +
          (options.verticalPad ?? 48) * 2,
      true,
      0x00000000
    );
    const verticalPad = options.verticalPad ?? 48;
    this.verticalPad = verticalPad;
    this.parallaxX = options.parallaxX;
    this.parallaxY = options.parallaxY;
    this.source = options.source;
    this.cameraOriginX = options.cameraOriginX ?? 0;
    this.cameraOriginY = options.cameraOriginY ?? 0;
    this.zIndex = options.zIndex ?? 0;
    this.baseSpriteX = options.baseSpriteX ?? -480;
    this.baseSpriteY = options.baseSpriteY ?? 0;
    this.scrollSlack = options.scrollSlack;
    this.repeatHeight = options.repeatHeight;
    this.isSideLayer = options.isSideLayer ?? false;
    this.driftXPxPerSec = options.driftXPxPerSec ?? 0;
    this.driftYPxPerSec = options.driftYPxPerSec ?? 0;
    this.drawX = options.drawX ?? 0;
    this.drawY = options.drawY ?? ((options.layerY ?? 0) - verticalPad);
    this.setZoomScale({
      zoomScaleRatio: options.zoomScaleRatio ?? 0.55,
      minScale: options.minScale ?? 0.95,
      maxScale: options.maxScale ?? 1.08,
    });
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    const region = scene.createRegion(this.source, 0, 0, this.source.GetWidth(), this.source.GetHeight());
    this.sprite = this.compositor.NewSprite(this.baseSpriteX, this.baseSpriteY, region, this.zIndex);
  }

  /**
   * Advance the time-based drift accumulator. Called once per frame by game
   * code (e.g. Hs2dWorld.advanceParallaxDrift) with the frame delta so the
   * layer keeps scrolling even when the camera is stationary.
   *
   * @hotPath — per-frame; must not allocate (C2). Kept bounded so long sessions
   * don't lose float precision; the seamless wrap in update() does the rest.
   */
  advanceDrift(deltaMs: number): void {
    if (this.driftXPxPerSec === 0 && this.driftYPxPerSec === 0) {
      return;
    }
    this.driftOffsetX += this.driftXPxPerSec * deltaMs / 1000;
    this.driftOffsetY += this.driftYPxPerSec * deltaMs / 1000;
    const wrapX = this.scrollSlack ?? this.source.GetWidth();
    const wrapY = this.repeatHeight ?? this.height;
    if (wrapX > 0) {
      this.driftOffsetX = this.driftOffsetX % wrapX;
    }
    if (wrapY > 0) {
      this.driftOffsetY = this.driftOffsetY % wrapY;
    }
  }

  override update(camera: GameCamera): void {
    if (!this.sprite) {
      return;
    }
    const cameraDeltaX = camera.x - this.cameraOriginX;
    const cameraDeltaY = camera.y - this.cameraOriginY;
    const driftX = floorToInt(this.driftOffsetX);
    const driftY = floorToInt(this.driftOffsetY);
    let nextX = floorToInt(this.baseSpriteX - cameraDeltaX * this.parallaxX) + driftX;
    let nextY = floorToInt(this.baseSpriteY - cameraDeltaY * this.parallaxY) + driftY;
    if (this.scrollSlack !== undefined || this.repeatHeight !== undefined || this.isSideLayer) {
      const scrollSlack = this.scrollSlack ?? Math.max(1, this.source.GetWidth() - this.width);
      const repeatHeight = this.repeatHeight ?? this.height;
      const offsetX = floorToInt(cameraDeltaX * this.parallaxX);
      const offsetY = floorToInt(-cameraDeltaY * this.parallaxY);
      nextX = -scrollSlack + positiveMod(offsetX + driftX, scrollSlack);
      if (this.isSideLayer) {
        nextX = clamp(-Math.floor(scrollSlack / 2) - offsetX, -scrollSlack, 0);
      }
      nextY = this.isSideLayer ? 0 : -repeatHeight + positiveMod(offsetY + driftY, repeatHeight);
    }
    if (this.lastSpriteX === nextX && this.lastSpriteY === nextY) {
      return;
    }
    this.sprite.MoveTo(nextX, nextY);
    this.lastSpriteX = nextX;
    this.lastSpriteY = nextY;
    this.markDirty();
  }
}

export interface ParallaxSpriteItemOptions {
  id?: string;
  source: GameRegionSource;
  worldX: number;
  worldY: number;
  parallaxX: number;
  parallaxY: number;
  zIndex?: number;
  cullPaddingX?: number;
  cullPaddingY?: number;
}

export interface ParallaxSpriteLayerOptions {
  id: string;
  width: number;
  height: number;
  items: ParallaxSpriteItemOptions[];
  clearColor?: number;
  drawX?: number;
  drawY?: number;
  zoomScaleRatio?: number;
  minScale?: number;
  maxScale?: number;
}

interface ParallaxSpriteEntry {
  item: ParallaxSpriteItemOptions;
  sprite: ReturnType<GameCompositor['NewSprite']>;
  lastX?: number;
  lastY?: number;
  isVisible: boolean;
}

export class ParallaxSpriteLayer extends CompositorSurfaceLayer {
  private readonly items: ParallaxSpriteItemOptions[];
  private readonly entries: ParallaxSpriteEntry[] = [];

  constructor(options: ParallaxSpriteLayerOptions) {
    super(options.id, options.width, options.height, true, options.clearColor ?? 0x00000000);
    this.items = options.items;
    this.drawX = options.drawX ?? 0;
    this.drawY = options.drawY ?? 0;
    this.setZoomScale({
      zoomScaleRatio: options.zoomScaleRatio ?? 0.45,
      minScale: options.minScale ?? 0.95,
      maxScale: options.maxScale ?? 1.08,
    });
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      const sprite = this.compositor.NewSprite(-1000, -1000, item.source, item.zIndex ?? i);
      sprite.SetDrawableFlag(false);
      this.entries.push({ item, sprite, isVisible: false });
    }
  }

  override update(camera: GameCamera): void {
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const item = entry.item;
      const x = floorToInt(item.worldX - camera.x * item.parallaxX);
      const y = floorToInt(item.worldY - camera.y * item.parallaxY);
      const paddingX = item.cullPaddingX ?? 640;
      const paddingY = item.cullPaddingY ?? 420;
      const isVisible = x >= -paddingX && x <= this.width + paddingX && y >= -paddingY && y <= this.height + paddingY;
      if (!isVisible) {
        if (entry.isVisible) {
          entry.sprite.SetDrawableFlag(false);
          entry.sprite.MoveTo(-1000, -1000);
          entry.isVisible = false;
          entry.lastX = undefined;
          entry.lastY = undefined;
          this.markDirty();
        }
        continue;
      }
      if (!entry.isVisible) {
        entry.sprite.SetDrawableFlag(true);
        entry.isVisible = true;
      }
      if (entry.lastX !== x || entry.lastY !== y) {
        entry.sprite.MoveTo(x, y);
        entry.lastX = x;
        entry.lastY = y;
        this.markDirty();
      }
    }
  }
}

export interface ParallaxSpriteGroupOptions {
  items: ParallaxSpriteItemOptions[];
  offscreenX?: number;
  offscreenY?: number;
}

export class ParallaxSpriteGroup {
  private readonly entries: ParallaxSpriteEntry[] = [];
  private readonly offscreenX: number;
  private readonly offscreenY: number;

  constructor(compositor: GameCompositor, options: ParallaxSpriteGroupOptions) {
    this.offscreenX = options.offscreenX ?? -1000;
    this.offscreenY = options.offscreenY ?? -1000;
    for (let i = 0; i < options.items.length; i++) {
      const item = options.items[i];
      const sprite = compositor.NewSprite(this.offscreenX, this.offscreenY, item.source, item.zIndex ?? i);
      sprite.SetDrawableFlag(false);
      this.entries.push({ item, sprite, isVisible: false });
    }
  }

  update(camera: GameCamera, viewportWidth: number, viewportHeight: number): void {
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const item = entry.item;
      const x = floorToInt(item.worldX - camera.x * item.parallaxX);
      const y = floorToInt(item.worldY - camera.y * item.parallaxY);
      const paddingX = item.cullPaddingX ?? 640;
      const paddingY = item.cullPaddingY ?? 420;
      const isVisible = x >= -paddingX && x <= viewportWidth + paddingX && y >= -paddingY && y <= viewportHeight + paddingY;
      if (!isVisible) {
        if (entry.isVisible) {
          entry.sprite.SetDrawableFlag(false);
          entry.sprite.MoveTo(this.offscreenX, this.offscreenY);
          entry.isVisible = false;
          entry.lastX = undefined;
          entry.lastY = undefined;
        }
        continue;
      }
      if (!entry.isVisible) {
        entry.sprite.SetDrawableFlag(true);
        entry.isVisible = true;
      }
      if (entry.lastX !== x || entry.lastY !== y) {
        entry.sprite.MoveTo(x, y);
        entry.lastX = x;
        entry.lastY = y;
      }
    }
  }
}

export interface SpriteLayerOptions {
  id: string;
  width: number;
  height: number;
  clearColor?: number;
  drawX?: number;
  drawY?: number;
  compositorMarginX?: number;
  compositorMarginY?: number;
  zoomScaleRatio?: number;
  minScale?: number;
  maxScale?: number;
  isScaleFromTopLeft?: boolean;
}

export class SpriteLayer extends CompositorSurfaceLayer {
  private screen?: GameScreen;
  private readonly compositorMarginX: number;
  private readonly compositorMarginY: number;
  private offsetCompositor?: GameCompositor;

  constructor(options: SpriteLayerOptions) {
    const compositorMarginX = Math.max(0, Math.floor(options.compositorMarginX ?? 0));
    const compositorMarginY = Math.max(0, Math.floor(options.compositorMarginY ?? 0));
    super(options.id, options.width + compositorMarginX * 2, options.height + compositorMarginY * 2, true, options.clearColor ?? 0x00000000);
    this.compositorMarginX = compositorMarginX;
    this.compositorMarginY = compositorMarginY;
    this.drawX = options.drawX ?? -compositorMarginX;
    this.drawY = options.drawY ?? -compositorMarginY;
    this.setZoomScale({
      zoomScaleRatio: options.zoomScaleRatio ?? 1,
      minScale: options.minScale ?? 0.1,
      maxScale: options.maxScale ?? 4,
      isScaleFromTopLeft: options.isScaleFromTopLeft,
    });
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    this.screen = new SurfaceSceneScreen(this.surface, this.compositor);
    this.offsetCompositor = this.compositorMarginX === 0 && this.compositorMarginY === 0
      ? this.compositor
      : new OffsetCompositor(this.compositor, this.compositorMarginX, this.compositorMarginY);
  }

  getScreen(): GameScreen {
    if (!this.screen) {
      throw new Error(`SpriteLayer ${this.id} has not been attached to a GameSceneRenderer`);
    }
    return this.screen;
  }

  getCompositor(): GameCompositor {
    return this.offsetCompositor ?? this.compositor;
  }

  override update(_camera: GameCamera): void {
    this.markDirty();
  }
}

class OffsetCompositor implements GameCompositor {
  constructor(private readonly inner: GameCompositor, private readonly offsetX: number, private readonly offsetY: number) {}

  SetDrawTo(destBitmap: unknown, rgbaBackground: number): void {
    this.inner.SetDrawTo(destBitmap, rgbaBackground);
  }

  Draw(): void {
    this.inner.Draw();
  }

  DrawAll(): void {
    this.inner.DrawAll();
  }

  NewSprite(x: number, y: number, region: GameRegionSource, z?: number): GameSpriteHandle {
    return new OffsetSpriteHandle(this.inner.NewSprite(x + this.offsetX, y + this.offsetY, region, z), this.offsetX, this.offsetY);
  }

  NewAnimatedSprite(x: number, y: number, regionArray: GameRegionSource[], z?: number): GameSpriteHandle {
    return new OffsetSpriteHandle(this.inner.NewAnimatedSprite(x + this.offsetX, y + this.offsetY, regionArray, z), this.offsetX, this.offsetY);
  }

  AnimationTick(duration: number): void {
    this.inner.AnimationTick(duration);
  }

  ChangeMatchingRegions(oldRegion: GameRegionSource, newRegion: GameRegionSource): void {
    this.inner.ChangeMatchingRegions(oldRegion, newRegion);
  }
}

class OffsetSpriteHandle implements GameSpriteHandle {
  constructor(private readonly inner: GameSpriteHandle, private readonly offsetX: number, private readonly offsetY: number) {}

  MoveTo(x: number, y: number): void {
    this.inner.MoveTo(x + this.offsetX, y + this.offsetY);
  }

  MoveOffset(xOffset: number, yOffset: number): void {
    this.inner.MoveOffset(xOffset, yOffset);
  }

  GetX(): number {
    return this.inner.GetX() - this.offsetX;
  }

  GetY(): number {
    return this.inner.GetY() - this.offsetY;
  }

  SetZ(z: number): void {
    this.inner.SetZ(z);
  }

  GetZ(): number {
    return this.inner.GetZ();
  }

  SetDrawableFlag(enable: boolean): void {
    this.inner.SetDrawableFlag(enable);
  }

  GetDrawableFlag(): boolean {
    return this.inner.GetDrawableFlag();
  }

  SetMemberFlags(flags: number): void {
    this.inner.SetMemberFlags(flags);
  }

  GetMemberFlags(): number {
    return this.inner.GetMemberFlags();
  }

  SetCollidableFlags(flags: number): void {
    this.inner.SetCollidableFlags(flags);
  }

  GetCollidableFlags(): number {
    return this.inner.GetCollidableFlags();
  }

  SetRegion(region: GameRegionSource): void {
    this.inner.SetRegion(region);
  }

  GetRegion(): GameRegionSource {
    return this.inner.GetRegion();
  }

  OffsetRegion(x: number, y: number, width: number, height: number): void {
    this.inner.OffsetRegion(x, y, width, height);
  }

  SetData(data: unknown): void {
    this.inner.SetData(data);
  }

  GetData(): unknown {
    return this.inner.GetData();
  }

  CheckCollision(): GameSpriteHandle | undefined {
    return this.inner.CheckCollision();
  }

  CheckMultipleCollisions(): GameSpriteHandle[] | undefined {
    return this.inner.CheckMultipleCollisions();
  }

  Remove(): void {
    this.inner.Remove();
  }
}

export interface HudLayerOptions {
  id?: string;
  target: {
    drawHud(screen: GameScreen): void;
  };
}

export class HudLayer extends BaseSceneLayer {
  override readonly isHudLayer = true;
  private readonly target: {
    drawHud(screen: GameScreen): void;
  };

  constructor(options: HudLayerOptions) {
    super(options.id ?? 'hud');
    this.target = options.target;
  }

  override compose(screen: GameScreen): void {
    this.target.drawHud(screen);
  }
}

export class GameSceneRenderer {
  readonly camera: Hs2dCamera;
  private readonly layers: GameSceneLayer[] = [];
  private readonly clearColor: number;
  private readonly clearScreen: boolean;
  // Hs2dWorld prepares all layers after binding the frame camera. renderFrame
  // consumes that preparation instead of updating every layer a second time.
  private isFramePrepared = false;
  // The camera is intentionally public/mutable. Retain its prepared values so
  // a setScale()/direct camera mutation between update() and render() cannot
  // compose stale layer state. Scalar comparisons keep this check allocation
  // free on Roku's per-frame path.
  private preparedCameraX = 0;
  private preparedCameraY = 0;
  private preparedViewportWidth = 0;
  private preparedViewportHeight = 0;
  private preparedCameraScale = 1;

  constructor(options: GameSceneRendererOptions) {
    this.camera = new Hs2dCamera(options);
    this.clearColor = options.clearColor ?? 0x000000ff;
    this.clearScreen = options.clearScreen ?? true;
  }

  setPosition(x: number, y: number): this {
    this.camera.update({
      x,
      y,
      viewportWidth: this.camera.viewportWidth,
      viewportHeight: this.camera.viewportHeight,
      scale: this.camera.scale,
    });
    this.isFramePrepared = false;
    return this;
  }

  clampToBounds(bounds: GameCameraBounds): this {
    this.camera.clampToBounds(bounds);
    this.isFramePrepared = false;
    return this;
  }

  dispose(): void {
    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (layer.dispose) {
        layer.dispose();
      }
    }
    this.layers.length = 0;
    this.isFramePrepared = false;
  }

  addLayer<TLayer extends GameSceneLayer>(layer: TLayer): TLayer {
    layer.attach(this);
    this.layers.push(layer);
    this.isFramePrepared = false;
    return layer;
  }

  getLayers(): readonly GameSceneLayer[] {
    return this.layers;
  }

  createSurface(id: string, width: number, height: number, alphaEnabled: boolean): SceneRenderSurface {
    return createRoBitmapSurface(id, width, height, alphaEnabled);
  }

  createCompositor(id: string): GameCompositor {
    return createRoCompositor(id);
  }

  createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
    return createRoRegion(source, x, y, width, height);
  }

  /**
   * Updates every retained layer exactly once for the currently-bound camera.
   * Hs2dWorld calls this from update(); direct renderer users can omit it and
   * renderFrame() prepares lazily.
   */
  prepareFrame(): void {
    for (let i = 0; i < this.layers.length; i++) {
      this.layers[i].update(this.camera);
    }
    this.preparedCameraX = this.camera.x;
    this.preparedCameraY = this.camera.y;
    this.preparedViewportWidth = this.camera.viewportWidth;
    this.preparedViewportHeight = this.camera.viewportHeight;
    this.preparedCameraScale = this.camera.scale;
    this.isFramePrepared = true;
  }

  renderFrame(screen: GameScreen): void {
    if (
      !this.isFramePrepared
      || this.preparedCameraX !== this.camera.x
      || this.preparedCameraY !== this.camera.y
      || this.preparedViewportWidth !== this.camera.viewportWidth
      || this.preparedViewportHeight !== this.camera.viewportHeight
      || this.preparedCameraScale !== this.camera.scale
    ) {
      this.prepareFrame();
    }
    for (let i = 0; i < this.layers.length; i++) {
      this.layers[i].render();
    }
    const ownsTargetClear = this.layers.length > 0 && this.layers[0].ownsTargetClear === true;
    if (this.clearScreen && !ownsTargetClear) {
      screen.Clear(this.clearColor);
    }
    for (let i = 0; i < this.layers.length; i++) {
      this.layers[i].compose(screen);
    }
    this.isFramePrepared = false;
  }
}

function createRoBitmapSurface(id: string, width: number, height: number, alphaEnabled: boolean): SceneRenderSurface {
  void id;
  return CreateObject<SceneRenderSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
}

function createRoCompositor(id: string): GameCompositor {
  void id;
  return CreateObject<GameCompositor>('roCompositor');
}

function createRoRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}

class SurfaceSceneScreen implements GameScreen {
  constructor(private readonly surface: SceneRenderSurface, private readonly compositor: GameCompositor) {}

  Clear(color?: number): void {
    this.surface.Clear(color);
  }

  DrawObject(x: number, y: number, source: GameBitmapSource | GameRegionSource): boolean {
    return this.surface.DrawObject(x, y, source);
  }

  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: GameBitmapSource | GameRegionSource): boolean {
    return this.surface.DrawScaledObject(x, y, scaleX, scaleY, source);
  }

  DrawRotatedObject(x: number, y: number, angle: number, source: GameBitmapSource | GameRegionSource): boolean {
    return this.surface.DrawRotatedObject(x, y, angle, source);
  }

  DrawText(text: string, x: number, y: number, color: number, font: unknown): boolean {
    return this.surface.DrawText(text, x, y, color, font);
  }

  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean {
    return this.surface.DrawRect(x, y, width, height, color);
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

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}

function clampScale(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function positiveMod(value: number, divisor: number): number {
  if (divisor <= 0) {
    return 0;
  }
  const result = value % divisor;
  return result < 0 ? result + divisor : result;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
