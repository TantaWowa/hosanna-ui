import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameCompositor, GameRegionSource, GameSpriteHandle } from '../core/types';
import { CompositorParticleSystem } from './CompositorParticleSystem';

function region(id: string): GameRegionSource {
  return {
    id,
    GetWidth: () => 32,
    GetHeight: () => 32,
    getDrawSource: () => ({ id }),
  } as unknown as GameRegionSource;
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

function compositor(handles: GameSpriteHandle[]): GameCompositor {
  return {
    SetDrawTo: vi.fn(),
    Draw: vi.fn(),
    DrawAll: vi.fn(),
    NewSprite: vi.fn(() => handles.shift()!),
    NewAnimatedSprite: vi.fn(),
    AnimationTick: vi.fn(),
    ChangeMatchingRegions: vi.fn(),
  };
}

describe('CompositorParticleSystem', () => {
  beforeEach(() => {
    vi.stubGlobal('hs_native_roku', vi.fn());
  });

  it('allocates a fixed sprite pool and emits deterministic native-rig particles', () => {
    const handles = [spriteHandle(), spriteHandle(), spriteHandle()];
    const created = [...handles];
    const regions = Array.from({ length: 12 }, (_value, index) => region(`p${index}`));
    const system = new CompositorParticleSystem({
      compositor: compositor(handles),
      regions,
      poolSize: 3,
    });

    system.emitForEmitter({ kind: 'sparkle', x: 100, y: 200, rateMs: 38, burstSize: 1, accumulatorMs: 0 });

    expect(system.getActiveCount()).toBe(1);
    expect(created[0].SetRegion).toHaveBeenCalledWith(regions[0]);
    expect(created[0].MoveTo).toHaveBeenLastCalledWith(-28, 170);
    expect(created[0].SetDrawableFlag).toHaveBeenLastCalledWith(true);
  });

  it('projects emitted particles through camera scale', () => {
    const handle = spriteHandle();
    const regions = Array.from({ length: 12 }, (_value, index) => region(`p${index}`));
    const system = new CompositorParticleSystem({
      compositor: compositor([handle]),
      regions,
      poolSize: 1,
    });

    system.emitForEmitter(
      { kind: 'firework', x: 100, y: 200, rateMs: 100, burstSize: 1, accumulatorMs: 0 },
      { x: 10, y: 20, viewportWidth: 320, viewportHeight: 180, scale: 2 }
    );

    expect(handle.MoveTo).toHaveBeenLastCalledWith(180, 360);
  });

  it('advances frames, expires particles, and parks expired sprites offscreen', () => {
    const handle = spriteHandle();
    const regions = Array.from({ length: 12 }, (_value, index) => region(`p${index}`));
    const system = new CompositorParticleSystem({
      compositor: compositor([handle]),
      regions,
      poolSize: 1,
    });

    system.emitForEmitter({ kind: 'laser', x: 300, y: 400, rateMs: 220, burstSize: 1, accumulatorMs: 0 });
    system.update(120, { x: 10, y: 20, viewportWidth: 320, viewportHeight: 180 });
    system.update(2000, { x: 10, y: 20, viewportWidth: 320, viewportHeight: 180 });

    expect(handle.SetRegion).toHaveBeenCalledWith(regions[8]);
    expect(handle.SetDrawableFlag).toHaveBeenLastCalledWith(false);
    expect(handle.MoveTo).toHaveBeenLastCalledWith(-1000, -1000);
    expect(system.getActiveCount()).toBe(0);
  });

  it('updates rocket-following emitters from the rocket world position', () => {
    const regions = Array.from({ length: 12 }, (_value, index) => region(`p${index}`));
    const emitters = CompositorParticleSystem.createNativeRigEmitters(1000, 500, 1280, 720);

    CompositorParticleSystem.updateRocketEmitters(emitters, { x: 1200, y: 800 });

    expect(emitters).toHaveLength(12);
    expect(emitters.find((emitter) => emitter.kind === 'rocketFire')).toMatchObject({ x: 1200, y: 858 });
    expect(emitters.find((emitter) => emitter.kind === 'laser')).toMatchObject({ x: 1200, y: 742 });
    expect(emitters.find((emitter) => emitter.kind === 'missile')).toMatchObject({ x: 1200, y: 748 });
    expect(new CompositorParticleSystem({ compositor: compositor([]), regions, poolSize: 0 }).getActiveCount()).toBe(0);
  });

  it('emits the native burst size with deterministic burst indices', () => {
    const handles = [spriteHandle(), spriteHandle(), spriteHandle()];
    const created = [...handles];
    const regions = Array.from({ length: 12 }, (_value, index) => region(`p${index}`));
    const system = new CompositorParticleSystem({
      compositor: compositor(handles),
      regions,
      poolSize: 3,
    });

    system.emitForEmitter({ kind: 'firework', x: 100, y: 200, rateMs: 100, burstSize: 3, accumulatorMs: 0 });

    expect(system.getActiveCount()).toBe(3);
    expect(created[0].MoveTo).toHaveBeenLastCalledWith(100, 200);
    expect(created[1].MoveTo).toHaveBeenLastCalledWith(100, 200);
    expect(created[2].MoveTo).toHaveBeenLastCalledWith(100, 200);
  });
});
