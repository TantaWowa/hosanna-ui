import type { GameCamera } from '../camera/GameCamera';
import type { GameRegionSource, GameScreen } from '../core/types';
import { BaseSceneLayer, type GameSceneRenderer, type SceneRenderSurface } from '../scene';
import type { Hs2dTileLayerStats } from './types';

export interface Hs2dRingTileLayerOptions {
  id: string;
  tileWidth: number;
  tileHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Smallest supported camera scale. The ring is sized for this zoom. */
  minScale?: number;
  /** Extra tile slots retained on every edge of the visible window. */
  poolPadding?: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  clearColor?: number;
  /** Enable alpha for overlay tile rings. Opaque terrain rings remain faster. */
  alphaEnable?: boolean;
  /**
   * @deprecated Retained for source compatibility and ignored. Device testing
   * showed that realizing offscreen scratch strips through ifDraw2D.Finish
   * introduces recurring 60ms+ Roku stalls. The ring always uses bounded
   * direct entering-strip paints instead.
   */
  preparationTileBudget?: number;
}

/**
 * Explicit ring-renderer counters for the most recent update/mutation and
 * compose pass. The inherited counters remain populated for compatibility;
 * new diagnostics should prefer these names instead of interpreting the
 * generic tile-layer fields differently for each renderer.
 */
export interface Hs2dRingTileLayerStats extends Hs2dTileLayerStats {
  renderMode: 'ring-surface';
  /** Live ring slots whose world tile was evaluated this update. */
  repaintedTiles: number;
  /** Valid atlas tiles drawn into those slots. */
  paintedTiles: number;
  /** Ring-surface Clear/DrawRect commands this update. */
  clearOperations: number;
  /** Persistent crop regions blitted by the most recent compose call. */
  composedRegions: number;
  /** Always zero; retained for diagnostic compatibility. */
  preparedTiles: number;
  /** Always zero; retained for diagnostic compatibility. */
  preparedStripBlits: number;
  /** Entering strips repainted directly during this update. */
  fallbackStrips: number;
  /** Always zero; retained for diagnostic compatibility. */
  deadlinePreparedTiles: number;
  /** Always false: synchronous scratch preparation is disabled on Roku. */
  preparationEnabled: boolean;
  /** Always zero: direct strips have no deferred preparation budget. */
  preparationTileBudget: number;
}

const DEFAULT_CLEAR_COLOR = 0x000000ff;
// Roku draw2d textures wider/taller than 2048px render corrupted (or fail to
// allocate on lower-memory models). Keep the single ring bitmap inside that
// native limit even when callers request generous overscan padding.
const MAX_ROKU_SURFACE_DIMENSION = 2048;

/**
 * Dynamic opaque tile layer backed by one viewport-sized toroidal bitmap.
 *
 * The bitmap contains a ring of physical tile slots. Sub-cell camera motion
 * only moves four persistent crop regions; crossing a tile boundary repaints
 * the entering row/column into the slots that just left the window. There are
 * no compositor sprites, and steady-state update/compose do not allocate.
 * Growing the viewport is an explicit cold event that rebuilds the surface.
 */
export class Hs2dRingTileLayer extends BaseSceneLayer {
  override readonly ownsTargetClear: boolean;
  private readonly tileWidth: number;
  private readonly tileHeight: number;
  private readonly worldColumns: number;
  private readonly worldRows: number;
  private readonly tileKinds: number[];
  private readonly regions: GameRegionSource[];
  private readonly regionScaleX: number[] = [];
  private readonly regionScaleY: number[] = [];
  private readonly clearColor: number;
  private readonly alphaEnable: boolean;
  private readonly minScale: number;
  private readonly requestedPoolPadding: number;
  private poolPadding = 0;
  private ringColumns = 0;
  private ringRows = 0;
  private ringWidth = 0;
  private ringHeight = 0;

  private surface?: SceneRenderSurface;
  private readonly cropRegions: Array<GameRegionSource | undefined>;
  private readonly cropX: number[];
  private readonly cropY: number[];
  private readonly cropWidth: number[];
  private readonly cropHeight: number[];

  private initialized = false;
  private firstWorldColumn = 0;
  private firstWorldRow = 0;
  private ringOriginColumn = 0;
  private ringOriginRow = 0;
  private hasCameraState = false;
  private lastCameraX = 0;
  private lastCameraY = 0;
  private lastCameraScale = 1;
  private lastViewportWidth = 0;
  private lastViewportHeight = 0;

  private visibleTiles = 0;
  private repaintedTiles = 0;
  private paintedRegions = 0;
  private changedSlots = 0;
  private clearOperations = 0;
  private composedRegions = 0;
  private fallbackStrips = 0;
  private readonly stats: Hs2dRingTileLayerStats;

  constructor(options: Hs2dRingTileLayerOptions) {
    super(options.id);
    this.tileWidth = Math.max(1, Math.floor(options.tileWidth));
    this.tileHeight = Math.max(1, Math.floor(options.tileHeight));
    this.worldColumns = Math.max(0, Math.floor(options.worldColumns));
    this.worldRows = Math.max(0, Math.floor(options.worldRows));
    this.tileKinds = options.tileKinds;
    this.regions = options.regions;
    this.refreshRegionScales();
    this.clearColor = options.clearColor ?? DEFAULT_CLEAR_COLOR;
    this.alphaEnable = options.alphaEnable ?? false;
    this.ownsTargetClear = !this.alphaEnable;
    this.minScale = Math.max(0.1, options.minScale ?? 1);
    this.requestedPoolPadding = Math.max(0, Math.floor(options.poolPadding ?? 1));
    this.ensureRingLayout(options.viewportWidth, options.viewportHeight);
    this.stats = {
      id: options.id,
      renderMode: 'ring-surface',
      poolSize: this.ringColumns * this.ringRows,
      visibleTiles: 0,
      recycledTiles: 0,
      regionChanges: 0,
      drawableChanges: 0,
      movedTiles: 0,
      repaintedTiles: 0,
      paintedTiles: 0,
      clearOperations: 0,
      composedRegions: 0,
      preparedTiles: 0,
      preparedStripBlits: 0,
      fallbackStrips: 0,
      deadlinePreparedTiles: 0,
      preparationEnabled: false,
      preparationTileBudget: 0,
    };

    // Preallocated JS arrays. Their native roRegion entries are replaced only
    // on attach or a cold viewport-growth rebuild.
    this.cropRegions = [undefined, undefined, undefined, undefined];
    this.cropX = [0, 0, 0, 0];
    this.cropY = [0, 0, 0, 0];
    this.cropWidth = [1, 1, 1, 1];
    this.cropHeight = [1, 1, 1, 1];
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    this.rebuildRingSurface(scene);
  }

  /** @hotPath — steady state does not allocate; viewport growth rebuilds once. */
  override update(camera: GameCamera): void {
    // Viewport changes are cold layout events. Grow and rebuild the ring once
    // rather than silently cropping composition to the constructor-time size.
    if (this.ensureRingLayout(camera.viewportWidth, camera.viewportHeight)) {
      this.rebuildRingSurface(this.requireScene());
    }
    if (this.isSameCamera(camera)) {
      this.resetPaintStats();
      return;
    }
    this.rememberCamera(camera);
    this.resetPaintStats();
    this.updateVisibleTileCount(camera);
    if (!this.surface) {
      return;
    }

    const nextFirstColumn = floorToInt(camera.x / this.tileWidth) - this.poolPadding;
    const nextFirstRow = floorToInt(camera.y / this.tileHeight) - this.poolPadding;
    if (!this.initialized) {
      this.firstWorldColumn = nextFirstColumn;
      this.firstWorldRow = nextFirstRow;
      this.ringOriginColumn = 0;
      this.ringOriginRow = 0;
      this.repaintAll();
      this.initialized = true;
      return;
    }

    const columnDelta = nextFirstColumn - this.firstWorldColumn;
    const rowDelta = nextFirstRow - this.firstWorldRow;
    if (columnDelta === 0 && rowDelta === 0) {
      return;
    }

    if (Math.abs(columnDelta) >= this.ringColumns || Math.abs(rowDelta) >= this.ringRows) {
      this.firstWorldColumn = nextFirstColumn;
      this.firstWorldRow = nextFirstRow;
      this.ringOriginColumn = 0;
      this.ringOriginRow = 0;
      this.repaintAll();
      return;
    }

    this.firstWorldColumn = nextFirstColumn;
    this.firstWorldRow = nextFirstRow;
    this.ringOriginColumn = positiveMod(this.ringOriginColumn + columnDelta, this.ringColumns);
    this.ringOriginRow = positiveMod(this.ringOriginRow + rowDelta, this.ringRows);
    this.repaintEnteringSlots(columnDelta, rowDelta);
  }

  /** @hotPath — up to four direct screen blits, with persistent crop regions. */
  override compose(screen: GameScreen): void {
    this.composedRegions = 0;
    if (!this.initialized) return;
    if (!this.surface) return;

    const camera = this.requireScene().camera;
    const scale = maxScalar(0.1, camera.scale);
    const logicalCameraX = camera.x - this.firstWorldColumn * this.tileWidth;
    const logicalCameraY = camera.y - this.firstWorldRow * this.tileHeight;
    const logicalSourceX = floorToInt(logicalCameraX);
    const logicalSourceY = floorToInt(logicalCameraY);
    const fractionX = logicalCameraX - logicalSourceX;
    const fractionY = logicalCameraY - logicalSourceY;
    const cropWidth = Math.ceil(camera.viewportWidth / scale) + 1;
    const cropHeight = Math.ceil(camera.viewportHeight / scale) + 1;
    const sourceX = positiveMod(this.ringOriginColumn * this.tileWidth + logicalSourceX, this.ringWidth);
    const sourceY = positiveMod(this.ringOriginRow * this.tileHeight + logicalSourceY, this.ringHeight);

    const firstWidth = minScalar(cropWidth, this.ringWidth - sourceX);
    const secondWidth = cropWidth - firstWidth;
    const firstHeight = minScalar(cropHeight, this.ringHeight - sourceY);
    const secondHeight = cropHeight - firstHeight;

    // Snap shared destination edges once so independently-scaled quadrants
    // meet exactly at fractional zooms (no one-pixel seams).
    let drawX0 = 0;
    let drawY0 = 0;
    if (fractionX !== 0) drawX0 = -Math.round(fractionX * scale);
    if (fractionY !== 0) drawY0 = -Math.round(fractionY * scale);
    const drawX1 = Math.round(drawX0 + firstWidth * scale);
    const drawY1 = Math.round(drawY0 + firstHeight * scale);
    const drawX2 = Math.round(drawX0 + cropWidth * scale);
    const drawY2 = Math.round(drawY0 + cropHeight * scale);

    this.composeCrop(screen, 0, sourceX, sourceY, firstWidth, firstHeight, drawX0, drawY0, drawX1, drawY1);
    if (secondWidth > 0) {
      this.composeCrop(screen, 1, 0, sourceY, secondWidth, firstHeight, drawX1, drawY0, drawX2, drawY1);
    }
    if (secondHeight > 0) {
      this.composeCrop(screen, 2, sourceX, 0, firstWidth, secondHeight, drawX0, drawY1, drawX1, drawY2);
    }
    if (secondWidth > 0) {
      if (secondHeight > 0) {
        this.composeCrop(screen, 3, 0, 0, secondWidth, secondHeight, drawX1, drawY1, drawX2, drawY2);
      }
    }
  }

  /** Updates map data and immediately repaints the slot when it is in the ring. */
  setTile(column: number, row: number, regionIndex: number): boolean {
    const tileColumn = Math.floor(column);
    const tileRow = Math.floor(row);
    if (tileColumn < 0 || tileColumn >= this.worldColumns || tileRow < 0 || tileRow >= this.worldRows) {
      return false;
    }
    const index = tileRow * this.worldColumns + tileColumn;
    if (this.tileKinds[index] === regionIndex) {
      return true;
    }
    this.tileKinds[index] = regionIndex;
    this.resetPaintStats();
    if (!this.surface || !this.initialized) {
      return true;
    }
    const logicalColumn = tileColumn - this.firstWorldColumn;
    const logicalRow = tileRow - this.firstWorldRow;
    if (logicalColumn >= 0 && logicalColumn < this.ringColumns && logicalRow >= 0 && logicalRow < this.ringRows) {
      this.repaintCell(logicalColumn, logicalRow, true);
    }
    return true;
  }

  /** Repaints every retained slot after atlas regions are replaced or changed. */
  refreshRegions(): void {
    this.resetPaintStats();
    this.refreshRegionScales();
    if (this.surface && this.initialized) {
      this.repaintAll();
    }
  }

  getStats(): Hs2dRingTileLayerStats {
    const stats = this.stats;
    stats.poolSize = this.ringColumns * this.ringRows;
    stats.visibleTiles = this.visibleTiles;
    // Ring semantics: evaluated tiles during this update, valid atlas draws,
    // changed live slots, and crop/strip blits. The retained object keeps HUD
    // sampling allocation-free on Roku.
    stats.recycledTiles = this.repaintedTiles;
    stats.regionChanges = this.paintedRegions;
    stats.drawableChanges = this.changedSlots;
    stats.movedTiles = this.composedRegions;
    stats.repaintedTiles = this.repaintedTiles;
    stats.paintedTiles = this.paintedRegions;
    stats.clearOperations = this.clearOperations;
    stats.composedRegions = this.composedRegions;
    stats.preparedTiles = 0;
    stats.preparedStripBlits = 0;
    stats.fallbackStrips = this.fallbackStrips;
    stats.deadlinePreparedTiles = 0;
    stats.preparationEnabled = false;
    stats.preparationTileBudget = 0;
    return stats;
  }

  dispose(): void {
    this.surface = undefined;
    for (let i = 0; i < 4; i++) {
      this.cropRegions[i] = undefined;
    }
    this.initialized = false;
    this.hasCameraState = false;
    this.resetPaintStats();
    this.composedRegions = 0;
  }

  /**
   * Grows the retained ring layout for a viewport at the configured minimum
   * scale. Returns true only when the attached bitmap must be rebuilt.
   */
  private ensureRingLayout(viewportWidth: number, viewportHeight: number): boolean {
    const safeViewportWidth = viewportWidth < 1 ? 1 : viewportWidth;
    const safeViewportHeight = viewportHeight < 1 ? 1 : viewportHeight;
    const visibleColumns = Math.ceil(safeViewportWidth / this.minScale / this.tileWidth);
    const visibleRows = Math.ceil(safeViewportHeight / this.minScale / this.tileHeight);
    // The extra non-padding slot covers the trailing edge during sub-pixel pan.
    const baseColumns = visibleColumns + 1;
    const baseRows = visibleRows + 1;
    const maxColumns = Math.floor(MAX_ROKU_SURFACE_DIMENSION / this.tileWidth);
    const maxRows = Math.floor(MAX_ROKU_SURFACE_DIMENSION / this.tileHeight);
    if (baseColumns > maxColumns || baseRows > maxRows) {
      throw new Error(
        'Hs2d ring tile layer ' + this.id + ' requires at least '
        + String(baseColumns * this.tileWidth) + 'x' + String(baseRows * this.tileHeight)
        + ' pixels for the visible window and trailing-edge slots, exceeding Roku\'s '
        + String(MAX_ROKU_SURFACE_DIMENSION) + 'px surface dimension limit.'
      );
    }
    const maxSafePaddingX = Math.floor((maxColumns - baseColumns) / 2);
    const maxSafePaddingY = Math.floor((maxRows - baseRows) / 2);
    const nextPoolPadding = minScalar(this.requestedPoolPadding, minScalar(maxSafePaddingX, maxSafePaddingY));
    const nextRingColumns = baseColumns + nextPoolPadding * 2;
    const nextRingRows = baseRows + nextPoolPadding * 2;
    const retainedColumns = baseColumns + this.poolPadding * 2;
    const retainedRows = baseRows + this.poolPadding * 2;
    if (retainedColumns <= this.ringColumns && retainedRows <= this.ringRows) {
      return false;
    }
    this.poolPadding = nextPoolPadding;
    this.ringColumns = nextRingColumns;
    this.ringRows = nextRingRows;
    this.ringWidth = this.ringColumns * this.tileWidth;
    this.ringHeight = this.ringRows * this.tileHeight;
    return this.surface !== undefined;
  }

  private rebuildRingSurface(scene: GameSceneRenderer): void {
    this.surface = scene.createSurface(this.id + ':ring', this.ringWidth, this.ringHeight, this.alphaEnable);
    this.surface.Clear(this.clearColor);
    for (let i = 0; i < 4; i++) {
      this.cropRegions[i] = scene.createRegion(this.surface, 0, 0, 1, 1);
      this.cropX[i] = 0;
      this.cropY[i] = 0;
      this.cropWidth[i] = 1;
      this.cropHeight[i] = 1;
    }
    this.initialized = false;
    this.hasCameraState = false;
    this.ringOriginColumn = 0;
    this.ringOriginRow = 0;
    this.resetPaintStats();
    this.composedRegions = 0;
  }
  private repaintEnteringSlots(
    columnDelta: number,
    rowDelta: number,
  ): void {
    let incomingRowStart = 0;
    let incomingRowEnd = -rowDelta;
    if (rowDelta > 0) {
      incomingRowStart = this.ringRows - rowDelta;
      incomingRowEnd = this.ringRows;
    }
    let incomingColumnStart = 0;
    let incomingColumnEnd = -columnDelta;
    if (columnDelta > 0) {
      incomingColumnStart = this.ringColumns - columnDelta;
      incomingColumnEnd = this.ringColumns;
    }

    if (columnDelta !== 0) {
      this.fallbackStrips++;
      // The entering logical columns map to contiguous physical strips in
      // the toroidal bitmap (split at most once when they wrap). Bulk clear
      // before the exact direct repaint.
      this.clearPhysicalColumns(incomingColumnStart, incomingColumnEnd - incomingColumnStart);
      // Exclude intersections that the row pass below always owns.
      for (let logicalColumn = incomingColumnStart; logicalColumn < incomingColumnEnd; logicalColumn++) {
        for (let logicalRow = 0; logicalRow < this.ringRows; logicalRow++) {
          if (logicalRow < incomingRowStart) {
            this.repaintCell(logicalColumn, logicalRow, false);
          } else if (logicalRow >= incomingRowEnd) {
            this.repaintCell(logicalColumn, logicalRow, false);
          }
        }
      }
    }

    if (rowDelta !== 0) {
      this.fallbackStrips++;
      this.clearPhysicalRows(incomingRowStart, incomingRowEnd - incomingRowStart);
      for (let logicalRow = incomingRowStart; logicalRow < incomingRowEnd; logicalRow++) {
        for (let logicalColumn = 0; logicalColumn < this.ringColumns; logicalColumn++) {
          this.repaintCell(logicalColumn, logicalRow, false);
        }
      }
    }
  }

  private clearPhysicalColumns(logicalStart: number, count: number): void {
    if (count <= 0) return;
    const physicalStart = positiveMod(this.ringOriginColumn + logicalStart, this.ringColumns);
    const firstCount = minScalar(count, this.ringColumns - physicalStart);
    this.clearSurfaceRect(physicalStart * this.tileWidth, 0, firstCount * this.tileWidth, this.ringHeight);
    const wrappedCount = count - firstCount;
    if (wrappedCount > 0) {
      this.clearSurfaceRect(0, 0, wrappedCount * this.tileWidth, this.ringHeight);
    }
  }

  private clearPhysicalRows(logicalStart: number, count: number): void {
    if (count <= 0) return;
    const physicalStart = positiveMod(this.ringOriginRow + logicalStart, this.ringRows);
    const firstCount = minScalar(count, this.ringRows - physicalStart);
    this.clearSurfaceRect(0, physicalStart * this.tileHeight, this.ringWidth, firstCount * this.tileHeight);
    const wrappedCount = count - firstCount;
    if (wrappedCount > 0) {
      this.clearSurfaceRect(0, 0, this.ringWidth, wrappedCount * this.tileHeight);
    }
  }

  private clearSurfaceRect(x: number, y: number, width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const surface = this.surface as SceneRenderSurface;
    // Clear() replaces pixels, but DrawRect() obeys the destination bitmap's
    // alpha-blend state. Transparent DrawRect on an alpha-enabled overlay is
    // therefore a no-op unless replacement drawing is enabled temporarily.
    if (this.alphaEnable) surface.SetAlphaEnable(false);
    surface.DrawRect(x, y, width, height, this.clearColor);
    if (this.alphaEnable) surface.SetAlphaEnable(true);
    this.clearOperations++;
  }

  private repaintAll(): void {
    const surface = this.surface as SceneRenderSurface;
    surface.Clear(this.clearColor);
    this.clearOperations++;
    for (let logicalRow = 0; logicalRow < this.ringRows; logicalRow++) {
      for (let logicalColumn = 0; logicalColumn < this.ringColumns; logicalColumn++) {
        this.repaintCell(logicalColumn, logicalRow, false);
      }
    }
  }

  private repaintCell(logicalColumn: number, logicalRow: number, clearSlot: boolean): void {
    const surface = this.surface as SceneRenderSurface;
    const physicalColumn = positiveMod(this.ringOriginColumn + logicalColumn, this.ringColumns);
    const physicalRow = positiveMod(this.ringOriginRow + logicalRow, this.ringRows);
    const drawX = physicalColumn * this.tileWidth;
    const drawY = physicalRow * this.tileHeight;
    if (clearSlot) {
      this.clearSurfaceRect(drawX, drawY, this.tileWidth, this.tileHeight);
    }
    this.repaintedTiles++;
    this.changedSlots++;

    const worldColumn = this.firstWorldColumn + logicalColumn;
    const worldRow = this.firstWorldRow + logicalRow;
    if (worldColumn < 0 || worldColumn >= this.worldColumns || worldRow < 0 || worldRow >= this.worldRows) {
      return;
    }
    const regionIndex = this.tileKinds[worldRow * this.worldColumns + worldColumn] ?? -1;
    if (regionIndex < 0) {
      return;
    }
    const region = this.regions[regionIndex];
    if (!region) {
      return;
    }
    const scaleX = this.regionScaleX[regionIndex];
    const scaleY = this.regionScaleY[regionIndex];
    if (scaleX === 1 && scaleY === 1) {
      surface.DrawObject(drawX, drawY, region);
    } else {
      surface.DrawScaledObject(drawX, drawY, scaleX, scaleY, region);
    }
    this.paintedRegions++;
  }

  private refreshRegionScales(): void {
    this.regionScaleX.length = this.regions.length;
    this.regionScaleY.length = this.regions.length;
    for (let i = 0; i < this.regions.length; i++) {
      const region = this.regions[i];
      if (!region) {
        this.regionScaleX[i] = 1;
        this.regionScaleY[i] = 1;
        continue;
      }
      this.regionScaleX[i] = this.tileWidth / region.GetWidth();
      this.regionScaleY[i] = this.tileHeight / region.GetHeight();
    }
  }

  private composeCrop(
    screen: GameScreen,
    index: number,
    sourceX: number,
    sourceY: number,
    width: number,
    height: number,
    drawX: number,
    drawY: number,
    drawMaxX: number,
    drawMaxY: number,
  ): void {
    if (width <= 0 || height <= 0 || drawMaxX <= drawX || drawMaxY <= drawY) {
      return;
    }
    const region = this.cropRegions[index];
    if (!region) {
      return;
    }
    if (
      sourceX !== this.cropX[index]
      || sourceY !== this.cropY[index]
      || width !== this.cropWidth[index]
      || height !== this.cropHeight[index]
    ) {
      region.Offset(
        sourceX - this.cropX[index],
        sourceY - this.cropY[index],
        width - this.cropWidth[index],
        height - this.cropHeight[index],
      );
      this.cropX[index] = sourceX;
      this.cropY[index] = sourceY;
      this.cropWidth[index] = width;
      this.cropHeight[index] = height;
    }
    const drawWidth = drawMaxX - drawX;
    const drawHeight = drawMaxY - drawY;
    if (drawWidth === width && drawHeight === height) {
      screen.DrawObject(drawX, drawY, region);
    } else {
      screen.DrawScaledObject(drawX, drawY, drawWidth / width, drawHeight / height, region);
    }
    this.composedRegions++;
  }

  private updateVisibleTileCount(camera: GameCamera): void {
    if (this.worldColumns <= 0 || this.worldRows <= 0) {
      this.visibleTiles = 0;
      return;
    }
    const scale = maxScalar(0.1, camera.scale);
    const firstColumn = floorToInt(camera.x / this.tileWidth);
    const firstRow = floorToInt(camera.y / this.tileHeight);
    const lastColumn = floorToInt((camera.x + camera.viewportWidth / scale - 0.000001) / this.tileWidth);
    const lastRow = floorToInt((camera.y + camera.viewportHeight / scale - 0.000001) / this.tileHeight);
    if (lastColumn < 0) {
      this.visibleTiles = 0;
      return;
    }
    if (lastRow < 0) {
      this.visibleTiles = 0;
      return;
    }
    if (firstColumn >= this.worldColumns) {
      this.visibleTiles = 0;
      return;
    }
    if (firstRow >= this.worldRows) {
      this.visibleTiles = 0;
      return;
    }
    const visibleFirstColumn = maxScalar(0, firstColumn);
    const visibleFirstRow = maxScalar(0, firstRow);
    const visibleLastColumn = minScalar(this.worldColumns - 1, lastColumn);
    const visibleLastRow = minScalar(this.worldRows - 1, lastRow);
    this.visibleTiles = maxScalar(0, visibleLastColumn - visibleFirstColumn + 1)
      * maxScalar(0, visibleLastRow - visibleFirstRow + 1);
  }

  private resetPaintStats(): void {
    this.repaintedTiles = 0;
    this.paintedRegions = 0;
    this.changedSlots = 0;
    this.clearOperations = 0;
    this.fallbackStrips = 0;
  }

  private isSameCamera(camera: GameCamera): boolean {
    if (!this.hasCameraState) return false;
    if (camera.x !== this.lastCameraX) return false;
    if (camera.y !== this.lastCameraY) return false;
    if (camera.scale !== this.lastCameraScale) return false;
    if (camera.viewportWidth !== this.lastViewportWidth) return false;
    return camera.viewportHeight === this.lastViewportHeight;
  }

  private rememberCamera(camera: GameCamera): void {
    this.hasCameraState = true;
    this.lastCameraX = camera.x;
    this.lastCameraY = camera.y;
    this.lastCameraScale = camera.scale;
    this.lastViewportWidth = camera.viewportWidth;
    this.lastViewportHeight = camera.viewportHeight;
  }
}

function floorToInt(value: number): number {
  return Math.floor(value);
}

function positiveMod(value: number, divisor: number): number {
  const result = value % divisor;
  if (result < 0) return result + divisor;
  return result;
}

function minScalar(first: number, second: number): number {
  if (first < second) return first;
  return second;
}

function maxScalar(first: number, second: number): number {
  if (first > second) return first;
  return second;
}
