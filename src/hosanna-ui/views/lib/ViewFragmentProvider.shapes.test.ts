/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi, beforeAll, afterEach } from 'vitest';

declare global {
  function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T;
}
global.hs_resolveAsyncFunctionPointer = vi.fn((ptr: any) => {
  return typeof ptr === 'function' ? ptr : () => { };
}) as typeof globalThis.hs_resolveAsyncFunctionPointer;
import { AppConfig } from './AppConfig';
import { ViewFragmentProvider } from './ViewFragmentProvider';
import { ViewStatus } from '../../hosanna-api';
import { applyDataMap } from '../../lib/FragmentUtils';
import { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { prepareUITestEnv } from '../../lib/test-utils';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';

/**
 * Audit regression tests for the style-only theme.compiledShapes pipeline
 * (commit 2797d9561): fragment hydration racing shape compilation, and
 * status-driven Poster geometry updates on Roku.
 */
describe('ViewFragmentProvider shape pipeline', () => {
  let appConfig: AppConfig;
  let viewProvider: ViewFragmentProvider;

  beforeAll(() => {
    const mockHosannaDevice = {
      resolutionInfo: {
        suffix: 'fhd',
        scale: 1.0,
        width: 1920,
        height: 1080,
      }
    };
    prepareUITestEnv({
      __hs_container: {
        hosannaDevice: mockHosannaDevice as any,
        fontManager: { getFontWithKey: vi.fn(), getSimpleLabelFontInfoWithKey: vi.fn() },
      },
      __hs_ioc: {
        resolve: vi.fn().mockImplementation((key: string) => {
          if (key === 'hosannaDevice') return mockHosannaDevice;
          return undefined;
        })
      }
    });

    global.CreateObject = vi.fn().mockImplementation((type: string, name: string) => {
      if (type === 'roSGNode' && name === 'Group') {
        const node: any = {
          update: vi.fn().mockImplementation(function (this: any, style: any) {
            Object.assign(this, style);
            if (style.children) {
              this.children = structuredClone(style.children);
              const addTraversal = (n: any) => {
                n.setField = (field: string, value: unknown) => { n[field] = value; };
                n.getChildCount = () => (Array.isArray(n.children) ? n.children.length : 0);
                n.getChildren = (_count = -1, _index = 0) => {
                  if (!Array.isArray(n.children)) return [];
                  n.children.forEach((c: any) => c && typeof c === 'object' && addTraversal(c));
                  return n.children;
                };
                if (typeof n.update !== 'function') {
                  n.update = function (this: any, fields: any) {
                    Object.assign(this, fields);
                  };
                }
                return n;
              };
              addTraversal(this);
              (this.children || []).forEach((c: any) => addTraversal(c));
            }
          }),
          findNode: vi.fn(),
          appendChild: vi.fn(),
          getParent: vi.fn(),
          isSameNode: vi.fn(),
          id: '',
        };
        return node as ISGNGroup;
      }
      return {};
    });
  });

  beforeEach(() => {
    (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
    appConfig = new AppConfig();
    viewProvider = new ViewFragmentProvider();
    (viewProvider as any).fontManager = new FontManager();
    (viewProvider as any).appConfig = appConfig;
    (viewProvider as any).fragmentHolder = { appendChild: vi.fn(), isSameNode: vi.fn() } as any;
  });

  afterEach(() => {
    (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = undefined;
  });

  it('preserves shadow outsets when data rebinds a Roku shape size and position', () => {
    const style = shapeFragmentStyle();
    Object.assign(style.views.base[0], {
      width: '${data.size}', height: '${data.size}', translation: '${data.position}',
    });
    appConfig.setConfig({
      theme: { compiledShapes: {
        cardBackground: { uri: 'cachefs:/arrow.9.png', translationOffset: [-14, -6], sizeOffset: [28, 28] },
      } },
      arrowProof: { ...style, $supportsDataMap: true },
    });
    const fragment = viewProvider.getViewFragmentByStyleKey('arrowProof');
    const arrow = fragment.viewsById.background;
    applyDataMap(fragment, { size: 56, position: [300, 300] });
    expect(arrow).toMatchObject({ width: 84, height: 84, loadWidth: 84, loadHeight: 84, translation: [286, 294] });
    applyDataMap(fragment, { size: 72, position: [400, 500] });
    expect(arrow).toMatchObject({ width: 100, height: 100, loadWidth: 100, loadHeight: 100, translation: [386, 494] });
    applyDataMap(fragment, { size: 56, position: [300, 300] });
    expect(arrow).toMatchObject({ width: 84, height: 84, translation: [286, 294] });
  });

  it('keeps data-bound geometry through focus, blur, overrides, and pooled rebinding', () => {
    const style = shapeFragmentStyle();
    Object.assign(style.views.base[0], {
      width: '${data.width}', height: '${data.height}', translation: '${data.position}',
    });
    style.views.focused = { background: { shapeStyleKey: 'focusBackground' } };
    style.views.normal = { background: { shapeStyleKey: 'cardBackground' } };
    (style.views as any).selected = { background: { width: 200 } };
    appConfig.setConfig({ theme: { compiledShapes: COMPILED }, boundBadge: { ...style, $supportsDataMap: true } });
    const fragment = viewProvider.getViewFragmentByStyleKey('boundBadge');
    const node = fragment.viewsById.background;
    applyDataMap(fragment, { width: 48, height: 56, position: [32, 40] });
    for (let i = 0; i < 3; i++) {
      viewProvider.applyViewStatus(fragment, ViewStatus.Focused);
      expect(node).toMatchObject({ width: 58, height: 66, loadWidth: 58, loadHeight: 66, translation: [27, 35] });
      viewProvider.applyViewStatus(fragment, ViewStatus.Selected);
      expect(node).toMatchObject({ width: 210, height: 66, translation: [27, 35] });
      viewProvider.applyViewStatus(fragment, ViewStatus.Normal);
      expect(node).toMatchObject({ width: 72, height: 80, loadWidth: 72, loadHeight: 80, translation: [24, 36] });
    }
    viewProvider.releaseFragment(fragment);
    const reused = viewProvider.getViewFragmentByStyleKey('boundBadge');
    expect(reused).toBe(fragment);
    applyDataMap(reused, { width: 72, height: 80, position: [100, 120] });
    viewProvider.applyViewStatus(reused, ViewStatus.Focused);
    expect(node).toMatchObject({ width: 82, height: 90, loadWidth: 82, loadHeight: 90, translation: [95, 115] });
    const other = viewProvider.getViewFragmentByStyleKey('boundBadge');
    applyDataMap(other, { width: 24, height: 32, position: [10, 20] });
    viewProvider.applyViewStatus(other, ViewStatus.Focused);
    expect(other.viewsById.background).toMatchObject({ width: 34, height: 42, translation: [5, 15] });
    expect(node).toMatchObject({ width: 82, height: 90, translation: [95, 115] });
  });

  it('uses current shape outsets for function bindings after a focused-style swap', () => {
    const style = shapeFragmentStyle();
    style.views.focused = { background: { shapeStyleKey: 'focusBackground' } };
    appConfig.setConfig({ theme: { compiledShapes: COMPILED }, arrowProof: { ...style, $supportsDataMap: true } });
    const fragment = viewProvider.getViewFragmentByStyleKey('arrowProof');
    fragment.dataMap = {
      view: {}, data: {},
      fn: { background: {
        width: { funcName: 'size', args: [] }, height: { funcName: 'size', args: [] },
        translation: { funcName: 'position', args: [] },
      } },
    };
    fragment.dataMapBindingViewIds = ['background'];
    fragment.dataMapViewsById = { background: fragment.viewsById.background };
    fragment.specificViewCallbacks = { size: content => content.size, position: content => content.position };
    applyDataMap(fragment, { size: 56, position: [300, 300] });
    expect(fragment.viewsById.background).toMatchObject({ width: 80, height: 80, translation: [292, 296] });
    viewProvider.applyViewStatus(fragment, ViewStatus.Focused);
    expect(fragment.viewsById.background).toMatchObject({ width: 66, height: 66, translation: [295, 295] });
    applyDataMap(fragment, { size: 56, position: [300, 300] });
    expect(fragment.viewsById.background).toMatchObject({ width: 66, height: 66, loadWidth: 66, loadHeight: 66, translation: [295, 295] });
    const other = viewProvider.getViewFragmentByStyleKey('arrowProof');
    expect(other.viewsById.background).toMatchObject({ width: 144, height: 88, translation: [2, 16] });
  });

  const COMPILED = {
    cardBackground: {
      uri: 'cachefs:/hosanna-shapes/card.9.png',
      translationOffset: [-8, -4],
      sizeOffset: [24, 24],
    },
    focusBackground: {
      uri: 'cachefs:/hosanna-shapes/focus.9.png',
      translationOffset: [-5, -5],
      sizeOffset: [10, 10],
    },
  };

  function shapeFragmentStyle() {
    return {
      views: {
        base: [
          {
            id: 'background',
            subType: 'hs_shape',
            width: 120,
            height: 64,
            translation: [10, 20],
            shapeStyleKey: 'cardBackground',
          },
        ],
        normal: {},
        focused: {},
      },
    };
  }

  it('binds dynamic shape styles to compiled Posters and preserves geometry across reuse', () => {
    const style = shapeFragmentStyle();
    style.views.base[0].shapeStyleKey = '${data.shape}';
    appConfig.setConfig({ theme: { compiledShapes: COMPILED }, dynamicBadge: { ...style, $supportsDataMap: true } });
    const fragment = viewProvider.getViewFragmentByStyleKey('dynamicBadge');
    const node = fragment.viewsById.background as any;
    expect(node.subType).toBe('Poster');
    expect(node.uri).toBe('');
    applyDataMap(fragment, { shape: 'cardBackground' });
    expect(node).toMatchObject({ uri: COMPILED.cardBackground.uri, width: 144, height: 88, translation: [2, 16] });
    applyDataMap(fragment, { shape: 'focusBackground' });
    expect(node).toMatchObject({ uri: COMPILED.focusBackground.uri, width: 130, height: 74, translation: [5, 15] });
    expect(node.shapeStyleKey).toBeUndefined();
    expect(() => applyDataMap(fragment, { shape: 'missing' })).toThrow("No compiled shape for 'missing'");
    expect(node.uri).toBe(COMPILED.focusBackground.uri);
    viewProvider.releaseFragment(fragment);
    const reused = viewProvider.getViewFragmentByStyleKey('dynamicBadge');
    expect(reused).toBe(fragment);
    applyDataMap(reused, { shape: 'cardBackground' });
    expect(node).toMatchObject({ uri: COMPILED.cardBackground.uri, width: 144, height: 88, translation: [2, 16] });
  });

  it('resolves hs_shape children for fragments created after shapes compile, even when an earlier fragment was created before compilation', () => {
    const styleKey = 'lateCompileStyle';
    // No theme.compiledShapes yet: fragment created before loadShapes() ran.
    appConfig.setConfig({ [styleKey]: shapeFragmentStyle() });

    const early = viewProvider.getViewFragmentByStyleKey(styleKey);
    const earlyChild = (early.view as any).children[0];
    expect(earlyChild.subType).toBe('hs_shape');

    // loadShapes() finishes: compiled shapes stored on the same config.
    appConfig.updateBranch('theme.compiledShapes', COMPILED as any, { merge: false });

    const late = viewProvider.getViewFragmentByStyleKey(styleKey);
    const lateChild = (late.view as any).children[0];
    expect(lateChild.subType).toBe('Poster');
    expect(lateChild.uri).toBe('cachefs:/hosanna-shapes/card.9.png');
    expect(lateChild.width).toBe(144);
    expect(lateChild.height).toBe(88);
    expect(lateChild.translation).toEqual([2, 16]);
  });

  it('discards and rebuilds pooled fragments hydrated before their shapes compiled', () => {
    const styleKey = 'pooledLateStyle';
    // Built and released before loadShapes() populated theme.compiledShapes.
    appConfig.setConfig({ [styleKey]: shapeFragmentStyle() });
    const early = viewProvider.getViewFragmentByStyleKey(styleKey);
    expect((early.view as any).children[0].subType).toBe('hs_shape');
    viewProvider.releaseFragment(early);

    // Shapes compile after the broken instance is already pooled.
    appConfig.updateBranch('theme.compiledShapes', COMPILED as any, { merge: false });

    // Re-acquire must not re-serve the stale pooled hs_shape instance.
    const reused = viewProvider.getViewFragmentByStyleKey(styleKey);
    const reusedChild = (reused.view as any).children[0];
    expect(reusedChild.subType).toBe('Poster');
    expect(reusedChild.uri).toBe('cachefs:/hosanna-shapes/card.9.png');
    expect(reused.id).not.toBe(early.id);
    // The discarded instance is gone from the master index.
    expect((viewProvider as any).allFragmentsById[early.id]).toBeUndefined();
  });

  it('reuses pooled fragments as-is while their shapes are still uncompiled', () => {
    const styleKey = 'pooledStillUncompiled';
    appConfig.setConfig({ [styleKey]: shapeFragmentStyle() });
    const early = viewProvider.getViewFragmentByStyleKey(styleKey);
    viewProvider.releaseFragment(early);

    // No compiled shapes yet: nothing better to serve, so reuse the same instance.
    const reused = viewProvider.getViewFragmentByStyleKey(styleKey);
    expect(reused.id).toBe(early.id);
    expect((reused.view as any).children[0].subType).toBe('hs_shape');
  });

  it('keeps retrying nested unresolved hs_shape children until their styles compile', () => {
    const styleKey = 'nestedLateStyle';
    appConfig.setConfig({
      theme: { compiledShapes: { cardBackground: COMPILED.cardBackground } },
      [styleKey]: {
        views: {
          base: [
            {
              id: 'container',
              subType: 'Group',
              children: [
                { id: 'ok', subType: 'hs_shape', width: 40, height: 40, translation: [0, 0], shapeStyleKey: 'cardBackground' },
                { id: 'missing', subType: 'hs_shape', width: 40, height: 40, translation: [0, 0], shapeStyleKey: 'focusBackground' },
              ],
            },
          ],
          normal: {},
        },
      },
    });

    const first = viewProvider.getViewFragmentByStyleKey(styleKey);
    const firstChildren = (first.view as any).children[0].children;
    expect(firstChildren[0].subType).toBe('Poster');
    expect(firstChildren[1].subType).toBe('hs_shape');

    appConfig.updateBranch('theme.compiledShapes.focusBackground', COMPILED.focusBackground as any, { merge: false });

    const second = viewProvider.getViewFragmentByStyleKey(styleKey);
    const secondChildren = (second.view as any).children[0].children;
    expect(secondChildren[0].subType).toBe('Poster');
    expect(secondChildren[1].subType).toBe('Poster');
    expect(secondChildren[1].uri).toBe('cachefs:/hosanna-shapes/focus.9.png');
  });

  it('treats status width/height as logical shape size when swapping shapeStyleKey on Roku', () => {
    const styleKey = 'statusSwapStyle';
    const style = shapeFragmentStyle();
    (style.views as any).focused = {
      background: { shapeStyleKey: 'focusBackground', width: 300 },
    };
    appConfig.setConfig({
      theme: { compiledShapes: COMPILED },
      [styleKey]: style,
    });

    const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
    const background = (fragment.view as any).children[0];
    viewProvider.applyViewStatus(fragment, ViewStatus.Focused);

    expect(background.uri).toBe('cachefs:/hosanna-shapes/focus.9.png');
    // status width 300 is the logical shape width; the Poster plays the
    // focusBackground sizeOffset on top of it.
    expect(background.width).toBe(310);
    expect(background.height).toBe(74);
    expect(background.loadWidth).toBe(310);
    expect(background.loadHeight).toBe(74);
    expect(background.translation).toEqual([5, 15]);
  });

  it('plays compiled shape offsets onto width/height-only status updates for Roku shape posters', () => {
    const styleKey = 'statusGeometryStyle';
    const style = shapeFragmentStyle();
    (style.views as any).focused = {
      background: { width: 300, translation: [50, 60] },
    };
    appConfig.setConfig({
      theme: { compiledShapes: COMPILED },
      [styleKey]: style,
    });

    const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
    const background = (fragment.view as any).children[0];
    expect(background.subType).toBe('Poster');
    viewProvider.applyViewStatus(fragment, ViewStatus.Focused);

    // The node is a Poster rendering cardBackground: the status geometry is
    // logical shape geometry and must be offset like the base geometry was.
    expect(background.uri).toBe('cachefs:/hosanna-shapes/card.9.png');
    expect(background.width).toBe(324);
    expect(background.height).toBe(88);
    expect(background.translation).toEqual([42, 56]);
  });

  it('uses the shape style applied by an earlier status for later geometry-only status updates', () => {
    const styleKey = 'statusMemoryStyle';
    const style = shapeFragmentStyle();
    (style.views as any).focused = {
      background: { shapeStyleKey: 'focusBackground' },
    };
    (style.views as any).selected = {
      background: { width: 200 },
    };
    appConfig.setConfig({
      theme: { compiledShapes: COMPILED },
      [styleKey]: style,
    });

    const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
    const background = (fragment.view as any).children[0];
    viewProvider.applyViewStatus(fragment, ViewStatus.Focused);
    expect(background.uri).toBe('cachefs:/hosanna-shapes/focus.9.png');

    viewProvider.applyViewStatus(fragment, ViewStatus.Selected);
    // The node still renders focusBackground, so its offsets apply.
    expect(background.uri).toBe('cachefs:/hosanna-shapes/focus.9.png');
    expect(background.width).toBe(210);
    expect(background.height).toBe(74);
  });
});
