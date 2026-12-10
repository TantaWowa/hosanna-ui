export interface Hs2dTiledProperty {
  name: string;
  type?: string;
  value: unknown;
}

export interface Hs2dTiledTileLayer {
  id: number | string;
  name: string;
  type: 'tilelayer';
  width: number;
  height: number;
  data: number[] | string;
  encoding?: string;
  compression?: string;
  chunks?: unknown;
  parallaxx?: number;
  parallaxy?: number;
  offsetx?: number;
  offsety?: number;
  visible?: boolean;
  opacity?: number;
  properties?: Hs2dTiledProperty[];
}

export interface Hs2dTiledObject {
  id?: number | string;
  name?: string;
  type?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  properties?: Hs2dTiledProperty[];
}

export interface Hs2dTiledObjectGroup {
  id: number | string;
  name: string;
  type: 'objectgroup';
  objects: Hs2dTiledObject[];
  parallaxx?: number;
  parallaxy?: number;
  offsetx?: number;
  offsety?: number;
  visible?: boolean;
  opacity?: number;
  properties?: Hs2dTiledProperty[];
}

export interface Hs2dTiledImageLayer {
  id: number | string;
  name: string;
  type: 'imagelayer';
  image?: string;
  repeatx?: boolean;
  repeaty?: boolean;
  parallaxx?: number;
  parallaxy?: number;
  offsetx?: number;
  offsety?: number;
  visible?: boolean;
  opacity?: number;
  properties?: Hs2dTiledProperty[];
}

export interface Hs2dTiledGroupLayer {
  id: number | string;
  name: string;
  type: 'group';
  layers?: Hs2dTiledAnyLayer[];
  parallaxx?: number;
  parallaxy?: number;
  offsetx?: number;
  offsety?: number;
  visible?: boolean;
  opacity?: number;
  properties?: Hs2dTiledProperty[];
}

export type Hs2dTiledAnyLayer = Hs2dTiledTileLayer | Hs2dTiledObjectGroup | Hs2dTiledImageLayer | Hs2dTiledGroupLayer;

export interface Hs2dTiledMap {
  type?: string;
  orientation?: string;
  infinite?: boolean;
  width?: number;
  height?: number;
  tilewidth?: number;
  tileheight?: number;
  tilesets?: Hs2dTiledTileset[];
  layers?: Hs2dTiledAnyLayer[];
  properties?: Hs2dTiledProperty[];
}

export interface Hs2dTiledTilesetTileAnimationFrame {
  tileid?: number;
  duration?: number;
}

export interface Hs2dTiledTilesetTile {
  id?: number;
  properties?: Hs2dTiledProperty[];
  animation?: Hs2dTiledTilesetTileAnimationFrame[];
}

export interface Hs2dTiledTileset {
  firstgid?: number;
  source?: string;
  name?: string;
  image?: string;
  tilewidth?: number;
  tileheight?: number;
  columns?: number;
  tilecount?: number;
  tiles?: Hs2dTiledTilesetTile[];
}

export interface Hs2dParsedTileLayer {
  id: string;
  tileKinds: number[];
  order?: number;
  parallaxX?: number;
  parallaxY?: number;
  offsetX?: number;
  offsetY?: number;
  visible?: boolean;
  opacity?: number;
  properties?: Record<string, unknown>;
}

export interface Hs2dParsedObject {
  id: string;
  name: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  properties: Record<string, unknown>;
}

export interface Hs2dParsedObjectGroup {
  id: string;
  objects: Hs2dParsedObject[];
  order?: number;
  parallaxX?: number;
  parallaxY?: number;
  offsetX?: number;
  offsetY?: number;
  visible?: boolean;
  opacity?: number;
  properties?: Record<string, unknown>;
}

export interface Hs2dParsedImageLayer {
  id: string;
  image: string;
  repeatX: boolean;
  repeatY: boolean;
  order: number;
  parallaxX: number;
  parallaxY: number;
  offsetX: number;
  offsetY: number;
  visible: boolean;
  opacity: number;
  properties: Record<string, unknown>;
}

export type Hs2dParsedLayerKind = 'tile' | 'object' | 'image';

export interface Hs2dParsedLayerRef {
  kind: Hs2dParsedLayerKind;
  id: string;
}

export interface Hs2dParsedTileAnimationFrame {
  tileKind: number;
  durationMs: number;
}

export interface Hs2dParsedTilesetTile {
  id: number;
  properties: Record<string, unknown>;
  animation: Hs2dParsedTileAnimationFrame[];
}

export interface Hs2dParsedTileset {
  name: string;
  image: string;
  firstGid: number;
  tileWidth: number;
  tileHeight: number;
  columns: number;
  tileCount: number;
  tiles: Record<number, Hs2dParsedTilesetTile>;
}

export interface Hs2dParsedTiledLevel {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  layers: Hs2dParsedTileLayer[];
  objectGroups: Hs2dParsedObjectGroup[];
  imageLayers?: Hs2dParsedImageLayer[];
  layerOrder?: Hs2dParsedLayerRef[];
  properties?: Record<string, unknown>;
  tileset?: Hs2dParsedTileset;
}

// Inherited transform composed while flattening Tiled group layers.
interface ParseLayerContext {
  parallaxX: number;
  parallaxY: number;
  offsetX: number;
  offsetY: number;
  visible: boolean;
  opacity: number;
}

interface ParseLayerResult {
  tileLayers: Hs2dParsedTileLayer[];
  objectGroups: Hs2dParsedObjectGroup[];
  imageLayers: Hs2dParsedImageLayer[];
  layerOrder: Hs2dParsedLayerRef[];
}

export function parseTiledJsonLevel(json: string): Hs2dParsedTiledLevel {
  const map = JSON.parse(json) as Hs2dTiledMap | undefined;
  // On Roku, ParseJson returns invalid instead of throwing on bad input.
  if (!map) {
    throw new Error('Hs2d Tiled level JSON is empty or invalid');
  }
  validateTiledMap(map);
  const firstGid = getFirstGid(map);
  const result: ParseLayerResult = { tileLayers: [], objectGroups: [], imageLayers: [], layerOrder: [] };
  const context: ParseLayerContext = { parallaxX: 1, parallaxY: 1, offsetX: 0, offsetY: 0, visible: true, opacity: 1 };
  parseLayers(map.layers ?? [], map.width ?? 0, map.height ?? 0, firstGid, context, result);
  return {
    width: map.width ?? 0,
    height: map.height ?? 0,
    tileWidth: map.tilewidth ?? 0,
    tileHeight: map.tileheight ?? 0,
    layers: result.tileLayers,
    objectGroups: result.objectGroups,
    imageLayers: result.imageLayers,
    layerOrder: result.layerOrder,
    properties: normalizeProperties(map.properties ?? []),
    tileset: parseTileset(map.tilesets ?? [], firstGid),
  };
}

function parseLayers(layers: Hs2dTiledAnyLayer[], mapWidth: number, mapHeight: number, firstGid: number, context: ParseLayerContext, result: ParseLayerResult): void {
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (layer.type === 'group') {
      parseLayers(layer.layers ?? [], mapWidth, mapHeight, firstGid, composeContext(context, layer), result);
    } else if (layer.type === 'tilelayer') {
      const parsed = parseTileLayer(layer, mapWidth, mapHeight, firstGid, composeContext(context, layer), result.layerOrder.length);
      result.tileLayers.push(parsed);
      result.layerOrder.push({ kind: 'tile', id: parsed.id });
    } else if (layer.type === 'objectgroup') {
      const parsed = parseObjectGroup(layer, composeContext(context, layer), result.layerOrder.length);
      result.objectGroups.push(parsed);
      result.layerOrder.push({ kind: 'object', id: parsed.id });
    } else if (layer.type === 'imagelayer') {
      const parsed = parseImageLayer(layer, composeContext(context, layer), result.layerOrder.length);
      result.imageLayers.push(parsed);
      result.layerOrder.push({ kind: 'image', id: parsed.id });
    }
  }
}

function composeContext(parent: ParseLayerContext, layer: Hs2dTiledAnyLayer): ParseLayerContext {
  return {
    parallaxX: parent.parallaxX * (layer.parallaxx ?? 1),
    parallaxY: parent.parallaxY * (layer.parallaxy ?? 1),
    offsetX: parent.offsetX + (layer.offsetx ?? 0),
    offsetY: parent.offsetY + (layer.offsety ?? 0),
    visible: parent.visible && (layer.visible ?? true),
    opacity: parent.opacity * (layer.opacity ?? 1),
  };
}

function validateTiledMap(map: Hs2dTiledMap): void {
  if (map.type !== undefined && map.type !== 'map') {
    throw new Error('Hs2d Tiled level must be a map');
  }
  if (map.orientation !== 'orthogonal') {
    throw new Error('Hs2d Tiled level only supports orthogonal maps');
  }
  if (map.infinite) {
    throw new Error('Hs2d Tiled level only supports finite maps');
  }
  if (!isPositiveInteger(map.width) || !isPositiveInteger(map.height) || !isPositiveInteger(map.tilewidth) || !isPositiveInteger(map.tileheight)) {
    throw new Error('Hs2d Tiled level has invalid dimensions');
  }
  if (!Array.isArray(map.layers)) {
    throw new Error('Hs2d Tiled level requires layers');
  }
  validateTilesets(map.tilesets ?? []);
}

function parseTileLayer(layer: Hs2dTiledTileLayer, mapWidth: number, mapHeight: number, firstGid: number, context: ParseLayerContext, order: number): Hs2dParsedTileLayer {
  if (layer.chunks !== undefined) {
    throwUnsupportedTiledFeature('chunked tile layers are not supported');
  }
  if (layer.encoding || layer.compression || !Array.isArray(layer.data)) {
    throwUnsupportedTiledFeature('encoded or compressed tile data is not supported');
  }
  if (!Array.isArray(layer.data) || layer.data.length !== mapWidth * mapHeight) {
    throw new Error('Hs2d Tiled tile layer ' + layer.name + ' has invalid data length');
  }
  const tileKinds: number[] = [];
  for (let i = 0; i < layer.data.length; i++) {
    const gid = layer.data[i];
    if (gid >= Math.pow(2, 28)) {
      throwUnsupportedTiledFeature('tile flip flags are not supported');
    }
    tileKinds.push(gid > 0 ? gid - firstGid : -1);
  }
  return {
    id: layer.name,
    tileKinds,
    order,
    parallaxX: context.parallaxX,
    parallaxY: context.parallaxY,
    offsetX: context.offsetX,
    offsetY: context.offsetY,
    visible: context.visible,
    opacity: context.opacity,
    properties: normalizeProperties(layer.properties ?? []),
  };
}

function parseObjectGroup(layer: Hs2dTiledObjectGroup, context: ParseLayerContext, order: number): Hs2dParsedObjectGroup {
  const objects: Hs2dParsedObject[] = [];
  const tiledObjects = layer.objects ?? [];
  for (let i = 0; i < tiledObjects.length; i++) {
    const object = tiledObjects[i];
    const x = object.x ?? 0;
    const y = object.y ?? 0;
    const width = object.width ?? 0;
    const height = object.height ?? 0;
    objects.push({
      id: String(object.id ?? i),
      name: object.name ?? '',
      type: object.type ?? '',
      x,
      y,
      width,
      height,
      centerX: x + width / 2,
      centerY: y + height / 2,
      properties: normalizeProperties(object.properties ?? []),
    });
  }
  return {
    id: layer.name,
    objects,
    order,
    parallaxX: context.parallaxX,
    parallaxY: context.parallaxY,
    offsetX: context.offsetX,
    offsetY: context.offsetY,
    visible: context.visible,
    opacity: context.opacity,
    properties: normalizeProperties(layer.properties ?? []),
  };
}

function parseImageLayer(layer: Hs2dTiledImageLayer, context: ParseLayerContext, order: number): Hs2dParsedImageLayer {
  return {
    id: layer.name,
    image: layer.image ?? '',
    repeatX: layer.repeatx === true,
    repeatY: layer.repeaty === true,
    order,
    parallaxX: context.parallaxX,
    parallaxY: context.parallaxY,
    offsetX: context.offsetX,
    offsetY: context.offsetY,
    visible: context.visible,
    opacity: context.opacity,
    properties: normalizeProperties(layer.properties ?? []),
  };
}

function normalizeProperties(properties: Hs2dTiledProperty[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (let i = 0; i < properties.length; i++) {
    result[properties[i].name] = properties[i].value;
  }
  return result;
}

function getFirstGid(map: Hs2dTiledMap): number {
  const tilesets = map.tilesets ?? [];
  if (tilesets.length === 0 || tilesets[0].firstgid === undefined) {
    return 1;
  }
  return tilesets[0].firstgid;
}

function validateTilesets(tilesets: Hs2dTiledTileset[]): void {
  if (tilesets.length > 1) {
    throwUnsupportedTiledFeature('multiple tilesets are not supported');
  }
}

function parseTileset(tilesets: Hs2dTiledTileset[], firstGid: number): Hs2dParsedTileset | undefined {
  if (tilesets.length === 0) {
    return undefined;
  }
  const tileset = tilesets[0];
  const tiles: Record<number, Hs2dParsedTilesetTile> = {};
  const tilesetTiles = tileset.tiles ?? [];
  for (let i = 0; i < tilesetTiles.length; i++) {
    const tile = tilesetTiles[i];
    const id = tile.id ?? -1;
    if (id < 0) continue;
    tiles[id] = {
      id,
      properties: normalizeProperties(tile.properties ?? []),
      animation: parseTileAnimation(tile.animation ?? []),
    };
  }
  return {
    name: tileset.name ?? '',
    image: tileset.image ?? '',
    firstGid,
    tileWidth: tileset.tilewidth ?? 0,
    tileHeight: tileset.tileheight ?? 0,
    columns: tileset.columns ?? 0,
    tileCount: tileset.tilecount ?? 0,
    tiles,
  };
}

function parseTileAnimation(frames: Hs2dTiledTilesetTileAnimationFrame[]): Hs2dParsedTileAnimationFrame[] {
  const result: Hs2dParsedTileAnimationFrame[] = [];
  for (let i = 0; i < frames.length; i++) {
    result.push({
      tileKind: frames[i].tileid ?? -1,
      durationMs: frames[i].duration ?? 0,
    });
  }
  return result;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && Math.floor(value) === value;
}

function throwUnsupportedTiledFeature(message: string): never {
  const fullMessage = 'Hs2d Tiled level unsupported feature: ' + message;
  console.error(fullMessage);
  throw new Error(fullMessage);
}
