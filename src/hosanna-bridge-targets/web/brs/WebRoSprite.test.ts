import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebRoBitmap } from './WebRoBitmap';
import { WebRoCompositor } from './WebRoCompositor';
import { WebRoRegion } from './WebRoRegion';

function installCanvasMock() {
  Object.defineProperty(global.document, 'createElement', {
    value: vi.fn().mockImplementation(() => ({
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue({
        canvas: { width: 0, height: 0 },
        clearRect: vi.fn(),
        drawImage: vi.fn(),
        fillRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        fillText: vi.fn(),
      }),
    })),
    configurable: true,
  });
}

describe('WebRoSprite', () => {
  beforeEach(() => {
    installCanvasMock();
  });

  it('implements sprite state APIs', () => {
    const region = new WebRoRegion(new WebRoBitmap({ width: 24, height: 18 }), 0, 0, 24, 18);
    const replacement = new WebRoRegion(new WebRoBitmap({ width: 10, height: 12 }), 0, 0, 10, 12);
    const compositor = new WebRoCompositor();
    const sprite = compositor.NewSprite(3, 4, region, 5);

    sprite.MoveOffset(7, 8);
    sprite.SetZ(11);
    sprite.SetDrawableFlag(false);
    sprite.SetMemberFlags(2);
    sprite.SetCollidableFlags(4);
    sprite.SetData({ id: 'hero' });
    sprite.SetRegion(replacement);
    sprite.OffsetRegion(1, 2, 8, 9);

    expect(sprite.GetX()).toBe(10);
    expect(sprite.GetY()).toBe(12);
    expect(sprite.GetZ()).toBe(11);
    expect(sprite.GetDrawableFlag()).toBe(false);
    expect(sprite.GetMemberFlags()).toBe(2);
    expect(sprite.GetCollidableFlags()).toBe(4);
    expect(sprite.GetData()).toEqual({ id: 'hero' });
    expect(sprite.GetRegion().getSourceRect()).toEqual({ x: 1, y: 2, width: 8, height: 9 });
  });

  it('checks collisions using region collision shapes and member/collidable flags', () => {
    const bitmap = new WebRoBitmap({ width: 64, height: 64 });
    const playerRegion = new WebRoRegion(bitmap, 0, 0, 1, 1);
    const enemyRegion = new WebRoRegion(bitmap, 0, 0, 1, 1);
    const farRegion = new WebRoRegion(bitmap, 0, 0, 1, 1);
    playerRegion.SetCollisionType(1);
    playerRegion.SetCollisionRectangle(-10, -10, 20, 20);
    enemyRegion.SetCollisionType(1);
    enemyRegion.SetCollisionRectangle(-8, -8, 16, 16);
    farRegion.SetCollisionType(1);
    farRegion.SetCollisionRectangle(0, 0, 8, 8);
    const compositor = new WebRoCompositor();
    const player = compositor.NewSprite(50, 50, playerRegion, 0);
    const enemy = compositor.NewSprite(56, 50, enemyRegion, 0);
    const far = compositor.NewSprite(180, 180, farRegion, 0);
    player.SetData({ id: 'player' });
    enemy.SetData({ id: 'enemy' });
    far.SetData({ id: 'far' });
    player.SetMemberFlags(1);
    player.SetCollidableFlags(2);
    enemy.SetMemberFlags(2);
    enemy.SetCollidableFlags(1);
    far.SetMemberFlags(2);
    far.SetCollidableFlags(1);

    expect(player.CheckCollision()).toBe(enemy);
    expect(player.CheckMultipleCollisions()).toEqual([enemy]);
  });
});
