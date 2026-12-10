// Default visibility predicate for layers that omit isTileVisible. Declared as
// a full-arity module function (gid, context) so the layer-window adapter can
// preserve the same direct method-dispatch contract as supplied layer classes.
function defaultIsTileVisible(gid: number, _context: TileMapLayerContext): boolean {
  return gid !== 0;
}

export interface TileMapPoint {
  x: number;
  y: number;
}

export interface TileMapSize {
  width: number;
  height: number;
}

export interface TileMapViewport extends TileMapPoint {
  width: number;
  height: number;
  scale?: number;
}

export interface TileMapLayerContext {
  targetProfile: string;
}

export interface TileMapTile<TKind extends string = string> {
  id: string;
  layerId: string;
  cellX: number;
  cellY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: TKind;
  uri: string;
  gid: number;
}

export interface TileMapLayerOptions<TKind extends string = string> {
  id: string;
  zIndex?: number;
  mapSize: TileMapSize;
  tileSize: TileMapSize;
  data: readonly number[];
  poolSizeByGid?: Record<number, number>;
  padding?: number;
  origin?: TileMapPoint;
  scrollFactor?: TileMapPoint;
  isEnabled?: boolean | ((context: TileMapLayerContext) => boolean);
  isTileVisible?(gid: number, context: TileMapLayerContext): boolean;
  getTileUri(gid: number, context: TileMapLayerContext): string;
  getTileKind(gid: number, context: TileMapLayerContext): TKind;
}

export interface TileMapLayerWindow<TKind extends string = string> {
  id: string;
  zIndex: number;
  mapSize: TileMapSize;
  tileSize: TileMapSize;
  origin: TileMapPoint;
  scrollFactor: TileMapPoint;
  data: readonly number[];
  poolSizeByGid?: Record<number, number>;
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  key: string;
  isTileVisible(gid: number, context: TileMapLayerContext): boolean;
  getTileUri(gid: number, context: TileMapLayerContext): string;
  getTileKind(gid: number, context: TileMapLayerContext): TKind;
}

class TileMapLayerWindowState<TKind extends string> implements TileMapLayerWindow<TKind> {
  readonly id: string;
  readonly zIndex: number;
  readonly mapSize: TileMapSize;
  readonly tileSize: TileMapSize;
  readonly origin: TileMapPoint;
  readonly scrollFactor: TileMapPoint;
  readonly data: readonly number[];
  readonly poolSizeByGid?: Record<number, number>;
  startX = 0;
  endX = -1;
  startY = 0;
  endY = -1;
  key = '';

  constructor(private readonly sourceLayer: TileMapLayerOptions<TKind>) {
    this.id = sourceLayer.id;
    this.zIndex = sourceLayer.zIndex ?? 0;
    this.mapSize = sourceLayer.mapSize;
    this.tileSize = sourceLayer.tileSize;
    this.origin = sourceLayer.origin ?? { x: 0, y: 0 };
    this.scrollFactor = sourceLayer.scrollFactor ?? { x: 1, y: 1 };
    this.data = sourceLayer.data;
    this.poolSizeByGid = sourceLayer.poolSizeByGid;
  }

  isTileVisible(gid: number, context: TileMapLayerContext): boolean {
    if (this.sourceLayer.isTileVisible) {
      return this.sourceLayer.isTileVisible(gid, context);
    }
    return defaultIsTileVisible(gid, context);
  }

  getTileUri(gid: number, context: TileMapLayerContext): string {
    return this.sourceLayer.getTileUri(gid, context);
  }

  getTileKind(gid: number, context: TileMapLayerContext): TKind {
    return this.sourceLayer.getTileKind(gid, context);
  }
}

export interface TileMapVisibleWindow<TKind extends string = string> {
  key: string;
  targetProfile: string;
  layers: TileMapLayerWindow<TKind>[];
}

export interface TileMapOptions<TKind extends string = string> {
  layers: TileMapLayerOptions<TKind>[];
}

export class TileMap<TKind extends string = string> {
  readonly worldWidth: number;
  readonly worldHeight: number;

  private readonly layers: TileMapLayerOptions<TKind>[];
  private cachedWindowKey = '';
  private cachedTargetProfile = '';
  private cachedWindow: TileMapVisibleWindow<TKind> = { key: '', targetProfile: '', layers: [] };

  constructor(options: TileMapOptions<TKind>) {
    this.layers = [...options.layers].sort((left, right) => (left.zIndex ?? 0) - (right.zIndex ?? 0));
    this.worldWidth = this.layers.reduce((max, layer) => Math.max(max, layer.mapSize.width * layer.tileSize.width), 0);
    this.worldHeight = this.layers.reduce((max, layer) => Math.max(max, layer.mapSize.height * layer.tileSize.height), 0);
  }

  getVisibleWindow(viewport: TileMapViewport, targetProfile = 'default'): TileMapVisibleWindow<TKind> {
    const layerWindows: TileMapLayerWindow<TKind>[] = [];
    const layerKeys: string[] = [];

    for (let i = 0; i < this.layers.length; i++) {
      const layer = this.layers[i];
      if (!this.isLayerEnabled(layer, targetProfile)) {
        continue;
      }
      const layerWindow = this.getLayerWindow(layer);
      this.updateLayerWindowBounds(layerWindow, viewport);
      layerWindows.push(layerWindow);
      layerKeys.push(layerWindow.key);
    }

    const key = layerKeys.join('|');
    if (key === this.cachedWindowKey && targetProfile === this.cachedTargetProfile) {
      return this.cachedWindow;
    }

    this.cachedWindowKey = key;
    this.cachedTargetProfile = targetProfile;
    this.cachedWindow = { key, targetProfile, layers: layerWindows };
    return this.cachedWindow;
  }

  getTiles(window: TileMapVisibleWindow<TKind>): TileMapTile<TKind>[] {
    const tiles: TileMapTile<TKind>[] = [];
    for (let i = 0; i < window.layers.length; i++) {
      const layer = window.layers[i];
      for (let y = layer.startY; y <= layer.endY; y++) {
        const rowOffset = y * layer.mapSize.width;
        for (let x = layer.startX; x <= layer.endX; x++) {
          const index = rowOffset + x;
          const gid = layer.data[index] ?? 0;
          if (!layer.isTileVisible(gid, { targetProfile: window.targetProfile })) {
            continue;
          }
          tiles.push({
            id: `${layer.id}:${index}`,
            layerId: layer.id,
            cellX: x,
            cellY: y,
            x: x * layer.tileSize.width,
            y: y * layer.tileSize.height,
            width: layer.tileSize.width,
            height: layer.tileSize.height,
            kind: layer.getTileKind(gid, { targetProfile: window.targetProfile }),
            uri: layer.getTileUri(gid, { targetProfile: window.targetProfile }),
            gid,
          });
        }
      }
    }
    return tiles;
  }

  private getLayerWindow(layer: TileMapLayerOptions<TKind>): TileMapLayerWindow<TKind> {
    return new TileMapLayerWindowState(layer);
  }

  private updateLayerWindowBounds(layer: TileMapLayerWindow<TKind>, viewport: TileMapViewport): void {
    const padding = this.getLayerPadding(layer.id);
    const scale = viewport.scale && viewport.scale > 0 ? viewport.scale : 1;
    const viewportWidth = viewport.width / scale;
    const viewportHeight = viewport.height / scale;
    const layerX = viewport.x * layer.scrollFactor.x - layer.origin.x;
    const layerY = viewport.y * layer.scrollFactor.y - layer.origin.y;
    layer.startX = Math.max(0, Math.floor(layerX / layer.tileSize.width) - padding);
    layer.endX = Math.min(layer.mapSize.width - 1, Math.ceil((layerX + viewportWidth) / layer.tileSize.width) + padding);
    layer.startY = Math.max(0, Math.floor(layerY / layer.tileSize.height) - padding);
    layer.endY = Math.min(layer.mapSize.height - 1, Math.ceil((layerY + viewportHeight) / layer.tileSize.height) + padding);
    layer.key = `${layer.id}:${layer.startX}:${layer.endX}:${layer.startY}:${layer.endY}`;
  }

  private getLayerPadding(layerId: string): number {
    for (let i = 0; i < this.layers.length; i++) {
      if (this.layers[i].id === layerId) {
        return this.layers[i].padding ?? 2;
      }
    }
    return 2;
  }

  private isLayerEnabled(layer: TileMapLayerOptions<TKind>, targetProfile: string): boolean {
    if (layer.isEnabled === undefined) {
      return true;
    }
    if (typeof layer.isEnabled === 'boolean') {
      return layer.isEnabled;
    }
    return layer.isEnabled({ targetProfile });
  }
}
