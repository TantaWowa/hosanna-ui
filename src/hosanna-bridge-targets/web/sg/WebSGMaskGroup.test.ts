/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, beforeAll, beforeEach, expect } from 'vitest';
import { addWebGlobals } from './sg-global-functions-web';
import { WebSGMaskGroup } from './WebSGMaskGroup';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';

describe('WebSGMaskGroup', () => {
  beforeAll(() => {
    addWebGlobals();
  });

  beforeEach(() => {
    (globalThis as any).SetGlobalAA({});
    _resetCachedDpiScale();
  });

  it('keeps mask group dimensions and mask CSS aligned with DPI-scaled containers', () => {
    (globalThis as any).SetGlobalAA({ __hs_dpi_scale: 2 });
    _resetCachedDpiScale();

    const maskGroup = new WebSGMaskGroup();
    maskGroup.maskUri = 'pkg:/images/mask.png';
    maskGroup.maskSize = [100, 50];
    maskGroup.maskOffset = [5, 7];
    maskGroup.render();

    expect(maskGroup.div!.style.width).toBe('200px');
    expect(maskGroup.div!.style.height).toBe('100px');
    expect(maskGroup.div!.style.maskSize).toBe('200px 100px');
    expect(maskGroup.div!.style.maskPosition).toBe('10px 14px');
  });

  it('falls back to intrinsic bitmap size when maskSize is unset (Roku parity)', () => {
    const maskGroup = new WebSGMaskGroup();
    maskGroup.maskUri = 'pkg:/images/mask.png';
    maskGroup.render();

    // Bitmap dimensions unknown yet: cover the window with the natural size
    // instead of the previous `0px 0px` which masked everything out.
    expect(maskGroup.div!.style.maskSize).toBe('auto auto');
    expect(maskGroup.div!.style.maskRepeat).toBe('no-repeat');
  });

  it('uses loaded mask bitmap dimensions for a zero maskSize axis', () => {
    const maskGroup = new WebSGMaskGroup();
    maskGroup.maskUri = 'pkg:/images/mask.png';
    maskGroup.maskSize = [100, 0];
    (maskGroup as any).maskBitmapWidth = 80;
    (maskGroup as any).maskBitmapHeight = 40;
    maskGroup.render();

    expect(maskGroup.div!.style.maskSize).toBe('100px 40px');
    expect(maskGroup.div!.style.width).toBe('100px');
    expect(maskGroup.div!.style.height).toBe('40px');
  });

  it('resolves @res in maskUri like posters do', () => {
    const maskGroup = new WebSGMaskGroup();
    maskGroup.maskUri = 'pkg:/images/mask@res.png';
    maskGroup.maskSize = [10, 10];
    maskGroup.render();

    expect(maskGroup.div!.style.maskImage).toBe('url(images/mask-fhd.png)');
  });

  describe('shape masks', () => {
    function installShapeStyles(shapes: Record<string, unknown>) {
      (globalThis as any).SetGlobalAA({
        __hs_container: {
          appConfig: {
            get: (key: string) => shapes[key],
          },
        },
      });
    }

    it('applies shapeStyle as a clip-path and skips the bitmap mask', () => {
      installShapeStyles({ 'theme.compiledShapes.card': { cornerRadius: 12 } });

      const maskGroup = new WebSGMaskGroup();
      maskGroup.shapeStyle = 'card';
      maskGroup.maskUri = 'pkg:/images/mask.png';
      maskGroup.maskSize = [100, 50];
      maskGroup.render();

      expect(maskGroup.div!.style.clipPath).toBe('inset(0px 0px 0px 0px round 12px 12px 12px 12px)');
      expect(maskGroup.div!.style.maskImage).toBe('');
      expect(maskGroup.div!.style.width).toBe('100px');
      expect(maskGroup.div!.style.height).toBe('50px');
    });

    it('scales radii and offsets by the DPI scale', () => {
      (globalThis as any).SetGlobalAA({
        __hs_dpi_scale: 2,
        __hs_container: {
          appConfig: {
            get: (key: string) => key === 'theme.compiledShapes.card' ? { cornerRadius: 8 } : undefined,
          },
        },
      });
      _resetCachedDpiScale();

      const maskGroup = new WebSGMaskGroup();
      maskGroup.shapeStyle = 'card';
      maskGroup.maskSize = [100, 50];
      maskGroup.render();

      expect(maskGroup.div!.style.clipPath).toBe('inset(0px 0px 0px 0px round 16px 16px 16px 16px)');
    });

    it("resolves 'pill' against the mask rect (circle on a square)", () => {
      installShapeStyles({ 'theme.compiledShapes.avatar': { cornerRadius: 'pill' } });

      const maskGroup = new WebSGMaskGroup();
      maskGroup.shapeStyle = 'avatar';
      maskGroup.maskSize = [80, 80];
      maskGroup.render();

      expect(maskGroup.div!.style.clipPath).toBe('inset(0px 0px 0px 0px round 40px 40px 40px 40px)');
    });

    it('positions the clip rect at maskOffset inside the element', () => {
      installShapeStyles({ 'theme.compiledShapes.card': { cornerRadius: 4 } });

      const maskGroup = new WebSGMaskGroup();
      maskGroup.shapeStyle = 'card';
      maskGroup.maskSize = [100, 50];
      maskGroup.maskOffset = [10, 5];
      maskGroup.render();

      // Element is sized to the mask rect, so the offset shrinks it from the
      // top-left and extends negative insets on the other edges.
      expect(maskGroup.div!.style.clipPath).toBe('inset(5px -10px -5px 10px round 4px 4px 4px 4px)');
    });

    it('falls back to the bitmap mask when the shape style is missing', () => {
      installShapeStyles({});

      const maskGroup = new WebSGMaskGroup();
      maskGroup.shapeStyle = 'missing';
      maskGroup.maskUri = 'pkg:/images/mask.png';
      maskGroup.maskSize = [100, 50];
      maskGroup.render();

      expect(maskGroup.div!.style.clipPath).toBe('');
      expect(maskGroup.div!.style.maskImage).toContain('mask.png');
    });

    it('clears the clip-path when shapeStyle is removed', () => {
      installShapeStyles({ 'theme.compiledShapes.card': { cornerRadius: 12 } });

      const maskGroup = new WebSGMaskGroup();
      maskGroup.shapeStyle = 'card';
      maskGroup.maskSize = [100, 50];
      maskGroup.render();
      expect(maskGroup.div!.style.clipPath).not.toBe('');

      maskGroup.shapeStyle = undefined;
      maskGroup.render();
      expect(maskGroup.div!.style.clipPath).toBe('');
    });
  });
});
