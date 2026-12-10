import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameRegionSource, GameScreen } from '../core/types';
import { Hs2dWorld } from './Hs2dWorld';

interface TaggedRegion extends GameRegionSource {
  id: string;
}

interface DirectDrawCall {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  source: GameRegionSource;
}

function region(id: string, width = 20, height = 10): TaggedRegion {
  return {
    id,
    GetWidth: () => width,
    GetHeight: () => height,
  } as TaggedRegion;
}

function screen(calls: DirectDrawCall[]): GameScreen {
  return {
    Clear: vi.fn(),
    DrawScaledObject: (
      x: number,
      y: number,
      scaleX: number,
      scaleY: number,
      source: GameRegionSource,
    ) => {
      calls.push({ x, y, scaleX, scaleY, source });
      return true;
    },
  } as unknown as GameScreen;
}

describe('Hs2dDirectSpriteLayer', () => {
  let createObject: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createObject = vi.fn();
    vi.stubGlobal('CreateObject', createObject);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('projects anchored, per-sprite-scaled regions without a compositor surface', () => {
    const actor = region('actor');
    const world = Hs2dWorld.create({
      viewportWidth: 100,
      viewportHeight: 100,
      worldWidth: 500,
      worldHeight: 500,
      x: 10,
      y: 20,
      scale: 2,
    });
    const layer = world.addDirectSpriteLayer({ id: 'actors' });
    const group = layer.addSpriteGroup({
      id: 'heroes',
      regions: [actor],
      anchor: { x: 10, y: 5 },
    });
    const sprite = group.getOrCreateSprite(0);
    sprite.setWorldPosition(30, 40);
    sprite.setScale(0.5);
    sprite.setVisible(true);
    const calls: DirectDrawCall[] = [];

    world.render(screen(calls));
    world.render(screen(calls));

    expect(calls).toEqual([
      { x: 30, y: 35, scaleX: 1, scaleY: 1, source: actor },
      { x: 30, y: 35, scaleX: 1, scaleY: 1, source: actor },
    ]);
    expect(group.getOrCreateSprite(0)).toBe(sprite);
    expect(createObject).not.toHaveBeenCalled();
    expect(world.getSnapshot()).toMatchObject({
      spritePools: [{ id: 'heroes', poolSize: 1, activeSprites: 1 }],
      sprites: [{
        id: 'heroes',
        poolSize: 1,
        activeSprites: 1,
        layerId: 'actors',
        type: 'hs2dDirectSpriteGroup',
      }],
      layers: [{ id: 'actors', type: 'hs2dDirectSprite', order: 0 }],
    });
  });

  it('composes groups by z-index with stable equal-z order and numeric frame selection', () => {
    const low = region('low');
    const highA0 = region('high-a-0');
    const highA1 = region('high-a-1');
    const highB = region('high-b');
    const world = Hs2dWorld.create({
      viewportWidth: 100,
      viewportHeight: 100,
      worldWidth: 100,
      worldHeight: 100,
    });
    const layer = world.addDirectSpriteLayer({ id: 'actors' });
    const highAGroup = layer.addSpriteGroup({ id: 'high-a', regions: [highA0, highA1], zIndex: 20 });
    const lowGroup = layer.addSpriteGroup({ id: 'low', regions: [low], zIndex: 10 });
    const highBGroup = layer.addSpriteGroup({ id: 'high-b', regions: [highB], zIndex: 20 });
    const highASprite = highAGroup.getOrCreateSprite(0);
    const lowSprite = lowGroup.getOrCreateSprite(0);
    const highBSprite = highBGroup.getOrCreateSprite(0);
    highASprite.setFrameIndex(1);
    highASprite.setVisible(true);
    lowSprite.setVisible(true);
    highBSprite.setVisible(true);
    const calls: DirectDrawCall[] = [];

    world.render(screen(calls));

    expect(calls.map((call) => (call.source as TaggedRegion).id)).toEqual([
      'low',
      'high-a-1',
      'high-b',
    ]);
    highASprite.setFrameIndex(0);
    expect(highASprite.currentRegion).toBe(highA0);
    expect(() => highASprite.setFrameIndex(-1)).toThrow('frame index out of range');
    expect(() => highASprite.setFrameIndex(2)).toThrow('frame index out of range');
  });

  it('rounds fractional camera projection like cached sprite and static tile drawing', () => {
    const actor = region('actor', 10, 10);
    const world = Hs2dWorld.create({
      viewportWidth: 100,
      viewportHeight: 100,
      worldWidth: 500,
      worldHeight: 500,
      scale: 2,
    });
    const layer = world.addDirectSpriteLayer({ id: 'actors' });
    const group = layer.addSpriteGroup({ id: 'heroes', regions: [actor] });
    const sprite = group.getOrCreateSprite(0);
    sprite.setWorldPosition(100.7, 80.7);
    sprite.setVisible(true);
    const calls: DirectDrawCall[] = [];

    world.update({ x: 100.2, y: 80.2, scale: 2 });
    world.render(screen(calls));

    expect(calls[0]).toMatchObject({ x: 1, y: 1 });
  });

  it('culls with padding and keeps dynamically grown slots for reuse after hideFrom', () => {
    const actor = region('actor', 10, 10);
    const world = Hs2dWorld.create({
      viewportWidth: 100,
      viewportHeight: 100,
      worldWidth: 200,
      worldHeight: 200,
    });
    const layer = world.addDirectSpriteLayer({ id: 'actors', cullPadding: 5 });
    const group = layer.addSpriteGroup({ id: 'enemies', regions: [actor] });
    const paddedVisible = group.getOrCreateSprite(0);
    const outside = group.getOrCreateSprite(1);
    const hiddenA = group.getOrCreateSprite(2);
    const hiddenB = group.getOrCreateSprite(3);
    paddedVisible.setWorldPosition(104, 10);
    outside.setWorldPosition(106, 10);
    hiddenA.setWorldPosition(20, 20);
    hiddenB.setWorldPosition(40, 40);
    paddedVisible.setVisible(true);
    outside.setVisible(true);
    hiddenA.setVisible(true);
    hiddenB.setVisible(true);
    group.hideFrom(2);
    const calls: DirectDrawCall[] = [];

    world.render(screen(calls));

    expect(calls).toHaveLength(1);
    expect(calls[0].x).toBe(104);
    expect(group.getStats()).toEqual({ id: 'enemies', poolSize: 4, activeSprites: 1 });
    expect(group.getOrCreateSprite(3)).toBe(hiddenB);
    group.hideFrom(0);
    calls.length = 0;
    world.render(screen(calls));
    expect(calls).toHaveLength(0);
    expect(group.getStats()).toEqual({ id: 'enemies', poolSize: 4, activeSprites: 0 });
  });
});
