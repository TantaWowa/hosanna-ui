import { describe, expect, it, vi } from 'vitest';
import { CollisionLayer, GameCollisionManager } from '../collision';
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { TILE_MAP_IMAGE_CACHE_SIZE, TileMapRenderer } from './TileMapRenderer';
import type { TileMapLayerWindow, TileMapVisibleWindow } from './TileMap';

interface TestBitmap {
  id: string;
  GetWidth(): number;
  GetHeight(): number;
  getDrawSource(): unknown;
}

function bitmap(id: string, width = 32, height = 32): GameBitmapSource {
  return {
    id,
    GetWidth: () => width,
    GetHeight: () => height,
    getDrawSource: () => ({ id }),
  } as unknown as GameBitmapSource;
}

function screen(): GameScreen {
  return {
    Clear: vi.fn(),
    DrawObject: vi.fn(() => true),
    DrawScaledObject: vi.fn(() => true),
    DrawRotatedObject: vi.fn(() => true),
    DrawText: vi.fn(() => true),
    DrawRect: vi.fn(() => true),
  } as unknown as GameScreen;
}

function spriteHandle(): GameSpriteHandle {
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
    GetMemberFlags: vi.fn(() => 1),
    SetCollidableFlags: vi.fn(),
    GetCollidableFlags: vi.fn(() => 1),
    SetRegion: vi.fn(),
    GetRegion: vi.fn(() => bitmap('region') as unknown as GameRegionSource),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(),
    CheckMultipleCollisions: vi.fn(),
    Remove: vi.fn(),
  };
}

function createLayer(id: string, data: number[], zIndex = 0, startX = 0, endX = data.length - 1): TileMapLayerWindow<'floor' | 'block'> {
  return {
    id,
    zIndex,
    mapSize: { width: data.length, height: 1 },
    tileSize: { width: 16, height: 16 },
    origin: { x: 4, y: 6 },
    scrollFactor: { x: 0.5, y: 0.25 },
    data,
    startX,
    endX,
    startY: 0,
    endY: 0,
    key: `${id}:${startX}:${endX}:0:0`,
    isTileVisible: (gid) => gid !== 0,
    getTileUri: (gid) => gid === 1 ? 'floor.png' : 'block.png',
    getTileKind: (gid) => gid === 1 ? 'floor' : 'block',
  };
}

function createWindow(layers: TileMapLayerWindow<'floor' | 'block'>[]): TileMapVisibleWindow<'floor' | 'block'> {
  return {
    key: layers.map((layer) => layer.key).join('|'),
    targetProfile: 'web',
    layers,
  };
}

function collisionRegion(id: string): GameRegionSource {
  return {
    id,
    GetWidth: () => 16,
    GetHeight: () => 16,
    getDrawSource: () => ({ id }),
    SetCollisionRectangle: vi.fn(),
    SetCollisionCircle: vi.fn(),
  } as unknown as GameRegionSource;
}

describe('TileMapRenderer', () => {
  it('keeps the default visible tile cache sizing constant', () => {
    expect(TILE_MAP_IMAGE_CACHE_SIZE).toBe(144);
  });

  it('draws visible image tiles through draw2d with layer camera offsets', () => {
    const floor = bitmap('floor', 32, 32);
    const block = bitmap('block', 8, 8);
    const getBitmap = vi.fn((uri: string) => uri === 'floor.png' ? floor : block);
    const renderer = new TileMapRenderer({ getBitmap });
    const target = screen();

    const stats = renderer.update(target, createWindow([createLayer('terrain', [1, 2, 0, 2])]), { x: 20, y: 12 });

    expect(stats).toEqual({ renderedTiles: 3, skippedTiles: 0, skippedByLayer: {} });
    expect(target.DrawScaledObject).toHaveBeenCalledWith(-6, 3, 0.5, 0.5, floor);
    expect(target.DrawScaledObject).toHaveBeenCalledWith(10, 3, 2, 2, block);
    expect(target.DrawScaledObject).toHaveBeenCalledWith(42, 3, 2, 2, block);
  });

  it('draws each enabled layer in z order supplied by the tile window', () => {
    const drawn: string[] = [];
    const target = screen();
    vi.mocked(target.DrawScaledObject).mockImplementation((_x, _y, _sx, _sy, source) => {
      drawn.push((source as unknown as TestBitmap).id);
      return true;
    });
    const renderer = new TileMapRenderer({
      getBitmap: (uri) => bitmap(uri),
    });

    renderer.update(target, createWindow([
      createLayer('back', [1], -1),
      createLayer('front', [2], 1),
    ]), { x: 0, y: 0 });

    expect(drawn).toEqual(['floor.png', 'block.png']);
  });

  it('uses a rect fallback when a bitmap is not available', () => {
    const target = screen();
    const renderer = new TileMapRenderer({
      getBitmap: () => undefined,
      fallbackColor: 0xff00ff00,
    });

    const stats = renderer.update(target, createWindow([createLayer('terrain', [1, 2])]), { x: 0, y: 0 });

    expect(stats.renderedTiles).toBe(2);
    expect(stats.skippedTiles).toBe(0);
    expect(target.DrawRect).toHaveBeenCalledWith(4, 6, 16, 16, 0xff00ff00);
    expect(target.DrawRect).toHaveBeenCalledWith(20, 6, 16, 16, 0xff00ff00);
  });

  it('counts missing images as skipped when no fallback is configured', () => {
    const renderer = new TileMapRenderer({ getBitmap: () => undefined });

    const stats = renderer.update(screen(), createWindow([createLayer('terrain', [1, 2])]), { x: 0, y: 0 });

    expect(stats).toEqual({ renderedTiles: 0, skippedTiles: 2, skippedByLayer: { terrain: 2 } });
  });

  it('skips fully transparent tiles from the opacity hook', () => {
    const target = screen();
    const renderer = new TileMapRenderer({
      getBitmap: (uri) => bitmap(uri),
      getOpacity: (gid) => gid === 2 ? 0 : 1,
    });

    const stats = renderer.update(target, createWindow([createLayer('terrain', [1, 2])]), { x: 0, y: 0 });

    expect(stats).toEqual({ renderedTiles: 1, skippedTiles: 1, skippedByLayer: { terrain: 1 } });
    expect(target.DrawScaledObject).toHaveBeenCalledTimes(1);
  });

  it('cleanup resets renderer stats without releasing SG nodes', () => {
    const renderer = new TileMapRenderer({ getBitmap: (uri) => bitmap(uri) });
    renderer.update(screen(), createWindow([createLayer('terrain', [1])]), { x: 0, y: 0 });

    renderer.cleanup();

    expect(renderer.getLastStats()).toEqual({ renderedTiles: 0, skippedTiles: 0, skippedByLayer: {} });
  });

  it('uses pooled compositor sprites for unscaled visible tiles', () => {
    const floor = bitmap('floor', 16, 16);
    const block = bitmap('block', 16, 16);
    const floorRegion = bitmap('floor-region', 16, 16) as unknown as GameRegionSource;
    const blockRegion = bitmap('block-region', 16, 16) as unknown as GameRegionSource;
    const handles = [spriteHandle(), spriteHandle(), spriteHandle()];
    const compositor: GameCompositor = {
      SetDrawTo: vi.fn(),
      Draw: vi.fn(),
      DrawAll: vi.fn(),
      NewSprite: vi.fn(() => handles.shift()!),
      NewAnimatedSprite: vi.fn(),
      AnimationTick: vi.fn(),
      ChangeMatchingRegions: vi.fn(),
    };
    const target = {
      ...screen(),
      GetCompositor: () => compositor,
    };
    const renderer = new TileMapRenderer({
      getBitmap: (uri) => uri === 'floor.png' ? floor : block,
      createRegion: (_bitmap, uri) => uri === 'floor.png' ? floorRegion : blockRegion,
    });

    const stats = renderer.update(target, createWindow([createLayer('terrain', [1, 2, 0])]), { x: 0, y: 0 });

    expect(stats).toEqual({ renderedTiles: 2, skippedTiles: 0, skippedByLayer: {} });
    expect(compositor.NewSprite).toHaveBeenNthCalledWith(1, 4, 6, floorRegion, 0);
    expect(compositor.NewSprite).toHaveBeenNthCalledWith(2, 20, 6, blockRegion, 0);
    expect(target.DrawScaledObject).not.toHaveBeenCalled();
  });

  it('hides and parks pooled compositor sprites that are no longer visible', () => {
    const floor = bitmap('floor', 16, 16);
    const block = bitmap('block', 16, 16);
    const floorRegion = bitmap('floor-region', 16, 16) as unknown as GameRegionSource;
    const blockRegion = bitmap('block-region', 16, 16) as unknown as GameRegionSource;
    const handles = [spriteHandle(), spriteHandle(), spriteHandle()];
    const created = [...handles];
    const compositor: GameCompositor = {
      SetDrawTo: vi.fn(),
      Draw: vi.fn(),
      DrawAll: vi.fn(),
      NewSprite: vi.fn(() => handles.shift()!),
      NewAnimatedSprite: vi.fn(),
      AnimationTick: vi.fn(),
      ChangeMatchingRegions: vi.fn(),
    };
    const target = {
      ...screen(),
      GetCompositor: () => compositor,
    };
    const renderer = new TileMapRenderer({
      getBitmap: (uri) => uri === 'floor.png' ? floor : block,
      createRegion: (_bitmap, uri) => uri === 'floor.png' ? floorRegion : blockRegion,
    });

    renderer.update(target, createWindow([createLayer('terrain', [1, 2, 2])]), { x: 0, y: 0 });
    renderer.update(target, createWindow([createLayer('terrain', [1, 0, 2])]), { x: 0, y: 0 });

    expect(compositor.NewSprite).toHaveBeenCalledTimes(3);
    expect(created[2].SetDrawableFlag).toHaveBeenLastCalledWith(false);
    expect(created[2].MoveTo).toHaveBeenLastCalledWith(-1000, -1000);
  });

  it('configures and clears native collision for pooled compositor tiles', () => {
    const floor = bitmap('floor', 16, 16);
    const block = bitmap('block', 16, 16);
    const floorRegion = collisionRegion('floor-region');
    const blockRegion = collisionRegion('block-region');
    const handles = [spriteHandle(), spriteHandle()];
    const created = [...handles];
    const compositor: GameCompositor = {
      SetDrawTo: vi.fn(),
      Draw: vi.fn(),
      DrawAll: vi.fn(),
      NewSprite: vi.fn(() => handles.shift()!),
      NewAnimatedSprite: vi.fn(),
      AnimationTick: vi.fn(),
      ChangeMatchingRegions: vi.fn(),
    };
    const target = {
      ...screen(),
      GetCompositor: () => compositor,
    };
    const manager = new GameCollisionManager();
    const renderer = new TileMapRenderer({
      getBitmap: (uri) => uri === 'floor.png' ? floor : block,
      createRegion: (_bitmap, uri) => uri === 'floor.png' ? floorRegion : blockRegion,
      collision: {
        manager,
        layerForTile: (gid) => gid === 2 ? CollisionLayer.wall : undefined,
        shapeForTile: (gid) => gid === 2 ? { kind: 'rect', x: 0, y: 0, width: 16, height: 16 } : undefined,
        dataForTile: (gid, layerId, tileX, tileY) => ({ kind: 'wallTile', layerId, tileX, tileY, gid }),
      },
    });

    renderer.update(target, createWindow([createLayer('terrain', [2, 2])]), { x: 0, y: 0 });
    renderer.update(target, createWindow([createLayer('terrain', [2, 0])]), { x: 0, y: 0 });

    expect((blockRegion as never as { SetCollisionRectangle: ReturnType<typeof vi.fn> }).SetCollisionRectangle)
      .toHaveBeenCalledWith(0, 0, 16, 16);
    expect(created[0].SetData).toHaveBeenLastCalledWith({ kind: 'wallTile', layerId: 'terrain', tileX: 0, tileY: 0, gid: 2 });
    expect(created[0].SetMemberFlags).toHaveBeenLastCalledWith(CollisionLayer.wall);
    expect(created[0].SetCollidableFlags).toHaveBeenLastCalledWith(CollisionLayer.player | CollisionLayer.projectile);
    expect(created[1].SetMemberFlags).toHaveBeenLastCalledWith(0);
    expect(created[1].SetCollidableFlags).toHaveBeenLastCalledWith(0);
  });
});
