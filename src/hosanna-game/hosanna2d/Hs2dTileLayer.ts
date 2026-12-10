import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';
import type { Hs2dCameraLike, Hs2dTileLayerStats } from './types';

interface TileEntry {
  sprite: GameSpriteHandle;
  worldCellX: number;
  worldCellY: number;
  regionIndex: number;
  isDrawable: boolean;
}

export interface Hs2dTileLayerOptions {
  id: string;
  compositor: GameCompositor;
  tileWidth: number;
  tileHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Smallest camera scale the layer must support; sizes the pool once (C2). */
  minScale?: number;
  poolPadding?: number;
  projectionScaleRatio?: number;
  zIndex?: number;
  offscreenX?: number;
  offscreenY?: number;
  getRegionIndex(cellX: number, cellY: number): number;
  getRegion(regionIndex: number): GameRegionSource | undefined;
}

export interface Hs2dTileGridLayerOptions {
  id: string;
  compositor: GameCompositor;
  tileWidth: number;
  tileHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  /** Smallest camera scale the layer must support; sizes the pool once (C2). */
  minScale?: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  poolPadding?: number;
  projectionScaleRatio?: number;
  zIndex?: number;
  offscreenX?: number;
  offscreenY?: number;
}

type Hs2dTileLayerConstructorOptions = Hs2dTileLayerOptions | Hs2dTileGridLayerOptions;

export class Hs2dTileLayer {
  private readonly id: string;
  private readonly compositor: GameCompositor;
  private readonly tileWidth: number;
  private readonly tileHeight: number;
  private readonly poolPadding: number;
  private readonly zIndex: number;
  private readonly offscreenX: number;
  private readonly offscreenY: number;
  private readonly getRegionIndex: (cellX: number, cellY: number) => number;
  private readonly getRegion: (regionIndex: number) => GameRegionSource | undefined;
  private readonly worldColumns: number;
  private readonly worldRows: number;
  private readonly tileKinds: number[];
  private readonly regions: GameRegionSource[];
  private readonly projectionScaleRatio: number;
  private poolColumns = 0;
  private poolRows = 0;
  // Active window for the CURRENT zoom: the pool is sized for the smallest
  // zoom, but the per-frame loop only walks the cells the current scale can
  // show — iterating the full worst-case pool in interpreted BRS costs
  // milliseconds (measured ~13fps on device at default zoom).
  private activeColumns = 0;
  private activeRows = 0;
  private readonly entries: TileEntry[] = [];
  private visibleTiles = 0;
  private recycledTiles = 0;
  private regionChanges = 0;
  private drawableChanges = 0;
  private movedTiles = 0;
  private hasCameraState = false;
  private lastCameraX = 0;
  private lastCameraY = 0;
  private lastCameraScale = 1;
  private lastViewportWidth = 0;
  private lastViewportHeight = 0;

  constructor(options: Hs2dTileLayerConstructorOptions) {
    this.id = options.id;
    this.compositor = options.compositor;
    this.tileWidth = options.tileWidth;
    this.tileHeight = options.tileHeight;
    this.poolPadding = Math.max(0, Math.floor(options.poolPadding ?? 2));
    this.projectionScaleRatio = options.projectionScaleRatio ?? 1;
    this.zIndex = options.zIndex ?? 0;
    this.offscreenX = options.offscreenX ?? -1000;
    this.offscreenY = options.offscreenY ?? -1000;
    if (isTileGridLayerOptions(options)) {
      this.worldColumns = Math.max(0, Math.floor(options.worldColumns));
      this.worldRows = Math.max(0, Math.floor(options.worldRows));
      this.tileKinds = options.tileKinds;
      this.regions = options.regions;
      this.getRegionIndex = (cellX, cellY) => this.getTileGridRegionIndex(cellX, cellY);
      this.getRegion = (regionIndex) => this.regions[regionIndex];
    } else {
      this.worldColumns = 0;
      this.worldRows = 0;
      this.tileKinds = [];
      this.regions = [];
      this.getRegionIndex = options.getRegionIndex;
      this.getRegion = options.getRegion;
    }
    // Size the pool ONCE for the smallest supported zoom (C2: growing later
    // would recreate every tile sprite mid-game).
    const minScale = Math.max(0.1, options.minScale ?? 1);
    this.createPool(options.viewportWidth / minScale, options.viewportHeight / minScale);
  }

/** @hotPath — per-frame visible-tile sync; must not allocate (C2). */
  update(camera: Hs2dCameraLike): void {
    if (this.isSameCamera(camera)) {
      this.resetDeltaStats();
      return;
    }
    this.rememberCamera(camera);
    // Pool must cover the visible WORLD extent (viewport/scale): zooming OUT
    // widens the window and an unscaled pool culls tiles at the right/bottom.
    // (Zoomed in, the window shrinks — the unscaled pool already covers it.)
    let poolScale = camera.scale;
    if (poolScale < 0.1) poolScale = 0.1;
    if (poolScale > 1) poolScale = 1;
    const projectionScale = this.getProjectionScale(camera.scale);
    this.ensurePoolSize(camera.viewportWidth / poolScale, camera.viewportHeight / poolScale);
    this.updateActiveWindow(camera);
    this.resetStats();
    hs_native_roku(`
      firstCellX = Int(camera.x / m.tileWidth) - m.poolPadding
      if camera.x < 0 and camera.x <> Int(camera.x / m.tileWidth) * m.tileWidth then firstCellX--
      firstCellY = Int(camera.y / m.tileHeight) - m.poolPadding
      if camera.y < 0 and camera.y <> Int(camera.y / m.tileHeight) * m.tileHeight then firstCellY--
      visible = 0
      recycled = 0
      regionChanges = 0
      drawableChanges = 0
      moved = 0
      projectionScale = 1 + (camera.scale - 1) * m.projectionScaleRatio
      row = 0
      while row < m.activeRows
        rowIndexBase = row * m.poolColumns
        col = 0
        while col < m.activeColumns
          poolIndex = rowIndexBase + col
          entry = m.entries[poolIndex]
          worldCellX = firstCellX + col
          worldCellY = firstCellY + row
          if m.worldColumns > 0
            if worldCellX < 0 or worldCellX >= m.worldColumns or worldCellY < 0 or worldCellY >= m.worldRows
              regionIndex = -1
            else
              regionIndex = m.tileKinds[(worldCellY * m.worldColumns) + worldCellX]
            end if
          else
            regionIndex = m.getRegionIndex(worldCellX, worldCellY)
          end if
          if entry.worldCellX <> worldCellX or entry.worldCellY <> worldCellY
            entry.worldCellX = worldCellX
            entry.worldCellY = worldCellY
            if entry.regionIndex <> regionIndex
              region = invalid
              if regionIndex >= 0
                if m.worldColumns > 0
                  region = m.regions[regionIndex]
                else
                  region = m.getRegion(regionIndex)
                end if
              end if
              if region <> invalid then entry.sprite.SetRegion(region)
              entry.regionIndex = regionIndex
              regionChanges++
            end if
            shouldDraw = false
            if regionIndex >= 0
              if m.worldColumns > 0
                shouldDraw = m.regions[regionIndex] <> invalid
              else
                shouldDraw = m.getRegion(regionIndex) <> invalid
              end if
            end if
            if entry.isDrawable <> shouldDraw
              entry.sprite.SetDrawableFlag(shouldDraw)
              entry.isDrawable = shouldDraw
              drawableChanges++
            end if
            if not shouldDraw
              ' park ONCE: per-frame offscreen MoveTo for empty cells costs ms
              entry.sprite.MoveTo(m.offscreenX, m.offscreenY)
            end if
            recycled++
          end if
          if entry.isDrawable
            entry.sprite.MoveTo(Int((worldCellX * m.tileWidth - camera.x) * projectionScale), Int((worldCellY * m.tileHeight - camera.y) * projectionScale))
            visible++
            moved++
          end if
          col++
        end while
        row++
      end while
      m.visibleTiles = visible
      m.recycledTiles = recycled
      m.regionChanges = regionChanges
      m.drawableChanges = drawableChanges
      m.movedTiles = moved
      return invalid
    `);
    const firstCellX = floorToInt(camera.x / this.tileWidth) - this.poolPadding;
    const firstCellY = floorToInt(camera.y / this.tileHeight) - this.poolPadding;
    const columns = this.poolColumns;
    for (let row = 0; row < this.activeRows; row++) {
      const rowIndexBase = row * columns;
      for (let col = 0; col < this.activeColumns; col++) {
        const entry = this.entries[rowIndexBase + col];
        const worldCellX = firstCellX + col;
        const worldCellY = firstCellY + row;
        if (entry.worldCellX !== worldCellX || entry.worldCellY !== worldCellY) {
          this.recycleEntry(entry, worldCellX, worldCellY);
        }
        if (entry.isDrawable) {
          entry.sprite.MoveTo(
            floorToInt((worldCellX * this.tileWidth - camera.x) * projectionScale),
            floorToInt((worldCellY * this.tileHeight - camera.y) * projectionScale)
          );
          this.visibleTiles++;
          this.movedTiles++;
        }
      }
    }
  }

  /**
   * Shrinks the per-frame loop to the cells the CURRENT zoom can show; cells
   * beyond it are parked offscreen once when the window contracts.
   * @hotPath — early-returns unless the window size actually changed.
   */
  private updateActiveWindow(camera: Hs2dCameraLike): void {
    let scale = camera.scale;
    if (scale < 0.1) scale = 0.1;
    const requestedColumns = Math.ceil(camera.viewportWidth / scale / this.tileWidth) + this.poolPadding * 2 + 1;
    const requestedRows = Math.ceil(camera.viewportHeight / scale / this.tileHeight) + this.poolPadding * 2 + 1;
    const columns = requestedColumns < this.poolColumns ? requestedColumns : this.poolColumns;
    const rows = requestedRows < this.poolRows ? requestedRows : this.poolRows;
    if (columns === this.activeColumns && rows === this.activeRows) {
      return;
    }
    const previousColumns = this.activeColumns;
    const previousRows = this.activeRows;
    this.activeColumns = columns;
    this.activeRows = rows;
    if (columns >= previousColumns && rows >= previousRows) {
      return;
    }
    // Window contracted (zoomed in): park the no-longer-iterated entries so
    // they don't linger on screen at stale positions.
    for (let row = 0; row < previousRows; row++) {
      const rowIndexBase = row * this.poolColumns;
      for (let col = 0; col < previousColumns; col++) {
        if (row < rows && col < columns) {
          continue;
        }
        const entry = this.entries[rowIndexBase + col];
        if (entry) {
          entry.sprite.MoveTo(this.offscreenX, this.offscreenY);
        }
      }
    }
  }

  private getProjectionScale(cameraScale: number): number {
    return 1 + (cameraScale - 1) * this.projectionScaleRatio;
  }

  getStats(): Hs2dTileLayerStats {
    return {
      id: this.id,
      poolSize: this.entries.length,
      visibleTiles: this.visibleTiles,
      recycledTiles: this.recycledTiles,
      regionChanges: this.regionChanges,
      drawableChanges: this.drawableChanges,
      movedTiles: this.movedTiles,
    };
  }

  /**
   * Explicitly refreshes retained tile data without adding work to idle frames.
   *
   * Call this after mutating the retained `tileKinds` array, changing what
   * `getRegionIndex` returns, or replacing atlas entries returned by
   * `getRegion`. Every pooled cell is re-queried once so entries outside the
   * current zoom window are also correct when they become active later.
   */
  refreshRegions(): void {
    this.resetDeltaStats();
    const columns = this.poolColumns;
    const projectionScale = this.getProjectionScale(this.lastCameraScale);
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const nextRegionIndex = this.getRegionIndex(entry.worldCellX, entry.worldCellY);
      const region = nextRegionIndex >= 0 ? this.getRegion(nextRegionIndex) : undefined;
      if (region) {
        entry.sprite.SetRegion(region);
        this.regionChanges++;
      }
      entry.regionIndex = nextRegionIndex;

      const wasDrawable = entry.isDrawable;
      const shouldDraw = region !== undefined;
      if (wasDrawable !== shouldDraw) {
        entry.sprite.SetDrawableFlag(shouldDraw);
        entry.isDrawable = shouldDraw;
        this.drawableChanges++;
      }

      const row = Math.floor(i / columns);
      const col = i - row * columns;
      const isActive = row < this.activeRows && col < this.activeColumns;
      if (isActive && wasDrawable !== shouldDraw) {
        if (shouldDraw) {
          this.visibleTiles++;
        } else {
          this.visibleTiles--;
        }
      }
      if (!shouldDraw) {
        if (wasDrawable) {
          entry.sprite.MoveTo(this.offscreenX, this.offscreenY);
        }
      } else if (!wasDrawable && isActive && this.hasCameraState) {
        entry.sprite.MoveTo(
          floorToInt((entry.worldCellX * this.tileWidth - this.lastCameraX) * projectionScale),
          floorToInt((entry.worldCellY * this.tileHeight - this.lastCameraY) * projectionScale)
        );
        this.movedTiles++;
      }
    }
  }

  private createPool(viewportWidth: number, viewportHeight: number): void {
    this.poolColumns = this.getPoolColumns(viewportWidth);
    this.poolRows = this.getPoolRows(viewportHeight);
    // Recomputed from the camera on the next update().
    this.activeColumns = 0;
    this.activeRows = 0;
    const columns = this.poolColumns;
    const rows = this.poolRows;
    const fallbackRegion = this.getRegion(0);
    this.entries.length = 0;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const regionIndex = this.getRegionIndex(col, row);
        const region = this.getRegion(regionIndex) ?? fallbackRegion;
        if (!region) {
          continue;
        }
        const sprite = this.compositor.NewSprite(this.offscreenX, this.offscreenY, region, this.zIndex);
        const isDrawable = regionIndex >= 0;
        sprite.SetDrawableFlag(isDrawable);
        this.entries.push({ sprite, worldCellX: col, worldCellY: row, regionIndex, isDrawable });
      }
    }
  }

  private ensurePoolSize(viewportWidth: number, viewportHeight: number): void {
    const columns = this.getPoolColumns(viewportWidth);
    const rows = this.getPoolRows(viewportHeight);
    if (columns <= this.poolColumns && rows <= this.poolRows) {
      return;
    }
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].sprite.Remove();
    }
    this.createPool(viewportWidth, viewportHeight);
  }

  private recycleEntry(entry: TileEntry, worldCellX: number, worldCellY: number): void {
    entry.worldCellX = worldCellX;
    entry.worldCellY = worldCellY;
    const nextRegionIndex = this.getRegionIndex(worldCellX, worldCellY);
    if (entry.regionIndex !== nextRegionIndex) {
      const region = this.getRegion(nextRegionIndex);
      if (region) {
        entry.sprite.SetRegion(region);
      }
      entry.regionIndex = nextRegionIndex;
      this.regionChanges++;
    }
    const shouldDraw = nextRegionIndex >= 0 && this.getRegion(nextRegionIndex) !== undefined;
    if (entry.isDrawable !== shouldDraw) {
      entry.sprite.SetDrawableFlag(shouldDraw);
      entry.isDrawable = shouldDraw;
      this.drawableChanges++;
    }
    if (!shouldDraw) {
      // Park ONCE here: empty cells dominate the window (sky), and a per-frame
      // offscreen MoveTo for each costs milliseconds in interpreted BRS.
      entry.sprite.MoveTo(this.offscreenX, this.offscreenY);
    }
    this.recycledTiles++;
  }

  private resetStats(): void {
    this.visibleTiles = 0;
    this.resetDeltaStats();
  }

  private resetDeltaStats(): void {
    this.recycledTiles = 0;
    this.regionChanges = 0;
    this.drawableChanges = 0;
    this.movedTiles = 0;
  }

  private isSameCamera(camera: Hs2dCameraLike): boolean {
    if (!this.hasCameraState) return false;
    if (camera.x !== this.lastCameraX) return false;
    if (camera.y !== this.lastCameraY) return false;
    if (camera.scale !== this.lastCameraScale) return false;
    if (camera.viewportWidth !== this.lastViewportWidth) return false;
    return camera.viewportHeight === this.lastViewportHeight;
  }

  private rememberCamera(camera: Hs2dCameraLike): void {
    this.hasCameraState = true;
    this.lastCameraX = camera.x;
    this.lastCameraY = camera.y;
    this.lastCameraScale = camera.scale;
    this.lastViewportWidth = camera.viewportWidth;
    this.lastViewportHeight = camera.viewportHeight;
  }

  private getTileGridRegionIndex(cellX: number, cellY: number): number {
    if (cellX < 0) return -1;
    if (cellX >= this.worldColumns) return -1;
    if (cellY < 0) return -1;
    if (cellY >= this.worldRows) return -1;
    return this.tileKinds[cellY * this.worldColumns + cellX] ?? -1;
  }

  private getPoolColumns(viewportWidth: number): number {
    return Math.floor(viewportWidth / this.tileWidth) + this.poolPadding * 2;
  }

  private getPoolRows(viewportHeight: number): number {
    return Math.floor(viewportHeight / this.tileHeight) + this.poolPadding * 2;
  }
}

function isTileGridLayerOptions(options: Hs2dTileLayerConstructorOptions): options is Hs2dTileGridLayerOptions {
  return 'tileKinds' in options;
}

function floorToInt(value: number): number {
  const result = Math.trunc(value);
  return value < 0 && value !== result ? result - 1 : result;
}
