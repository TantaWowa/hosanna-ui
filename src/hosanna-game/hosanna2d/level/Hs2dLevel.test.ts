import { describe, expect, it } from 'vitest';
import { Hs2dLevel } from './Hs2dLevel';
import type { Hs2dParsedTiledLevel } from './Hs2dTiledLevel';

function createParsedLevel(): Hs2dParsedTiledLevel {
  return {
    width: 4,
    height: 3,
    tileWidth: 16,
    tileHeight: 8,
    layers: [
      { id: 'terrain', tileKinds: [-1, 0, -1, 2, 1, -1, -1, -1, -1, -1, 3, -1] },
    ],
    objectGroups: [
      {
        id: 'enemies',
        objects: [
          { id: '1', name: 'grunt-a', type: 'enemy', x: 12, y: 20, width: 24, height: 32, centerX: 24, centerY: 36, properties: { variant: 2, health: '25', enabled: true } },
          { id: '2', name: 'marker', type: 'spawn', x: 96, y: 42, width: 8, height: 8, centerX: 100, centerY: 46, properties: {} },
        ],
      },
      {
        id: 'background-decals',
        objects: [
          { id: '3', name: 'moon-object', type: 'decal', x: 100, y: 200, width: 64, height: 64, centerX: 132, centerY: 232, properties: { frame: 'moon', parallaxX: 0.04 } },
          { id: '4', name: 'station', type: 'decal', x: 120, y: 220, width: 64, height: 64, centerX: 152, centerY: 252, properties: { zIndex: 25, cullPaddingY: 300 } },
        ],
      },
    ],
  };
}

describe('Hs2dLevel', () => {
  it('exposes dimensions, tile layers, tile kinds, and solid tile checks', () => {
    const level = new Hs2dLevel(createParsedLevel());

    expect(level.width).toBe(4);
    expect(level.height).toBe(3);
    expect(level.tileWidth).toBe(16);
    expect(level.tileHeight).toBe(8);
    expect(level.worldWidth).toBe(64);
    expect(level.worldHeight).toBe(24);
    expect(level.getTileLayer('terrain')?.tileKinds).toEqual([-1, 0, -1, 2, 1, -1, -1, -1, -1, -1, 3, -1]);
    expect(level.getTileKinds('terrain')).toEqual([-1, 0, -1, 2, 1, -1, -1, -1, -1, -1, 3, -1]);
    expect(level.isSolidTile(1, 0)).toBe(true);
    expect(level.isSolidTile(0, 0)).toBe(false);
    expect(level.isSolidTile(-1, 0)).toBe(false);
    expect(level.isSolidTile(4, 0)).toBe(false);
  });

  it('filters objects by layer and generic Tiled type', () => {
    const level = new Hs2dLevel(createParsedLevel());

    expect(level.getObjects('enemies').map((object) => object.name)).toEqual(['grunt-a', 'marker']);
    expect(level.getObjectsByType('enemies', 'enemy').map((object) => object.name)).toEqual(['grunt-a']);
    expect(level.getObjectsByType('missing', 'enemy')).toEqual([]);
  });

  it('reads typed object properties with fallback behavior', () => {
    const level = new Hs2dLevel(createParsedLevel());
    const enemy = level.getObjectsByType('enemies', 'enemy')[0];

    expect(level.getNumberProperty(enemy, 'variant', 0)).toBe(2);
    expect(level.getNumberProperty(enemy, 'health', 10)).toBe(25);
    expect(level.getNumberProperty(enemy, 'missing', 7)).toBe(7);
    expect(level.getStringProperty(enemy, 'variant', 'none')).toBe('2');
    expect(level.getStringProperty(enemy, 'missing', 'fallback')).toBe('fallback');
    expect(level.getBooleanProperty(enemy, 'enabled', false)).toBe(true);
    expect(level.getBooleanProperty(enemy, 'missing', true)).toBe(true);
  });

  it('exposes map properties, layer order, image layers, and tileset metadata', () => {
    const level = new Hs2dLevel({
      ...createParsedLevel(),
      properties: { 'hs2d:clearColor': '#273a64', 'hs2d:scrollSpeed': '130', 'hs2d:looping': true },
      layerOrder: [
        { kind: 'image', id: 'sky' },
        { kind: 'tile', id: 'terrain' },
        { kind: 'object', id: 'enemies' },
      ],
      imageLayers: [{
        id: 'sky',
        image: 'space-sky.png',
        repeatX: true,
        repeatY: false,
        order: 0,
        parallaxX: 0.02,
        parallaxY: 0.05,
        offsetX: 0,
        offsetY: 0,
        visible: true,
        opacity: 1,
        properties: { 'hs2d:role': 'sky' },
      }],
    });

    expect(level.getMapStringProperty('hs2d:clearColor', '')).toBe('#273a64');
    expect(level.getMapNumberProperty('hs2d:scrollSpeed', 0)).toBe(130);
    expect(level.getMapBooleanProperty('hs2d:looping', false)).toBe(true);
    expect(level.getMapNumberProperty('missing', 42)).toBe(42);
    expect(level.layerOrder.map((ref) => ref.kind)).toEqual(['image', 'tile', 'object']);
    expect(level.getImageLayer('sky')?.image).toBe('space-sky.png');
    expect(level.getImageLayer('missing')).toBeUndefined();
    expect(level.getStringProperty(level.getImageLayer('sky') ?? {}, 'hs2d:role', '')).toBe('sky');
  });

  it('uses per-tile solidity when the tileset declares solid properties', () => {
    const level = new Hs2dLevel({
      ...createParsedLevel(),
      tileset: {
        name: 'terrain',
        image: 'tiles.png',
        firstGid: 1,
        tileWidth: 16,
        tileHeight: 8,
        columns: 2,
        tileCount: 4,
        tiles: {
          0: { id: 0, properties: { solid: true }, animation: [] },
          2: { id: 2, properties: { solid: false }, animation: [{ tileKind: 2, durationMs: 100 }, { tileKind: 3, durationMs: 100 }] },
        },
      },
    });

    // terrain tileKinds: [-1, 0, -1, 2, 1, -1, -1, -1, -1, -1, 3, -1]
    expect(level.isSolidTile(1, 0)).toBe(true); // kind 0 → solid: true
    expect(level.isSolidTile(3, 0)).toBe(false); // kind 2 → solid: false
    expect(level.isSolidTile(0, 1)).toBe(false); // kind 1 → no solid property
    expect(level.isTileKindSolid(0)).toBe(true);
    expect(level.isTileKindSolid(1)).toBe(false);
    expect(level.isTileKindSolid(-1)).toBe(false);
    expect(level.getTileProperties(0)).toEqual({ solid: true });
    expect(level.getTileAnimation(2)).toEqual([{ tileKind: 2, durationMs: 100 }, { tileKind: 3, durationMs: 100 }]);
    expect(level.getTileAnimation(0)).toBeUndefined();
  });

  it('keeps legacy solidity semantics when the tileset declares no solid properties', () => {
    const level = new Hs2dLevel(createParsedLevel());

    expect(level.isSolidTile(1, 0)).toBe(true);
    expect(level.isTileKindSolid(3)).toBe(true);
    expect(level.isTileKindSolid(-1)).toBe(false);
  });

  it('converts object layers into generic parallax sprite specs with caller defaults', () => {
    const level = new Hs2dLevel(createParsedLevel());

    expect(level.getParallaxSpriteSpecs('background-decals', {
      parallaxX: 0.03,
      parallaxY: 0.07,
      zIndex: 12,
      cullPaddingX: 720,
      cullPaddingY: 520,
    })).toEqual([
      {
        id: '3',
        name: 'moon-object',
        type: 'decal',
        frame: 'moon',
        worldX: 100,
        worldY: 200,
        parallaxX: 0.04,
        parallaxY: 0.07,
        zIndex: 12,
        cullPaddingX: 720,
        cullPaddingY: 520,
      },
      {
        id: '4',
        name: 'station',
        type: 'decal',
        frame: 'station',
        worldX: 120,
        worldY: 220,
        parallaxX: 0.03,
        parallaxY: 0.07,
        zIndex: 25,
        cullPaddingX: 720,
        cullPaddingY: 300,
      },
    ]);
  });
});
