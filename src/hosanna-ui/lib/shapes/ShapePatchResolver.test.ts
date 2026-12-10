/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it } from 'vitest';
import { normalizeShapeSpec, resolveShapePatch, resolveShapeSpecFields, stableHash } from './ShapePatchResolver';

describe('ShapePatchResolver', () => {
  afterEach(() => {
    (globalThis as any).__ROKU__ = undefined;
    (global as any).__ROKU__ = undefined;
  });

  it('normalizes pill radii and scales oversized corner radii like CSS', () => {
    expect(normalizeShapeSpec({ cornerRadius: 'pill' }, 240, 40).cornerRadius).toEqual([20, 20, 20, 20]);
    expect(normalizeShapeSpec({ cornerRadius: [80, 80, 80, 80] }, 100, 60).cornerRadius).toEqual([30, 30, 30, 30]);
  });

  it.each([44, 80, 81, 100])('keeps a %ipx pill patch within its declared height across widths', (height) => {
    const requests = [height, height + 1, 240, 1720].map(width => resolveShapePatch({
      width,
      height,
      cornerRadius: 'pill',
      fillColor: '#41414166',
      strokeColor: '#FFFFFF',
      strokeWidth: 2,
    }));

    for (const request of requests) {
      expect(request.patchHeight).toBe(height);
      expect(request.patchWidth).toBe(height);
      expect(request.caps.top + request.caps.bottom).toBe(height - 1);
      expect(request.stretchY[1] - request.stretchY[0]).toBe(1);
      expect(request.uri).toBe(requests[0].uri);
      expect(request.spec.cornerRadius).toEqual([height / 2, height / 2, height / 2, height / 2]);
    }
  });

  it('preserves pill shadow offsets and full-sized masks when fitting the patch', () => {
    const request = resolveShapePatch({
      width: 240,
      height: 80,
      cornerRadius: 'pill',
      strokeWidth: 4,
      shadows: [{ x: 3, y: 5, blur: 8, spread: 2, color: '#00000066' }],
      mask: true,
    });

    expect(request.patchWidth).toBe(80 + request.outsets.left + request.outsets.right);
    expect(request.patchHeight).toBe(80 + request.outsets.top + request.outsets.bottom);
    expect(request.mask?.width).toBe(240);
    expect(request.mask?.height).toBe(80);
    expect(request.mask?.geometry.radii).toEqual([40, 40, 40, 40]);
  });

  it('derives deterministic caps, stretch regions, and shadow outsets', () => {
    const request = resolveShapePatch({
      width: 200,
      height: 100,
      kind: 'roundRect',
      fillColor: '#EAF3FAE8',
      cornerRadius: [20, 30, 40, 10],
      strokeColor: '#FFFFFF',
      strokeWidth: 2,
      shadows: [{ x: 4, y: 8, blur: 12, color: '#00000033' }],
    }, { cacheDir: 'cachefs:/shape-test', renderScale: 2 });

    expect(request.uri).toMatch(/^cachefs:\/shape-test\/.+\.9\.png$/);
    expect(request.caps).toEqual({ left: 30, top: 36, right: 58, bottom: 62 });
    expect(request.patchWidth).toBe(89);
    expect(request.patchHeight).toBe(99);
    expect(request.stretchX).toEqual([30, 31]);
    expect(request.stretchY).toEqual([36, 37]);
    // outsets drive the compiled translation/size offsets: shadow blur 12, offset (4, 8)
    expect(request.outsets).toEqual({ left: 8, top: 4, right: 16, bottom: 20 });

    const repeat = resolveShapePatch({
      width: 200,
      height: 100,
      kind: 'roundRect',
      fillColor: '#EAF3FAE8',
      cornerRadius: [20, 30, 40, 10],
      strokeColor: '#FFFFFF',
      strokeWidth: 2,
      shadows: [{ x: 4, y: 8, blur: 12, color: '#00000033' }],
    }, { cacheDir: 'cachefs:/shape-test', renderScale: 2 });
    expect(repeat.uri).toBe(request.uri);
  });

  it('attaches a mask request only when the style declares mask: true', () => {
    const fields = {
      width: 200,
      height: 100,
      kind: 'roundRect' as const,
      cornerRadius: [20, 30, 40, 10] as [number, number, number, number],
      fillColor: '#EAF3FAE8',
    };

    // Sized but unflagged: no mask artifact.
    const unflagged = resolveShapePatch(fields, { cacheDir: 'cachefs:/shape-test', renderScale: 2 });
    expect(unflagged.mask).toBeUndefined();

    const flagged = resolveShapePatch({ ...fields, mask: true }, { cacheDir: 'cachefs:/shape-test', renderScale: 2 });
    expect(flagged.mask).toBeDefined();
    expect(flagged.mask!.uri).toBe(`cachefs:/shape-test/${flagged.mask!.cacheKey}.png`);
    expect(flagged.mask!.cacheKey).toMatch(/^mask-v2-[a-z0-9]+-[a-z0-9]+$/);
    // Device pixels: reference size and radii scale by renderScale.
    expect(flagged.mask!.width).toBe(400);
    expect(flagged.mask!.height).toBe(200);
    expect(flagged.mask!.geometry.radii).toEqual([40, 60, 80, 20]);
    // The flag never perturbs the nine-patch artifact itself.
    expect(flagged.uri).toBe(unflagged.uri);
  });

  it('uses Roku-safe cache keys without Float scientific notation', () => {
    const key = stableHash({
      kind: 'roundRect',
      width: 300,
      height: 150,
      cornerRadius: [40, 40, 40, 40],
    });

    expect(key).toBe('ygnn-4c437');
    expect(key).toMatch(/^[a-z0-9]+-[a-z0-9]+$/);
    expect(key).not.toMatch(/[+.]/);
    expect(stableHash({ b: 2, a: 1 })).toBe(stableHash({ a: 1, b: 2 }));
  });

  it('gives exact-size masks distinct keys when nine-patch geometry is reusable', () => {
    const portrait = resolveShapePatch({
      width: 560,
      height: 720,
      cornerRadius: 36,
      fillColor: '#FFFFFFFF',
      mask: true,
    }, { cacheDir: 'cachefs:/shape-test' });
    const editorial = resolveShapePatch({
      width: 1120,
      height: 570,
      cornerRadius: 36,
      fillColor: '#FFFFFFFF',
      mask: true,
    }, { cacheDir: 'cachefs:/shape-test' });

    // The nine-patch is intentionally reusable because its caps and paint are
    // identical; the full-size alpha masks must never overwrite each other.
    expect(editorial.cacheKey).toBe(portrait.cacheKey);
    expect(editorial.mask!.cacheKey).not.toBe(portrait.mask!.cacheKey);
    expect(editorial.mask!.uri).not.toBe(portrait.mask!.uri);
    expect(editorial.mask).toMatchObject({ width: 1120, height: 570 });
    expect(portrait.mask).toMatchObject({ width: 560, height: 720 });
  });

  it('attaches no mask request when mask: true has no reference size', () => {
    const request = resolveShapePatch({
      mask: true,
      kind: 'roundRect',
      cornerRadius: 8,
      fillColor: '#FFFFFF',
    }, { cacheDir: 'cachefs:/shape-test' });

    expect(request.mask).toBeUndefined();
  });

  it('resolves app-config shape styles before applying renderer defaults', () => {
    const spec = resolveShapeSpecFields({ shapeStyleKey: 'shapes.primary' }, {
      resolveStyle: key => key === 'shapes.primary'
        ? {
          fillColor: '#EAF3FAE8',
          cornerRadius: 'pill',
          strokeColor: '#FFFFFF',
          strokeWidth: 2,
          shadows: [{ x: 1, y: 2, blur: 3, color: '#00000033' }],
        }
        : undefined,
    });

    expect(spec).toMatchObject({
      kind: 'roundRect',
      fillColor: '#EAF3FAE8',
      cornerRadius: 'pill',
      strokeColor: '#FFFFFF',
      strokeWidth: 2,
      shapeStyleKey: 'shapes.primary',
    });
    expect(spec.shadows).toEqual([{ inset: false, x: 1, y: 2, blur: 3, spread: 0, color: '#00000033' }]);
  });

  it('lets explicit shape fields override app-config shape styles', () => {
    const spec = resolveShapeSpecFields({
      shapeStyleKey: 'shapes.primary',
      fillColor: '#111111',
      cornerRadius: 8,
      strokeWidth: 0,
    }, {
      resolveStyle: () => ({
        fillColor: '#EAF3FAE8',
        cornerRadius: 'pill',
        strokeWidth: 2,
      }),
    });

    expect(spec.fillColor).toBe('#111111');
    expect(spec.cornerRadius).toBe(8);
    expect(spec.strokeWidth).toBe(0);
  });
});
