import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { CollisionLayer, GameCollisionManager } from './GameCollisionManager';

function region() {
  return {
    SetCollisionRectangle: vi.fn(),
    SetCollisionCircle: vi.fn(),
  } as unknown as GameRegionSource;
}

function sprite(hitSprites: GameSpriteHandle[] = [], data: unknown = { kind: 'unknown' }): GameSpriteHandle {
  const current = {
    x: 0,
    y: 0,
    z: 0,
    drawable: true,
    member: 0,
    collides: 0,
    region: region(),
    data,
  };
  return {
    MoveTo: vi.fn((x: number, y: number) => {
      current.x = x;
      current.y = y;
    }),
    MoveOffset: vi.fn(),
    GetX: vi.fn(() => current.x),
    GetY: vi.fn(() => current.y),
    SetZ: vi.fn((z: number) => {
      current.z = z;
    }),
    GetZ: vi.fn(() => current.z),
    SetDrawableFlag: vi.fn((drawable: boolean) => {
      current.drawable = drawable;
    }),
    GetDrawableFlag: vi.fn(() => current.drawable),
    SetMemberFlags: vi.fn((flags: number) => {
      current.member = flags;
    }),
    GetMemberFlags: vi.fn(() => current.member),
    SetCollidableFlags: vi.fn((flags: number) => {
      current.collides = flags;
    }),
    GetCollidableFlags: vi.fn(() => current.collides),
    SetRegion: vi.fn((nextRegion: GameRegionSource) => {
      current.region = nextRegion;
    }),
    GetRegion: vi.fn(() => current.region),
    OffsetRegion: vi.fn(),
    SetData: vi.fn((nextData: unknown) => {
      current.data = nextData;
    }),
    GetData: vi.fn(() => current.data),
    CheckCollision: vi.fn(() => hitSprites[0]),
    CheckMultipleCollisions: vi.fn(() => hitSprites),
    Remove: vi.fn(),
  };
}

describe('GameCollisionManager', () => {
  afterEach(() => {
    GameCollisionManager.resetDebugRegistryForTests();
  });

  it('registers sprites, returns typed hit data, and tracks frame stats', () => {
    const enemy = sprite([], { kind: 'enemy', entityId: 'enemy-1', poolIndex: 4 });
    const player = sprite([enemy]);
    const manager = new GameCollisionManager();

    manager.registerSprite({
      id: 'player',
      sprite: player,
      member: CollisionLayer.player,
      collidesWith: CollisionLayer.enemy,
      data: { kind: 'player', entityId: 'player-1' },
    });

    const hits = manager.check('player');

    expect(hits).toEqual([{
      self: { kind: 'player', entityId: 'player-1' },
      other: { kind: 'enemy', entityId: 'enemy-1', poolIndex: 4 },
      otherSprite: enemy,
    }]);
    expect(player.SetMemberFlags).toHaveBeenCalledWith(CollisionLayer.player);
    expect(player.SetCollidableFlags).toHaveBeenCalledWith(CollisionLayer.enemy);
    expect(manager.getStats()).toEqual({ checks: 1, hits: 1 });
    manager.resetFrameStats();
    expect(manager.getStats()).toEqual({ checks: 0, hits: 0 });
  });

  it('returns a single typed hit without checking multiple collisions', () => {
    const enemy = sprite([], { kind: 'enemy', entityId: 'enemy-1', poolIndex: 4 });
    const player = sprite([enemy]);
    const manager = new GameCollisionManager();

    manager.registerSprite({
      id: 'player',
      sprite: player,
      member: CollisionLayer.player,
      collidesWith: CollisionLayer.enemy,
      data: { kind: 'player', entityId: 'player-1' },
    });

    const hit = manager.checkFirst('player');

    expect(hit).toEqual({
      self: { kind: 'player', entityId: 'player-1' },
      other: { kind: 'enemy', entityId: 'enemy-1', poolIndex: 4 },
      otherSprite: enemy,
    });
    expect(player.CheckCollision).toHaveBeenCalledTimes(1);
    expect(player.CheckMultipleCollisions).not.toHaveBeenCalled();
    expect(manager.getStats()).toEqual({ checks: 1, hits: 1 });
  });

  it('disables and removes sprites by clearing native collision flags', () => {
    const actor = sprite();
    const manager = new GameCollisionManager();
    manager.registerSprite({
      id: 'actor',
      sprite: actor,
      member: CollisionLayer.projectile,
      collidesWith: CollisionLayer.wall,
      data: { kind: 'projectile', entityId: 'bolt', damage: 1 },
    });

    manager.disableSprite('actor');
    expect(actor.SetMemberFlags).toHaveBeenLastCalledWith(0);
    expect(actor.SetCollidableFlags).toHaveBeenLastCalledWith(0);
    expect(manager.check('actor')).toEqual([]);

    manager.removeSprite('actor');
    expect(manager.getDebugColliders()).toEqual([]);
  });

  it('reports configured debug shapes in screen coordinates', () => {
    const playerRegion = region();
    const actor = sprite();
    actor.SetRegion(playerRegion);
    actor.MoveTo(100, 80);
    const manager = new GameCollisionManager();
    manager.defineRegion(playerRegion, { kind: 'rect', x: 20, y: 30, width: 40, height: 50 }, { x: 8, y: 12 });
    manager.registerSprite({
      id: 'actor',
      sprite: actor,
      member: CollisionLayer.player,
      collidesWith: CollisionLayer.enemy,
      data: { kind: 'player', entityId: 'hero' },
      debugShape: { kind: 'rect', x: 20, y: 30, width: 40, height: 50 },
      debugPretranslation: { x: 8, y: 12 },
    });

    expect(manager.getDebugColliders()).toEqual([{
      id: 'actor',
      data: { kind: 'player', entityId: 'hero' },
      active: true,
      screenRect: {
        x: 112,
        y: 98,
        width: 40,
        height: 50,
      },
    }]);
    expect((playerRegion as never as { SetCollisionRectangle: ReturnType<typeof vi.fn> }).SetCollisionRectangle)
      .toHaveBeenCalledWith(12, 18, 40, 50);
  });

  it('renders active debug colliders from configured native shapes', () => {
    const playerRegion = region();
    const actor = sprite();
    actor.SetRegion(playerRegion);
    actor.MoveTo(100, 80);
    const screen = {
      Clear: vi.fn(),
      DrawObject: vi.fn(),
      DrawScaledObject: vi.fn(),
      DrawRotatedObject: vi.fn(),
      DrawText: vi.fn(),
      DrawRect: vi.fn(() => true),
      GetWidth: vi.fn(() => 1280),
      GetHeight: vi.fn(() => 720),
    } as unknown as GameScreen;
    const manager = new GameCollisionManager();
    manager.defineRegion(playerRegion, { kind: 'rect', x: 20, y: 30, width: 40, height: 50 }, { x: 8, y: 12 });
    manager.registerSprite({
      id: 'actor',
      sprite: actor,
      member: CollisionLayer.player,
      collidesWith: CollisionLayer.enemy,
      data: { kind: 'player', entityId: 'hero' },
      debugShape: { kind: 'rect', x: 20, y: 30, width: 40, height: 50 },
      debugPretranslation: { x: 8, y: 12 },
    });

    GameCollisionManager.setDebugRenderingEnabled(true);
    GameCollisionManager.renderDebugColliders(screen);

    expect(screen.DrawRect).toHaveBeenCalledWith(112, 98, 40, 3, 0xff00ff00);
    expect(screen.DrawRect).toHaveBeenCalledWith(132 - 5, 123 - 1, 10, 2, 0xff00ff00);
  });
});
