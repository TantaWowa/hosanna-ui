import { describe, expect, it } from 'vitest';
import {
  buildLongPressTouchSequence,
  buildMovingTouchSequence,
  buildTapTouchSequence,
  resolveTouchDuration,
} from './touch-sequence.js';

describe('touch sequence builders', () => {
  it('builds a stable tap timeline', () => {
    expect(buildTapTouchSequence({ x: 12, y: 34 })).toEqual({
      coordinateSpace: 'scene',
      pointerId: 0,
      pointerType: 'touch',
      events: [
        { phase: 'start', x: 12, y: 34, atMs: 0 },
        { phase: 'end', x: 12, y: 34, atMs: 50 },
      ],
    });
  });

  it('holds long presses beyond the framework threshold', () => {
    const result = buildLongPressTouchSequence({ x: 1, y: 2 });
    expect(result.events.at(-1)?.atMs).toBe(650);
  });

  it('derives duration from point-to-point speed', () => {
    expect(resolveTouchDuration({ x: 0, y: 0 }, { x: 300, y: 400 }, { speedPxPerSecond: 1000 })).toBe(500);
  });

  it('creates a monotonic moving sequence with bounded event count', () => {
    const result = buildMovingTouchSequence(
      { x: 100, y: 900 },
      { x: 100, y: 100 },
      { durationMs: 30_000 },
    );
    expect(result.events).toHaveLength(512);
    expect(result.events[0]).toEqual({ phase: 'start', x: 100, y: 900, atMs: 0 });
    expect(result.events.at(-1)).toEqual({ phase: 'end', x: 100, y: 100, atMs: 30_000 });
    expect(result.events.every((event, index) => index === 0 || event.atMs >= result.events[index - 1].atMs)).toBe(true);
  });

  it('rejects ambiguous duration options', () => {
    expect(() => buildMovingTouchSequence(
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { durationMs: 100, speedPxPerSecond: 200 },
    )).toThrow('durationMs or speedPxPerSecond');
  });
});
