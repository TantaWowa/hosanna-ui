import type { GameBitmapSource, GameRegionSource, GameScreen } from '../core/types';
import type { SceneRenderSurface } from './GameSceneRenderer';

export interface CachedWorldViewportRendererOptions {
  id: string;
  viewportClearColor: number;
}

export class CachedWorldViewportRenderer {
  private readonly viewportClearColor: number;
  private viewportSurface?: SceneRenderSurface;
  private lastCameraX = -1;
  private lastCameraY = -1;
  private lastOffsetX = -1;
  private lastOffsetY = -1;
  private lastScale = -1;
  private lastScreenWidth = -1;
  private lastScreenHeight = -1;
  private lastViewportWidth = -1;
  private lastViewportHeight = -1;
  private lastSourceWidth = -1;
  private lastSourceHeight = -1;
  private viewportRedraws = 0;
  // Reused crop region — the viewport blit repositions this one region every
  // pan frame (roRegion.Offset) instead of allocating a fresh roRegion. Per-frame
  // CreateObject('roRegion') was native-object churn on Roku (steady scrolling =
  // one alloc + one full-surface Clear every frame); this is the fix for the
  // "smooth until the map moves" hitch. Output is pixel-identical.
  private cropRegion?: GameRegionSource;
  private cropRegionWidth = -1;
  private cropRegionHeight = -1;
  private cropRegionSource?: GameBitmapSource;
  private cropRegionSourceWidth = -1;
  private cropRegionSourceHeight = -1;
  private cropRegionX = 0;
  private cropRegionY = 0;

  constructor(options: CachedWorldViewportRendererOptions) {
    this.viewportClearColor = options.viewportClearColor;
  }

  draw(screen: GameScreen, source: GameBitmapSource, cameraX: number, cameraY: number, viewportWidth: number, viewportHeight: number, screenWidth: number, screenHeight: number, scale: number): boolean {
    if (!this.ensureViewportSurface(screenWidth, screenHeight, source.GetWidth(), source.GetHeight())) {
      return false;
    }
    const dest = this.viewportSurface;
    if (!dest) {
      return false;
    }
    const sourceWidth = source.GetWidth();
    const sourceHeight = source.GetHeight();
    // Keep the reusable roRegion on whole world pixels, then express the
    // fractional camera remainder as an integer screen-pixel blit offset. This
    // lets scaled maps move one screen pixel at a time without allocating a new
    // region on every frame. One extra source pixel covers the trailing edge
    // while the crop is shifted left/up by that remainder.
    const requestedCropWidth = Math.ceil(viewportWidth) + 1;
    const requestedCropHeight = Math.ceil(viewportHeight) + 1;
    const cropWidth = requestedCropWidth < sourceWidth ? requestedCropWidth : sourceWidth;
    const cropHeight = requestedCropHeight < sourceHeight ? requestedCropHeight : sourceHeight;
    let maxRegionX = sourceWidth - cropWidth;
    let maxRegionY = sourceHeight - cropHeight;
    if (maxRegionX < 0) maxRegionX = 0;
    if (maxRegionY < 0) maxRegionY = 0;
    const regionX = clampScalar(Math.floor(cameraX), 0, maxRegionX);
    const regionY = clampScalar(Math.floor(cameraY), 0, maxRegionY);
    const offsetX = Math.round((cameraX - regionX) * scale);
    const offsetY = Math.round((cameraY - regionY) * scale);
    // A layout change (scale/viewport/screen) can shrink the covered rect and
    // expose stale margin pixels, so the clear only runs then; a pure camera pan
    // fully overwrites the same rect and needs no clear (hot-path win).
    const layoutChanged =
      scale !== this.lastScale
      || screenWidth !== this.lastScreenWidth
      || screenHeight !== this.lastScreenHeight
      || viewportWidth !== this.lastViewportWidth
      || viewportHeight !== this.lastViewportHeight;
    const sourceChanged = this.cropRegionSource !== source;
    if (
      regionX !== this.lastCameraX
      || regionY !== this.lastCameraY
      || offsetX !== this.lastOffsetX
      || offsetY !== this.lastOffsetY
      || sourceChanged
      || layoutChanged
    ) {
      const region = this.ensureCropRegion(source, cropWidth, cropHeight);
      if (regionX !== this.cropRegionX || regionY !== this.cropRegionY) {
        // Incremental Offset(dx, dy, dw, dh) — the portable roRegion reposition
        // (Roku takes 4 args, the web shim ignores the trailing two).
        region.Offset(regionX - this.cropRegionX, regionY - this.cropRegionY, 0, 0);
        this.cropRegionX = regionX;
        this.cropRegionY = regionY;
      }
      // A full opaque crop replaces every destination pixel, so a pure pan can
      // skip Clear. Small worlds and shifted partial crops leave margins,
      // however; clear those redraws so stale pixels cannot survive there.
      const coversDestination =
        offsetX >= 0
        && offsetY >= 0
        && cropWidth * scale - offsetX >= screenWidth
        && cropHeight * scale - offsetY >= screenHeight;
      if (layoutChanged || !coversDestination) {
        dest.Clear(this.viewportClearColor);
      }
      if (offsetX === 0 && offsetY === 0 && scale === 1) {
        dest.DrawObject(0, 0, region);
      } else {
        dest.DrawScaledObject(-offsetX, -offsetY, scale, scale, region);
      }
      this.lastCameraX = regionX;
      this.lastCameraY = regionY;
      this.lastOffsetX = offsetX;
      this.lastOffsetY = offsetY;
      this.lastScale = scale;
      this.lastScreenWidth = screenWidth;
      this.lastScreenHeight = screenHeight;
      this.lastViewportWidth = viewportWidth;
      this.lastViewportHeight = viewportHeight;
      this.viewportRedraws++;
    }
    screen.DrawObject(0, 0, dest);
    return true;
  }

  invalidateWorld(): void {
    this.viewportSurface = undefined;
    this.lastCameraX = -1;
    this.lastCameraY = -1;
    this.lastOffsetX = -1;
    this.lastOffsetY = -1;
    this.lastScale = -1;
    this.lastViewportWidth = -1;
    this.lastViewportHeight = -1;
    this.lastSourceWidth = -1;
    this.lastSourceHeight = -1;
    this.cropRegion = undefined;
    this.cropRegionWidth = -1;
    this.cropRegionHeight = -1;
    this.cropRegionSource = undefined;
    this.cropRegionSourceWidth = -1;
    this.cropRegionSourceHeight = -1;
    this.cropRegionX = 0;
    this.cropRegionY = 0;
  }

  isReady(source?: GameBitmapSource): boolean {
    if (!source) {
      return false;
    }
    return this.viewportSurface !== undefined
      && this.lastSourceWidth === source.GetWidth()
      && this.lastSourceHeight === source.GetHeight();
  }

  getViewportRedraws(): number {
    return this.viewportRedraws;
  }

  resetViewportRedraws(): void {
    this.viewportRedraws = 0;
  }

  createSurface(width: number, height: number, alphaEnabled = true): SceneRenderSurface {
    return CreateObject<SceneRenderSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
  }

  createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
    // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
    return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
  }

  /**
   * The reused viewport crop region: created once at the world origin, then
   * repositioned every pan via Offset. Rebuilt only when the crop size or the
   * painted world surface changes.
   */
  private ensureCropRegion(source: GameBitmapSource, cropWidth: number, cropHeight: number): GameRegionSource {
    const sourceWidth = source.GetWidth();
    const sourceHeight = source.GetHeight();
    if (
      this.cropRegion
      && this.cropRegionWidth === cropWidth
      && this.cropRegionHeight === cropHeight
      && this.cropRegionSource === source
      && this.cropRegionSourceWidth === sourceWidth
      && this.cropRegionSourceHeight === sourceHeight
    ) {
      return this.cropRegion;
    }
    this.cropRegion = this.createRegion(source, 0, 0, cropWidth, cropHeight);
    this.cropRegionWidth = cropWidth;
    this.cropRegionHeight = cropHeight;
    this.cropRegionSource = source;
    this.cropRegionSourceWidth = sourceWidth;
    this.cropRegionSourceHeight = sourceHeight;
    this.cropRegionX = 0;
    this.cropRegionY = 0;
    return this.cropRegion;
  }

  private ensureViewportSurface(screenWidth: number, screenHeight: number, sourceWidth: number, sourceHeight: number): boolean {
    if (
      this.viewportSurface
      && this.lastScreenWidth === screenWidth
      && this.lastScreenHeight === screenHeight
      && this.lastSourceWidth === sourceWidth
      && this.lastSourceHeight === sourceHeight
    ) {
      return true;
    }
    this.viewportSurface = this.createSurface(screenWidth, screenHeight, false);
    this.lastCameraX = -1;
    this.lastCameraY = -1;
    this.lastSourceWidth = sourceWidth;
    this.lastSourceHeight = sourceHeight;
    return true;
  }
}

function clampScalar(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
