import { describe, expect, it } from 'vitest';

import { resolveShapeMaskRadii } from './ShapeMaskResolver';

describe('resolveShapeMaskRadii', () => {
  it('normalizes a uniform radius against the rect', () => {
    expect(resolveShapeMaskRadii({ cornerRadius: 12 }, 100, 50)).toEqual([12, 12, 12, 12]);
  });

  it("resolves 'pill' to half the shorter side (circle on a square rect)", () => {
    expect(resolveShapeMaskRadii({ cornerRadius: 'pill' }, 80, 80)).toEqual([40, 40, 40, 40]);
  });

  it('clamps oversized radii to fit the rect', () => {
    const radii = resolveShapeMaskRadii({ cornerRadius: 100 }, 60, 40)!;
    expect(radii[0]).toBeLessThanOrEqual(30);
    expect(radii[0]).toBeGreaterThan(0);
  });

  it('returns undefined for empty rects', () => {
    expect(resolveShapeMaskRadii({ cornerRadius: 4 }, 0, 50)).toBeUndefined();
    expect(resolveShapeMaskRadii({ cornerRadius: 4 }, 50, 0)).toBeUndefined();
  });
});
