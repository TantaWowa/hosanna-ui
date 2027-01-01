import { describe, expect, it } from 'vitest';
import { inOutExpo } from './sceneGraphMotion';

describe('SceneGraph inOutExpo', () => {
  it('holds both endpoints exactly and crosses the midpoint at half time', () => {
    expect(inOutExpo(0)).toBe(0);
    expect(inOutExpo(0.5)).toBe(0.5);
    expect(inOutExpo(1)).toBe(1);
  });

  // Paired linear and exponential tracks on an Ultra 4850X, OS 16.0.4.
  // Coordinates are printed to six significant digits across a 1000 px span.
  it.each([
    [26, 0.700173],
    [354, 66.0636],
    [421, 167.241],
    [471, 334.482],
    [510, 564.725],
    [560, 782.362],
    [604.333, 882.288],
    [621, 906.572],
  ])('matches the measured position at linear x = %f', (linear, expected) => {
    expect(inOutExpo(linear / 1000) * 1000).toBeCloseTo(expected, 2);
  });
});
