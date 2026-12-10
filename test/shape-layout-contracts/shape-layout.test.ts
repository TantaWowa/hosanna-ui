import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISGNPoster, ISGNShape } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { BaseAppInitializer } from '@hs-src/hosanna-ui/targets/common/app/AppInitializer';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { ShapeView } from '@hs-src/hosanna-ui/views/primitives/Shape';

function createShape() {
  vi.stubGlobal('__ROKU__', true);
  const renderer = {
    width: 0,
    height: 0,
    translation: [0, 0],
    update(fields: Record<string, unknown>) { Object.assign(this, fields); },
  } as unknown as ISGNPoster;
  const appConfig = new AppConfig();
  appConfig.setConfig({ theme: { compiledShapes: {
    normal: { uri: 'pkg:/normal.9.png', sizeOffset: [16, 16], translationOffset: [-8, -4] },
    focused: { uri: 'pkg:/focused.9.png', sizeOffset: [16, 16], translationOffset: [-8, -4] },
    plain: { uri: 'pkg:/plain.9.png', sizeOffset: [0, 0], translationOffset: [0, 0] },
  } } });
  const view = new ShapeView();
  Object.defineProperty(view, '_renderer', { value: renderer, configurable: true });
  Object.defineProperty(view, 'appConfig', { value: appConfig });
  view.width = 182;
  view.height = 64;
  view.shapeStyleKey = 'normal';
  return { view, renderer };
}

describe('Roku Shape layout bounds', () => {
  let previousGlobalAA: ReturnType<typeof GetGlobalAA>;

  beforeEach(() => {
    previousGlobalAA = GetGlobalAA();
    addWebGlobals();
    SetGlobalAA({});
    new BaseAppInitializer().createIOCContainer();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    SetGlobalAA(previousGlobalAA);
  });

  it('preserves the surface and asymmetric shadow bounds on its first parent layout', () => {
    const { view, renderer } = createShape();
    view.layoutAt(120, 40, 1920, 1080);
    expect([view.calculatedX, view.calculatedY]).toEqual([120, 40]);
    expect([renderer.width, renderer.height]).toEqual([198, 80]);
    expect(renderer.translation).toEqual([112, 36]);
    expect([renderer.loadWidth, renderer.loadHeight]).toEqual([198, 80]);
  });

  it('keeps compiled outsets after native layout state applies logical dimensions', () => {
    const { view, renderer } = createShape();
    view.translation = [120, 40];
    view.applyLayoutStateToNativeRenderer({ width: 182, height: 64, translation: [120, 40] });
    expect([renderer.width, renderer.height]).toEqual([198, 80]);
    expect(renderer.translation).toEqual([112, 36]);
  });

  it('keeps the group-assigned position through focus, blur and repeated layout', () => {
    const { view, renderer } = createShape();
    view.translation = [500, 300];
    view.layoutAt(120, 40, 1920, 1080);
    for (const style of ['focused', 'normal', 'focused', 'normal']) {
      view.shapeStyleKey = style;
      view.render({ shapeStyleKey: style });
      view.applyLayoutStateToNativeRenderer({ opacity: 1 });
      view.layoutAt(120, 40, 1920, 1080);
      expect(renderer.uri).toBe(`pkg:/${style}.9.png`);
      expect([renderer.width, renderer.height]).toEqual([198, 80]);
      expect(renderer.translation).toEqual([112, 36]);
      expect(view._rendereredTranslation).toEqual([120, 40]);
    }
  });

  it('resizes and restores the surface without accumulating shadow offsets', () => {
    const { view, renderer } = createShape();
    for (const [width, height, x, y] of [[182, 64, 120, 40], [320, 96, 240, 100], [182, 64, 120, 40]]) {
      view.width = width;
      view.height = height;
      view.calculatedWidth = width;
      view.calculatedHeight = height;
      view.layoutAt(x, y, 1920, 1080);
      view.render({ width, height });
      expect([renderer.width, renderer.height]).toEqual([width + 16, height + 16]);
      expect(renderer.translation).toEqual([x - 8, y - 4]);
      expect([view.calculatedWidth, view.calculatedHeight]).toEqual([width, height]);
    }
  });

  it('uses measured dimensions when a parent supplies a constrained size', () => {
    const { view, renderer } = createShape();
    view.calculatedWidth = 240;
    view.calculatedHeight = 80;
    view.layoutAt(72, 28, 1920, 1080);
    expect([renderer.width, renderer.height]).toEqual([256, 96]);
    expect(renderer.translation).toEqual([64, 24]);
  });

  it('preserves zero-outset shapes', () => {
    const { view, renderer } = createShape();
    view.shapeStyleKey = 'plain';
    view.layoutAt(120, 40, 1920, 1080);
    expect([renderer.width, renderer.height]).toEqual([182, 64]);
    expect(renderer.translation).toEqual([120, 40]);
  });

  it('leaves non-Roku shape layout on the native hs_shape renderer', () => {
    const { view } = createShape();
    vi.stubGlobal('__ROKU__', false);
    const renderer = {
      width: 0, height: 0, translation: [0, 0],
      update(fields: Record<string, unknown>) { Object.assign(this, fields); },
    } as unknown as ISGNShape;
    Object.defineProperty(view, '_renderer', { value: renderer });
    view.render({ shapeStyleKey: 'normal' });
    view.layoutAt(120, 40, 1920, 1080);
    expect(renderer.shapeStyleKey).toBe('normal');
    expect([renderer.width, renderer.height]).toEqual([182, 64]);
    expect(renderer.translation).toEqual([120, 40]);
  });
});
