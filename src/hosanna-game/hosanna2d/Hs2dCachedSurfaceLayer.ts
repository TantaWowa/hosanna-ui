import type { GameBitmapSource, GameRegionSource, GameScreen } from '../core/types';
import { CachedWorldViewportRenderer } from '../scene/CachedWorldViewportRenderer';
import { BaseSceneLayer, type SceneRenderSurface } from '../scene/GameSceneRenderer';

export interface Hs2dCachedSurfacePaintHelpers {
  createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource;
}

export interface Hs2dCachedSurfaceLayerOptions {
  id: string;
  /** Cached surface dimensions in world pixels. */
  worldWidth: number;
  worldHeight: number;
  surfaceClearColor?: number;
  viewportClearColor?: number;
  alphaEnable?: boolean;
  /**
   * Build-time painter: draws the static world content exactly once onto the
   * cached surface (C7). Return false to defer (e.g. atlas bitmap not loaded
   * yet); painting retries on the next frame until it succeeds.
   */
  paint: (surface: SceneRenderSurface, helpers: Hs2dCachedSurfacePaintHelpers) => boolean;
}

const DEFAULT_CLEAR = 0xff000000;

/**
 * Tier 3 layer: one big pre-rendered world surface, cropped/scaled to the
 * camera each frame via CachedWorldViewportRenderer (which itself only
 * redraws its viewport surface when the camera or scale changes). The paint
 * callback runs once at build time; frames are pure blits.
 *
 * Works inside an Hs2dWorld (addCachedSurfaceLayer) or standalone via
 * drawViewport for games with their own render loops (gauntlet).
 */
export class Hs2dCachedSurfaceLayer extends BaseSceneLayer implements Hs2dCachedSurfacePaintHelpers {
  private readonly viewport: CachedWorldViewportRenderer;
  private readonly options: Hs2dCachedSurfaceLayerOptions;
  private surface?: SceneRenderSurface;
  private isPainted = false;

  constructor(options: Hs2dCachedSurfaceLayerOptions) {
    super(options.id);
    this.options = options;
    this.viewport = new CachedWorldViewportRenderer({
      id: options.id + ':viewport',
      viewportClearColor: options.viewportClearColor ?? options.surfaceClearColor ?? DEFAULT_CLEAR,
    });
  }

  isReady(): boolean {
    return this.isPainted && this.viewport.isReady(this.surface);
  }

  getViewportRedraws(): number {
    return this.viewport.getViewportRedraws();
  }

  resetViewportRedraws(): void {
    this.viewport.resetViewportRedraws();
  }

  createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
    return this.viewport.createRegion(source, x, y, width, height);
  }

  /** Standalone draw for games outside an Hs2dWorld (Tier 3 render loops). */
  drawViewport(screen: GameScreen, cameraX: number, cameraY: number, viewportWidth: number, viewportHeight: number, screenWidth: number, screenHeight: number, scale: number): boolean {
    const source = this.ensurePainted();
    if (!source) {
      return false;
    }
    return this.viewport.draw(screen, source, cameraX, cameraY, viewportWidth, viewportHeight, screenWidth, screenHeight, scale);
  }

  /** @hotPath — per-frame viewport blit inside an Hs2dWorld; must not allocate. */
  override compose(screen: GameScreen): void {
    const camera = this.requireScene().camera;
    this.drawViewport(
      screen,
      camera.x,
      camera.y,
      camera.viewportWidth / camera.scale,
      camera.viewportHeight / camera.scale,
      camera.viewportWidth,
      camera.viewportHeight,
      camera.scale
    );
  }

  private ensurePainted(): SceneRenderSurface | undefined {
    if (this.isPainted) {
      return this.surface;
    }
    if (!this.surface) {
      const surface = this.viewport.createSurface(this.options.worldWidth, this.options.worldHeight, this.options.alphaEnable === true);
      surface.Clear(this.options.surfaceClearColor ?? DEFAULT_CLEAR);
      this.surface = surface;
    }
    if (this.options.paint(this.surface, this)) {
      this.isPainted = true;
      return this.surface;
    }
    return undefined;
  }
}

export interface Hs2dCustomLayerOptions {
  id: string;
  /** Called every frame at this layer's position in the render order. */
  compose: (screen: GameScreen) => void;
}

/** Tier 3 escape hatch: a layer that delegates its compose to game code. */
export class Hs2dCustomLayer extends BaseSceneLayer {
  private readonly composeCallback: (screen: GameScreen) => void;

  constructor(options: Hs2dCustomLayerOptions) {
    super(options.id);
    this.composeCallback = options.compose;
  }

  /** @hotPath — per-frame delegate; the callback must obey the covenant. */
  override compose(screen: GameScreen): void {
    this.composeCallback(screen);
  }
}
