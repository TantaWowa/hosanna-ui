import { describe, expect, it } from 'vitest';
import { parseTiledJsonLevel } from './Hs2dTiledLevel';

function map(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: 'map',
    orientation: 'orthogonal',
    width: 4,
    height: 3,
    tilewidth: 128,
    tileheight: 128,
    infinite: false,
    properties: [
      { name: 'hs2d:clearColor', type: 'string', value: '#273a64' },
      { name: 'hs2d:music', type: 'string', value: 'level-theme' },
    ],
    tilesets: [{
      firstgid: 1,
      name: 'terrain',
      image: 'tiles.png',
      tilewidth: 128,
      tileheight: 128,
      columns: 3,
      tilecount: 9,
      tiles: [
        { id: 2, properties: [{ name: 'solid', type: 'bool', value: true }] },
        {
          id: 3,
          properties: [{ name: 'solid', type: 'bool', value: false }],
          animation: [
            { tileid: 3, duration: 120 },
            { tileid: 4, duration: 80 },
          ],
        },
      ],
    }],
    layers: [
      {
        id: 10,
        name: 'sky',
        type: 'imagelayer',
        image: 'space-sky.png',
        repeatx: true,
        repeaty: false,
        parallaxx: 0.02,
        parallaxy: 0.05,
        properties: [{ name: 'hs2d:role', type: 'string', value: 'sky' }],
      },
      {
        id: 1,
        name: 'terrain',
        type: 'tilelayer',
        width: 4,
        height: 3,
        parallaxx: 1,
        parallaxy: 1,
        properties: [{ name: 'hs2d:mode', type: 'string', value: 'dynamic' }],
        data: [
          0, 1, 2, 0,
          0, 0, 3, 0,
          1, 0, 0, 2,
        ],
      },
      {
        id: 2,
        name: 'enemies',
        type: 'objectgroup',
        objects: [{
          id: 7,
          name: 'enemy-a',
          type: 'enemy',
          x: 256,
          y: 384,
          properties: [
            { name: 'variant', type: 'int', value: 2 },
            { name: 'health', type: 'int', value: 25 },
          ],
        }],
      },
    ],
    ...overrides,
  });
}

describe('parseTiledJsonLevel', () => {
  it('converts finite Tiled tile layers into dense tile kind arrays', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.width).toBe(4);
    expect(level.height).toBe(3);
    expect(level.tileWidth).toBe(128);
    expect(level.tileHeight).toBe(128);
    expect(level.layers).toHaveLength(1);
    expect(level.layers[0].id).toBe('terrain');
    expect(level.layers[0].tileKinds).toEqual([
      -1, 0, 1, -1,
      -1, -1, 2, -1,
      0, -1, -1, 1,
    ]);
  });

  it('rebases tile gids against the tileset firstgid', () => {
    const level = parseTiledJsonLevel(map({
      tilesets: [{ firstgid: 17, name: 'terrain' }],
      layers: [{
        id: 1,
        name: 'terrain',
        type: 'tilelayer',
        width: 4,
        height: 3,
        data: [0, 17, 18, 0, 0, 0, 19, 0, 17, 0, 0, 18],
      }],
    }));

    expect(level.layers[0].tileKinds).toEqual([
      -1, 0, 1, -1,
      -1, -1, 2, -1,
      0, -1, -1, 1,
    ]);
  });

  it('normalizes object layers and flattens Tiled custom properties', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.objectGroups).toHaveLength(1);
    expect(level.objectGroups[0].id).toBe('enemies');
    expect(level.objectGroups[0].objects[0]).toMatchObject({
      id: '7',
      name: 'enemy-a',
      type: 'enemy',
      x: 256,
      y: 384,
      properties: { variant: 2, health: 25 },
    });
  });

  it('parses image layers with repeat flags and native parallax', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.imageLayers).toHaveLength(1);
    expect(level.imageLayers?.[0]).toMatchObject({
      id: 'sky',
      image: 'space-sky.png',
      repeatX: true,
      repeatY: false,
      parallaxX: 0.02,
      parallaxY: 0.05,
      visible: true,
      opacity: 1,
      properties: { 'hs2d:role': 'sky' },
    });
  });

  it('records flattened render order across layer kinds', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.layerOrder).toEqual([
      { kind: 'image', id: 'sky' },
      { kind: 'tile', id: 'terrain' },
      { kind: 'object', id: 'enemies' },
    ]);
    expect(level.imageLayers?.[0].order).toBe(0);
    expect(level.layers[0].order).toBe(1);
    expect(level.objectGroups[0].order).toBe(2);
  });

  it('keeps native parallax, offsets, and layer properties on tile layers', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.layers[0].parallaxX).toBe(1);
    expect(level.layers[0].parallaxY).toBe(1);
    expect(level.layers[0].offsetX).toBe(0);
    expect(level.layers[0].offsetY).toBe(0);
    expect(level.layers[0].properties).toEqual({ 'hs2d:mode': 'dynamic' });
  });

  it('flattens group layers, composing parallax, offsets, visibility, and order', () => {
    const level = parseTiledJsonLevel(map({
      layers: [
        {
          id: 20,
          name: 'background',
          type: 'group',
          parallaxx: 0.5,
          parallaxy: 0.25,
          offsetx: 10,
          offsety: 20,
          opacity: 0.5,
          layers: [
            {
              id: 21,
              name: 'stars',
              type: 'imagelayer',
              image: 'stars.png',
              parallaxx: 0.2,
              offsetx: 5,
              opacity: 0.8,
            },
            {
              id: 22,
              name: 'hidden-decals',
              type: 'objectgroup',
              visible: false,
              objects: [],
            },
          ],
        },
        {
          id: 1,
          name: 'terrain',
          type: 'tilelayer',
          width: 4,
          height: 3,
          data: [0, 1, 2, 0, 0, 0, 3, 0, 1, 0, 0, 2],
        },
      ],
    }));

    expect(level.layerOrder).toEqual([
      { kind: 'image', id: 'stars' },
      { kind: 'object', id: 'hidden-decals' },
      { kind: 'tile', id: 'terrain' },
    ]);
    const stars = level.imageLayers?.[0];
    expect(stars?.parallaxX).toBeCloseTo(0.1);
    expect(stars?.parallaxY).toBeCloseTo(0.25);
    expect(stars?.offsetX).toBe(15);
    expect(stars?.offsetY).toBe(20);
    expect(stars?.opacity).toBeCloseTo(0.4);
    expect(stars?.visible).toBe(true);
    expect(level.objectGroups[0].visible).toBe(false);
    expect(level.layers[0].order).toBe(2);
  });

  it('exposes map custom properties', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.properties).toEqual({
      'hs2d:clearColor': '#273a64',
      'hs2d:music': 'level-theme',
    });
  });

  it('parses tileset metadata, per-tile properties, and animations', () => {
    const level = parseTiledJsonLevel(map());

    expect(level.tileset).toMatchObject({
      name: 'terrain',
      image: 'tiles.png',
      firstGid: 1,
      tileWidth: 128,
      tileHeight: 128,
      columns: 3,
      tileCount: 9,
    });
    expect(level.tileset?.tiles[2].properties).toEqual({ solid: true });
    expect(level.tileset?.tiles[3].animation).toEqual([
      { tileKind: 3, durationMs: 120 },
      { tileKind: 4, durationMs: 80 },
    ]);
    expect(level.tileset?.tiles[0]).toBeUndefined();
  });

  it('rejects unsupported Tiled formats with explicit errors', () => {
    expect(() => parseTiledJsonLevel(map({ orientation: 'isometric' })))
      .toThrow('only supports orthogonal maps');
    expect(() => parseTiledJsonLevel(map({ infinite: true })))
      .toThrow('only supports finite maps');
    expect(() => parseTiledJsonLevel(map({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 4, height: 3, data: 'AAAA', encoding: 'base64' }],
    })))
      .toThrow('encoded or compressed tile data is not supported');
    expect(() => parseTiledJsonLevel(map({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 4, height: 3, chunks: [], data: [] }],
    })))
      .toThrow('chunked tile layers are not supported');
    expect(() => parseTiledJsonLevel(map({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 4, height: 3, data: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2147483649] }],
    })))
      .toThrow('tile flip flags are not supported');
    expect(() => parseTiledJsonLevel(map({
      tilesets: [{ firstgid: 1, name: 'a' }, { firstgid: 10, name: 'b' }],
    })))
      .toThrow('multiple tilesets are not supported');
    expect(() => parseTiledJsonLevel(map({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 4, height: 3, data: [0, 1] }],
    })))
      .toThrow('invalid data length');
  });
});
