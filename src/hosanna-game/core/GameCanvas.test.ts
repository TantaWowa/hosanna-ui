import { describe, expect, it } from 'vitest';
import { GameCanvas } from './GameCanvas';

describe('GameCanvas', () => {
  it('stores size, offset, and scale', () => {
    const canvas = new GameCanvas({ bitmap: 'bitmap', width: 100, height: 80 });

    canvas.setSize(320, 180);
    canvas.setOffset(12, 16);
    canvas.setScale(2, 3);

    expect(canvas.getWidth()).toBe(320);
    expect(canvas.getHeight()).toBe(180);
    expect(canvas.getOffset()).toEqual({ x: 12, y: 16 });
    expect(canvas.getScale()).toEqual({ x: 2, y: 3 });
    expect(canvas.bitmap).toBe('bitmap');
  });
});
