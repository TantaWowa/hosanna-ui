import { describe, expect, it, vi } from 'vitest';

// hs_native_roku is a transpiler intrinsic (no-op on web/tests).
(globalThis as { hs_native_roku?: (body: string) => void }).hs_native_roku = vi.fn();

import { Hs2dNativeSpriteBatch } from './Hs2dNativeSpriteBatch';
import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';

interface FakeSprite extends GameSpriteHandle {
  moves: Array<[number, number]>;
  regions: GameRegionSource[];
  flags: boolean[];
}

function makeFakeCompositor(): { compositor: GameCompositor; sprites: FakeSprite[]; drawAll: ReturnType<typeof vi.fn> } {
  const sprites: FakeSprite[] = [];
  const drawAll = vi.fn();
  const compositor = {
    NewSprite: vi.fn((x: number, y: number, _region: GameRegionSource, _z?: number) => {
      const sprite = {
        moves: [[x, y]] as Array<[number, number]>,
        regions: [] as GameRegionSource[],
        flags: [] as boolean[],
        MoveTo(nx: number, ny: number) {
          sprite.moves.push([nx, ny]);
        },
        SetRegion(region: GameRegionSource) {
          sprite.regions.push(region);
        },
        SetDrawableFlag(flag: boolean) {
          sprite.flags.push(flag);
        },
      } as unknown as FakeSprite;
      sprites.push(sprite);
      return sprite;
    }),
    DrawAll: drawAll,
  } as unknown as GameCompositor;
  return { compositor, sprites, drawAll };
}

const regionA = { GetWidth: () => 32, GetHeight: () => 32 } as unknown as GameRegionSource;
const regionB = { GetWidth: () => 16, GetHeight: () => 16 } as unknown as GameRegionSource;

describe('Hs2dNativeSpriteBatch', () => {
  it('positions queued sprites and draws once on flush', () => {
    const { compositor, sprites, drawAll } = makeFakeCompositor();
    const batch = new Hs2dNativeSpriteBatch(compositor);

    expect(batch.queue(10, 20, regionA)).toBe(true);
    expect(batch.queue(30, 40, regionB)).toBe(true);
    expect(batch.getQueuedCount()).toBe(2);
    expect(batch.flush()).toBe(true);

    expect(sprites).toHaveLength(2);
    expect(sprites[0].moves[sprites[0].moves.length - 1]).toEqual([10, 20]);
    expect(sprites[0].regions[sprites[0].regions.length - 1]).toBe(regionA);
    expect(sprites[0].flags[sprites[0].flags.length - 1]).toBe(true);
    expect(sprites[1].moves[sprites[1].moves.length - 1]).toEqual([30, 40]);
    expect(drawAll).toHaveBeenCalledTimes(1);
    expect(batch.getQueuedCount()).toBe(0);
  });

  it('reuses pooled sprites across frames and hides the unused tail', () => {
    const { compositor, sprites, drawAll } = makeFakeCompositor();
    const batch = new Hs2dNativeSpriteBatch(compositor);

    batch.queue(1, 1, regionA);
    batch.queue(2, 2, regionA);
    batch.queue(3, 3, regionA);
    batch.flush();
    expect(batch.getPoolSize()).toBe(3);

    // Next frame uses only one sprite — the other two get parked offscreen.
    batch.queue(9, 9, regionB);
    batch.flush();

    expect(sprites).toHaveLength(3); // no new sprite allocations
    expect(sprites[0].moves[sprites[0].moves.length - 1]).toEqual([9, 9]);
    expect(sprites[0].flags[sprites[0].flags.length - 1]).toBe(true);
    expect(sprites[1].flags[sprites[1].flags.length - 1]).toBe(false);
    expect(sprites[1].moves[sprites[1].moves.length - 1]).toEqual([-1000, -1000]);
    expect(sprites[2].flags[sprites[2].flags.length - 1]).toBe(false);
    expect(drawAll).toHaveBeenCalledTimes(2);
  });

  it('skips DrawAll on an empty flush but still parks the pool', () => {
    const { compositor, sprites, drawAll } = makeFakeCompositor();
    const batch = new Hs2dNativeSpriteBatch(compositor);
    batch.queue(1, 1, regionA);
    batch.flush();
    drawAll.mockClear();

    expect(batch.flush()).toBe(true);
    expect(drawAll).not.toHaveBeenCalled();
    expect(sprites[0].flags[sprites[0].flags.length - 1]).toBe(false);
  });

  it('removes pooled sprites from the compositor on dispose', () => {
    const { compositor, sprites } = makeFakeCompositor();
    const removed: number[] = [];
    const batch = new Hs2dNativeSpriteBatch(compositor);
    batch.queue(1, 1, regionA);
    batch.queue(2, 2, regionA);
    batch.flush();
    sprites.forEach((sprite, index) => {
      (sprite as unknown as { Remove: () => void }).Remove = () => removed.push(index);
    });

    batch.dispose();

    expect(removed).toEqual([0, 1]);
    expect(batch.getPoolSize()).toBe(0);
    expect(batch.isUsable()).toBe(false);
    expect(batch.queue(3, 3, regionA)).toBe(false);
  });

  it('disables itself when the compositor refuses a sprite', () => {
    const compositor = {
      NewSprite: vi.fn(() => undefined),
      DrawAll: vi.fn(),
    } as unknown as GameCompositor;
    const batch = new Hs2dNativeSpriteBatch(compositor);

    expect(batch.queue(1, 1, regionA)).toBe(false);
    expect(batch.isUsable()).toBe(false);
    expect(batch.queue(2, 2, regionA)).toBe(false);
  });
});
