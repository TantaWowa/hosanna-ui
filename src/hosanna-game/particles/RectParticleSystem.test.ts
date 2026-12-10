import { describe, expect, it } from 'vitest';
import { RectParticleSystem } from './RectParticleSystem';
import type { GameScreen } from '../core/types';

interface RecordedRect {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
}

function createRecordingScreen(rects: RecordedRect[]): GameScreen {
  return {
    DrawRect: (x: number, y: number, width: number, height: number, color: number) => {
      rects.push({ x, y, width, height, color });
      return true;
    },
  } as unknown as GameScreen;
}

describe('RectParticleSystem', () => {
  it('activates a burst and expires it after its lifetime', () => {
    const system = new RectParticleSystem({ id: 'test', capacity: 32 });
    system.emitBurst({ x: 100, y: 100, count: 8, color: 0xffffffff, speed: 60, lifetimeMs: 400, size: 4 });
    expect(system.getActiveCount()).toBe(8);
    system.update(200);
    expect(system.getActiveCount()).toBe(8);
    system.update(400);
    expect(system.getActiveCount()).toBe(0);
  });

  it('reuses the oldest slots instead of dropping bursts when full', () => {
    const system = new RectParticleSystem({ id: 'test', capacity: 8 });
    system.emitBurst({ x: 0, y: 0, count: 8, color: 0xffffffff, speed: 10, lifetimeMs: 1000, size: 4 });
    system.emitBurst({ x: 0, y: 0, count: 4, color: 0xffffffff, speed: 10, lifetimeMs: 1000, size: 4 });
    expect(system.getActiveCount()).toBe(8);
  });

  it('projects particles through the camera when drawing', () => {
    const system = new RectParticleSystem({ id: 'test', capacity: 8 });
    system.emitBurst({ x: 200, y: 150, count: 1, color: 0xffff0000, speed: 0, lifetimeMs: 500, size: 8 });
    const rects: RecordedRect[] = [];
    system.draw(createRecordingScreen(rects), 100, 100, 2);
    expect(rects.length).toBe(1);
    // World (~200,~150) with jitter of +-4, camera (100,100), scale 2 → screen ~(200,100), centred.
    expect(Math.abs(rects[0].x - (200 - 8))).toBeLessThanOrEqual(10);
    expect(Math.abs(rects[0].y - (100 - 8))).toBeLessThanOrEqual(10);
    expect(rects[0].width).toBe(16);
    expect(rects[0].color).toBe(0xffff0000);
  });

  it('moves particles under velocity and gravity', () => {
    const system = new RectParticleSystem({ id: 'test', capacity: 4 });
    system.emitBurst({ x: 0, y: 0, count: 1, color: 0xffffffff, speed: 100, lifetimeMs: 2000, size: 4, gravityY: 400 });
    const before: RecordedRect[] = [];
    system.draw(createRecordingScreen(before), 0, 0, 1);
    system.update(500);
    const after: RecordedRect[] = [];
    system.draw(createRecordingScreen(after), 0, 0, 1);
    expect(before[0].x === after[0].x && before[0].y === after[0].y).toBe(false);
  });
});
