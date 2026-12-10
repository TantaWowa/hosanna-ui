import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { CollisionLayer, GameCollisionManager } from '../collision';
import { Hs2dCamera } from '../camera/Hs2dCamera';
import { FollowCameraController, StaticCameraController, type Hs2dCameraPushContext } from './Hs2dCameraController';
import { Hs2dCollisionBridge } from './Hs2dCollisionBridge';
import { Hs2dWorld } from './Hs2dWorld';
import { createHs2dYSortedSpriteRenderVisibilityState, Hs2dLayerSprite, Hs2dSpriteLayer, updateHs2dSpriteRenderVisibilityForCamera, updateHs2dYSortedSpriteRenderVisibilityForCamera } from './Hs2dSpriteLayer';
import type { Hs2dWorldParallaxLayerOptions } from './Hs2dWorld';
import { Hs2dSpritePool } from './Hs2dSpritePool';
import { Hs2dStaticTileLayer } from './Hs2dStaticTileLayer';
import { Hs2dChunkedTileLayer } from './Hs2dChunkedTileLayer';
import { Hs2dTileLayer } from './Hs2dTileLayer';
import { SpriteLayer, type GameSceneRenderer } from '../scene';

function region(id: string): GameRegionSource {
  return {
    id,
    GetWidth: () => 16,
    GetHeight: () => 16,
    Offset: vi.fn(),
    SetCollisionRectangle: vi.fn(),
    SetCollisionCircle: vi.fn(),
    SetPretranslation: vi.fn(),
  } as unknown as GameRegionSource;
}

function bitmap(id: string, width = 320, height = 180): GameBitmapSource {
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
    getDrawSource: () => undefined,
  } as unknown as GameBitmapSource;
}

function sprite(): GameSpriteHandle {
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

function compositor(handles: GameSpriteHandle[]): GameCompositor {
  return {
    SetDrawTo: vi.fn(),
    Draw: vi.fn(),
    DrawAll: vi.fn(),
    NewSprite: vi.fn((_x: number, _y: number, _region: GameRegionSource, _z?: number) => handles.shift() ?? sprite()),
    NewAnimatedSprite: vi.fn(),
    AnimationTick: vi.fn(),
    ChangeMatchingRegions: vi.fn(),
  };
}

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  };
}

describe('Hosanna2D', () => {
  beforeEach(() => {
    vi.stubGlobal('hs_native_roku', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('recycles tile sprites as the camera moves and reports visible tile stats', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    const floor = region('floor');
    const block = region('block');
    const layer = new Hs2dTileLayer({
      id: 'terrain',
      compositor: compositor(handles),
      tileWidth: 16,
      tileHeight: 16,
      viewportWidth: 32,
      viewportHeight: 32,
      poolPadding: 0,
      zIndex: 20,
      offscreenX: -999,
      offscreenY: -999,
      getRegionIndex: (cellX, cellY) => (cellX + cellY) % 2,
      getRegion: (index) => index === 0 ? floor : block,
    });

    layer.update({ x: 0, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 1 });
    layer.update({ x: 16, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 1 });

    expect(layer.getStats()).toEqual({
      id: 'terrain',
      poolSize: 4,
      visibleTiles: 4,
      recycledTiles: 4,
      regionChanges: 4,
      drawableChanges: 0,
      movedTiles: 4,
    });
    expect(createdSprites[0].MoveTo).toHaveBeenLastCalledWith(0, 0);
    expect(createdSprites[0].SetRegion).toHaveBeenCalledWith(block);

    const moveCalls = vi.mocked(createdSprites[0].MoveTo).mock.calls.length;
    layer.update({ x: 16, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 1 });
    expect(createdSprites[0].MoveTo).toHaveBeenCalledTimes(moveCalls);
    // The first idle frame clears movement/recycle deltas. Hs2dWorld owns the
    // sole pooled-tile update, so there is no render-time duplicate to absorb.
    expect(layer.getStats()).toMatchObject({
      visibleTiles: 4,
      recycledTiles: 0,
      regionChanges: 0,
      drawableChanges: 0,
      movedTiles: 0,
    });
  });

  it('re-queries dynamic tile data only at the explicit refresh boundary', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    const floor = region('floor');
    const block = region('block');
    let currentRegionIndex = 0;
    const getRegionIndex = vi.fn(() => currentRegionIndex);
    const layer = new Hs2dTileLayer({
      id: 'refreshable-terrain',
      compositor: compositor(handles),
      tileWidth: 16,
      tileHeight: 16,
      viewportWidth: 32,
      viewportHeight: 32,
      poolPadding: 0,
      getRegionIndex,
      getRegion: (index) => index === 0 ? floor : block,
    });
    const camera = { x: 0, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 1 };

    layer.update(camera);
    vi.mocked(getRegionIndex).mockClear();
    currentRegionIndex = 1;

    // Stationary updates retain the O(1) fast path and do not scan tiles.
    layer.update(camera);
    layer.update(camera);
    expect(getRegionIndex).not.toHaveBeenCalled();
    expect(createdSprites[0].SetRegion).not.toHaveBeenCalled();

    layer.refreshRegions();

    expect(getRegionIndex).toHaveBeenCalledTimes(4);
    for (let i = 0; i < createdSprites.length; i++) {
      expect(createdSprites[i].SetRegion).toHaveBeenLastCalledWith(block);
    }

    vi.mocked(getRegionIndex).mockClear();
    layer.update(camera);
    expect(getRegionIndex).not.toHaveBeenCalled();
  });

  it('can project dynamic tiles at surface scale while culling by camera zoom', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    const floor = region('floor');
    const layer = new Hs2dTileLayer({
      id: 'surface-scaled-terrain',
      compositor: compositor(handles),
      tileWidth: 16,
      tileHeight: 16,
      viewportWidth: 32,
      viewportHeight: 32,
      worldColumns: 4,
      worldRows: 4,
      tileKinds: [
        0, 0, 0, 0,
        0, 0, 0, 0,
        0, 0, 0, 0,
        0, 0, 0, 0,
      ],
      regions: [floor],
      poolPadding: 0,
      projectionScaleRatio: 0,
    } as ConstructorParameters<typeof Hs2dTileLayer>[0]);

    layer.update({ x: 0, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 2 });

    expect(layer.getStats()).toMatchObject({ visibleTiles: 4 });
    expect(createdSprites[0].MoveTo).toHaveBeenLastCalledWith(0, 0);
    expect(createdSprites[1].MoveTo).toHaveBeenLastCalledWith(16, 0);
  });

  it('uses tile grid data to hide empty cells and report tile churn stats', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    const floor = region('floor');
    const block = region('block');
    const lava = region('lava');
    const regions = [floor, block];
    const tileKinds = [
      0, -1, 1,
      1, 0, -1,
    ];
    const layer = new Hs2dTileLayer({
      id: 'grid-terrain',
      compositor: compositor(handles),
      tileWidth: 16,
      tileHeight: 16,
      viewportWidth: 32,
      viewportHeight: 32,
      worldColumns: 3,
      worldRows: 2,
      tileKinds,
      regions,
      poolPadding: 0,
      zIndex: 20,
      offscreenX: -999,
      offscreenY: -999,
    });

    layer.update({ x: 0, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 1 });
    layer.update({ x: 16, y: 0, viewportWidth: 32, viewportHeight: 32, scale: 1 });

    expect(layer.getStats()).toEqual({
      id: 'grid-terrain',
      poolSize: 4,
      visibleTiles: 2,
      recycledTiles: 4,
      regionChanges: 4,
      drawableChanges: 3,
      // movedTiles counts only DRAWN tiles; empty cells park once at recycle.
      movedTiles: 2,
    });
    expect(createdSprites[1].SetRegion).toHaveBeenCalledWith(block);
    expect(createdSprites[3].SetDrawableFlag).toHaveBeenLastCalledWith(false);
    expect(createdSprites[3].MoveTo).toHaveBeenLastCalledWith(-999, -999);

    regions[1] = lava;
    tileKinds[1] = 1;
    layer.refreshRegions();

    expect(createdSprites[0].SetRegion).toHaveBeenLastCalledWith(lava);
    expect(createdSprites[0].SetDrawableFlag).toHaveBeenLastCalledWith(true);
    expect(createdSprites[0].MoveTo).toHaveBeenLastCalledWith(0, 0);
    expect(createdSprites[1].SetRegion).toHaveBeenLastCalledWith(lava);
  });

  it('reuses sprite pool entries, updates collision data, and hides unused sprites', () => {
    const createdSprites = [sprite(), sprite()];
    const handles = [...createdSprites];
    const manager = new GameCollisionManager();
    const bridge = new Hs2dCollisionBridge(manager);
    const enemyRegion = region('enemy');
    const pool = new Hs2dSpritePool<{ id: string; x: number; y: number; active: boolean }>({
      id: 'enemies',
      compositor: compositor(handles),
      poolSize: 2,
      initialRegion: enemyRegion,
      zIndex: 90,
      offscreenX: -500,
      offscreenY: -500,
      isVisible: (item) => item.active,
      getRegion: () => enemyRegion,
      getPosition: (item) => ({ x: item.x, y: item.y }),
      collision: {
        bridge,
        idFor: (_item, index) => `enemy:${index}`,
        member: CollisionLayer.enemy,
        collidesWith: CollisionLayer.player,
        dataFor: (item) => ({ kind: 'enemy', entityId: item.id }),
      },
    });

    pool.update([{ id: 'a', x: 10, y: 20, active: true }]);
    pool.update([]);

    expect(pool.getStats()).toEqual({ id: 'enemies', poolSize: 2, activeSprites: 0 });
    expect(createdSprites[0].MoveTo).toHaveBeenLastCalledWith(-500, -500);
    expect(createdSprites[0].SetMemberFlags).toHaveBeenLastCalledWith(0);
  });

  it('wraps scene rendering and exposes layer stats', () => {
    const handles = [sprite(), sprite()];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const target = screen();
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
      clearColor: 0x000000ff,
    })
      .addSky({ source: bitmap('sky'), clearColor: 0x000000ff })
      .addSpriteLayer({ id: 'actors' })
      .addHud({ drawHud: (hudTarget) => hudTarget.DrawText('hud', 1, 2, 0xffffffff, {}) });

    scene.setCamera(999, 999).clampToBounds().render(target);

    expect(scene.camera.x).toBe(320);
    expect(scene.camera.y).toBe(180);
    const snapshot = scene.getSnapshot();
    expect(snapshot).toMatchObject({
      layerCount: 3,
      camera: { x: 320, y: 180, viewportWidth: 320, viewportHeight: 180 },
    });
    expect(snapshot.layers).toEqual([
      expect.objectContaining({ id: 'sky', type: 'sky', order: 0, width: 320, height: 180 }),
      expect.objectContaining({ id: 'actors', type: 'sprite', order: 1, width: 320, height: 180 }),
      expect.objectContaining({ id: 'hud', type: 'hud', order: 2 }),
    ]);
    expect(target.DrawText).toHaveBeenCalledWith('hud', 1, 2, 0xffffffff, {});
  });

  it('passes explicit sprite layer surface options through to the renderer', () => {
    const handles = [sprite()];
    const createObject = vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    });
    vi.stubGlobal('CreateObject', createObject);
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
    });

    scene.addSpriteLayer({
      id: 'foreground',
      width: 1920,
      height: 1080,
      clearColor: 0x00000000,
      zoomScaleRatio: 1,
      minScale: 1,
      maxScale: 2.5,
      isScaleFromTopLeft: true,
    });

    expect(createObject).toHaveBeenCalledWith('roBitmap', { width: 1920, height: 1080, AlphaEnable: true });
    expect(scene.requireSpriteLayer('foreground')).toBeDefined();

    const target = screen();
    scene.setScale(1.5).render(target);
    expect(target.DrawScaledObject).toHaveBeenCalledOnce();
    const scaledDraw = vi.mocked(target.DrawScaledObject).mock.calls[0];
    expect(Math.abs(scaledDraw[0])).toBe(0);
    expect(Math.abs(scaledDraw[1])).toBe(0);
    expect(scaledDraw.slice(2)).toEqual([1.5, 1.5, expect.anything()]);
  });

  it('registers custom sprite layer instances as engine sprite layers', () => {
    const handles = [sprite()];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
    });

    const layer = scene.addSpriteLayerInstance(new SpriteLayer({
      id: 'collision-debug',
      width: 320,
      height: 180,
    }));

    expect(scene.requireSpriteLayer('collision-debug')).toBe(layer);
  });

  it('creates dynamic tile layers through the scene and updates them with the scene camera', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const floor = region('floor');
    const block = region('block');
    const scene = Hs2dWorld.create({
      viewportWidth: 32,
      viewportHeight: 32,
      worldWidth: 64,
      worldHeight: 64,
    }).addSpriteLayer({ id: 'foreground' });

    const terrain = scene.addTileLayer({
      id: 'terrain',
      mode: 'dynamic',
      layer: scene.requireSpriteLayer('foreground'),
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 4,
      worldRows: 4,
      tileKinds: [
        0, 0, 0, 0,
        0, 1, 1, 0,
        0, 1, -1, 0,
        0, 0, 0, 0,
      ],
      regions: [floor, block],
      poolPadding: 0,
      zIndex: 30,
    });
    const terrainUpdate = vi.spyOn(terrain, 'update');

    scene.update({ x: 999, y: 999, scale: 1.5 });
    scene.render(screen());

    // Scale-aware clamp: max = world - viewport/scale = 64 - 32/1.5.
    expect(scene.camera.x).toBeCloseTo(42.6667, 3);
    expect(scene.camera.y).toBeCloseTo(42.6667, 3);
    expect(terrain.getStats()).toMatchObject({
      id: 'terrain',
      poolSize: 4,
      visibleTiles: 3,
      movedTiles: 3,
    });
    expect(createdSprites[0].MoveTo).toHaveBeenLastCalledWith(-1000, -1000);
    // (48 - 42.6667) * 1.5 and (32 - 42.6667) * 1.5, floored.
    expect(createdSprites[1].MoveTo).toHaveBeenLastCalledWith(7, -17);
    // Pooled tiles are not renderer layers: Hs2dWorld syncs them once, while
    // render consumes the already-prepared scene without updating them again.
    expect(terrainUpdate).toHaveBeenCalledTimes(1);
    expect(scene.getSnapshot().tileLayers[0]).toMatchObject({ id: 'terrain', poolSize: 4 });

    scene.update({ x: 0, y: 0, viewportWidth: 64, viewportHeight: 32, scale: 1 });

    expect(terrain.getStats()).toMatchObject({ id: 'terrain', poolSize: 8 });
  });

  it('defers retained layer preparation until render when sprite synchronization is deferred', () => {
    const scene = Hs2dWorld.create({
      viewportWidth: 32,
      viewportHeight: 32,
      worldWidth: 64,
      worldHeight: 64,
    });
    const update = vi.fn();
    const layer = {
      id: 'deferred-entities',
      isHudLayer: false,
      attach: vi.fn(),
      update,
      render: vi.fn(),
      compose: vi.fn(),
    };
    scene.addSceneLayer(layer);

    scene.update({ x: 16, y: 16, updateSpriteLayers: false });
    expect(update).not.toHaveBeenCalled();

    scene.render(screen());
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenLastCalledWith(scene.camera);
  });

  it('ticks camera controllers and updates layers from the scene camera', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const target = { x: 20, y: 40 };
    const scene = Hs2dWorld.create({
      x: 0,
      y: 32,
      viewportWidth: 32,
      viewportHeight: 32,
      worldWidth: 96,
      worldHeight: 96,
      scale: 1,
    }).addSpriteLayer({ id: 'foreground' });
    const terrain = scene.addTileLayer({
      id: 'terrain',
      mode: 'dynamic',
      layer: 'foreground',
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 6,
      worldRows: 6,
      tileKinds: [
        0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0,
        0, 1, 1, 0, 0, 0,
        0, 1, 1, 0, 0, 0,
        0, 0, 0, 0, 0, 0,
        0, 0, 0, 0, 0, 0,
      ],
      regions: [region('floor'), region('block')],
      poolPadding: 0,
      zIndex: 30,
    });
    scene.setCameraController(new FollowCameraController({
      target,
      automaticVelocity: { x: 0, y: -60 },
      bounds: { width: 96, height: 96 },
    }));

    const result = scene.tick({ deltaMs: 500, scale: 2 });

    expect(result).toMatchObject({ automaticDy: -30, dy: -30 });
    expect(scene.camera.y).toBe(2);
    expect(scene.camera.scale).toBe(2);
    expect(terrain.getStats()).toMatchObject({ id: 'terrain', visibleTiles: 4 });
    expect(createdSprites[0].MoveTo).toHaveBeenCalled();
  });

  it('defaults auto tile layers to dynamic pooled visible-tile rendering', () => {
    const createdSprites = [sprite(), sprite(), sprite(), sprite()];
    const handles = [...createdSprites];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 32,
      viewportHeight: 32,
      worldWidth: 64,
      worldHeight: 64,
    }).addSpriteLayer({ id: 'foreground' });

    const terrain = scene.addTileLayer({
      id: 'terrain',
      layer: 'foreground',
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 4,
      worldRows: 4,
      tileKinds: [
        0, -1, 0, 0,
        0, 0, -1, 0,
        0, 0, 0, 0,
        0, 0, 0, 0,
      ],
      regions: [region('floor')],
      poolPadding: 0,
      zIndex: 30,
    });

    scene.update({ x: 0, y: 0 });

    expect(terrain).toBeInstanceOf(Hs2dTileLayer);
    expect(terrain.getStats()).toMatchObject({
      id: 'terrain',
      poolSize: 4,
      visibleTiles: 3,
    });
    // Empty cells are created offscreen and never re-moved per frame.
    expect(createdSprites[1].MoveTo).not.toHaveBeenCalled();
  });

  it('creates static tile layers as cached world surfaces', () => {
    const bitmapOptions: Array<{ width: number; height: number; AlphaEnable: boolean }> = [];
    const surfaces: ReturnType<typeof bitmap>[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number; AlphaEnable: boolean };
        bitmapOptions.push(options);
        const surface = bitmap(`surface-${surfaces.length}`, options.width, options.height);
        surfaces.push(surface);
        return surface;
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const target = screen();
    const floor = region('floor');
    const wall = region('wall');
    // viewport is screen pixels (Hs2dCameraLike contract): at scale 2 the
    // 64px viewport shows a 32px-wide world window (2x2 tiles).
    const scene = Hs2dWorld.create({
      viewportWidth: 64,
      viewportHeight: 64,
      worldWidth: 64,
      worldHeight: 64,
    });

    const terrain = scene.addTileLayer({
      id: 'static-terrain',
      mode: 'static',
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 4,
      worldRows: 4,
      tileKinds: [
        0, 0, 0, 0,
        0, 1, 1, 0,
        0, 1, -1, 0,
        0, 0, 0, 0,
      ],
      regions: [floor, wall],
      clearColor: 0x000000ff,
    });

    scene.update({ x: 16, y: 16, scale: 2 });
    scene.render(target);

    expect(bitmapOptions).toMatchObject([
      { width: 64, height: 64, AlphaEnable: false },
    ]);
    expect(surfaces[0].DrawObject).toHaveBeenCalledTimes(15);
    expect(surfaces[0].DrawScaledObject).not.toHaveBeenCalled();
    expect(surfaces[0].DrawRect).not.toHaveBeenCalled();
    expect(target.DrawScaledObject).toHaveBeenCalledWith(0, 0, 2, 2, surfaces[0]);
    expect(target.Clear).not.toHaveBeenCalled();
    expect(terrain.getStats()).toMatchObject({
      id: 'static-terrain',
      visibleTiles: 4,
      drawableChanges: 1,
    });
  });

  it('guards static tile layers from caching large worlds into one Roku surface', () => {
    const terrain = new Hs2dStaticTileLayer({
      id: 'huge-terrain',
      tileWidth: 128,
      tileHeight: 128,
      worldColumns: 80,
      worldRows: 80,
      tileKinds: new Array(80 * 80).fill(0),
      regions: [region('floor')],
    });

    expect(() => terrain.attach({
      createSurface: vi.fn(),
    } as unknown as GameSceneRenderer)).toThrow('static tile layer huge-terrain would allocate');
  });

  it('guards either static world dimension even when total pixels are small', () => {
    const terrain = new Hs2dStaticTileLayer({
      id: 'wide-terrain',
      tileWidth: 1,
      tileHeight: 1,
      worldColumns: 2049,
      worldRows: 1,
      tileKinds: new Array(2049).fill(0),
      regions: [region('floor')],
    });

    expect(() => terrain.attach({
      createSurface: vi.fn(),
    } as unknown as GameSceneRenderer)).toThrow('would allocate 2049x1 pixels');
  });

  it('caches sparse tile maps into tight chunk surfaces and draws only visible chunks', () => {
    const createdSurfaces: GameBitmapSource[] = [];
    const surfaceAlphaModes: boolean[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number; AlphaEnable: boolean };
        surfaceAlphaModes.push(options.AlphaEnable);
        const surface = bitmap(`surface-${createdSurfaces.length}`, options.width, options.height);
        createdSurfaces.push(surface);
        return surface;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const target = screen();
    const floor = region('floor');
    const scene = Hs2dWorld.create({
      viewportWidth: 64,
      viewportHeight: 64,
      worldWidth: 256,
      worldHeight: 128,
    });
    const terrain = scene.addTileLayer({
      id: 'chunked-terrain',
      mode: 'cached',
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 16,
      worldRows: 8,
      chunkWidth: 64,
      chunkHeight: 64,
      tileKinds: [
        0, 0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0, 0,
        0, 0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, 0, 0,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, 0, 0, 0, 0, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, 0, 0, 0, 0, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
        -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1,
      ],
      regions: [floor],
      alphaEnable: false,
    });

    scene.update({ x: 0, y: 0, scale: 2 });
    scene.render(target);

    expect(createdSurfaces.map((surface) => [surface.GetWidth(), surface.GetHeight()])).toEqual([
      [32, 32],
      [32, 32],
      [64, 32],
    ]);
    expect(surfaceAlphaModes).toEqual([false, false, false]);
    expect(createdSurfaces[0].DrawScaledObject).toHaveBeenCalledTimes(4);
    expect(target.DrawScaledObject).toHaveBeenCalledTimes(1);
    expect(target.DrawScaledObject).toHaveBeenCalledWith(0, 0, 2, 2, createdSurfaces[0]);
    expect(terrain.getStats()).toMatchObject({
      id: 'chunked-terrain',
      renderMode: 'cached-chunks',
      poolSize: 3,
      visibleTiles: 4,
      residentTiles: 16,
      paintedTiles: 16,
      composedChunks: 1,
      surfaceRedraws: 3,
      movedTiles: 1,
    });
    expect(terrain.getStats()).toBe(terrain.getStats());

    // Exact visible-tile telemetry must not report all four tiles retained by
    // the intersecting chunk when only its second column remains on screen.
    scene.update({ x: 16, y: 0, scale: 2 });
    scene.render(target);
    expect(terrain.getStats()).toMatchObject({
      visibleTiles: 2,
      composedChunks: 1,
    });
  });

  it('does not draw a chunk that only touches the viewport edge and uses an identity blit at 1x', () => {
    const createdSurfaces: GameBitmapSource[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        const surface = bitmap(`surface-${createdSurfaces.length}`, options.width, options.height);
        createdSurfaces.push(surface);
        return surface;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const target = screen();
    const scene = Hs2dWorld.create({
      viewportWidth: 64,
      viewportHeight: 16,
      worldWidth: 128,
      worldHeight: 16,
    });
    scene.renderer.addLayer(new Hs2dChunkedTileLayer({
      id: 'edge-terrain',
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 8,
      worldRows: 1,
      chunkWidth: 64,
      chunkHeight: 16,
      tileKinds: [0, 0, 0, 0, 0, 0, 0, 0],
      regions: [region('floor')],
    }));

    scene.update({ x: 0, y: 0, scale: 1 });
    scene.render(target);

    expect(createdSurfaces).toHaveLength(2);
    expect(target.DrawObject).toHaveBeenCalledTimes(1);
    expect(target.DrawObject).toHaveBeenCalledWith(0, 0, createdSurfaces[0]);
    expect(target.DrawScaledObject).not.toHaveBeenCalled();
    // Chunk surfaces are transparent by default, so the scene still owns the
    // target clear; identity-blit optimization must not elide it.
    expect(target.Clear).toHaveBeenCalledWith(0x000000ff);
  });

  it('draws adjacent chunks edge-snapped with no seams at fractional zoom', () => {
    const createdSurfaces: GameBitmapSource[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number; AlphaEnable: boolean };
        const surface = bitmap(`surface-${createdSurfaces.length}`, options.width, options.height);
        createdSurfaces.push(surface);
        return surface;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const target = screen();
    const floor = region('floor');
    const scene = Hs2dWorld.create({
      viewportWidth: 128,
      viewportHeight: 32,
      worldWidth: 128,
      worldHeight: 16,
    });
    scene.renderer.addLayer(new Hs2dChunkedTileLayer({
      id: 'seam-terrain',
      tileWidth: 16,
      tileHeight: 16,
      worldColumns: 8,
      worldRows: 1,
      chunkWidth: 64,
      chunkHeight: 64,
      // One solid row spanning two 4-tile chunks that share the x=64 edge.
      tileKinds: [0, 0, 0, 0, 0, 0, 0, 0],
      regions: [floor],
    }));

    scene.update({ x: 0, y: 0, scale: 1.3 });
    scene.render(target);

    expect(target.DrawScaledObject).toHaveBeenCalledTimes(2);
    const calls = (target.DrawScaledObject as ReturnType<typeof vi.fn>).mock.calls as Array<[number, number, number, number, GameBitmapSource]>;
    // Both edges of each chunk floor to the same world->screen mapping:
    // [0..64) -> [0..83), [64..128) -> [83..166).
    expect(calls[0]).toEqual([0, 0, 83 / 64, 20 / 16, createdSurfaces[0]]);
    expect(calls[1]).toEqual([83, 0, 83 / 64, 20 / 16, createdSurfaces[1]]);
    // Right edge of chunk 0 lands exactly on the left edge of chunk 1.
    expect(calls[0][0] + calls[0][2] * createdSurfaces[0].GetWidth()).toBe(calls[1][0]);
  });

  it('sizes parallax strip surfaces from the physical (screen-pixel) viewport', () => {
    const handles = [sprite()];
    const bitmapOptions: Array<{ width: number; height: number; AlphaEnable: boolean }> = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number; AlphaEnable: boolean };
        bitmapOptions.push(options);
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));

    Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
      scale: 1.5,
    }).addParallaxStrip({
      id: 'hills',
      layerY: 0,
      layerHeight: 120,
      source: bitmap('hills', 960, 180),
      parallaxX: 0.2,
      parallaxY: 0,
      cameraOriginX: 0,
      cameraOriginY: 0,
    });

    // viewportWidth is already screen pixels, so no scale factor applies.
    expect(bitmapOptions[0]).toMatchObject({ width: 320, height: 216, AlphaEnable: true });
  });

  it('creates native-style parallax layers declaratively and moves only on integer camera deltas', () => {
    const parallaxSprite = sprite();
    const handles = [parallaxSprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      if (type === 'roRegion') {
        return args[0] as GameRegionSource;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
    });
    const options: Hs2dWorldParallaxLayerOptions = {
      id: 'space-decor',
      source: bitmap('decor', 1280, 720),
      surfaceWidth: 320,
      surfaceHeight: 180,
      drawX: 4,
      drawY: 8,
      parallaxX: 0.5,
      parallaxY: 0.25,
      cameraOriginX: 10,
      cameraOriginY: 20,
      scrollSlack: 100,
      repeatHeight: 180,
      isSideLayer: false,
      mode: 'auto',
    };

    const target = screen();
    scene.addParallaxLayer(options);
    scene.update({ x: 11, y: 20 });
    scene.render(target);
    scene.update({ x: 11.2, y: 20 });
    scene.render(target);
    scene.update({ x: 112, y: 200 });
    scene.render(target);

    expect(parallaxSprite.MoveTo).toHaveBeenNthCalledWith(1, -100, -180);
    expect(parallaxSprite.MoveTo).toHaveBeenNthCalledWith(2, -49, -40);
    expect(parallaxSprite.MoveTo).toHaveBeenCalledTimes(2);
  });

  it('registers parallax sprite data against a named H2D sprite layer', () => {
    const decorSprite = sprite();
    const handles = [decorSprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
    }).addSpriteLayer({ id: 'gameplay' });

    scene.addParallaxSprites({
      id: 'decor',
      layer: 'gameplay',
      items: [{
        source: region('moon'),
        worldX: 80,
        worldY: 90,
        parallaxX: 0.5,
        parallaxY: 0.25,
      }],
      offscreenX: -777,
      offscreenY: -778,
    });
    scene.update({ x: 40, y: 80 });

    expect(decorSprite.SetDrawableFlag).toHaveBeenLastCalledWith(true);
    expect(decorSprite.MoveTo).toHaveBeenLastCalledWith(60, 70);
  });

  it('creates imperative sprite pools against named H2D sprite layers', () => {
    const enemySprite = sprite();
    const handles = [enemySprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const enemyIdle = region('enemy-idle');
    const enemyHit = region('enemy-hit');
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
    }).addSpriteLayer({ id: 'gameplay' });

    const pool = scene.addSpritePool({
      id: 'enemies',
      layer: 'gameplay',
      regions: [enemyIdle, enemyHit],
      size: 1,
      zIndex: 90,
      offscreenX: -777,
      offscreenY: -778,
    });

    pool.show(0, 0, 10, 20);
    pool.setRegion(0, 1);
    pool.move(0, 30, 40);
    pool.hide(0);

    expect(pool.getStats()).toEqual({ id: 'enemies', poolSize: 1, activeSprites: 0 });
    expect(scene.getSnapshot().sprites).toEqual([
      expect.objectContaining({
        id: 'enemies',
        layerId: 'gameplay',
        type: 'spritePool',
        poolSize: 1,
        activeSprites: 0,
      }),
    ]);
    expect(enemySprite.SetDrawableFlag).toHaveBeenNthCalledWith(2, true);
    expect(enemySprite.SetRegion).toHaveBeenCalledWith(enemyHit);
    expect(enemySprite.MoveTo).toHaveBeenNthCalledWith(2, 30, 40);
    expect(enemySprite.MoveTo).toHaveBeenLastCalledWith(-777, -778);
  });

  it('applies manual sprite pool anchors when positioning sprites', () => {
    const enemySprite = sprite();
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor([enemySprite]);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const enemyIdle = region('enemy-idle');
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 640,
      worldHeight: 360,
    }).addSpriteLayer({ id: 'gameplay' });

    const pool = scene.addSpritePool({
      id: 'enemies',
      layer: 'gameplay',
      regions: [enemyIdle],
      size: 1,
      anchor: { x: 8, y: 12 },
    });

    pool.show(0, 0, 100, 200);
    pool.move(0, 120, 220);
    pool.setToCurrent(0, 140, 240);

    expect(enemyIdle.SetPretranslation).toHaveBeenCalledWith(-8, -12);
    expect(enemySprite.MoveTo).toHaveBeenNthCalledWith(1, 100, 200);
    expect(enemySprite.MoveTo).toHaveBeenNthCalledWith(2, 120, 220);
    expect(enemySprite.MoveTo).toHaveBeenNthCalledWith(3, 140, 240);
  });

  it('stores Hs2dSprite entries with stable identity and default sprite data', () => {
    const enemySprite = sprite();
    const pool = new Hs2dSpritePool<unknown>({
      id: 'enemies',
      compositor: compositor([enemySprite]),
      regions: [region('enemy-idle')],
      size: 1,
    });

    const hs2dSprite = pool.getSprite(0);

    expect(hs2dSprite.id).toBe('enemies:0');
    expect(hs2dSprite.poolId).toBe('enemies');
    expect(hs2dSprite.poolIndex).toBe(0);
    expect(hs2dSprite.handle).toBe(enemySprite);
    const identityData = hs2dSprite.getIdentityData();
    expect(hs2dSprite.getIdentityData()).toBe(identityData);
    expect(enemySprite.SetData).toHaveBeenCalledWith(identityData);
    expect(identityData).toEqual({
      kind: 'hs2dSprite',
      hs2dSpriteId: 'enemies:0',
      poolId: 'enemies',
      poolIndex: 0,
    });
  });

  it('projects Hs2dSpriteLayer children from world space and culls hidden sprites', () => {
    const enemySprite = sprite();
    const handles = [enemySprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const enemyIdle = region('enemy-idle');
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 1280,
      worldHeight: 720,
    });
    const layer = scene.addHs2dSpriteLayer({ id: 'enemies', offscreenX: -777, offscreenY: -778 });
    const pool = layer.addSpritePool({
      id: 'enemy-pool',
      regions: [enemyIdle],
      size: 1,
      offscreenX: -777,
      offscreenY: -778,
    });
    const hs2dSprite = pool.getSprite(0);

    hs2dSprite.setWorldPosition(140, 260);
    hs2dSprite.setVisible(true);
    scene.update({ x: 100, y: 200 });

    expect(layer).toBeInstanceOf(Hs2dSpriteLayer);
    expect(enemySprite.SetDrawableFlag).toHaveBeenLastCalledWith(true);
    expect(enemySprite.MoveTo).toHaveBeenLastCalledWith(40, 60);

    scene.update({ x: 1000, y: 1000 });

    expect(enemySprite.SetDrawableFlag).toHaveBeenLastCalledWith(false);
    expect(enemySprite.MoveTo).toHaveBeenLastCalledWith(-777, -778);
  });

  it('lets Hs2dSpriteLayer own logical sprites and lease visible pool sprites', () => {
    const enemySprite = sprite();
    const handles = [enemySprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const enemyIdle = region('enemy-idle');
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 1280,
      worldHeight: 720,
    });
    const layer = scene.addHs2dSpriteLayer({ id: 'logical-enemies', offscreenX: -777, offscreenY: -778 });
    const group = layer.addSpriteGroup({
      id: 'logical-enemy-pool',
      regions: [enemyIdle],
      size: 1,
      anchor: { x: 8, y: 8 },
    });
    const first = group.createSprite('enemy:0');
    const second = group.createSprite('enemy:1');

    first.setWorldPosition(140, 260);
    first.setVisible(true);
    second.setWorldPosition(160, 280);
    second.setVisible(true);
    scene.update({ x: 100, y: 200 });

    expect(group.getActiveSprites()).toBe(1);
    expect(enemySprite.SetDrawableFlag).toHaveBeenLastCalledWith(true);
    expect(enemySprite.MoveTo).toHaveBeenLastCalledWith(40, 60);

    first.setVisible(false);
    scene.update({ x: 100, y: 200 });

    expect(group.getActiveSprites()).toBe(1);
    expect(enemySprite.MoveTo).toHaveBeenLastCalledWith(60, 80);
  });

  it('keeps scaled logical sprite groups visible across the full screen world window', () => {
    const enemySprite = sprite();
    const handles = [enemySprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 1280,
      worldHeight: 720,
      scale: 0.8,
    });
    const layer = scene.addHs2dSpriteLayer({ id: 'scaled-logical-enemies', offscreenX: -777, offscreenY: -778 });
    const group = layer.addSpriteGroup({
      id: 'scaled-logical-enemy-pool',
      regions: [region('enemy-idle')],
      size: 1,
      anchor: { x: 8, y: 8 },
    });
    const enemy = group.createSprite('enemy:scaled');

    enemy.setWorldPosition(140, 410);
    enemy.setVisible(true);
    scene.update({ x: 100, y: 200, scale: 0.8 });

    expect(group.getActiveSprites()).toBe(1);
    expect(enemySprite.SetDrawableFlag).toHaveBeenLastCalledWith(true);
    expect(enemySprite.MoveTo).toHaveBeenLastCalledWith(32, 168);
  });

  it('uses camera zoom for logical sprite visibility and projection scale for placement', () => {
    const insideSprite = sprite();
    const outsideSprite = sprite();
    const handles = [insideSprite, outsideSprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 100,
      viewportHeight: 100,
      worldWidth: 500,
      worldHeight: 500,
      scale: 2,
    });
    const layer = scene.addHs2dSpriteLayer({
      id: 'surface-scaled-actors',
      offscreenX: -777,
      offscreenY: -778,
      projectionScaleRatio: 0,
    });
    const group = layer.addSpriteGroup({
      id: 'surface-scaled-actor-pool',
      regions: [region('actor')],
      size: 2,
    });
    const inside = group.createSprite('inside');
    const outside = group.createSprite('outside');

    inside.setWorldPosition(40, 20);
    inside.setVisible(true);
    outside.setWorldPosition(70, 20);
    outside.setVisible(true);
    scene.update({ x: 0, y: 0, scale: 2 });

    expect(group.getActiveSprites()).toBe(1);
    expect(insideSprite.MoveTo).toHaveBeenLastCalledWith(40, 20);
    expect(outsideSprite.MoveTo).not.toHaveBeenCalledWith(70, 20);
  });

  it('projects particles with the configured Hs2D projection scale ratio', () => {
    const particleSprite = sprite();
    const handles = [particleSprite];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roBitmap') {
        const options = args[0] as { width: number; height: number };
        return bitmap('surface', options.width, options.height);
      }
      if (type === 'roCompositor') {
        return compositor(handles);
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const scene = Hs2dWorld.create({
      viewportWidth: 320,
      viewportHeight: 180,
      worldWidth: 1280,
      worldHeight: 720,
      scale: 3,
    });
    scene.addHs2dSpriteLayer({ id: 'foreground' });
    const particles = scene.addParticleLayer({
      id: 'particles',
      layer: 'foreground',
      regions: [region('p0'), region('p1'), region('p2'), region('p3')],
      poolSize: 1,
      projectionScaleRatio: 0.5,
    });

    particles.emitForEmitter(
      { kind: 'firework', x: 100, y: 200, rateMs: 100, burstSize: 1, accumulatorMs: 0 },
      { x: 10, y: 20, viewportWidth: 320, viewportHeight: 180, scale: 3 }
    );

    expect(particleSprite.MoveTo).toHaveBeenLastCalledWith(180, 360);
  });

  it('updates logical sprite camera visibility from a generic camera rect', () => {
    const camera = new Hs2dCamera({ x: 100, y: 200, viewportWidth: 320, viewportHeight: 180 });
    const inside = new Hs2dLayerSprite('inside', 0);
    const outside = new Hs2dLayerSprite('outside', 1);
    const destroyed = new Hs2dLayerSprite('destroyed', 2);

    inside.setWorldPosition(140, 260);
    outside.setWorldPosition(900, 260);
    destroyed.setWorldPosition(140, 260);
    inside.setVisible(true);
    outside.setVisible(true);
    destroyed.setVisible(false);

    updateHs2dSpriteRenderVisibilityForCamera([inside, outside, destroyed], camera, {
      boundsWidth: 64,
      boundsHeight: 64,
      anchorX: 0,
      anchorY: 0,
    });

    expect(inside.isCameraVisible).toBe(true);
    expect(outside.isCameraVisible).toBe(false);
    expect(destroyed.isVisible).toBe(false);
    expect(destroyed.isCameraVisible).toBe(true);
  });

  it('updates logical sprite camera visibility from a y-sorted camera window', () => {
    const camera = new Hs2dCamera({ x: 100, y: 200, viewportWidth: 320, viewportHeight: 180 });
    const before = new Hs2dLayerSprite('before', 0);
    const inside = new Hs2dLayerSprite('inside', 1);
    const outsideX = new Hs2dLayerSprite('outside-x', 2);
    const after = new Hs2dLayerSprite('after', 3);
    const state = createHs2dYSortedSpriteRenderVisibilityState();

    before.setWorldPosition(140, 20);
    inside.setWorldPosition(140, 260);
    outsideX.setWorldPosition(900, 280);
    after.setWorldPosition(140, 700);
    before.setVisible(true);
    inside.setVisible(true);
    outsideX.setVisible(true);
    after.setVisible(true);

    updateHs2dYSortedSpriteRenderVisibilityForCamera([before, inside, outsideX, after], camera, {
      boundsWidth: 64,
      boundsHeight: 64,
      anchorX: 0,
      anchorY: 0,
    }, state);

    expect(before.isCameraVisible).toBe(false);
    expect(inside.isCameraVisible).toBe(true);
    expect(outsideX.isCameraVisible).toBe(false);
    expect(after.isCameraVisible).toBe(false);
    expect(state.isInitialized).toBe(true);
    expect(state.startIndex).toBe(1);
    expect(state.endIndex).toBe(3);
  });

  it('updates y-sorted logical sprite visibility using scaled camera world bounds', () => {
    const camera = new Hs2dCamera({ x: 100, y: 200, viewportWidth: 320, viewportHeight: 180, scale: 0.8 });
    const insideScaledBottom = new Hs2dLayerSprite('inside-scaled-bottom', 0);
    const outsideScaledBottom = new Hs2dLayerSprite('outside-scaled-bottom', 1);
    const state = createHs2dYSortedSpriteRenderVisibilityState();

    insideScaledBottom.setWorldPosition(140, 410);
    outsideScaledBottom.setWorldPosition(140, 500);
    insideScaledBottom.setVisible(true);
    outsideScaledBottom.setVisible(true);

    updateHs2dYSortedSpriteRenderVisibilityForCamera([insideScaledBottom, outsideScaledBottom], camera, {
      boundsWidth: 64,
      boundsHeight: 64,
      anchorX: 0,
      anchorY: 0,
    }, state);

    expect(insideScaledBottom.isCameraVisible).toBe(true);
    expect(outsideScaledBottom.isCameraVisible).toBe(false);
    expect(state.startIndex).toBe(0);
    expect(state.endIndex).toBe(1);
  });

  it('creates all sprite definition frame regions during pool setup', () => {
    const enemySprite = sprite();
    const enemyAtlas = bitmap('enemy-atlas', 256, 128);
    const createdRegions: GameRegionSource[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roRegion') {
        const createdRegion = region(`${args[1]}:${args[2]}`);
        createdRegions.push(createdRegion);
        return createdRegion;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));

    const pool = new Hs2dSpritePool<unknown>({
      id: 'enemies',
      compositor: compositor([enemySprite]),
      capacity: 1,
      definition: {
        source: enemyAtlas,
        frames: [
          { id: 'enemy-scout', x: 0, y: 0, width: 64, height: 64 },
          { id: 'enemy-fighter', x: 64, y: 0, width: 64, height: 64 },
        ],
      },
      initialFrameId: 'enemy-scout',
    });

    expect(CreateObject).toHaveBeenCalledTimes(2);
    expect(CreateObject).toHaveBeenNthCalledWith(1, 'roRegion', enemyAtlas, 0, 0, 64, 64);
    expect(CreateObject).toHaveBeenNthCalledWith(2, 'roRegion', enemyAtlas, 64, 0, 64, 64);
    expect(pool.getSprite(0).currentFrameId).toBe('enemy-scout');
    expect(pool.getSprite(0).currentRegion).toBe(createdRegions[0]);
    expect(enemySprite.SetRegion).not.toHaveBeenCalled();
  });

  it('updates Hs2dSprite current region immediately when setting a frame', () => {
    const enemySprite = sprite();
    const enemyAtlas = bitmap('enemy-atlas', 256, 128);
    const createdRegions: GameRegionSource[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roRegion') {
        const createdRegion = region(`${args[1]}:${args[2]}`);
        createdRegions.push(createdRegion);
        return createdRegion;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const pool = new Hs2dSpritePool<unknown>({
      id: 'enemies',
      compositor: compositor([enemySprite]),
      capacity: 1,
      definition: {
        source: enemyAtlas,
        frames: [
          { id: 'idle', x: 0, y: 0, width: 64, height: 64 },
          { id: 'hit', x: 64, y: 0, width: 64, height: 64 },
        ],
      },
      initialFrameId: 'idle',
    });

    const hs2dSprite = pool.getSprite(0);
    hs2dSprite.setFrame('hit');

    expect(hs2dSprite.currentFrameId).toBe('hit');
    expect(hs2dSprite.currentRegion).toBe(createdRegions[1]);
    expect(enemySprite.SetRegion).toHaveBeenCalledWith(createdRegions[1]);
  });

  it('advances sprite animation by updating the cached current region', () => {
    const enemySprite = sprite();
    const enemyAtlas = bitmap('enemy-atlas', 256, 128);
    const createdRegions: GameRegionSource[] = [];
    vi.stubGlobal('CreateObject', vi.fn((type: string, ...args: unknown[]) => {
      if (type === 'roRegion') {
        const createdRegion = region(`${args[1]}:${args[2]}`);
        createdRegions.push(createdRegion);
        return createdRegion;
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));
    const pool = new Hs2dSpritePool<unknown>({
      id: 'enemies',
      compositor: compositor([enemySprite]),
      capacity: 1,
      definition: {
        source: enemyAtlas,
        frames: [
          { id: 'walk-0', x: 0, y: 0, width: 64, height: 64 },
          { id: 'walk-1', x: 64, y: 0, width: 64, height: 64 },
        ],
        animations: [
          { id: 'walk', frames: ['walk-0', 'walk-1'], frameDurationMs: 50, loopMode: 'loop' },
        ],
      },
      initialFrameId: 'walk-0',
    });

    const hs2dSprite = pool.getSprite(0);
    hs2dSprite.play('walk');
    hs2dSprite.tickAnimation(50);

    expect(hs2dSprite.currentFrameId).toBe('walk-1');
    expect(hs2dSprite.currentRegion).toBe(createdRegions[1]);
    expect(enemySprite.SetRegion).toHaveBeenLastCalledWith(createdRegions[1]);
  });

  it('fails during sprite pool setup when animations reference missing frames', () => {
    vi.stubGlobal('CreateObject', vi.fn((type: string) => {
      if (type === 'roRegion') {
        return region('created');
      }
      throw new Error(`Unexpected CreateObject type ${type}`);
    }));

    expect(() => new Hs2dSpritePool<unknown>({
      id: 'enemies',
      compositor: compositor([sprite()]),
      capacity: 1,
      definition: {
        source: bitmap('enemy-atlas'),
        frames: [{ id: 'idle', x: 0, y: 0, width: 64, height: 64 }],
        animations: [
          { id: 'broken', frames: ['idle', 'missing'], frameDurationMs: 50, loopMode: 'loop' },
        ],
      },
      initialFrameId: 'idle',
    })).toThrow('animation broken references missing frame: missing');
  });

  it('updates follow cameras from automatic velocity and deadzone pushes', () => {
    const camera = new Hs2dCamera({ x: 100, y: 200, viewportWidth: 320, viewportHeight: 180 });
    const target = { x: 360, y: 260 };
    const velocity = { x: 0, y: -120 };
    const controller = new FollowCameraController({
      target,
      automaticVelocity: velocity,
      deadzone: { left: 80, right: 240, top: 60, bottom: 120 },
      bounds: { width: 1000, height: 1000 },
    });

    const result = controller.update(500, camera);

    expect(camera.x).toBe(120);
    expect(camera.y).toBe(140);
    expect(result).toEqual({
      dx: 20,
      dy: -60,
      automaticDx: 0,
      automaticDy: -60,
      followDx: 20,
      followDy: 0,
    });
  });

  it('lets follow camera delegates block pushes by direction', () => {
    const camera = new Hs2dCamera({ x: 0, y: 0, viewportWidth: 320, viewportHeight: 180 });
    const target = { x: 160, y: 170 };
    const delegate = {
      onCameraPush(context: Hs2dCameraPushContext): 'allow' | 'block' {
        return context.direction === 'down' ? 'block' : 'allow';
      },
    };
    const controller = new FollowCameraController({
      target,
      deadzone: { left: 80, right: 240, top: 60, bottom: 120 },
      pushDelegate: delegate,
    });

    const result = controller.update(16, camera);

    expect(camera.y).toBe(0);
    expect(result.followDy).toBe(0);
  });

  it('keeps static cameras fixed and clamped to world bounds', () => {
    const camera = new Hs2dCamera({ x: 0, y: 0, viewportWidth: 320, viewportHeight: 180 });
    const controller = new StaticCameraController({
      x: 900,
      y: 900,
      bounds: { width: 640, height: 360 },
    });

    controller.update(16, camera);

    expect({ x: camera.x, y: camera.y }).toEqual({ x: 320, y: 180 });
  });

  it('reuses camera controller result storage across frames', () => {
    const camera = new Hs2dCamera({ x: 0, y: 0, viewportWidth: 320, viewportHeight: 180 });
    const controller = new StaticCameraController({ x: 10, y: 20 });

    const first = controller.update(16, camera);
    const second = controller.update(16, camera);

    expect(second).toBe(first);
  });

  it('projects world sprite batches through the H2D camera', () => {
    const enemySprite = sprite();
    const enemyIdle = region('enemy-idle');
    const enemyHit = region('enemy-hit');
    const pool = new Hs2dSpritePool<unknown>({
      id: 'enemies',
      compositor: compositor([enemySprite]),
      regions: [enemyIdle, enemyHit],
      size: 1,
      anchor: { x: 8, y: 12 },
    });
    const camera = new Hs2dCamera({ x: 100, y: 200, viewportWidth: 320, viewportHeight: 180 });

    pool.setWorldBatch([0], [1], [140], [260], 1, camera);
    pool.setCurrentWorldBatch([0], [160], [280], 1, camera);

    expect(enemyIdle.SetPretranslation).toHaveBeenCalledWith(-8, -12);
    expect(enemySprite.SetRegion).toHaveBeenCalledWith(enemyHit);
    expect(enemySprite.MoveTo).toHaveBeenNthCalledWith(1, 40, 60);
    expect(enemySprite.MoveTo).toHaveBeenNthCalledWith(2, 60, 80);
  });
});
