import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';

/**
 * Normalizes arbitrary Tiled JSON exports into the Hs2d canonical runtime
 * subset (see hosanna-ui docs/hs2d-game-engine.md §6.3). The device parser is
 * deliberately small and fast — plain uncompressed tile arrays, one embedded
 * tileset, no flip flags — and this build step converts everything Tiled can
 * produce into that shape, failing loudly on anything it cannot express.
 */

// Tiled stores flip/rotation flags in the top bits of each gid; the Hs2d
// runtime treats any gid at or above 2^28 as flagged.
const FLIP_FLAG_THRESHOLD = 0x10000000;

const EDITOR_ONLY_MAP_FIELDS = ['compressionlevel', 'editorsettings', 'nextlayerid', 'nextobjectid', 'tiledversion', 'version'];

export class TiledPrepError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TiledPrepError';
  }
}

export interface TiledPrepOptions {
  /** Path of the map file, used to resolve external tileset references. */
  mapPath?: string;
  /** File reader, injectable for tests. Defaults to fs.readFileSync utf8. */
  readFile?: (filePath: string) => string;
}

export interface TiledPrepResult {
  map: Record<string, unknown>;
  warnings: string[];
}

interface TiledLayer {
  name?: string;
  type?: string;
  width?: number;
  height?: number;
  data?: unknown;
  encoding?: string;
  compression?: string;
  chunks?: unknown;
  layers?: TiledLayer[];
  objects?: Array<{ gid?: number; name?: string }>;
}

interface TiledTileset {
  firstgid?: number;
  source?: string;
  name?: string;
  [key: string]: unknown;
}

export function prepTiledMap(raw: string, options: TiledPrepOptions = {}): TiledPrepResult {
  let map: Record<string, unknown>;
  try {
    map = JSON.parse(raw) as Record<string, unknown>;
  } catch (error) {
    throw new TiledPrepError(`Input is not valid JSON: ${(error as Error).message}`);
  }
  const warnings: string[] = [];
  validateMapShape(map);
  const layers = (map.layers as TiledLayer[] | undefined) ?? [];
  decodeTileLayers(layers);
  rejectFlipFlags(layers);
  inlineExternalTilesets(map, options, warnings);
  pruneUnusedTilesets(map, layers, warnings);
  stripEditorFields(map, warnings);
  return { map, warnings };
}

export function prepTiledMapFile(inputPath: string, options: Omit<TiledPrepOptions, 'mapPath'> = {}): TiledPrepResult {
  const readFile = options.readFile ?? defaultReadFile;
  return prepTiledMap(readFile(inputPath), { ...options, mapPath: inputPath });
}

function defaultReadFile(filePath: string): string {
  return fs.readFileSync(filePath, 'utf8');
}

function validateMapShape(map: Record<string, unknown>): void {
  if (map.type !== undefined && map.type !== 'map') {
    throw new TiledPrepError(`Expected a Tiled map, got type '${String(map.type)}'`);
  }
  if (map.orientation !== 'orthogonal') {
    throw new TiledPrepError(`Only orthogonal maps are supported (map is '${String(map.orientation)}'); change Map > Orientation in Tiled`);
  }
  if (map.infinite === true) {
    throw new TiledPrepError('Infinite maps are not supported; uncheck Map > Infinite in Tiled and set fixed dimensions');
  }
  if (!Array.isArray(map.layers)) {
    throw new TiledPrepError('Map has no layers');
  }
}

function decodeTileLayers(layers: TiledLayer[]): void {
  for (const layer of layers) {
    if (layer.type === 'group') {
      decodeTileLayers(layer.layers ?? []);
      continue;
    }
    if (layer.type !== 'tilelayer') continue;
    if (layer.chunks !== undefined) {
      throw new TiledPrepError(`Tile layer '${layer.name ?? '?'}' uses chunked data (infinite map); uncheck Map > Infinite in Tiled`);
    }
    if (layer.encoding === undefined && Array.isArray(layer.data)) {
      validateDataLength(layer);
      continue;
    }
    if (layer.encoding !== 'base64' || typeof layer.data !== 'string') {
      throw new TiledPrepError(`Tile layer '${layer.name ?? '?'}' has unsupported encoding '${String(layer.encoding)}'`);
    }
    layer.data = decodeBase64TileData(layer.data, layer.compression, layer.name ?? '?');
    delete layer.encoding;
    delete layer.compression;
    validateDataLength(layer);
  }
}

function validateDataLength(layer: TiledLayer): void {
  const expected = (layer.width ?? 0) * (layer.height ?? 0);
  const actual = Array.isArray(layer.data) ? layer.data.length : -1;
  if (expected > 0 && actual !== expected) {
    throw new TiledPrepError(`Tile layer '${layer.name ?? '?'}' has ${actual} tiles, expected ${expected} (${layer.width}x${layer.height})`);
  }
}

function decodeBase64TileData(data: string, compression: string | undefined, layerName: string): number[] {
  let buffer = Buffer.from(data, 'base64');
  if (compression === 'zlib') {
    buffer = zlib.inflateSync(buffer);
  } else if (compression === 'gzip') {
    buffer = zlib.gunzipSync(buffer);
  } else if (compression !== undefined && compression !== '') {
    throw new TiledPrepError(`Tile layer '${layerName}' uses '${compression}' compression; switch Map > Tile Layer Format to CSV, Base64, or Base64 (zlib/gzip) in Tiled`);
  }
  if (buffer.length % 4 !== 0) {
    throw new TiledPrepError(`Tile layer '${layerName}' has corrupt base64 data (${buffer.length} bytes is not a multiple of 4)`);
  }
  const gids: number[] = [];
  for (let offset = 0; offset < buffer.length; offset += 4) {
    gids.push(buffer.readUInt32LE(offset));
  }
  return gids;
}

function rejectFlipFlags(layers: TiledLayer[]): void {
  const flaggedLayers: string[] = [];
  collectFlipFlaggedLayers(layers, flaggedLayers);
  if (flaggedLayers.length > 0) {
    throw new TiledPrepError(
      `Flipped/rotated tiles are not supported by the Hs2d runtime (layers: ${flaggedLayers.join(', ')}). ` +
      'Add pre-flipped tiles to the tileset and use those instead.'
    );
  }
}

function collectFlipFlaggedLayers(layers: TiledLayer[], flagged: string[]): void {
  for (const layer of layers) {
    if (layer.type === 'group') {
      collectFlipFlaggedLayers(layer.layers ?? [], flagged);
      continue;
    }
    if (layer.type === 'tilelayer' && Array.isArray(layer.data)) {
      for (const gid of layer.data as number[]) {
        if (gid >= FLIP_FLAG_THRESHOLD) {
          flagged.push(layer.name ?? '?');
          break;
        }
      }
    } else if (layer.type === 'objectgroup') {
      for (const object of layer.objects ?? []) {
        if (object.gid !== undefined && object.gid >= FLIP_FLAG_THRESHOLD) {
          flagged.push(`${layer.name ?? '?'} (object '${object.name ?? '?'}')`);
          break;
        }
      }
    }
  }
}

function inlineExternalTilesets(map: Record<string, unknown>, options: TiledPrepOptions, warnings: string[]): void {
  const tilesets = (map.tilesets as TiledTileset[] | undefined) ?? [];
  const readFile = options.readFile ?? defaultReadFile;
  for (let i = 0; i < tilesets.length; i++) {
    const tileset = tilesets[i];
    if (tileset.source === undefined) continue;
    if (tileset.source.endsWith('.tsx')) {
      throw new TiledPrepError(
        `Tileset '${tileset.source}' is an external TSX (XML) tileset. ` +
        'In Tiled, save the tileset as JSON (.tsj) or embed it in the map (Tileset > Embed in Map).'
      );
    }
    const tilesetPath = options.mapPath !== undefined ? path.resolve(path.dirname(options.mapPath), tileset.source) : tileset.source;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(readFile(tilesetPath)) as Record<string, unknown>;
    } catch (error) {
      throw new TiledPrepError(`Failed to read external tileset '${tileset.source}': ${(error as Error).message}`);
    }
    const inlined: TiledTileset = { firstgid: tileset.firstgid, ...parsed };
    delete inlined.source;
    tilesets[i] = inlined;
    warnings.push(`Inlined external tileset '${tileset.source}'`);
  }
}

function pruneUnusedTilesets(map: Record<string, unknown>, layers: TiledLayer[], warnings: string[]): void {
  const tilesets = (map.tilesets as TiledTileset[] | undefined) ?? [];
  if (tilesets.length <= 1) return;
  const usedGids = new Set<number>();
  collectUsedGids(layers, usedGids);
  const sorted = [...tilesets].sort((a, b) => (a.firstgid ?? 1) - (b.firstgid ?? 1));
  const used: TiledTileset[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const firstGid = sorted[i].firstgid ?? 1;
    const nextFirstGid = i + 1 < sorted.length ? sorted[i + 1].firstgid ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
    let isUsed = false;
    for (const gid of usedGids) {
      if (gid >= firstGid && gid < nextFirstGid) {
        isUsed = true;
        break;
      }
    }
    if (isUsed) {
      used.push(sorted[i]);
    } else {
      warnings.push(`Dropped unused tileset '${sorted[i].name ?? sorted[i].source ?? '?'}'`);
    }
  }
  if (used.length > 1) {
    throw new TiledPrepError(
      `Map uses ${used.length} tilesets (${used.map(tileset => tileset.name ?? '?').join(', ')}); ` +
      'the Hs2d runtime supports one tileset per map. Combine the images into a single tileset in Tiled.'
    );
  }
  map.tilesets = used;
}

function collectUsedGids(layers: TiledLayer[], usedGids: Set<number>): void {
  for (const layer of layers) {
    if (layer.type === 'group') {
      collectUsedGids(layer.layers ?? [], usedGids);
    } else if (layer.type === 'tilelayer' && Array.isArray(layer.data)) {
      for (const gid of layer.data as number[]) {
        if (gid > 0) usedGids.add(gid);
      }
    } else if (layer.type === 'objectgroup') {
      for (const object of layer.objects ?? []) {
        if (object.gid !== undefined && object.gid > 0) usedGids.add(object.gid);
      }
    }
  }
}

function stripEditorFields(map: Record<string, unknown>, warnings: string[]): void {
  const stripped: string[] = [];
  for (const field of EDITOR_ONLY_MAP_FIELDS) {
    if (field in map) {
      delete map[field];
      stripped.push(field);
    }
  }
  if (stripped.length > 0) {
    warnings.push(`Stripped editor-only fields: ${stripped.join(', ')}`);
  }
}
