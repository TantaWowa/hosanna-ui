import { describe, expect, it } from 'vitest';
import { TileMap, type TileMapLayerContext, type TileMapLayerOptions } from './TileMap';

class ReceiverAwareLayer implements TileMapLayerOptions<'wall'> {
  readonly id = 'terrain';
  readonly mapSize = { width: 1, height: 1 };
  readonly tileSize = { width: 16, height: 16 };
  readonly data = [7];
  readonly padding = 0;
  private readonly uriPrefix = 'dungeon';
  private readonly tileKind = 'wall';

  getTileUri(gid: number, { targetProfile }: TileMapLayerContext): string {
    return `${this.uriPrefix}:${targetProfile}:${gid}`;
  }

  getTileKind(): 'wall' {
    return this.tileKind;
  }
}

describe('TileMap', () => {
  it('uses layer-defined tile size and map size in tiles', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'terrain',
          mapSize: { width: 3, height: 2 },
          tileSize: { width: 32, height: 16 },
          data: [1, 1, 1, 1, 1, 1],
          padding: 0,
          getTileUri: () => 'floor.png',
          getTileKind: () => 'floor',
        },
      ],
    });

    const window = map.getVisibleWindow({ x: 31, y: 15, width: 1, height: 1 });

    expect(map.worldWidth).toBe(96);
    expect(map.worldHeight).toBe(32);
    expect(window.layers[0].key).toBe('terrain:0:1:0:1');
    expect(map.getTiles(window).map((tile) => [tile.cellX, tile.cellY, tile.x, tile.y, tile.width, tile.height])).toEqual([
      [0, 0, 0, 0, 32, 16],
      [1, 0, 32, 0, 32, 16],
      [0, 1, 0, 16, 32, 16],
      [1, 1, 32, 16, 32, 16],
    ]);
  });

  it('returns named layer windows sorted by zIndex', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'foreground',
          zIndex: 20,
          mapSize: { width: 8, height: 4 },
          tileSize: { width: 10, height: 10 },
          data: Array.from({ length: 32 }, (_value, index) => index === 10 ? 1 : 0),
          padding: 1,
          getTileUri: () => 'coin.png',
          getTileKind: () => 'coin',
        },
        {
          id: 'terrain',
          zIndex: 10,
          mapSize: { width: 8, height: 4 },
          tileSize: { width: 10, height: 10 },
          data: Array.from({ length: 32 }, (_value, index) => Math.floor(index / 8) === 0 ? 1 : 0),
          padding: 1,
          getTileUri: () => 'wall.png',
          getTileKind: () => 'wall',
        },
      ],
    });

    const window = map.getVisibleWindow({ x: 20, y: 10, width: 20, height: 10 });

    expect(window.key).toBe('terrain:1:5:0:3|foreground:1:5:0:3');
    expect(window.layers.map((layer) => layer.id)).toEqual(['terrain', 'foreground']);
    const tiles = map.getTiles(window);
    expect(tiles.filter((tile) => tile.layerId === 'terrain').map((tile) => tile.id)).toEqual(['terrain:1', 'terrain:2', 'terrain:3', 'terrain:4', 'terrain:5']);
    expect(tiles.find((tile) => tile.layerId === 'foreground')).toMatchObject({
      id: 'foreground:10',
      layerId: 'foreground',
      cellX: 2,
      cellY: 1,
      x: 20,
      y: 10,
      kind: 'coin',
      uri: 'coin.png',
    });
  });

  it('applies layer origin and scroll factor metadata without baking camera into tile positions', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'clouds',
          mapSize: { width: 4, height: 2 },
          tileSize: { width: 100, height: 50 },
          data: [1, 1, 1, 1, 1, 1, 1, 1],
          origin: { x: 12, y: 6 },
          scrollFactor: { x: 0.25, y: 0 },
          getTileUri: () => 'cloud.png',
          getTileKind: () => 'cloud',
        },
      ],
    });

    const window = map.getVisibleWindow({ x: 100, y: 0, width: 100, height: 50 });

    expect(window.layers[0].origin).toEqual({ x: 12, y: 6 });
    expect(window.layers[0].scrollFactor).toEqual({ x: 0.25, y: 0 });
    expect(map.getTiles(window)[0]).toMatchObject({ x: 0, y: 0, width: 100, height: 50 });
  });

  it('uses layer scroll factor and origin when calculating visible cells', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'clouds',
          mapSize: { width: 20, height: 20 },
          tileSize: { width: 100, height: 100 },
          padding: 0,
          origin: { x: 50, y: 20 },
          scrollFactor: { x: 0.25, y: 0.1 },
          data: Array.from({ length: 400 }, () => 1),
          getTileUri: () => 'cloud.png',
          getTileKind: () => 'cloud',
        },
      ],
    });

    const window = map.getVisibleWindow({ x: 1000, y: 1000, width: 200, height: 200 });

    expect(window.layers[0].key).toBe('clouds:2:4:0:3');
  });

  it('can disable layers and tiles by target profile', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'floor',
          mapSize: { width: 4, height: 2 },
          tileSize: { width: 10, height: 10 },
          data: [1, 1, 1, 1, 1, 1, 1, 1],
          isEnabled: ({ targetProfile }) => targetProfile !== 'roku',
          getTileUri: () => 'floor.png',
          getTileKind: () => 'floor',
        },
        {
          id: 'terrain',
          mapSize: { width: 4, height: 2 },
          tileSize: { width: 10, height: 10 },
          data: [1, 2, 2, 2, 1, 2, 2, 2],
          isTileVisible: (gid, { targetProfile }) => gid === 1 || targetProfile === 'web',
          getTileUri: () => 'wall.png',
          getTileKind: () => 'wall',
        },
      ],
    });

    const roku = map.getVisibleWindow({ x: 0, y: 0, width: 20, height: 20 }, 'roku');
    const web = map.getVisibleWindow({ x: 0, y: 0, width: 20, height: 20 }, 'web');

    expect(roku.layers.map((layer) => layer.id)).toEqual(['terrain']);
    expect(map.getTiles(roku).every((tile) => tile.kind !== 'floor')).toBe(true);
    expect(web.layers.map((layer) => layer.id)).toEqual(['floor', 'terrain']);
    expect(map.getTiles(web).some((tile) => tile.kind === 'floor')).toBe(true);
  });

  it('reuses cached window objects while the profile and tile windows are unchanged', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'terrain',
          mapSize: { width: 8, height: 4 },
          tileSize: { width: 10, height: 10 },
          data: Array.from({ length: 32 }, () => 1),
          getTileUri: () => 'solid.png',
          getTileKind: () => 'solid',
        },
      ],
    });

    const first = map.getVisibleWindow({ x: 20, y: 10, width: 20, height: 10 });
    const second = map.getVisibleWindow({ x: 21, y: 11, width: 19, height: 9 });

    expect(second).toBe(first);
  });

  it('uses viewport scale to keep zoomed-in visible windows tight', () => {
    const map = new TileMap({
      layers: [
        {
          id: 'terrain',
          mapSize: { width: 20, height: 20 },
          tileSize: { width: 10, height: 10 },
          data: Array.from({ length: 400 }, () => 1),
          padding: 0,
          getTileUri: () => 'solid.png',
          getTileKind: () => 'solid',
        },
      ],
    });

    const zoomed = map.getVisibleWindow({ x: 20, y: 20, width: 40, height: 40, scale: 2 });
    const unzoomed = map.getVisibleWindow({ x: 20, y: 20, width: 40, height: 40, scale: 1 });

    expect(zoomed.layers[0].key).toBe('terrain:2:4:2:4');
    expect(unzoomed.layers[0].key).toBe('terrain:2:6:2:6');
  });

  it('keeps the source layer as the receiver for tile metadata methods', () => {
    const map = new TileMap<'wall'>({ layers: [new ReceiverAwareLayer()] });

    const window = map.getVisibleWindow({ x: 0, y: 0, width: 16, height: 16 }, 'roku');

    expect(map.getTiles(window)[0]).toMatchObject({
      kind: 'wall',
      uri: 'dungeon:roku:7',
    });
  });
});
