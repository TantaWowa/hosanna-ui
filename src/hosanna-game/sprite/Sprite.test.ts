import { describe, expect, it, vi } from 'vitest';
import type { GameBitmapSource, GameCompositor, GameRegionSource, GameScreen, GameSpriteHandle } from '../core/types';
import { Sprite } from './Sprite';

interface TestSource {
  id: string;
  GetWidth(): number;
  GetHeight(): number;
  getDrawSource(): unknown;
}

function source(id: string, width = 128, height = 64): TestSource {
  return {
    id,
    GetWidth: () => width,
    GetHeight: () => height,
    getDrawSource: () => ({ id }),
  };
}

function bitmapSource(id: string, width = 128, height = 64): GameBitmapSource {
  return source(id, width, height) as unknown as GameBitmapSource;
}

function regionSource(id: string, width = 128, height = 64): GameRegionSource {
  return source(id, width, height) as unknown as GameRegionSource;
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

function compositorScreen(compositor: GameCompositor): GameScreen {
  return {
    ...screen(),
    GetCompositor: () => compositor,
  } as GameScreen;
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
    GetRegion: vi.fn(() => regionSource('handle-region')),
    OffsetRegion: vi.fn(),
    SetData: vi.fn(),
    GetData: vi.fn(),
    CheckCollision: vi.fn(),
    CheckMultipleCollisions: vi.fn(),
    Remove: vi.fn(),
  };
}

describe('Sprite', () => {
  it('creates clipped draw regions lazily from the current frame', () => {
    const sheet = bitmapSource('sheet');
    const region = regionSource('idle-region', 64, 32);
    const createRegion = vi.fn(() => region);
    const sprite = new Sprite({
      sheet,
      createRegion,
      frames: {
        idle: { x: 32, y: 16, width: 64, height: 32 },
      },
      animations: {},
    });
    const target = screen();

    sprite.setFrame('idle');
    sprite.draw(target, 10, 20);

    expect(createRegion).toHaveBeenCalledWith(sheet, { x: 32, y: 16, width: 64, height: 32 });
    expect(target.DrawObject).toHaveBeenCalledWith(10, 20, region);
  });

  it('plays named animations with loop modes', () => {
    const regions: Record<string, TestSource> = {};
    const sprite = new Sprite({
      sheet: bitmapSource('sheet'),
      createRegion: (_sheet, frame) => {
        const id = `${frame.x}:${frame.y}`;
        regions[id] = regions[id] ?? source(id);
        return regions[id] as unknown as GameRegionSource;
      },
      frames: {
        a: { x: 0, y: 0, width: 32, height: 32 },
        b: { x: 32, y: 0, width: 32, height: 32 },
      },
      animations: {
        walk: { frames: ['a', 'b'], frameDurationMs: 50, loopMode: 'loop' },
      },
    });

    sprite.play('walk');
    sprite.tick(50);
    expect(sprite.currentFrameId).toBe('b');
    sprite.tick(50);
    expect(sprite.currentFrameId).toBe('a');
  });

  it('updates position, scale, visibility, and dispose state for draw2d rendering', () => {
    const region = regionSource('idle-region');
    const target = screen();
    const sprite = new Sprite({
      sheet: bitmapSource('sheet'),
      createRegion: () => region,
      frames: {
        idle: { x: 16, y: 0, width: 32, height: 32 },
      },
      animations: {},
    });

    sprite.setFrame('idle');
    sprite.setPosition(10, 20);
    sprite.setScale(2, 3);
    sprite.draw(target);
    sprite.setVisible(false);
    sprite.draw(target);
    sprite.dispose();

    expect(target.DrawScaledObject).toHaveBeenCalledWith(10, 20, 2, 3, region);
    expect(target.DrawScaledObject).toHaveBeenCalledTimes(1);
    expect(sprite.visible).toBe(false);
  });

  it('draws through a camera zoom without changing sprite world state', () => {
    const region = regionSource('idle-region');
    const target = screen();
    const sprite = new Sprite({
      sheet: bitmapSource('sheet'),
      createRegion: () => region,
      frames: {
        idle: { x: 16, y: 0, width: 32, height: 32 },
      },
      animations: {},
      x: 50,
      y: 70,
      scaleX: 2,
      scaleY: 3,
    });

    sprite.setFrame('idle');
    sprite.drawWithCamera(target, { x: 10, y: 20, scale: 1.5 });

    expect(target.DrawScaledObject).toHaveBeenCalledWith(60, 75, 3, 4.5, region);
    expect(sprite.x).toBe(50);
    expect(sprite.y).toBe(70);
  });

  it('uses one compositor sprite for unscaled frame rendering', () => {
    const idleRegion = regionSource('idle-region');
    const runRegion = regionSource('run-region');
    const handle = spriteHandle();
    const compositor: GameCompositor = {
      SetDrawTo: vi.fn(),
      Draw: vi.fn(),
      DrawAll: vi.fn(),
      NewSprite: vi.fn(() => handle),
      NewAnimatedSprite: vi.fn(),
      AnimationTick: vi.fn(),
      ChangeMatchingRegions: vi.fn(),
    };
    const target = compositorScreen(compositor);
    const sprite = new Sprite({
      sheet: bitmapSource('sheet'),
      createRegion: (_sheet, frame) => frame.x === 0 ? idleRegion : runRegion,
      frames: {
        idle: { x: 0, y: 0, width: 32, height: 32 },
        run: { x: 32, y: 0, width: 32, height: 32 },
      },
      animations: {},
    });

    sprite.setFrame('idle');
    sprite.draw(target, 10, 20);
    sprite.setFrame('run');
    sprite.draw(target, 30, 40);
    sprite.setVisible(false);
    sprite.draw(target, 50, 60);

    expect(compositor.NewSprite).toHaveBeenCalledWith(10, 20, idleRegion, 0);
    expect(handle.MoveTo).toHaveBeenCalledWith(30, 40);
    expect(handle.SetRegion).toHaveBeenCalledWith(runRegion);
    expect(handle.SetDrawableFlag).toHaveBeenLastCalledWith(false);
    expect(target.DrawObject).not.toHaveBeenCalled();
  });
});
