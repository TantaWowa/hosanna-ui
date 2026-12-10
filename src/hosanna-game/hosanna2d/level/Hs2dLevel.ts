import type { Hs2dParsedImageLayer, Hs2dParsedLayerRef, Hs2dParsedObject, Hs2dParsedObjectGroup, Hs2dParsedTileAnimationFrame, Hs2dParsedTileLayer, Hs2dParsedTiledLevel, Hs2dParsedTileset } from './Hs2dTiledLevel';

export type Hs2dLevelObject = Hs2dParsedObject;
export type Hs2dLevelTileLayer = Hs2dParsedTileLayer;
export type Hs2dLevelImageLayer = Hs2dParsedImageLayer;
export type Hs2dLevelLayerRef = Hs2dParsedLayerRef;

// Anything carrying Tiled custom properties: objects, tile/object/image layers, or the map itself.
export interface Hs2dPropertySource {
  properties?: Record<string, unknown>;
}

export interface Hs2dParallaxSpriteDefaults {
  parallaxX: number;
  parallaxY: number;
  zIndex: number;
  cullPaddingX: number;
  cullPaddingY: number;
}

export interface Hs2dParallaxSpriteSpec {
  id: string;
  name: string;
  type: string;
  frame: string;
  worldX: number;
  worldY: number;
  parallaxX: number;
  parallaxY: number;
  zIndex: number;
  cullPaddingX: number;
  cullPaddingY: number;
}

export class Hs2dLevel {
  readonly width: number;
  readonly height: number;
  readonly tileWidth: number;
  readonly tileHeight: number;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly properties: Record<string, unknown>;
  readonly layerOrder: Hs2dLevelLayerRef[];
  readonly imageLayers: Hs2dLevelImageLayer[];
  readonly tileLayers: Hs2dLevelTileLayer[];
  readonly tileset: Hs2dParsedTileset | undefined;
  private readonly layersById: Record<string, Hs2dParsedTileLayer> = {};
  private readonly objectGroupsById: Record<string, Hs2dParsedObjectGroup> = {};
  private readonly imageLayersById: Record<string, Hs2dParsedImageLayer> = {};
  private readonly tileSolidByKind: boolean[] = [];
  private readonly hasPerTileSolidity: boolean;

  constructor(parsed: Hs2dParsedTiledLevel) {
    this.width = parsed.width;
    this.height = parsed.height;
    this.tileWidth = parsed.tileWidth;
    this.tileHeight = parsed.tileHeight;
    this.worldWidth = parsed.width * parsed.tileWidth;
    this.worldHeight = parsed.height * parsed.tileHeight;
    this.properties = parsed.properties ?? {};
    this.layerOrder = parsed.layerOrder ?? [];
    this.imageLayers = parsed.imageLayers ?? [];
    this.tileLayers = parsed.layers;
    this.tileset = parsed.tileset;
    for (let i = 0; i < parsed.layers.length; i++) {
      this.layersById[parsed.layers[i].id] = parsed.layers[i];
    }
    for (let i = 0; i < parsed.objectGroups.length; i++) {
      this.objectGroupsById[parsed.objectGroups[i].id] = {
        ...parsed.objectGroups[i],
        objects: parsed.objectGroups[i].objects.map((object) => ({ ...object, id: String(object.id) })),
      };
    }
    for (let i = 0; i < this.imageLayers.length; i++) {
      this.imageLayersById[this.imageLayers[i].id] = this.imageLayers[i];
    }
    this.hasPerTileSolidity = this.buildTileSolidity();
  }

  private buildTileSolidity(): boolean {
    const tileset = this.tileset;
    if (!tileset) return false;
    let hasSolidProperty = false;
    for (let kind = 0; kind < tileset.tileCount; kind++) {
      const tile = tileset.tiles[kind];
      const solid = tile ? tile.properties['solid'] : undefined;
      if (solid !== undefined) hasSolidProperty = true;
      this.tileSolidByKind.push(solid === true || solid === 'true');
    }
    return hasSolidProperty;
  }

  getTileLayer(id: string): Hs2dLevelTileLayer | undefined {
    return this.layersById[id];
  }

  getTileKinds(id: string): number[] {
    return this.layersById[id]?.tileKinds ?? [];
  }

  isSolidTile(x: number, y: number, layerId = 'terrain'): boolean {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return false;
    const tileKind = this.layersById[layerId]?.tileKinds[y * this.width + x] ?? -1;
    if (tileKind < 0) return false;
    // Legacy semantics when the tileset declares no per-tile solidity: any tile is solid.
    if (!this.hasPerTileSolidity) return true;
    return this.tileSolidByKind[tileKind] === true;
  }

  isTileKindSolid(tileKind: number): boolean {
    if (tileKind < 0) return false;
    if (!this.hasPerTileSolidity) return true;
    return this.tileSolidByKind[tileKind] === true;
  }

  getTileProperties(tileKind: number): Record<string, unknown> | undefined {
    return this.tileset?.tiles[tileKind]?.properties;
  }

  getTileAnimation(tileKind: number): Hs2dParsedTileAnimationFrame[] | undefined {
    const animation = this.tileset?.tiles[tileKind]?.animation;
    return animation !== undefined && animation.length > 0 ? animation : undefined;
  }

  getImageLayer(id: string): Hs2dLevelImageLayer | undefined {
    return this.imageLayersById[id];
  }

  getObjectGroup(id: string): Hs2dParsedObjectGroup | undefined {
    return this.objectGroupsById[id];
  }

  getObjects(layerId: string): Hs2dLevelObject[] {
    return this.objectGroupsById[layerId]?.objects ?? [];
  }

  getObjectsByType(layerId: string, objectType: string): Hs2dLevelObject[] {
    const objects = this.getObjects(layerId);
    const result: Hs2dLevelObject[] = [];
    for (let i = 0; i < objects.length; i++) {
      if (objects[i].type === objectType) result.push(objects[i]);
    }
    return result;
  }

  getNumberProperty(source: Hs2dPropertySource, name: string, fallback: number): number {
    const value = source.properties !== undefined ? source.properties[name] : undefined;
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      const parsed = parseNumberPropertyString(value);
      if (parsed !== undefined) return parsed;
    }
    return fallback;
  }

  getStringProperty(source: Hs2dPropertySource, name: string, fallback: string): string {
    const value = source.properties !== undefined ? source.properties[name] : undefined;
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    return fallback;
  }

  getBooleanProperty(source: Hs2dPropertySource, name: string, fallback: boolean): boolean {
    const value = source.properties !== undefined ? source.properties[name] : undefined;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      if (value === 'true') return true;
      if (value === 'false') return false;
    }
    return fallback;
  }

  getMapNumberProperty(name: string, fallback: number): number {
    return this.getNumberProperty(this, name, fallback);
  }

  getMapStringProperty(name: string, fallback: string): string {
    return this.getStringProperty(this, name, fallback);
  }

  getMapBooleanProperty(name: string, fallback: boolean): boolean {
    return this.getBooleanProperty(this, name, fallback);
  }

  getParallaxSpriteSpecs(layerId: string, defaults: Hs2dParallaxSpriteDefaults): Hs2dParallaxSpriteSpec[] {
    const objects = this.getObjects(layerId);
    const specs: Hs2dParallaxSpriteSpec[] = [];
    for (let i = 0; i < objects.length; i++) {
      const object = objects[i];
      specs.push({
        id: object.id,
        name: object.name,
        type: object.type,
        frame: this.getStringProperty(object, 'frame', object.name || object.type),
        worldX: object.x,
        worldY: object.y,
        parallaxX: this.getNumberProperty(object, 'parallaxX', defaults.parallaxX),
        parallaxY: this.getNumberProperty(object, 'parallaxY', defaults.parallaxY),
        zIndex: this.getNumberProperty(object, 'zIndex', defaults.zIndex),
        cullPaddingX: this.getNumberProperty(object, 'cullPaddingX', defaults.cullPaddingX),
        cullPaddingY: this.getNumberProperty(object, 'cullPaddingY', defaults.cullPaddingY),
      });
    }
    return specs;
  }
}

function parseNumberPropertyString(value: string): number | undefined {
  if (value.length === 0) return undefined;
  let index = 0;
  let sign = 1;
  if (value.charAt(0) === '-') {
    sign = -1;
    index = 1;
  }
  let whole = 0;
  let fraction = 0;
  let fractionDivisor = 1;
  let hasDigit = false;
  let isFraction = false;
  while (index < value.length) {
    const char = value.charAt(index);
    if (char === '.') {
      if (isFraction) return undefined;
      isFraction = true;
      index++;
      continue;
    }
    const digit = digitValue(char);
    if (digit < 0) return undefined;
    hasDigit = true;
    if (isFraction) {
      fraction = fraction * 10 + digit;
      fractionDivisor = fractionDivisor * 10;
    } else {
      whole = whole * 10 + digit;
    }
    index++;
  }
  if (!hasDigit) return undefined;
  return sign * (whole + fraction / fractionDivisor);
}

function digitValue(char: string): number {
  if (char === '0') return 0;
  if (char === '1') return 1;
  if (char === '2') return 2;
  if (char === '3') return 3;
  if (char === '4') return 4;
  if (char === '5') return 5;
  if (char === '6') return 6;
  if (char === '7') return 7;
  if (char === '8') return 8;
  if (char === '9') return 9;
  return -1;
}
