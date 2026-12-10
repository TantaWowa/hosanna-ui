import type { GameCamera } from '../camera/GameCamera';
import type { GameRegionSource, GameScreen } from '../core/types';
import { BaseSceneLayer, type GameSceneRenderer, type SceneRenderSurface } from '../scene';
import type { Hs2dTileLayerStats } from './types';

export interface Hs2dStaticTileLayerOptions {
  id: string;
  tileWidth: number;
  tileHeight: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  clearColor?: number;
  viewportClearColor?: number;
  allowLargeWorldSurface?: boolean;
  composition?: 'viewport-surface' | 'direct-to-screen';
}

const MAX_ROKU_SURFACE_DIMENSION = 2048;
const MAX_STATIC_WORLD_SURFACE_PIXELS = MAX_ROKU_SURFACE_DIMENSION * MAX_ROKU_SURFACE_DIMENSION;

export class Hs2dStaticTileLayer extends BaseSceneLayer {
  override readonly ownsTargetClear = true;
  private readonly tileWidth: number;
  private readonly tileHeight: number;
  private readonly worldColumns: number;
  private readonly worldRows: number;
  private readonly tileKinds: number[];
  private readonly regions: GameRegionSource[];
  private readonly clearColor: number;
  private readonly viewportClearColor: number;
  private readonly allowLargeWorldSurface: boolean;
  private readonly composition: 'viewport-surface' | 'direct-to-screen';
  private worldSurface?: SceneRenderSurface;
  private viewportSurface?: SceneRenderSurface;
  // Reused viewport crop. Roku roRegion.Offset moves the source window without
  // allocating a new native object on every camera pan.
  private cropRegion?: GameRegionSource;
  private cropRegionWidth = -1;
  private cropRegionHeight = -1;
  private cropRegionX = 0;
  private cropRegionY = 0;
  private lastCameraX = -1;
  private lastCameraY = -1;
  private lastOffsetX = -1;
  private lastOffsetY = -1;
  private lastScale = -1;
  private lastScreenWidth = -1;
  private lastScreenHeight = -1;
  private lastViewportWidth = -1;
  private lastViewportHeight = -1;
  private directDrawX = 0;
  private directDrawY = 0;
  private directScale = 1;
  private directCoversViewport = false;
  private lastRenderedTiles = 0;
  private lastVisibleTiles = 0;
  private viewportRedraws = 0;

  constructor(options: Hs2dStaticTileLayerOptions) {
    super(options.id);
    this.tileWidth = options.tileWidth;
    this.tileHeight = options.tileHeight;
    this.worldColumns = Math.max(0, Math.floor(options.worldColumns));
    this.worldRows = Math.max(0, Math.floor(options.worldRows));
    this.tileKinds = options.tileKinds;
    this.regions = options.regions;
    this.clearColor = options.clearColor ?? 0x000000ff;
    this.viewportClearColor = options.viewportClearColor ?? this.clearColor;
    this.allowLargeWorldSurface = options.allowLargeWorldSurface ?? false;
    // Static terrain already owns an opaque cached world. Compose its retained
    // crop straight to the target by default: the former viewport-surface path
    // copied the same full-HD pixels twice and forced a third target clear.
    this.composition = options.composition ?? 'direct-to-screen';
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    const worldWidth = this.worldColumns * this.tileWidth;
    const worldHeight = this.worldRows * this.tileHeight;
    const worldPixels = worldWidth * worldHeight;
    if (
      !this.allowLargeWorldSurface
      && (
        worldWidth > MAX_ROKU_SURFACE_DIMENSION
        || worldHeight > MAX_ROKU_SURFACE_DIMENSION
        || worldPixels > MAX_STATIC_WORLD_SURFACE_PIXELS
      )
    ) {
      throw new Error('Hs2d static tile layer ' + this.id + ' would allocate ' + worldWidth + 'x' + worldHeight + ' pixels. Use dynamic tile mode for tall or scrolling worlds, or set allowLargeWorldSurface only after measuring Roku memory and fill-rate.');
    }
    // Static mode caches the entire world into one surface. Keep this for small maps;
    // use dynamic pooled tiles for tall worlds so Roku does not allocate/fill a huge bitmap.
    this.worldSurface = scene.createSurface(`${this.id}:world`, worldWidth, worldHeight, false);
    this.worldSurface.Clear(this.clearColor);
    this.drawWorldSurface(this.worldSurface);
    this.cropRegion = undefined;
    this.cropRegionWidth = -1;
    this.cropRegionHeight = -1;
    this.cropRegionX = 0;
    this.cropRegionY = 0;
    this.lastCameraX = -1;
    this.lastCameraY = -1;
    this.lastOffsetX = -1;
    this.lastOffsetY = -1;
    this.lastScale = -1;
    this.lastScreenWidth = -1;
    this.lastScreenHeight = -1;
    this.lastViewportWidth = -1;
    this.lastViewportHeight = -1;
    this.directDrawX = 0;
    this.directDrawY = 0;
    this.directScale = 1;
    this.directCoversViewport = false;
  }

  override update(camera: GameCamera): void {
    if (!this.worldSurface) {
      return;
    }
    const scene = this.requireScene();
    // camera.viewportWidth/Height are screen pixels (Hs2dCameraLike contract);
    // the world-unit region we lift from the cached world surface is viewport/scale.
    let scale = camera.scale;
    if (scale < 0.1) scale = 0.1;
    const viewportWidth = Math.ceil(camera.viewportWidth / scale);
    const viewportHeight = Math.ceil(camera.viewportHeight / scale);
    const screenWidth = Math.ceil(camera.viewportWidth);
    const screenHeight = Math.ceil(camera.viewportHeight);
    const worldWidth = this.worldSurface.GetWidth();
    const worldHeight = this.worldSurface.GetHeight();
    // One extra world pixel covers the trailing edge while the floored crop is
    // shifted left/up by the camera's sub-world-pixel remainder.
    const cropWidth = worldWidth < viewportWidth + 1 ? worldWidth : viewportWidth + 1;
    const cropHeight = worldHeight < viewportHeight + 1 ? worldHeight : viewportHeight + 1;
    let maxCameraX = worldWidth - camera.viewportWidth / scale;
    let maxCameraY = worldHeight - camera.viewportHeight / scale;
    if (maxCameraX < 0) maxCameraX = 0;
    if (maxCameraY < 0) maxCameraY = 0;
    const clampedCameraX = clamp(camera.x, 0, maxCameraX);
    const clampedCameraY = clamp(camera.y, 0, maxCameraY);
    let maxVisibleCameraX = worldWidth - viewportWidth;
    let maxVisibleCameraY = worldHeight - viewportHeight;
    let maxCropCameraX = worldWidth - cropWidth;
    let maxCropCameraY = worldHeight - cropHeight;
    if (maxVisibleCameraX < 0) maxVisibleCameraX = 0;
    if (maxVisibleCameraY < 0) maxVisibleCameraY = 0;
    if (maxCropCameraX < 0) maxCropCameraX = 0;
    if (maxCropCameraY < 0) maxCropCameraY = 0;
    const visibleCameraX = clampInt(Math.floor(clampedCameraX), 0, maxVisibleCameraX);
    const visibleCameraY = clampInt(Math.floor(clampedCameraY), 0, maxVisibleCameraY);
    const cameraX = clampInt(Math.floor(clampedCameraX), 0, maxCropCameraX);
    const cameraY = clampInt(Math.floor(clampedCameraY), 0, maxCropCameraY);
    // Screen-pixel rounding keeps tiles aligned with directly-rendered actors
    // while still responding to camera travel smaller than one world pixel.
    const offsetX = Math.round((clampedCameraX - cameraX) * camera.scale);
    const offsetY = Math.round((clampedCameraY - cameraY) * camera.scale);
    const renderScale = camera.scale;

    let surfaceChanged = false;
    if (this.composition === 'viewport-surface' && (!this.viewportSurface || this.viewportSurface.GetWidth() !== screenWidth || this.viewportSurface.GetHeight() !== screenHeight)) {
      this.viewportSurface = scene.createSurface(`${this.id}:viewport`, screenWidth, screenHeight, false);
      surfaceChanged = true;
      this.lastCameraX = -1;
      this.lastCameraY = -1;
      this.lastOffsetX = -1;
      this.lastOffsetY = -1;
      this.lastScale = -1;
      this.lastScreenWidth = -1;
      this.lastScreenHeight = -1;
      this.lastViewportWidth = -1;
      this.lastViewportHeight = -1;
    }

    const cropRegionChanged = !this.cropRegion
      || this.cropRegionWidth !== cropWidth
      || this.cropRegionHeight !== cropHeight;
    if (
      cameraX === this.lastCameraX
      && cameraY === this.lastCameraY
      && offsetX === this.lastOffsetX
      && offsetY === this.lastOffsetY
      && renderScale === this.lastScale
      && screenWidth === this.lastScreenWidth
      && screenHeight === this.lastScreenHeight
      && viewportWidth === this.lastViewportWidth
      && viewportHeight === this.lastViewportHeight
      && !surfaceChanged
      && !cropRegionChanged
    ) {
      return;
    }

    const region = this.ensureCropRegion(scene, cameraX, cameraY, cropWidth, cropHeight);
    if (cameraX !== this.cropRegionX || cameraY !== this.cropRegionY) {
      region.Offset(cameraX - this.cropRegionX, cameraY - this.cropRegionY, 0, 0);
      this.cropRegionX = cameraX;
      this.cropRegionY = cameraY;
    }
    const drawX = offsetX === 0 ? 0 : -offsetX;
    const drawY = offsetY === 0 ? 0 : -offsetY;
    const layoutChanged = surfaceChanged
      || cropRegionChanged
      || renderScale !== this.lastScale
      || viewportWidth !== this.lastViewportWidth
      || viewportHeight !== this.lastViewportHeight;
    const coversViewport = drawX <= 0
      && drawY <= 0
      && drawX + cropWidth * camera.scale >= screenWidth
      && drawY + cropHeight * camera.scale >= screenHeight;
    if (this.composition === 'direct-to-screen') {
      // Keep the cached world crop native object hot and defer the one required
      // scaled blit to compose(). This avoids drawing the same viewport once to
      // an intermediate bitmap and then again from that bitmap to roScreen.
      this.directDrawX = drawX;
      this.directDrawY = drawY;
      this.directScale = camera.scale;
      this.directCoversViewport = coversViewport;
    } else if (this.viewportSurface) {
      // Pure pans fully overwrite the opaque viewport, so clearing it is wasted
      // full-screen fill. Layout/scale/surface changes still clear stale margins.
      if (layoutChanged || !coversViewport) {
        this.viewportSurface.Clear(this.viewportClearColor);
      }
      if (drawX === 0 && drawY === 0 && camera.scale === 1) {
        this.viewportSurface.DrawObject(0, 0, region);
      } else {
        this.viewportSurface.DrawScaledObject(drawX, drawY, camera.scale, camera.scale, region);
      }
    }
    this.lastVisibleTiles = this.getVisibleTileCount(visibleCameraX, visibleCameraY, viewportWidth, viewportHeight);
    this.lastCameraX = cameraX;
    this.lastCameraY = cameraY;
    this.lastOffsetX = offsetX;
    this.lastOffsetY = offsetY;
    this.lastScale = renderScale;
    this.lastScreenWidth = screenWidth;
    this.lastScreenHeight = screenHeight;
    this.lastViewportWidth = viewportWidth;
    this.lastViewportHeight = viewportHeight;
    this.viewportRedraws++;
  }

  override compose(screen: GameScreen): void {
    if (this.composition === 'direct-to-screen') {
      if (!this.cropRegion) {
        return;
      }
      // The scene normally clears before composing layers. Retain this layer's
      // own clear-color contract for worlds which cannot cover the viewport at
      // the active scale, without adding a full-screen clear to the normal path.
      if (!this.directCoversViewport) {
        screen.Clear(this.viewportClearColor);
      }
      if (this.directDrawX === 0 && this.directDrawY === 0 && this.directScale === 1) {
        screen.DrawObject(0, 0, this.cropRegion);
      } else {
        screen.DrawScaledObject(this.directDrawX, this.directDrawY, this.directScale, this.directScale, this.cropRegion);
      }
    } else if (this.viewportSurface) {
      screen.DrawObject(0, 0, this.viewportSurface);
    }
  }

  getStats(): Hs2dTileLayerStats {
    return {
      id: this.id,
      poolSize: 0,
      visibleTiles: this.lastVisibleTiles,
      recycledTiles: 0,
      regionChanges: 0,
      drawableChanges: this.viewportRedraws,
      movedTiles: this.lastRenderedTiles,
    };
  }

  private ensureCropRegion(scene: GameSceneRenderer, cameraX: number, cameraY: number, width: number, height: number): GameRegionSource {
    if (this.cropRegion && this.cropRegionWidth === width && this.cropRegionHeight === height) {
      return this.cropRegion;
    }
    this.cropRegion = scene.createRegion(this.worldSurface as SceneRenderSurface, cameraX, cameraY, width, height);
    this.cropRegionWidth = width;
    this.cropRegionHeight = height;
    this.cropRegionX = cameraX;
    this.cropRegionY = cameraY;
    return this.cropRegion;
  }

  private drawWorldSurface(surface: SceneRenderSurface): void {
    let renderedTiles = 0;
    for (let row = 0; row < this.worldRows; row++) {
      for (let column = 0; column < this.worldColumns; column++) {
        const regionIndex = this.tileKinds[row * this.worldColumns + column] ?? -1;
        if (regionIndex < 0) {
          continue;
        }
        const region = this.regions[regionIndex];
        if (!region) {
          continue;
        }
        const drawX = column * this.tileWidth;
        const drawY = row * this.tileHeight;
        const scaleX = this.tileWidth / region.GetWidth();
        const scaleY = this.tileHeight / region.GetHeight();
        if (scaleX === 1 && scaleY === 1) {
          surface.DrawObject(drawX, drawY, region);
        } else {
          surface.DrawScaledObject(drawX, drawY, scaleX, scaleY, region);
        }
        renderedTiles++;
      }
    }
    this.lastRenderedTiles = renderedTiles;
  }

  private getVisibleTileCount(cameraX: number, cameraY: number, viewportWidth: number, viewportHeight: number): number {
    if (this.worldColumns <= 0 || this.worldRows <= 0) {
      return 0;
    }
    const startColumn = clampInt(Math.floor(cameraX / this.tileWidth), 0, this.worldColumns - 1);
    const startRow = clampInt(Math.floor(cameraY / this.tileHeight), 0, this.worldRows - 1);
    const endColumn = clampInt(Math.floor((cameraX + viewportWidth - 1) / this.tileWidth), 0, this.worldColumns - 1);
    const endRow = clampInt(Math.floor((cameraY + viewportHeight - 1) / this.tileHeight), 0, this.worldRows - 1);
    let visibleColumns = endColumn - startColumn + 1;
    let visibleRows = endRow - startRow + 1;
    if (visibleColumns < 0) visibleColumns = 0;
    if (visibleRows < 0) visibleRows = 0;
    return visibleColumns * visibleRows;
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
