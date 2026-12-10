import { describe, expect, it } from 'vitest';
import { GameMath } from './GameMath';

describe('GameMath', () => {
  it('clamps values to inclusive bounds', () => {
    expect(GameMath.clamp(-2, 0, 10)).toBe(0);
    expect(GameMath.clamp(5, 0, 10)).toBe(5);
    expect(GameMath.clamp(14, 0, 10)).toBe(10);
  });

  it('floors negative values consistently with world cell math', () => {
    expect(GameMath.floorToInt(4.8)).toBe(4);
    expect(GameMath.floorToInt(-4)).toBe(-4);
    expect(GameMath.floorToInt(-4.2)).toBe(-5);
  });

  it('approaches a target without overshooting', () => {
    expect(GameMath.approach(0, 10, 3)).toBe(3);
    expect(GameMath.approach(10, 0, 3)).toBe(7);
    expect(GameMath.approach(8, 10, 5)).toBe(10);
    expect(GameMath.approach(2, 0, 5)).toBe(0);
  });

  it('returns a positive modulo for negative inputs', () => {
    expect(GameMath.positiveMod(7, 5)).toBe(2);
    expect(GameMath.positiveMod(-1, 5)).toBe(4);
    expect(GameMath.positiveMod(-6, 5)).toBe(4);
  });
});
