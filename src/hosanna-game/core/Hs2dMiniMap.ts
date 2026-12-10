import type { GameBitmapSource, GameRegionSource, GameScreen } from './types';

type Hs2dMiniMapSurface = GameBitmapSource & {
  Clear(color?: number): void;
  DrawRect(x: number, y: number, width: number, height: number, color: number): boolean;
};

export interface Hs2dMiniMapOptions {
  /** Screen-space position of the map's top-left corner (excludes the border). */
  x: number;
  y: number;
  /** On-screen map size in pixels. */
  width: number;
  height: number;
  /** World extents mapped onto the map rect. */
  worldWidth: number;
  worldHeight: number;
  /**
   * Visible world span. When smaller than the world, the map becomes a
   * scrollable viewport. Omit both values to retain whole-world behavior.
   */
  viewportWorldWidth?: number;
  viewportWorldHeight?: number;
  /** RGBA fill used when no background has been baked. Default translucent slate. */
  backgroundColor?: number;
  /** RGBA backdrop/frame drawn behind and around the map. Default matches backgroundColor. */
  borderColor?: number;
  /** Border thickness in pixels (0 disables the frame rect). Default 3. */
  borderWidth?: number;
  /** Global opacity multiplier applied to frame, fill, and marker colors (0..1). Default 1. */
  opacity?: number;
}

export interface Hs2dMiniMapMarkerStyle {
  /** RGBA marker color (0xRRGGBBAA). */
  color: number;
  /** Square marker size in map pixels. */
  size: number;
  /** Blink cycle length in ms; 0/undefined draws solid. */
  blinkPeriodMs?: number;
  /** Visible portion of the blink cycle. Default half the period. */
  blinkOnMs?: number;
  /**
   * true (default): out-of-world positions pin to the map edge (radar-style,
   * good for waypoints). false: out-of-world positions are skipped.
   */
  clampToEdge?: boolean;
}

const DEFAULT_BACKGROUND = 0x0f172acc;
const DEFAULT_BORDER_WIDTH = 3;

/**
 * Shared HUD minimap: a screen-space rectangle showing a whole world or a
 * scrollable window into a larger world, with
 * per-frame square markers (player, enemies, collectables, waypoints) and an
 * optional camera-viewport outline over an optionally baked terrain surface.
 *
 * Roku covenant: terrain bakes once into a roBitmap (blit per frame); every
 * per-frame method is scalar-only — no closures, no allocation, no strings.
 * Marker kinds are integer style handles created up front via
 * defineMarkerStyle. The owning game decides placement, opacity, and draw
 * order (call draw() first, then markers back-to-front).
 */
export class Hs2dMiniMap {
  private originX: number;
  private originY: number;
  private mapWidth: number;
  private mapHeight: number;
  private worldWidth: number;
  private worldHeight: number;
  private worldOriginX = 0;
  private worldOriginY = 0;
  private viewportWorldWidth: number;
  private viewportWorldHeight: number;
  private viewportWorldX = 0;
  private viewportWorldY = 0;
  private scaleX = 0;
  private scaleY = 0;
  private contentWidth = 1;
  private contentHeight = 1;
  private readonly baseBackground: number;
  private readonly baseBorder: number;
  private readonly borderWidth: number;
  private opacity: number;
  private effectiveBackground: number;
  private effectiveBorder: number;
  private clockMs = 0;
  private isVisible = true;
  private surface?: Hs2dMiniMapSurface;
  private surfaceWidth = 0;
  private surfaceHeight = 0;
  private viewportRegion?: GameRegionSource;
  private viewportRegionX = 0;
  private viewportRegionY = 0;

  private styleCount = 0;
  private readonly styleBaseColors: number[] = [];
  private readonly styleColors: number[] = [];
  private readonly styleSizes: number[] = [];
  private readonly styleBlinkPeriods: number[] = [];
  private readonly styleBlinkOnMs: number[] = [];
  private readonly styleClampToEdge: boolean[] = [];

  constructor(options: Hs2dMiniMapOptions) {
    this.originX = options.x;
    this.originY = options.y;
    this.mapWidth = Math.max(1, Math.round(options.width));
    this.mapHeight = Math.max(1, Math.round(options.height));
    this.worldWidth = options.worldWidth;
    this.worldHeight = options.worldHeight;
    this.viewportWorldWidth = options.viewportWorldWidth ?? options.worldWidth;
    this.viewportWorldHeight = options.viewportWorldHeight ?? options.worldHeight;
    this.baseBackground = options.backgroundColor ?? DEFAULT_BACKGROUND;
    this.baseBorder = options.borderColor ?? this.baseBackground;
    this.borderWidth = options.borderWidth ?? DEFAULT_BORDER_WIDTH;
    this.opacity = options.opacity ?? 1;
    this.effectiveBackground = scaleColorAlpha(this.baseBackground, this.opacity);
    this.effectiveBorder = scaleColorAlpha(this.baseBorder, this.opacity);
    this.recomputeScale();
  }

  get x(): number {
    return this.originX;
  }

  get y(): number {
    return this.originY;
  }

  get width(): number {
    return this.mapWidth;
  }

  get height(): number {
    return this.mapHeight;
  }

  setPosition(x: number, y: number): void {
    this.originX = x;
    this.originY = y;
  }

  /** Change the world extents (level change). Repaint any baked background afterwards. */
  setWorldSize(worldWidth: number, worldHeight: number): void {
    const wasWholeWorld = this.viewportWorldWidth === this.worldWidth && this.viewportWorldHeight === this.worldHeight;
    if (wasWholeWorld) {
      this.viewportWorldWidth = worldWidth;
      this.viewportWorldHeight = worldHeight;
    }
    this.setWorldBounds(0, 0, worldWidth, worldHeight);
  }

  /**
   * Change the mapped world rectangle, including a non-zero origin. This is
   * useful for isolated interiors whose coordinates still live in one world.
   */
  setWorldBounds(worldX: number, worldY: number, worldWidth: number, worldHeight: number): void {
    this.worldOriginX = worldX;
    this.worldOriginY = worldY;
    this.worldWidth = Math.max(1, worldWidth);
    this.worldHeight = Math.max(1, worldHeight);
    this.invalidateProjection();
  }

  /** Set the visible world span. Smaller values enable scrolling. */
  setViewportWorldSize(worldWidth: number, worldHeight: number): void {
    this.viewportWorldWidth = Math.max(1, worldWidth);
    this.viewportWorldHeight = Math.max(1, worldHeight);
    this.invalidateProjection();
  }

  /** Scroll the minimap viewport by its world-space top-left corner. */
  scrollTo(worldX: number, worldY: number): void {
    const maxX = this.worldOriginX + this.worldWidth - this.viewportWorldWidth;
    const maxY = this.worldOriginY + this.worldHeight - this.viewportWorldHeight;
    this.viewportWorldX = clampScalar(worldX, this.worldOriginX, maxX < this.worldOriginX ? this.worldOriginX : maxX);
    this.viewportWorldY = clampScalar(worldY, this.worldOriginY, maxY < this.worldOriginY ? this.worldOriginY : maxY);
  }

  /** Center the minimap viewport on a world position, clamped to its bounds. */
  centerOn(worldX: number, worldY: number): void {
    this.scrollTo(worldX - this.viewportWorldWidth * 0.5, worldY - this.viewportWorldHeight * 0.5);
  }

  get scrollX(): number {
    return this.viewportWorldX;
  }

  get scrollY(): number {
    return this.viewportWorldY;
  }

  /** Change the on-screen map size. Drops any baked background (scale changed). */
  setSize(width: number, height: number): void {
    this.mapWidth = Math.max(1, Math.round(width));
    this.mapHeight = Math.max(1, Math.round(height));
    this.invalidateProjection();
  }

  setOpacity(opacity: number): void {
    this.opacity = Math.max(0, Math.min(1, opacity));
    this.effectiveBackground = scaleColorAlpha(this.baseBackground, this.opacity);
    this.effectiveBorder = scaleColorAlpha(this.baseBorder, this.opacity);
    for (let i = 0; i < this.styleCount; i++) {
      this.styleColors[i] = scaleColorAlpha(this.styleBaseColors[i], this.opacity);
    }
  }

  setVisible(isVisible: boolean): void {
    this.isVisible = isVisible;
  }

  /** Register a marker look once at setup; returns an integer handle for the draw calls. */
  defineMarkerStyle(style: Hs2dMiniMapMarkerStyle): number {
    const handle = this.styleCount;
    const blinkPeriodMs = style.blinkPeriodMs ?? 0;
    this.styleBaseColors[handle] = style.color;
    this.styleColors[handle] = scaleColorAlpha(style.color, this.opacity);
    this.styleSizes[handle] = Math.max(1, Math.round(style.size));
    this.styleBlinkPeriods[handle] = blinkPeriodMs;
    this.styleBlinkOnMs[handle] = style.blinkOnMs ?? blinkPeriodMs * 0.5;
    this.styleClampToEdge[handle] = style.clampToEdge ?? true;
    this.styleCount = handle + 1;
    return handle;
  }

  /**
   * Start (re)painting the baked terrain surface. Call at load/level time, then
   * paint world-space rects with paintBackgroundRect. Returns false when the
   * platform cannot allocate a surface — draw() then falls back to a flat fill.
   */
  beginBackgroundPaint(fillColor: number, alphaEnabled = false): boolean {
    if (!this.surface || this.surfaceWidth !== this.contentWidth || this.surfaceHeight !== this.contentHeight) {
      this.surface = createMiniMapSurface(this.contentWidth, this.contentHeight, alphaEnabled);
      this.surfaceWidth = this.surface ? this.contentWidth : 0;
      this.surfaceHeight = this.surface ? this.contentHeight : 0;
      this.viewportRegion = undefined;
    }
    if (!this.surface) {
      return false;
    }
    this.surface.Clear(fillColor);
    return true;
  }

  /** Paint a world-space rect onto the baked surface (call between level loads, not per frame). */
  paintBackgroundRect(worldX: number, worldY: number, worldWidth: number, worldHeight: number, color: number): void {
    const surface = this.surface;
    if (!surface) {
      return;
    }
    const left = Math.floor((worldX - this.worldOriginX) * this.scaleX);
    const top = Math.floor((worldY - this.worldOriginY) * this.scaleY);
    const right = Math.ceil((worldX + worldWidth - this.worldOriginX) * this.scaleX);
    const bottom = Math.ceil((worldY + worldHeight - this.worldOriginY) * this.scaleY);
    surface.DrawRect(left, top, Math.max(1, right - left), Math.max(1, bottom - top), color);
  }

  /** Drop the baked surface; draw() reverts to the flat background fill. */
  clearBackground(): void {
    this.surface = undefined;
    this.surfaceWidth = 0;
    this.surfaceHeight = 0;
    this.viewportRegion = undefined;
  }

  /** Advance the blink clock. Call once per update tick. */
  update(deltaMs: number): void {
    if (deltaMs > 0) {
      this.clockMs += deltaMs;
    }
  }

/** @hotPath — frame + terrain blit; must not allocate (C2). */
  draw(screen: GameScreen): void {
    if (!this.isVisible) {
      return;
    }
    const borderWidth = this.borderWidth;
    if (borderWidth > 0) {
      screen.DrawRect(
        Math.round(this.originX - borderWidth),
        Math.round(this.originY - borderWidth),
        this.mapWidth + borderWidth * 2,
        this.mapHeight + borderWidth * 2,
        this.effectiveBorder,
      );
    }
    if (this.surface) {
      const source = this.getViewportSource();
      screen.DrawObject(Math.round(this.originX), Math.round(this.originY), source);
    } else {
      screen.DrawRect(Math.round(this.originX), Math.round(this.originY), this.mapWidth, this.mapHeight, this.effectiveBackground);
    }
  }

/** @hotPath — one square per entity per frame; must not allocate (C2). */
  drawMarker(screen: GameScreen, styleHandle: number, worldX: number, worldY: number): void {
    if (!this.isVisible) {
      return;
    }
    const period = this.styleBlinkPeriods[styleHandle];
    if (period > 0 && this.clockMs % period >= this.styleBlinkOnMs[styleHandle]) {
      return;
    }
    if (!this.styleClampToEdge[styleHandle] && this.isOutsideViewport(worldX, worldY)) {
      return;
    }
    const size = this.styleSizes[styleHandle];
    const px = this.clampMarkerX(this.originX + (worldX - this.viewportWorldX) * this.scaleX - size * 0.5, size);
    const py = this.clampMarkerY(this.originY + (worldY - this.viewportWorldY) * this.scaleY - size * 0.5, size);
    screen.DrawRect(Math.round(px), Math.round(py), size, size, this.styleColors[styleHandle]);
  }

/** @hotPath — marker plus a direction nub (player arrow); must not allocate (C2). */
  drawHeadingMarker(screen: GameScreen, styleHandle: number, worldX: number, worldY: number, headingRadians: number): void {
    if (!this.isVisible) {
      return;
    }
    const period = this.styleBlinkPeriods[styleHandle];
    if (period > 0 && this.clockMs % period >= this.styleBlinkOnMs[styleHandle]) {
      return;
    }
    if (!this.styleClampToEdge[styleHandle] && this.isOutsideViewport(worldX, worldY)) {
      return;
    }
    const size = this.styleSizes[styleHandle];
    const px = this.clampMarkerX(this.originX + (worldX - this.viewportWorldX) * this.scaleX - size * 0.5, size);
    const py = this.clampMarkerY(this.originY + (worldY - this.viewportWorldY) * this.scaleY - size * 0.5, size);
    const color = this.styleColors[styleHandle];
    screen.DrawRect(Math.round(px), Math.round(py), size, size, color);
    const nubSize = size < 4 ? 1 : 2;
    const reach = size * 0.5 + nubSize;
    const nubX = px + size * 0.5 + Math.cos(headingRadians) * reach - nubSize * 0.5;
    const nubY = py + size * 0.5 + Math.sin(headingRadians) * reach - nubSize * 0.5;
    screen.DrawRect(Math.round(nubX), Math.round(nubY), nubSize, nubSize, color);
  }

/** @hotPath — camera-view outline (4 strips); must not allocate (C2). */
  drawViewport(screen: GameScreen, worldX: number, worldY: number, worldViewWidth: number, worldViewHeight: number, color: number, thickness = 1): void {
    if (!this.isVisible) {
      return;
    }
    let left = this.originX + (worldX - this.viewportWorldX) * this.scaleX;
    let top = this.originY + (worldY - this.viewportWorldY) * this.scaleY;
    let right = left + worldViewWidth * this.scaleX;
    let bottom = top + worldViewHeight * this.scaleY;
    const mapLeft = this.originX;
    const mapTop = this.originY;
    const mapRight = this.originX + this.mapWidth;
    const mapBottom = this.originY + this.mapHeight;
    if (left < mapLeft) left = mapLeft;
    if (top < mapTop) top = mapTop;
    if (right > mapRight) right = mapRight;
    if (bottom > mapBottom) bottom = mapBottom;
    const width = Math.round(right - left);
    const height = Math.round(bottom - top);
    if (width <= 0 || height <= 0) {
      return;
    }
    const x = Math.round(left);
    const y = Math.round(top);
    screen.DrawRect(x, y, width, thickness, color);
    screen.DrawRect(x, y + height - thickness, width, thickness, color);
    screen.DrawRect(x, y, thickness, height, color);
    screen.DrawRect(x + width - thickness, y, thickness, height, color);
  }

  /** World → screen X on the map (for custom overlays drawn by the game). */
  toMapX(worldX: number): number {
    return this.originX + (worldX - this.viewportWorldX) * this.scaleX;
  }

  /** World → screen Y on the map (for custom overlays drawn by the game). */
  toMapY(worldY: number): number {
    return this.originY + (worldY - this.viewportWorldY) * this.scaleY;
  }

  dispose(): void {
    this.surface = undefined;
    this.viewportRegion = undefined;
  }

  private recomputeScale(): void {
    this.viewportWorldWidth = Math.min(this.worldWidth, Math.max(1, this.viewportWorldWidth));
    this.viewportWorldHeight = Math.min(this.worldHeight, Math.max(1, this.viewportWorldHeight));
    this.scaleX = this.mapWidth / this.viewportWorldWidth;
    this.scaleY = this.mapHeight / this.viewportWorldHeight;
    this.contentWidth = Math.max(this.mapWidth, Math.ceil(this.worldWidth * this.scaleX));
    this.contentHeight = Math.max(this.mapHeight, Math.ceil(this.worldHeight * this.scaleY));
    this.scrollTo(this.viewportWorldX, this.viewportWorldY);
  }

  private invalidateProjection(): void {
    this.surface = undefined;
    this.surfaceWidth = 0;
    this.surfaceHeight = 0;
    this.viewportRegion = undefined;
    this.viewportRegionX = 0;
    this.viewportRegionY = 0;
    this.recomputeScale();
  }

  private isOutsideViewport(worldX: number, worldY: number): boolean {
    return worldX < this.viewportWorldX
      || worldY < this.viewportWorldY
      || worldX > this.viewportWorldX + this.viewportWorldWidth
      || worldY > this.viewportWorldY + this.viewportWorldHeight;
  }

  private getViewportSource(): GameBitmapSource | GameRegionSource {
    const surface = this.surface!;
    if (this.contentWidth === this.mapWidth && this.contentHeight === this.mapHeight) {
      return surface;
    }
    const sourceX = Math.round((this.viewportWorldX - this.worldOriginX) * this.scaleX);
    const sourceY = Math.round((this.viewportWorldY - this.worldOriginY) * this.scaleY);
    if (!this.viewportRegion) {
      this.viewportRegion = createMiniMapRegion(surface, sourceX, sourceY, this.mapWidth, this.mapHeight);
      this.viewportRegionX = sourceX;
      this.viewportRegionY = sourceY;
    } else if (sourceX !== this.viewportRegionX || sourceY !== this.viewportRegionY) {
      this.viewportRegion.Offset(sourceX - this.viewportRegionX, sourceY - this.viewportRegionY, 0, 0);
      this.viewportRegionX = sourceX;
      this.viewportRegionY = sourceY;
    }
    return this.viewportRegion;
  }

  private clampMarkerX(px: number, size: number): number {
    const min = this.originX;
    const max = this.originX + this.mapWidth - size;
    return px < min ? min : (px > max ? max : px);
  }

  private clampMarkerY(py: number, size: number): number {
    const min = this.originY;
    const max = this.originY + this.mapHeight - size;
    return py < min ? min : (py > max ? max : py);
  }
}

/** Scale an RGBA color's alpha byte without bitwise ops (safe for colors above 2^31). */
function scaleColorAlpha(color: number, opacity: number): number {
  if (opacity >= 1) {
    return color;
  }
  const alpha = color % 256;
  const scaled = Math.round(alpha * opacity);
  return color - alpha + (scaled < 0 ? 0 : (scaled > 255 ? 255 : scaled));
}

function createMiniMapSurface(width: number, height: number, alphaEnabled: boolean): Hs2dMiniMapSurface | undefined {
  if (width <= 0 || height <= 0) {
    return undefined;
  }
  return CreateObject<Hs2dMiniMapSurface>('roBitmap', { width, height, AlphaEnable: alphaEnabled } as unknown as string);
}

function createMiniMapRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, while the shared overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}

function clampScalar(value: number, minimum: number, maximum: number): number {
  return value < minimum ? minimum : (value > maximum ? maximum : value);
}
