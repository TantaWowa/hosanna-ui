import { describe, expect, it, vi } from 'vitest';
import type { GameRegionSource, GameSpriteHandle } from '../core/types';
import { GameCollisionSystem } from './GameCollisionSystem';

function sprite(hits: GameSpriteHandle[] = []): GameSpriteHandle {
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
    GetRegion: vi.fn(),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(() => hits[0]),
    CheckMultipleCollisions: vi.fn(() => hits),
    Remove: vi.fn(),
  };
}

describe('GameCollisionSystem', () => {
  it('configures native collision shapes on regions', () => {
    const system = new GameCollisionSystem();
    const region = {
      SetCollisionRectangle: vi.fn(),
      SetCollisionCircle: vi.fn(),
    } as unknown as GameRegionSource;

    system.configureRegion(region, { kind: 'rect', x: 4, y: 8, width: 20, height: 30 });
    system.configureRegion(region, { kind: 'circle', x: 16, y: 18, radius: 12 });

    expect((region as never as { SetCollisionRectangle: ReturnType<typeof vi.fn> }).SetCollisionRectangle)
      .toHaveBeenCalledWith(4, 8, 20, 30);
    expect((region as never as { SetCollisionCircle: ReturnType<typeof vi.fn> }).SetCollisionCircle)
      .toHaveBeenCalledWith(16, 18, 12);
  });

  it('configures pretranslated region collision shapes relative to sprite origin', () => {
    const system = new GameCollisionSystem();
    const region = {
      SetCollisionRectangle: vi.fn(),
      SetCollisionCircle: vi.fn(),
    } as unknown as GameRegionSource;

    system.configureRegionWithPretranslation(region, { kind: 'rect', x: 20, y: 30, width: 40, height: 50 }, { x: 8, y: 12 });
    system.configureRegionWithPretranslation(region, { kind: 'circle', x: 64, y: 72, radius: 34 }, { x: 64, y: 96 });

    expect((region as never as { SetCollisionRectangle: ReturnType<typeof vi.fn> }).SetCollisionRectangle)
      .toHaveBeenCalledWith(12, 18, 40, 50);
    expect((region as never as { SetCollisionCircle: ReturnType<typeof vi.fn> }).SetCollisionCircle)
      .toHaveBeenCalledWith(0, -24, 34);
  });

  it('configures native sprite flags and counts collision checks', () => {
    const hit = sprite();
    const actor = sprite([hit]);
    const system = new GameCollisionSystem();

    system.configureSprite(actor, 2, 4, { id: 'rocket' });
    expect(system.check(actor)).toBe(hit);
    expect(system.checkMultiple(actor)).toEqual([hit]);

    expect(actor.SetMemberFlags).toHaveBeenCalledWith(2);
    expect(actor.SetCollidableFlags).toHaveBeenCalledWith(4);
    expect(actor.SetData).toHaveBeenCalledWith({ id: 'rocket' });
    expect(system.getCheckCount()).toBe(2);
    expect(system.getHitCount()).toBe(2);
  });
});
