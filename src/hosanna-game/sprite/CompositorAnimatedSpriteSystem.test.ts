import { describe, expect, it, vi } from 'vitest';
import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';
import { CompositorAnimatedSpriteSystem } from './CompositorAnimatedSpriteSystem';

function region(id: string): GameRegionSource {
  return { id, GetWidth: () => 64, GetHeight: () => 64, getDrawSource: () => ({ id }) } as unknown as GameRegionSource;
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
    GetRegion: vi.fn(() => region('current')),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(),
    CheckMultipleCollisions: vi.fn(),
    Remove: vi.fn(),
  };
}

function compositor(handle: GameSpriteHandle): GameCompositor {
  return {
    SetDrawTo: vi.fn(),
    Draw: vi.fn(),
    DrawAll: vi.fn(),
    NewSprite: vi.fn(),
    NewAnimatedSprite: vi.fn(() => handle),
    AnimationTick: vi.fn(),
    ChangeMatchingRegions: vi.fn(),
  };
}

describe('CompositorAnimatedSpriteSystem', () => {
  it('creates native animated sprites and ticks the compositor animation clock', () => {
    const handle = spriteHandle();
    const comp = compositor(handle);
    const regions = [region('a'), region('b'), region('c')];
    const system = new CompositorAnimatedSpriteSystem(comp);

    system.createSprite({ regions, x: 10, y: 20, z: 7, memberFlags: 2, collidableFlags: 4 });
    system.tick(16);

    expect(comp.NewAnimatedSprite).toHaveBeenCalledWith(10, 20, regions, 7);
    expect(comp.AnimationTick).toHaveBeenCalledWith(16);
    expect(handle.SetMemberFlags).toHaveBeenCalledWith(2);
    expect(handle.SetCollidableFlags).toHaveBeenCalledWith(4);
  });

  it('moves world sprites camera-relative and skips unchanged positions', () => {
    const handle = spriteHandle();
    const system = new CompositorAnimatedSpriteSystem(compositor(handle));
    const entry = system.createSprite({ regions: [region('a')], x: 0, y: 0 });

    system.moveWorld(entry, 110.8, 220.2, { x: 10.4, y: 20.9 });
    system.moveWorld(entry, 110.8, 220.2, { x: 10.4, y: 20.9 });
    system.moveWorld(entry, 112.1, 220.2, { x: 10.4, y: 20.9 });

    expect(handle.MoveTo).toHaveBeenCalledTimes(2);
    expect(handle.MoveTo).toHaveBeenNthCalledWith(1, 100, 199);
    expect(handle.MoveTo).toHaveBeenNthCalledWith(2, 101, 199);
    expect(system.getMoveCount()).toBe(2);
  });
});
