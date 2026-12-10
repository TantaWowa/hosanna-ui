import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { GameBitmapCache, type GameBitmapLoader } from '../assets/GameBitmapCache';
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';
import { Hs2dAssetGate } from './game/Hs2dAssetGate';
import { Hs2dChunkedTileLayer } from './Hs2dChunkedTileLayer';
import { Hs2dTileLayer } from './Hs2dTileLayer';
import { Hs2dWorldBuilder, parseHs2dColorProperty, type Hs2dWorldEntityBinding, type Hs2dWorldFromLevelOptions } from './Hs2dWorldBuilder';
import { Hs2dLevel } from './level/Hs2dLevel';
import { parseTiledJsonLevel } from './level/Hs2dTiledLevel';

function fakeBitmap(id: string, width = 48, height = 48): GameBitmapSource {
  return {
    id,
    GetWidth: () => width,
    GetHeight: () => height,
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  } as unknown as GameBitmapSource;
}

function fakeSprite(): GameSpriteHandle {
  return {
    MoveTo: vi.fn(),
    MoveOffset: vi.fn(),
    GetX: vi.fn(() => 0),
    GetY: vi.fn(() => 0),
    SetZ: vi.fn(),
    GetZ: vi.fn(() => 0),
    SetDrawableFlag: vi.fn(),
    GetDrawableFlag: vi.fn(() => true),
    SetMemberFlags: vi.fn(),
    GetMemberFlags: vi.fn(() => 0),
    SetCollidableFlags: vi.fn(),
    GetCollidableFlags: vi.fn(() => 0),
    SetRegion: vi.fn(),
    GetRegion: vi.fn(),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(),
    CheckMultipleCollisions: vi.fn(() => []),
    Remove: vi.fn(),
  };
}

function fakeCompositor(): GameCompositor {
  return {
    SetDrawTo: vi.fn(),
    Draw: vi.fn(),
    DrawAll: vi.fn(),
    NewSprite: vi.fn(() => fakeSprite()),
    NewAnimatedSprite: vi.fn(),
    AnimationTick: vi.fn(),
    ChangeMatchingRegions: vi.fn(),
  };
}

class FakeBitmapLoader implements GameBitmapLoader {
  readonly available: Record<string, GameBitmapSource> = {};

  getOrCreate(uri: string): GameBitmapSource | undefined {
    return this.available[uri];
  }

  preload(uri: string): HsPromise<GameBitmapSource> {
    return new HsPromise<GameBitmapSource>((resolve, reject) => {
      const bitmap = this.getOrCreate(uri);
      if (bitmap) resolve(bitmap);
      else reject(new Error('missing ' + uri));
    });
  }
}

interface CreatedRegion {
  bitmap: GameBitmapSource;
  x: number;
  y: number;
  width: number;
  height: number;
}

function levelJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: 'map',
    orientation: 'orthogonal',
    infinite: false,
    width: 4,
    height: 3,
    tilewidth: 16,
    tileheight: 16,
    properties: [{ name: 'hs2d:clearColor', type: 'color', value: '#273a64' }],
    tilesets: [{
      firstgid: 1,
      name: 'terrain-tiles',
      image: 'tiles.png',
      tilewidth: 16,
      tileheight: 16,
      columns: 3,
      tilecount: 9,
    }],
    layers: [
      {
        id: 1,
        name: 'sky',
        type: 'imagelayer',
        image: 'sky.png',
        properties: [{ name: 'hs2d:role', type: 'string', value: 'sky' }],
      },
      {
        id: 2,
        name: 'stars',
        type: 'imagelayer',
        image: 'stars.png',
        repeaty: true,
        parallaxx: 0.04,
        parallaxy: 0.08,
        properties: [{ name: 'hs2d:scrollSlack', type: 'int', value: 960 }],
      },
      {
        id: 3,
        name: 'terrain',
        type: 'tilelayer',
        width: 4,
        height: 3,
        data: [0, 1, 2, 0, 0, 0, 3, 0, 1, 0, 0, 2],
        properties: [{ name: 'hs2d:z', type: 'int', value: 40 }],
      },
      {
        id: 4,
        name: 'decals',
        type: 'objectgroup',
        parallaxx: 0.035,
        parallaxy: 0.075,
        properties: [{ name: 'hs2d:role', type: 'string', value: 'decor' }],
        objects: [
          { id: 7, name: 'moon-1', type: 'decal', x: 96, y: 160, properties: [{ name: 'frame', type: 'string', value: 'moon' }] },
          { id: 8, name: 'station-1', type: 'decal', x: 200, y: 80, properties: [{ name: 'frame', type: 'string', value: 'station' }] },
        ],
      },
      {
        id: 5,
        name: 'enemies',
        type: 'objectgroup',
        objects: [
          { id: 10, name: 'grunt-a', type: 'enemy', x: 32, y: 32, properties: [{ name: 'variant', type: 'int', value: 2 }] },
          { id: 11, name: 'grunt-b', type: 'enemy', x: 48, y: 16, properties: [] },
          { id: 12, name: 'bonus', type: 'powerup', x: 16, y: 16, properties: [] },
        ],
      },
    ],
    ...overrides,
  });
}

function createGate(loader: FakeBitmapLoader): Hs2dAssetGate {
  const gate = new Hs2dAssetGate({ bitmapCache: new GameBitmapCache(loader) });
  loader.available['sky'] = fakeBitmap('sky', 1280, 720);
  loader.available['stars'] = fakeBitmap('stars', 1280, 616);
  loader.available['terrain-tiles'] = fakeBitmap('terrain-tiles', 48, 48);
  loader.available['moon'] = fakeBitmap('moon', 96, 96);
  loader.available['station'] = fakeBitmap('station', 64, 64);
  loader.available['enemy-atlas'] = fakeBitmap('enemy-atlas', 128, 32);
  gate.addAll({
    'sky': 'sky',
    'stars': 'stars',
    'terrain-tiles': 'terrain-tiles',
    'moon': 'moon',
    'station': 'station',
    'enemy-atlas': 'enemy-atlas',
  });
  return gate;
}

describe('Hs2dWorldBuilder', () => {
  const createdRegions: CreatedRegion[] = [];

  beforeEach(() => {
    createdRegions.length = 0;
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return fakeBitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return fakeCompositor();
      }
      if (type === 'roRegion') {
        const region: CreatedRegion = {
          bitmap: args[0] as GameBitmapSource,
          x: args[1] as number,
          y: args[2] as number,
          width: args[3] as number,
          height: args[4] as number,
        };
        createdRegions.push(region);
        return {
          ...region,
          GetWidth: () => region.width,
          GetHeight: () => region.height,
          SetCollisionRectangle: vi.fn(),
          SetCollisionCircle: vi.fn(),
          SetPretranslation: vi.fn(),
        } as unknown as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function buildOptions(level: Hs2dLevel, gate: Hs2dAssetGate, spawnCalls: Array<{ type: string; x: number; variant: number }>): Hs2dWorldFromLevelOptions {
    return {
      level,
      assets: gate,
      viewportWidth: 320,
      viewportHeight: 180,
      cameraX: 10,
      cameraY: 20,
      entities: {
        enemy: {
          capacity: 4,
          asset: 'enemy-atlas',
          frames: [
            { id: 'enemy-0', x: 0, y: 0, width: 32, height: 32 },
            { id: 'enemy-1', x: 32, y: 0, width: 32, height: 32 },
          ],
          initialFrameId: 'enemy-0',
          anchor: { x: 16, y: 16 },
          zIndex: 90,
          spawn: (object, sprite, _index, level) => {
            spawnCalls.push({ type: object.type, x: sprite.worldX, variant: level.getNumberProperty(object, 'variant', -1) });
          },
        },
      },
    };
  }

  it('builds sky, parallax, tile, decor, and entity layers in map order', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));
    const spawnCalls: Array<{ type: string; x: number; variant: number }> = [];

    const built = Hs2dWorldBuilder.fromLevel(buildOptions(level, gate, spawnCalls));

    // sky + stars parallax + lazily created foreground sprite layer
    expect(built.world.getSnapshot().layerCount).toBe(3);
    expect(built.spriteLayer).toBeDefined();
    expect(built.tileLayers['terrain']).toBeDefined();
    expect(built.world.getSnapshot().tileLayers[0]).toMatchObject({ id: 'terrain' });
    expect(built.tileRegions).toHaveLength(9);
    expect(built.decorGroups['decals']).toBeDefined();
    expect(built.entityGroups['enemy']).toBeDefined();
    expect(built.entitySprites['enemy']).toHaveLength(2);
    expect(built.unboundEntityTypes).toEqual(['powerup']);
    expect(spawnCalls).toEqual([
      { type: 'enemy', x: 32, variant: 2 },
      { type: 'enemy', x: 48, variant: -1 },
    ]);
    expect(built.world.camera.x).toBe(10);
    expect(built.world.camera.y).toBe(20);
  });

  it('passes projection scale settings to builder-created dynamic tile layers', () => {
    const createdSprites: GameSpriteHandle[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return fakeBitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return {
          ...fakeCompositor(),
          NewSprite: vi.fn(() => {
            const next = fakeSprite();
            createdSprites.push(next);
            return next;
          }),
        };
      }
      if (type === 'roRegion') {
        const region: CreatedRegion = {
          bitmap: args[0] as GameBitmapSource,
          x: args[1] as number,
          y: args[2] as number,
          width: args[3] as number,
          height: args[4] as number,
        };
        createdRegions.push(region);
        return {
          ...region,
          GetWidth: () => region.width,
          GetHeight: () => region.height,
          SetCollisionRectangle: vi.fn(),
          SetCollisionCircle: vi.fn(),
          SetPretranslation: vi.fn(),
        } as unknown as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson({
      layers: [{
        id: 3,
        name: 'terrain',
        type: 'tilelayer',
        width: 4,
        height: 3,
        data: [
          1, 1, 1, 1,
          1, 1, 1, 1,
          1, 1, 1, 1,
        ],
      }],
    })));
    const options = buildOptions(level, gate, []);
    options.viewportWidth = 32;
    options.viewportHeight = 32;
    options.cameraX = 0;
    options.cameraY = 0;
    (options as Hs2dWorldFromLevelOptions & { projectionScaleRatio: number; isScaleFromTopLeft: boolean }).projectionScaleRatio = 0;
    (options as Hs2dWorldFromLevelOptions & { projectionScaleRatio: number; isScaleFromTopLeft: boolean }).isScaleFromTopLeft = true;

    const built = Hs2dWorldBuilder.fromLevel(options);
    built.world.update({ x: 0, y: 0, scale: 2 });

    const moveCalls = createdSprites.flatMap((sprite) => vi.mocked(sprite.MoveTo).mock.calls);
    expect(moveCalls).toContainEqual([0, 0]);
    expect(moveCalls).toContainEqual([16, 0]);
    expect(moveCalls).not.toContainEqual([64, 0]);
  });

  it('slices tile regions from the tileset grid', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));

    Hs2dWorldBuilder.fromLevel(buildOptions(level, gate, []));

    const tileBitmap = loader.available['terrain-tiles'];
    const tileRegions = createdRegions.filter((region) => region.bitmap === tileBitmap);
    expect(tileRegions).toHaveLength(9);
    expect(tileRegions[0]).toMatchObject({ x: 0, y: 0, width: 16, height: 16 });
    expect(tileRegions[4]).toMatchObject({ x: 16, y: 16, width: 16, height: 16 });
    expect(tileRegions[8]).toMatchObject({ x: 32, y: 32, width: 16, height: 16 });
  });

  it('supports static tile layers via hs2d:mode', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson({
      layers: [{
        id: 3,
        name: 'terrain',
        type: 'tilelayer',
        width: 4,
        height: 3,
        data: [0, 1, 2, 0, 0, 0, 3, 0, 1, 0, 0, 2],
        properties: [{ name: 'hs2d:mode', type: 'string', value: 'static' }],
      }],
    })));

    const built = Hs2dWorldBuilder.fromLevel(buildOptions(level, gate, []));

    expect(built.tileLayers['terrain']).toBeDefined();
    // static layers render to their own surface; no sprite layer is needed
    expect(built.spriteLayer).toBeUndefined();
    expect(built.world.getSnapshot().layerCount).toBe(1);
  });

  it('can select cached tile mode from builder options without editing generated map JSON', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson({
      layers: [{
        id: 3,
        name: 'terrain',
        type: 'tilelayer',
        width: 4,
        height: 3,
        data: [0, 1, 2, 0, 0, 0, 3, 0, 1, 0, 0, 2],
        properties: [{ name: 'hs2d:mode', type: 'string', value: 'auto' }],
      }],
    })));
    const options = buildOptions(level, gate, []);
    options.tileLayerModes = { terrain: 'cached' };

    const built = Hs2dWorldBuilder.fromLevel(options);

    expect(built.tileLayers['terrain']).toBeDefined();
    expect(built.spriteLayer).toBeUndefined();
    expect(built.world.getSnapshot().layerCount).toBe(1);
  });

  it('keeps auto tile layers dynamic while the zoom envelope fits the pool budget', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));

    // viewport 320x180, 16px tiles, default minScale 1 -> 24x15 = 360 pool tiles
    const built = Hs2dWorldBuilder.fromLevel(buildOptions(level, gate, []));

    expect(built.tileLayers['terrain']).toBeInstanceOf(Hs2dTileLayer);
  });

  it('switches auto tile layers to cached chunks when minScale makes the dynamic pool too large', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));
    const options = buildOptions(level, gate, []);
    // viewport 320x180, 16px tiles, minScale 0.1 -> 204x116 = 23664 pool tiles
    options.minScale = 0.1;

    const built = Hs2dWorldBuilder.fromLevel(options);

    expect(built.tileLayers['terrain']).toBeInstanceOf(Hs2dChunkedTileLayer);
  });

  it('passes cached tile chunk sizing from builder options', () => {
    const bitmapOptions: Array<{ width: number; height: number }> = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        bitmapOptions.push(options);
        return fakeBitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return fakeCompositor();
      }
      if (type === 'roRegion') {
        const region: CreatedRegion = {
          bitmap: args[0] as GameBitmapSource,
          x: args[1] as number,
          y: args[2] as number,
          width: args[3] as number,
          height: args[4] as number,
        };
        createdRegions.push(region);
        return {
          ...region,
          GetWidth: () => region.width,
          GetHeight: () => region.height,
          SetCollisionRectangle: vi.fn(),
          SetCollisionCircle: vi.fn(),
          SetPretranslation: vi.fn(),
        } as unknown as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson({
      width: 16,
      height: 4,
      layers: [{
        id: 3,
        name: 'terrain',
        type: 'tilelayer',
        width: 16,
        height: 4,
        data: [
          1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ],
      }],
    })));
    const options = buildOptions(level, gate, []);
    options.tileLayerModes = { terrain: 'cached' };
    options.tileLayerChunkSizes = { terrain: { width: 128, height: 64 } };

    Hs2dWorldBuilder.fromLevel(options);

    expect(bitmapOptions.slice(-2).map((option) => [option.width, option.height])).toEqual([
      [128, 16],
      [128, 16],
    ]);
  });

  it('skips invisible layers entirely', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson({
      layers: [
        {
          id: 1,
          name: 'sky',
          type: 'imagelayer',
          image: 'sky.png',
          visible: false,
          properties: [{ name: 'hs2d:role', type: 'string', value: 'sky' }],
        },
      ],
    })));

    const built = Hs2dWorldBuilder.fromLevel(buildOptions(level, gate, []));

    expect(built.world.getSnapshot().layerCount).toBe(0);
  });

  it('virtualizes more placed objects than the physical sprite capacity', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));
    const options = buildOptions(level, gate, []);
    const entities = options.entities as Record<string, Hs2dWorldEntityBinding>;
    options.entities = { enemy: { ...entities['enemy'], capacity: 1 } };

    const built = Hs2dWorldBuilder.fromLevel(options);

    expect(built.entitySprites['enemy']).toHaveLength(2);
  });

  it('fails at build time when the asset gate is not ready', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    gate.add('missing-asset', 'missing-asset');
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));

    expect(() => Hs2dWorldBuilder.fromLevel(buildOptions(level, gate, []))).toThrow('missing: missing-asset');
  });

  it('fails at build time when a decor frame has no gate asset', () => {
    const loader = new FakeBitmapLoader();
    const gate = createGate(loader);
    const level = new Hs2dLevel(parseTiledJsonLevel(levelJson()));
    const options = buildOptions(level, gate, []);
    options.decorFrames = { moon: 'not-on-gate' };

    expect(() => Hs2dWorldBuilder.fromLevel(options)).toThrow("decor frame 'moon'");
  });
});

describe('parseHs2dColorProperty', () => {
  it('converts Tiled color strings to RGBA numbers', () => {
    expect(parseHs2dColorProperty('#273a64')).toBe(0x273a64ff);
    expect(parseHs2dColorProperty('#80273a64')).toBe(0x273a6480);
    expect(parseHs2dColorProperty(0x11223344)).toBe(0x11223344);
    expect(parseHs2dColorProperty('#xyz')).toBeUndefined();
    expect(parseHs2dColorProperty('#1234')).toBeUndefined();
    expect(parseHs2dColorProperty(undefined)).toBeUndefined();
  });
});
