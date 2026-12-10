import * as zlib from 'zlib';
import { describe, expect, it } from 'vitest';
import { prepTiledMap, TiledPrepError } from './tiled-prep';

function gidsToBase64(gids: number[], compression?: 'zlib' | 'gzip'): string {
  const buffer = Buffer.alloc(gids.length * 4);
  gids.forEach((gid, index) => buffer.writeUInt32LE(gid, index * 4));
  if (compression === 'zlib') return zlib.deflateSync(buffer).toString('base64');
  if (compression === 'gzip') return zlib.gzipSync(buffer).toString('base64');
  return buffer.toString('base64');
}

function baseMap(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: 'map',
    orientation: 'orthogonal',
    infinite: false,
    width: 2,
    height: 2,
    tilewidth: 16,
    tileheight: 16,
    version: '1.10',
    tiledversion: '1.10.2',
    compressionlevel: -1,
    nextlayerid: 5,
    nextobjectid: 9,
    tilesets: [{ firstgid: 1, name: 'terrain', image: 'terrain.png', columns: 2, tilecount: 4, tilewidth: 16, tileheight: 16 }],
    layers: [
      { id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, data: [0, 1, 2, 3] },
    ],
    ...overrides,
  });
}

describe('prepTiledMap', () => {
  it('passes a canonical map through unchanged apart from editor fields', () => {
    const { map, warnings } = prepTiledMap(baseMap());

    expect((map.layers as Array<{ data: number[] }>)[0].data).toEqual([0, 1, 2, 3]);
    expect(map.version).toBeUndefined();
    expect(map.tiledversion).toBeUndefined();
    expect(map.compressionlevel).toBeUndefined();
    expect(map.nextlayerid).toBeUndefined();
    expect(map.nextobjectid).toBeUndefined();
    expect(warnings).toEqual(['Stripped editor-only fields: compressionlevel, nextlayerid, nextobjectid, tiledversion, version']);
  });

  it('decodes base64 tile data with no, zlib, and gzip compression', () => {
    for (const compression of [undefined, 'zlib', 'gzip'] as const) {
      const { map } = prepTiledMap(baseMap({
        layers: [{
          id: 1,
          name: 'terrain',
          type: 'tilelayer',
          width: 2,
          height: 2,
          encoding: 'base64',
          ...(compression ? { compression } : {}),
          data: gidsToBase64([0, 1, 2, 3], compression),
        }],
      }));
      const layer = (map.layers as Array<{ data: number[]; encoding?: string; compression?: string }>)[0];
      expect(layer.data).toEqual([0, 1, 2, 3]);
      expect(layer.encoding).toBeUndefined();
      expect(layer.compression).toBeUndefined();
    }
  });

  it('decodes tile layers nested in group layers', () => {
    const { map } = prepTiledMap(baseMap({
      layers: [{
        id: 4,
        name: 'background',
        type: 'group',
        layers: [{
          id: 1,
          name: 'terrain',
          type: 'tilelayer',
          width: 2,
          height: 2,
          encoding: 'base64',
          compression: 'zlib',
          data: gidsToBase64([3, 2, 1, 0], 'zlib'),
        }],
      }],
    }));

    const group = (map.layers as Array<{ layers: Array<{ data: number[] }> }>)[0];
    expect(group.layers[0].data).toEqual([3, 2, 1, 0]);
  });

  it('rejects zstd compression, flip flags, infinite maps, and non-orthogonal maps with actionable errors', () => {
    expect(() => prepTiledMap(baseMap({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, encoding: 'base64', compression: 'zstd', data: 'AAAA' }],
    }))).toThrow(/zstd/);

    expect(() => prepTiledMap(baseMap({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, data: [0, 1, 0x80000001, 3] }],
    }))).toThrow(/Flipped\/rotated tiles.*terrain/);

    expect(() => prepTiledMap(baseMap({ infinite: true }))).toThrow(/Infinite maps/);
    expect(() => prepTiledMap(baseMap({ orientation: 'isometric' }))).toThrow(/orthogonal/);
    expect(() => prepTiledMap('{')).toThrow(TiledPrepError);
  });

  it('rejects flip flags on tile objects', () => {
    expect(() => prepTiledMap(baseMap({
      layers: [
        { id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, data: [0, 1, 2, 3] },
        { id: 2, name: 'props', type: 'objectgroup', objects: [{ id: 7, name: 'crate', gid: 0x80000002, x: 0, y: 0 }] },
      ],
    }))).toThrow(/props.*crate/);
  });

  it('inlines external JSON tilesets relative to the map path', () => {
    const files: Record<string, string> = {
      '/maps/tilesets/terrain.tsj': JSON.stringify({ name: 'terrain', image: 'terrain.png', columns: 2, tilecount: 4, tilewidth: 16, tileheight: 16 }),
    };
    const { map, warnings } = prepTiledMap(baseMap({
      tilesets: [{ firstgid: 1, source: 'tilesets/terrain.tsj' }],
    }), {
      mapPath: '/maps/level-1.json',
      readFile: filePath => {
        const content = files[filePath];
        if (!content) throw new Error('not found: ' + filePath);
        return content;
      },
    });

    const tileset = (map.tilesets as Array<Record<string, unknown>>)[0];
    expect(tileset.firstgid).toBe(1);
    expect(tileset.name).toBe('terrain');
    expect(tileset.columns).toBe(2);
    expect(tileset.source).toBeUndefined();
    expect(warnings).toContain("Inlined external tileset 'tilesets/terrain.tsj'");
  });

  it('rejects external TSX tilesets with guidance', () => {
    expect(() => prepTiledMap(baseMap({
      tilesets: [{ firstgid: 1, source: 'terrain.tsx' }],
    }))).toThrow(/TSX.*Embed in Map/s);
  });

  it('drops unused tilesets and keeps a single used one', () => {
    const { map, warnings } = prepTiledMap(baseMap({
      tilesets: [
        { firstgid: 1, name: 'terrain', columns: 2, tilecount: 4 },
        { firstgid: 5, name: 'decor', columns: 2, tilecount: 4 },
      ],
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, data: [0, 1, 2, 3] }],
    }));

    expect(map.tilesets).toHaveLength(1);
    expect((map.tilesets as Array<{ name: string }>)[0].name).toBe('terrain');
    expect(warnings).toContain("Dropped unused tileset 'decor'");
  });

  it('rejects maps that genuinely use multiple tilesets', () => {
    expect(() => prepTiledMap(baseMap({
      tilesets: [
        { firstgid: 1, name: 'terrain', columns: 2, tilecount: 4 },
        { firstgid: 5, name: 'decor', columns: 2, tilecount: 4 },
      ],
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, data: [1, 2, 5, 6] }],
    }))).toThrow(/2 tilesets.*single tileset/s);
  });

  it('rejects tile data of the wrong length', () => {
    expect(() => prepTiledMap(baseMap({
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 2, height: 2, data: [0, 1] }],
    }))).toThrow(/2 tiles, expected 4/);
  });
});
