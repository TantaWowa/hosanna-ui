import type { GameRegionSource, GameScreen } from '../core/types';
import { BaseSceneLayer, type GameSceneRenderer, type SceneRenderSurface } from '../scene';
import type { Hs2dTileLayerStats } from './types';

export interface Hs2dChunkedTileLayerOptions {
  id: string;
  tileWidth: number;
  tileHeight: number;
  worldColumns: number;
  worldRows: number;
  tileKinds: number[];
  regions: GameRegionSource[];
  chunkWidth?: number;
  chunkHeight?: number;
  surfaceClearColor?: number;
  alphaEnable?: boolean;
}

/** Semantic counters for the retained cached-chunk renderer. */
export interface Hs2dChunkedTileLayerStats extends Hs2dTileLayerStats {
  renderMode: 'cached-chunks';
  /** Non-empty map cells retained across all chunk surfaces. */
  residentTiles: number;
  /** Atlas/tile draws performed while initially painting the chunk surfaces. */
  paintedTiles: number;
  /** Chunk surfaces actually composed during the latest frame. */
  composedChunks: number;
  /** Cumulative chunk-surface builds. Stable after attach for immutable maps. */
  surfaceRedraws: number;
}

interface Hs2dTileChunk {
  startColumn: number;
  startRow: number;
  endColumn: number;
  endRow: number;
  worldX: number;
  worldY: number;
  maxWorldX: number;
  maxWorldY: number;
  width: number;
  height: number;
  tileCount: number;
  surface?: SceneRenderSurface;
}

const DEFAULT_CHUNK_WIDTH = 512;
const DEFAULT_CHUNK_HEIGHT = 512;

/**
 * Cached sparse terrain for large static maps: paint non-empty tile chunks once
 * into tight transparent surfaces, then compose only visible chunk surfaces.
 */
export class Hs2dChunkedTileLayer extends BaseSceneLayer {
  private readonly tileWidth: number;
  private readonly tileHeight: number;
  private readonly worldColumns: number;
  private readonly worldRows: number;
  private readonly tileKinds: number[];
  private readonly regions: GameRegionSource[];
  private readonly chunkColumns: number;
  private readonly chunkRows: number;
  private readonly surfaceClearColor: number;
  private readonly alphaEnable: boolean;
  private readonly chunks: Hs2dTileChunk[] = [];
  /** Summed-area table of drawable cells for one O(1) visible-tile query. */
  private readonly visibleTilePrefix: number[] = [];
  private readonly visibleTilePrefixWidth: number;
  private readonly stats: Hs2dChunkedTileLayerStats;
  private residentTiles = 0;
  private lastVisibleTiles = 0;
  private lastDrawnChunks = 0;
  private lastPaintedTiles = 0;
  private surfaceRedraws = 0;

  constructor(options: Hs2dChunkedTileLayerOptions) {
    super(options.id);
    this.tileWidth = options.tileWidth;
    this.tileHeight = options.tileHeight;
    this.worldColumns = Math.max(0, Math.floor(options.worldColumns));
    this.worldRows = Math.max(0, Math.floor(options.worldRows));
    this.tileKinds = options.tileKinds;
    this.regions = options.regions;
    this.chunkColumns = Math.max(1, Math.floor((options.chunkWidth ?? DEFAULT_CHUNK_WIDTH) / this.tileWidth));
    this.chunkRows = Math.max(1, Math.floor((options.chunkHeight ?? DEFAULT_CHUNK_HEIGHT) / this.tileHeight));
    this.surfaceClearColor = options.surfaceClearColor ?? 0x00000000;
    this.alphaEnable = options.alphaEnable ?? true;
    this.visibleTilePrefixWidth = this.worldColumns + 1;
    this.buildVisibleTilePrefix();
    this.buildChunks();
    this.stats = {
      id: this.id,
      renderMode: 'cached-chunks',
      poolSize: this.chunks.length,
      visibleTiles: 0,
      residentTiles: this.residentTiles,
      paintedTiles: 0,
      composedChunks: 0,
      surfaceRedraws: 0,
      recycledTiles: 0,
      regionChanges: 0,
      drawableChanges: 0,
      movedTiles: 0,
    };
  }

  override attach(scene: GameSceneRenderer): void {
    super.attach(scene);
    this.lastPaintedTiles = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      const surface = scene.createSurface(this.id + ':chunk:' + String(i), chunk.width, chunk.height, this.alphaEnable);
      surface.Clear(this.surfaceClearColor);
      this.paintChunk(surface, chunk);
      chunk.surface = surface;
      this.surfaceRedraws++;
    }
  }

  /** @hotPath - per-frame visible chunk blits; must not allocate. */
  override compose(screen: GameScreen): void {
    // Edge-snapped placement: each chunk's screen rect is derived from its
    // FLOORED world edges, then the draw scale from that rect. Chunks sharing
    // a world edge land on the same screen pixel at any fractional zoom — a
    // shared `scale` with per-chunk floored origins drifts 1px (visible seams).

    // Native Roku fast path: transpiled array/object loops here run every frame.
    // Keep the TypeScript fallback below for web/tests; track compiler work in
    // docs/reports/roku-game-compiler-slowness.md.
    hs_native_roku(`
      camera = m.requireScene().camera
      drawnChunks = 0
      scale = camera.scale
      if scale < 0.1 then scale = 0.1
      minWorldX = camera.x
      minWorldY = camera.y
      maxWorldX = camera.x + camera.viewportWidth / scale
      maxWorldY = camera.y + camera.viewportHeight / scale
      i = 0
      while i < m.chunks.Count()
        chunk = m.chunks[i]
        if chunk.surface <> invalid and chunk.maxWorldX > minWorldX and chunk.worldX < maxWorldX and chunk.maxWorldY > minWorldY and chunk.worldY < maxWorldY
          screenX = Int((chunk.worldX - camera.x) * scale)
          screenY = Int((chunk.worldY - camera.y) * scale)
          screenMaxX = Int((chunk.maxWorldX - camera.x) * scale)
          screenMaxY = Int((chunk.maxWorldY - camera.y) * scale)
          if screenMaxX > screenX and screenMaxY > screenY and screenMaxX > 0 and screenMaxY > 0 and screenX < camera.viewportWidth and screenY < camera.viewportHeight
            if screenMaxX - screenX = chunk.width and screenMaxY - screenY = chunk.height
              screen.DrawObject(screenX, screenY, chunk.surface)
            else
              screen.DrawScaledObject(screenX, screenY, (screenMaxX - screenX) / chunk.width, (screenMaxY - screenY) / chunk.height, chunk.surface)
            end if
            drawnChunks++
          end if
        end if
        i++
      end while
      firstVisibleColumn = Int(minWorldX / m.tileWidth)
      if minWorldX < 0 and minWorldX <> firstVisibleColumn * m.tileWidth then firstVisibleColumn--
      firstVisibleRow = Int(minWorldY / m.tileHeight)
      if minWorldY < 0 and minWorldY <> firstVisibleRow * m.tileHeight then firstVisibleRow--
      lastVisibleColumn = Int(maxWorldX / m.tileWidth)
      if maxWorldX > lastVisibleColumn * m.tileWidth then lastVisibleColumn++
      lastVisibleRow = Int(maxWorldY / m.tileHeight)
      if maxWorldY > lastVisibleRow * m.tileHeight then lastVisibleRow++
      if firstVisibleColumn < 0 then firstVisibleColumn = 0
      if firstVisibleRow < 0 then firstVisibleRow = 0
      if lastVisibleColumn > m.worldColumns then lastVisibleColumn = m.worldColumns
      if lastVisibleRow > m.worldRows then lastVisibleRow = m.worldRows
      visibleTiles = 0
      if lastVisibleColumn > firstVisibleColumn and lastVisibleRow > firstVisibleRow
        prefixWidth = m.visibleTilePrefixWidth
        visibleTiles = m.visibleTilePrefix[lastVisibleRow * prefixWidth + lastVisibleColumn]
        visibleTiles = visibleTiles - m.visibleTilePrefix[firstVisibleRow * prefixWidth + lastVisibleColumn]
        visibleTiles = visibleTiles - m.visibleTilePrefix[lastVisibleRow * prefixWidth + firstVisibleColumn]
        visibleTiles = visibleTiles + m.visibleTilePrefix[firstVisibleRow * prefixWidth + firstVisibleColumn]
      end if
      m.lastVisibleTiles = visibleTiles
      m.lastDrawnChunks = drawnChunks
      return invalid
    `);

    // Web/test fallback. Keep this below the Roku-native return: the compiler
    // lowers Math.max's rest arguments through a temporary array, so running
    // this otherwise-redundant preamble before the native block allocated on
    // every Roku frame.
    const camera = this.requireScene().camera;
    const scale = Math.max(0.1, camera.scale);
    const minWorldX = camera.x;
    const minWorldY = camera.y;
    const maxWorldX = camera.x + camera.viewportWidth / scale;
    const maxWorldY = camera.y + camera.viewportHeight / scale;
    let drawnChunks = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      if (!chunk.surface) {
        continue;
      }
      if (
        chunk.maxWorldX > minWorldX
        && chunk.worldX < maxWorldX
        && chunk.maxWorldY > minWorldY
        && chunk.worldY < maxWorldY
      ) {
        const screenX = Math.floor((chunk.worldX - camera.x) * scale);
        const screenY = Math.floor((chunk.worldY - camera.y) * scale);
        const screenMaxX = Math.floor((chunk.maxWorldX - camera.x) * scale);
        const screenMaxY = Math.floor((chunk.maxWorldY - camera.y) * scale);
        if (
          screenMaxX > screenX
          && screenMaxY > screenY
          && screenMaxX > 0
          && screenMaxY > 0
          && screenX < camera.viewportWidth
          && screenY < camera.viewportHeight
        ) {
          const drawWidth = screenMaxX - screenX;
          const drawHeight = screenMaxY - screenY;
          if (drawWidth === chunk.width && drawHeight === chunk.height) {
            screen.DrawObject(screenX, screenY, chunk.surface);
          } else {
            screen.DrawScaledObject(
              screenX,
              screenY,
              drawWidth / chunk.width,
              drawHeight / chunk.height,
              chunk.surface
            );
          }
          drawnChunks++;
        }
      }
    }
    this.lastVisibleTiles = this.countVisibleTiles(minWorldX, minWorldY, maxWorldX, maxWorldY);
    this.lastDrawnChunks = drawnChunks;
  }

  dispose(): void {
    for (let i = 0; i < this.chunks.length; i++) {
      this.chunks[i].surface = undefined;
    }
  }

  getStats(): Hs2dChunkedTileLayerStats {
    this.stats.visibleTiles = this.lastVisibleTiles;
    this.stats.residentTiles = this.residentTiles;
    this.stats.paintedTiles = this.lastPaintedTiles;
    this.stats.composedChunks = this.lastDrawnChunks;
    this.stats.surfaceRedraws = this.surfaceRedraws;
    // Preserve the shared delta-counter vocabulary while exposing the named
    // fields above: paint draws, surface rebuilds, and frame composition blits.
    this.stats.regionChanges = this.lastPaintedTiles;
    this.stats.drawableChanges = this.surfaceRedraws;
    this.stats.movedTiles = this.lastDrawnChunks;
    return this.stats;
  }

  private buildVisibleTilePrefix(): void {
    const width = this.visibleTilePrefixWidth;
    const size = width * (this.worldRows + 1);
    for (let i = 0; i < size; i++) {
      this.visibleTilePrefix.push(0);
    }
    let residentTiles = 0;
    for (let row = 0; row < this.worldRows; row++) {
      let rowDrawableTiles = 0;
      const rowBase = row * this.worldColumns;
      const prefixRowBase = (row + 1) * width;
      const previousPrefixRowBase = row * width;
      for (let column = 0; column < this.worldColumns; column++) {
        if (this.getTileRegion(rowBase + column)) {
          rowDrawableTiles++;
          residentTiles++;
        }
        this.visibleTilePrefix[prefixRowBase + column + 1]
          = this.visibleTilePrefix[previousPrefixRowBase + column + 1] + rowDrawableTiles;
      }
    }
    this.residentTiles = residentTiles;
  }

  private countVisibleTiles(minWorldX: number, minWorldY: number, maxWorldX: number, maxWorldY: number): number {
    const firstColumn = clampInt(Math.floor(minWorldX / this.tileWidth), 0, this.worldColumns);
    const firstRow = clampInt(Math.floor(minWorldY / this.tileHeight), 0, this.worldRows);
    const lastColumn = clampInt(Math.ceil(maxWorldX / this.tileWidth), 0, this.worldColumns);
    const lastRow = clampInt(Math.ceil(maxWorldY / this.tileHeight), 0, this.worldRows);
    if (lastColumn <= firstColumn || lastRow <= firstRow) {
      return 0;
    }
    const width = this.visibleTilePrefixWidth;
    return this.visibleTilePrefix[lastRow * width + lastColumn]
      - this.visibleTilePrefix[firstRow * width + lastColumn]
      - this.visibleTilePrefix[lastRow * width + firstColumn]
      + this.visibleTilePrefix[firstRow * width + firstColumn];
  }

  private buildChunks(): void {
    for (let chunkStartRow = 0; chunkStartRow < this.worldRows; chunkStartRow += this.chunkRows) {
      const chunkEndRow = Math.min(this.worldRows, chunkStartRow + this.chunkRows);
      for (let chunkStartColumn = 0; chunkStartColumn < this.worldColumns; chunkStartColumn += this.chunkColumns) {
        this.addTightChunk(chunkStartColumn, chunkStartRow, Math.min(this.worldColumns, chunkStartColumn + this.chunkColumns), chunkEndRow);
      }
    }
  }

  private addTightChunk(chunkStartColumn: number, chunkStartRow: number, chunkEndColumn: number, chunkEndRow: number): void {
    let minColumn = chunkEndColumn;
    let minRow = chunkEndRow;
    let maxColumn = -1;
    let maxRow = -1;
    let tileCount = 0;
    for (let row = chunkStartRow; row < chunkEndRow; row++) {
      const rowBase = row * this.worldColumns;
      for (let column = chunkStartColumn; column < chunkEndColumn; column++) {
        const region = this.getTileRegion(rowBase + column);
        if (!region) {
          continue;
        }
        if (column < minColumn) minColumn = column;
        if (row < minRow) minRow = row;
        if (column > maxColumn) maxColumn = column;
        if (row > maxRow) maxRow = row;
        tileCount++;
      }
    }
    if (maxColumn < 0 || maxRow < 0) {
      return;
    }
    const worldX = minColumn * this.tileWidth;
    const worldY = minRow * this.tileHeight;
    const width = (maxColumn - minColumn + 1) * this.tileWidth;
    const height = (maxRow - minRow + 1) * this.tileHeight;
    this.chunks.push({
      startColumn: minColumn,
      startRow: minRow,
      endColumn: maxColumn + 1,
      endRow: maxRow + 1,
      worldX,
      worldY,
      maxWorldX: worldX + width,
      maxWorldY: worldY + height,
      width,
      height,
      tileCount,
    });
  }

  private paintChunk(surface: SceneRenderSurface, chunk: Hs2dTileChunk): void {
    for (let row = chunk.startRow; row < chunk.endRow; row++) {
      const rowBase = row * this.worldColumns;
      for (let column = chunk.startColumn; column < chunk.endColumn; column++) {
        const region = this.getTileRegion(rowBase + column);
        if (!region) {
          continue;
        }
        surface.DrawScaledObject(
          (column - chunk.startColumn) * this.tileWidth,
          (row - chunk.startRow) * this.tileHeight,
          this.tileWidth / region.GetWidth(),
          this.tileHeight / region.GetHeight(),
          region
        );
        this.lastPaintedTiles++;
      }
    }
  }

  private getTileRegion(tileIndex: number): GameRegionSource | undefined {
    const regionIndex = this.tileKinds[tileIndex] ?? -1;
    if (regionIndex < 0) {
      return undefined;
    }
    return this.regions[regionIndex];
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}
