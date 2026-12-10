import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hs2dLevelLoader } from './Hs2dLevelLoader';
import { parseTiledJsonLevel } from './Hs2dTiledLevel';

const tiledJson = JSON.stringify({
  type: 'map',
  orientation: 'orthogonal',
  infinite: false,
  width: 3,
  height: 2,
  tilewidth: 16,
  tileheight: 16,
  layers: [
    { id: 1, name: 'terrain', type: 'tilelayer', width: 3, height: 2, data: [0, 1, 0, 3, 0, 2] },
    {
      id: 2,
      name: 'enemies',
      type: 'objectgroup',
      objects: [
        {
          id: 10,
          name: 'enemy-a',
          type: 'enemy',
          x: 32,
          y: 48,
          width: 20,
          height: 24,
          properties: [{ name: 'variant', type: 'int', value: 1 }],
        },
      ],
    },
  ],
});

describe('Hs2dLevelLoader', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads finite Tiled JSON from a URI and returns a normalized level', () => {
    const readAsciiFile = vi.fn(() => tiledJson);
    vi.stubGlobal('ReadAsciiFile', readAsciiFile);

    const level = new Hs2dLevelLoader().loadFromUri('pkg:/levels/level-1.json');

    expect(readAsciiFile).toHaveBeenCalledWith('pkg:/levels/level-1.json');
    expect(level.worldWidth).toBe(48);
    expect(level.worldHeight).toBe(32);
    expect(level.getTileKinds('terrain')).toEqual([-1, 0, -1, 2, -1, 1]);
    expect(level.isSolidTile(1, 0)).toBe(true);
    expect(level.getObjectsByType('enemies', 'enemy')[0].properties.variant).toBe(1);
  });

  it('preserves parser rejection behavior for unsupported Tiled formats', () => {
    vi.stubGlobal('ReadAsciiFile', () => JSON.stringify({ type: 'map', orientation: 'isometric', infinite: false, width: 1, height: 1, tilewidth: 16, tileheight: 16, layers: [] }));

    expect(() => new Hs2dLevelLoader().loadFromUri('pkg:/bad.json')).toThrow('orthogonal');
  });

  it('logs and throws for encoded tile data until decoding support is implemented', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => parseTiledJsonLevel(JSON.stringify({
      type: 'map',
      orientation: 'orthogonal',
      infinite: false,
      width: 1,
      height: 1,
      tilewidth: 16,
      tileheight: 16,
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 1, height: 1, encoding: 'base64', compression: 'gzip', data: 'AAAA' }],
    }))).toThrow('encoded or compressed tile data is not supported');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('encoded or compressed tile data is not supported'));
  });

  it('logs and throws for tile flip flags, and rebases tileset firstgid offsets', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => parseTiledJsonLevel(JSON.stringify({
      type: 'map',
      orientation: 'orthogonal',
      infinite: false,
      width: 1,
      height: 1,
      tilewidth: 16,
      tileheight: 16,
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 1, height: 1, data: [Math.pow(2, 31) + 1] }],
    }))).toThrow('tile flip flags are not supported');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('tile flip flags are not supported'));

    const rebased = parseTiledJsonLevel(JSON.stringify({
      type: 'map',
      orientation: 'orthogonal',
      infinite: false,
      width: 1,
      height: 1,
      tilewidth: 16,
      tileheight: 16,
      tilesets: [{ firstgid: 5, source: 'tiles.tsx' }],
      layers: [{ id: 1, name: 'terrain', type: 'tilelayer', width: 1, height: 1, data: [5] }],
    }));
    expect(rebased.layers[0].tileKinds).toEqual([0]);
    expect(rebased.tileset?.firstGid).toBe(5);
  });
});
