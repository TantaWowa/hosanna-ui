import type { GameBitmapSource, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { CollisionLayer, type CollisionData, type CollisionShape, type GameCollisionManager } from '../collision';
import type { TileMapLayerContext, TileMapLayerWindow, TileMapVisibleWindow, TileMapViewport } from './TileMap';

export const TILE_MAP_IMAGE_CACHE_SIZE = 144;

export interface TileMapRendererStats {
  renderedTiles: number;
  skippedTiles: number;
  skippedByLayer: Record<string, number>;
}

export interface TileMapRendererOptions<TBitmap extends GameBitmapSource = GameBitmapSource> {
  getBitmap: (uri: string) => TBitmap | undefined;
  fallbackColor?: number;
  getOpacity?: (gid: number, layerId: string) => number | undefined;
  createRegion?: (bitmap: TBitmap, uri: string, width: number, height: number) => GameRegionSource;
  collision?: TileMapRendererCollisionConfig;
}

export interface TileMapRendererCollisionConfig {
  manager: GameCollisionManager;
  layerForTile(gid: number, layerId: string): number | undefined;
  shapeForTile(gid: number, layerId: string): CollisionShape | undefined;
  dataForTile(gid: number, layerId: string, tileX: number, tileY: number): CollisionData;
  collidesWithForTile?(gid: number, layerId: string, member: number): number;
}

export class TileMapRenderer<TBitmap extends GameBitmapSource = GameBitmapSource> {
  private readonly getBitmap: (uri: string) => TBitmap | undefined;
  private readonly fallbackColor?: number;
  private readonly getOpacity: (gid: number, layerId: string) => number | undefined;
  private readonly createRegion: (bitmap: TBitmap, uri: string, width: number, height: number) => GameRegionSource;
  private readonly collision?: TileMapRendererCollisionConfig;
  private lastStats: TileMapRendererStats = { renderedTiles: 0, skippedTiles: 0, skippedByLayer: {} };
  private readonly spritePools: Record<string, Array<{ sprite: GameSpriteHandle; regionKey: string; collisionId: string }>> = {};
  private readonly regionsByKey: Record<string, GameRegionSource> = {};
  private readonly collisionRegionKeys: Record<string, boolean> = {};
  private layerSpriteCursor: Record<string, number> = {};

  constructor(options: TileMapRendererOptions<TBitmap>) {
    this.getBitmap = options.getBitmap;
    this.fallbackColor = options.fallbackColor;
    this.getOpacity = options.getOpacity ?? (() => undefined);
    this.createRegion = options.createRegion ?? this.defaultCreateRegion;
    this.collision = options.collision;
  }

  update(screen: GameScreen, window: TileMapVisibleWindow, camera: Pick<TileMapViewport, 'x' | 'y'>, renderScale = 1): TileMapRendererStats {
    const stats: TileMapRendererStats = { renderedTiles: 0, skippedTiles: 0, skippedByLayer: {} };
    const context: TileMapLayerContext = { targetProfile: window.targetProfile };
    this.layerSpriteCursor = {};

    for (let i = 0; i < window.layers.length; i++) {
      this.renderLayer(screen, window.layers[i], camera, context, stats, renderScale);
    }
    this.hideUnusedSprites();

    this.lastStats = stats;
    return stats;
  }

  getLastStats(): TileMapRendererStats {
    return {
      renderedTiles: this.lastStats.renderedTiles,
      skippedTiles: this.lastStats.skippedTiles,
      skippedByLayer: { ...this.lastStats.skippedByLayer },
    };
  }

  cleanup(): void {
    this.lastStats = { renderedTiles: 0, skippedTiles: 0, skippedByLayer: {} };
  }

  private renderLayer(
    screen: GameScreen,
    layer: TileMapLayerWindow,
    camera: Pick<TileMapViewport, 'x' | 'y'>,
    context: TileMapLayerContext,
    stats: TileMapRendererStats,
    renderScale: number
  ): void {
    const layerX = (layer.origin.x - camera.x * layer.scrollFactor.x) * renderScale;
    const layerY = (layer.origin.y - camera.y * layer.scrollFactor.y) * renderScale;
    for (let y = layer.startY; y <= layer.endY; y++) {
      const rowOffset = y * layer.mapSize.width;
      for (let x = layer.startX; x <= layer.endX; x++) {
        const index = rowOffset + x;
        const gid = layer.data[index] ?? 0;
        if (!layer.isTileVisible(gid, context)) {
          continue;
        }
        const bitmap = this.getBitmap(layer.getTileUri(gid, context));
        const drawX = layerX + x * layer.tileSize.width * renderScale;
        const drawY = layerY + y * layer.tileSize.height * renderScale;
        if (!bitmap) {
          this.skipOrFallback(screen, layer, gid, drawX, drawY, stats, renderScale);
          continue;
        }
        const opacity = this.getOpacity(gid, layer.id) ?? 1;
        if (opacity <= 0) {
          stats.skippedTiles++;
          stats.skippedByLayer[layer.id] = (stats.skippedByLayer[layer.id] ?? 0) + 1;
          continue;
        }
        if (this.tryRenderCompositorTile(screen, layer, bitmap, layer.getTileUri(gid, context), gid, x, y, drawX, drawY, renderScale)) {
          stats.renderedTiles++;
          continue;
        }
        screen.DrawScaledObject(
          drawX,
          drawY,
          layer.tileSize.width * renderScale / bitmap.GetWidth(),
          layer.tileSize.height * renderScale / bitmap.GetHeight(),
          bitmap
        );
        stats.renderedTiles++;
      }
    }
  }

  private skipOrFallback(
    screen: GameScreen,
    layer: TileMapLayerWindow,
    gid: number,
    x: number,
    y: number,
    stats: TileMapRendererStats,
    renderScale: number
  ): void {
    if (this.fallbackColor !== undefined) {
      const width = layer.tileSize.width * renderScale;
      const height = layer.tileSize.height * renderScale;
      screen.DrawRect(x, y, width, height, this.fallbackColor);
      stats.renderedTiles++;
      return;
    }
    stats.skippedTiles++;
    stats.skippedByLayer[layer.id] = (stats.skippedByLayer[layer.id] ?? 0) + 1;
  }

  private tryRenderCompositorTile(
    screen: GameScreen,
    layer: TileMapLayerWindow,
    bitmap: TBitmap,
    uri: string,
    gid: number,
    tileX: number,
    tileY: number,
    x: number,
    y: number,
    renderScale: number
  ): boolean {
    const compositor = screen.GetCompositor?.();
    if (!compositor || screen.Present) {
      return false;
    }
    const regionWidth = Math.max(1, Math.ceil(layer.tileSize.width * renderScale));
    const regionHeight = Math.max(1, Math.ceil(layer.tileSize.height * renderScale));
    const regionKey = this.getRegionKey(uri, regionWidth, regionHeight);
    const region = renderScale === 1 && bitmap.GetWidth() === layer.tileSize.width && bitmap.GetHeight() === layer.tileSize.height
      ? this.getRegion(bitmap, uri, layer.tileSize.width, layer.tileSize.height)
      : this.getScaledRegion(bitmap, uri, regionWidth, regionHeight);
    let pool = this.spritePools[layer.id];
    if (!pool) {
      pool = [];
      this.spritePools[layer.id] = pool;
    }
    const cursor = this.layerSpriteCursor[layer.id] ?? 0;
    let entry = pool[cursor];
    if (!entry) {
      entry = { sprite: compositor.NewSprite(x, y, region, layer.zIndex), regionKey, collisionId: `${layer.id}:${cursor}` };
      pool[cursor] = entry;
    } else {
      entry.sprite.MoveTo(x, y);
      if (entry.regionKey !== regionKey) {
        entry.sprite.SetRegion(region);
        entry.regionKey = regionKey;
      }
      if (entry.sprite.GetZ() !== layer.zIndex) {
        entry.sprite.SetZ(layer.zIndex);
      }
      entry.sprite.SetDrawableFlag(true);
    }
    this.configureTileCollision(entry.sprite, entry.collisionId, region, regionKey, gid, layer.id, tileX, tileY);
    this.layerSpriteCursor[layer.id] = cursor + 1;
    return true;
  }

  private hideUnusedSprites(): void {
    for (const layerId of Object.keys(this.spritePools)) {
      const used = this.layerSpriteCursor[layerId] ?? 0;
      const pool = this.spritePools[layerId];
      for (let i = used; i < pool.length; i++) {
        pool[i].sprite.SetDrawableFlag(false);
        if (this.collision) {
          this.collision.manager.disableSprite(pool[i].collisionId);
        }
        pool[i].sprite.MoveTo(-1000, -1000);
      }
    }
  }

  private configureTileCollision(
    sprite: GameSpriteHandle,
    collisionId: string,
    region: GameRegionSource,
    regionKey: string,
    gid: number,
    layerId: string,
    tileX: number,
    tileY: number
  ): void {
    if (!this.collision) {
      return;
    }
    const member = this.collision.layerForTile(gid, layerId);
    const shape = this.collision.shapeForTile(gid, layerId);
    if (member === undefined || shape === undefined) {
      this.collision.manager.disableSprite(collisionId);
      return;
    }
    if (!this.collisionRegionKeys[regionKey]) {
      this.collision.manager.defineRegion(region, shape);
      this.collisionRegionKeys[regionKey] = true;
    }
    this.collision.manager.registerSprite({
      id: collisionId,
      sprite,
      member,
      collidesWith: this.getTileCollidesWith(gid, layerId, member),
      data: this.collision.dataForTile(gid, layerId, tileX, tileY),
      debugShape: shape,
    });
  }

  private getTileCollidesWith(gid: number, layerId: string, member: number): number {
    if (this.collision && this.collision.collidesWithForTile) {
      return this.collision.collidesWithForTile(gid, layerId, member);
    }
    if (member === CollisionLayer.wall) {
      return CollisionLayer.player | CollisionLayer.projectile;
    }
    return 0;
  }

  private getRegion(bitmap: TBitmap, uri: string, width: number, height: number): GameRegionSource {
    const key = this.getRegionKey(uri, width, height);
    if (!this.regionsByKey[key]) {
      this.regionsByKey[key] = this.createRegion(bitmap, uri, width, height);
    }
    return this.regionsByKey[key];
  }

  private getScaledRegion(bitmap: TBitmap, uri: string, width: number, height: number): GameRegionSource {
    const key = this.getRegionKey(uri, width, height);
    if (!this.regionsByKey[key]) {
      const surface = createBitmapSurface(width, height);
      surface.Clear(0x00000000);
      surface.DrawScaledObject(0, 0, width / bitmap.GetWidth(), height / bitmap.GetHeight(), bitmap);
      this.regionsByKey[key] = createRegion(surface, 0, 0, width, height);
    }
    return this.regionsByKey[key];
  }

  private getRegionKey(uri: string, width: number, height: number): string {
    return `${uri}:${width}:${height}`;
  }

  private defaultCreateRegion(bitmap: TBitmap, _uri: string, width: number, height: number): GameRegionSource {
    // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
    return CreateObject<GameRegionSource>('roRegion', bitmap, 0, 0, width, height);
  }
}

function createBitmapSurface(width: number, height: number): GameBitmapSource & {
  Clear(color?: number): void;
  DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
} {
  return CreateObject<GameBitmapSource & {
    Clear(color?: number): void;
    DrawScaledObject(x: number, y: number, scaleX: number, scaleY: number, source: unknown): boolean;
  }>('roBitmap', { width, height, AlphaEnable: true } as unknown as string);
}

function createRegion(source: GameBitmapSource, x: number, y: number, width: number, height: number): GameRegionSource {
  // @ts-expect-error - Roku accepts roRegion bitmap region args, but the shared global overload is narrower.
  return CreateObject<GameRegionSource>('roRegion', source, x, y, width, height);
}
