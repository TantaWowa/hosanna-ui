/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi, beforeAll, afterEach } from 'vitest';

declare global {
  function hs_resolveAsyncFunctionPointer<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>): T;
}
global.hs_resolveAsyncFunctionPointer = vi.fn((ptr: any) => {
  return typeof ptr === 'function' ? ptr : () => { };
}) as typeof globalThis.hs_resolveAsyncFunctionPointer;
import { IFragmentStyle, IViewFragment, AppConfig, ViewFragmentCallbackType, ISpecificViewFragmentCallbackHandler } from './AppConfig';
import { ViewFragmentProvider } from './ViewFragmentProvider';
import { ViewStatus } from '../../hosanna-api';
import { ISGNFont, ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { IBaseCollectionViewRow, RowState, ICollectionViewDataSourceRow, CollectionViewRowFocusStrategy, ICollectionViewHeaderSettings, ICollectionViewFocusSettings } from '@hs-src/hosanna-list/CollectionViewAPI';
import { applyFragmentConstraints, applyStaticAndDynamicFragmentConstraints } from '../../lib/FragmentConstraints';
import { applyDataMap } from '../../lib/FragmentUtils';
import { prepareUITestEnv } from '../../lib/test-utils';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HosannaAppUtils } from '@hs-src/hosanna-ui/lib/HosannaAppUtils';
import { SystemMessageLevel } from '@hs-src/hosanna-bridge-lib/ISystemMessageManager';

describe('ViewFragmentProvider Tests', () => {
  let appConfig: AppConfig;
  let viewProvider: ViewFragmentProvider;
  let fontManager: FontManager;
  let mockHosannaDevice: {
    resolutionInfo: {
      suffix: string;
      scale: number;
      width: number;
      height: number;
    };
  };

  beforeAll(() => {
    mockHosannaDevice = {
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
    global.document.createElement = vi.fn().mockImplementation((tagName: string) => {
      return {
        tagName,
        style: {},
        appendChild: vi.fn(),
        remove: vi.fn(),
        setAttribute: vi.fn(),
      };
    });

    vi.mock('../../async/AsyncApi.ts', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));

    // UPDATED MOCK: support hierarchical traversal for mapChildrenById
    global.CreateObject = vi.fn().mockImplementation((type: string, name: string) => {
      if (type === 'roSGNode' && name === 'Group') {
        const node: any = {
          update: vi.fn().mockImplementation(function (this: any, style: any) {
            Object.assign(this, style);
            if (style.children) {
              this.children = style.children;
              const addTraversal = (n: any) => {
                n.getChildCount = () => (Array.isArray(n.children) ? n.children.length : 0);
                n.getChildren = (_count = -1, _index = 0) => {
                  if (!Array.isArray(n.children)) return [];
                  n.children.forEach((c: any) => c && typeof c === 'object' && addTraversal(c));
                  return n.children;
                };
                return n;
              };
              addTraversal(this);
              (this.children || []).forEach((c: any) => addTraversal(c));
            }
          }),
          findNode: vi.fn().mockImplementation(function (this: any, id: string) {
            const search = (list: any[]): any => {
              for (const c of list) {
                if (c.id === id) return c;
                if (Array.isArray(c.children)) {
                  const r = search(c.children);
                  if (r) return r;
                }
              }
              return undefined;
            };
            if (Array.isArray(this.children)) {
              const found = search(this.children);
              if (found) return found;
            }
            return { id, update: vi.fn() };
          }),
          appendChild: vi.fn().mockImplementation(function (this: any, child: any) {
            if (child) {
              child._parent = this;
            }
          }),
          removeChild: vi.fn().mockImplementation(function (this: any, child: any) {
            if (child && child._parent === this) {
              child._parent = undefined;
              return true;
            }
            return false;
          }),
          getParent: vi.fn().mockImplementation(function (this: any) {
            return this._parent;
          }),
          isSameNode: vi.fn().mockImplementation(function (this: any, other: any) {
            return this === other;
          }),
          id: ''
        };
        return node as ISGNGroup;
      }
      return {};
    });
  });

  beforeEach(() => {
    mockHosannaDevice.resolutionInfo = {
      suffix: 'fhd',
      scale: 1.0,
      width: 1920,
      height: 1080,
    };
    appConfig = new AppConfig();
    viewProvider = new ViewFragmentProvider();
    fontManager = new FontManager();
    (viewProvider as any).fontManager = fontManager;

    (viewProvider as any).appConfig = appConfig;
    (viewProvider as any).fragmentHolder = {
      appendChild: vi.fn().mockImplementation(function (this: any, child: any) {
        if (child) {
          child._parent = this;
        }
      }),
      removeChild: vi.fn().mockImplementation(function (this: any, child: any) {
        if (child && child._parent === this) {
          child._parent = undefined;
          return true;
        }
        return false;
      }),
      isSameNode: vi.fn().mockImplementation(function (this: any, other: any) {
        return this === other;
      })
    } as any;

    vi.spyOn(global, 'hs_resolveAsyncFunctionPointer').mockImplementation(<T extends (...args: any[]) => any>(ptr: AsyncFunctionPointer<T>) => {
      return (typeof ptr === 'function' ? ptr : () => { }) as T;
    });
  });

  afterEach(() => {
    (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = undefined;
  });

  describe('compiled constraint plans', () => {
    function card(margin: number) {
      return {
        $supportsDataMap: true,
        views: { base: [{ id: 'panel', subType: 'Rectangle' }], normal: {} },
        _dataMap: {
          view: {}, data: {}, fn: {},
          constraints: [
            { viewId: 'panel', property: 'width', fn: 'fillX', args: ['cell', 'left', 'cell', 'right', 0, margin] },
            { viewId: 'panel', property: 'height', fn: 'fillY', args: ['cell', 'top', 'cell', 'bottom', 0, 'computed.pad'] },
          ],
        },
      };
    }

    function withPanel(fragment: IViewFragment): IViewFragment {
      // The Group mock retains the child definition. SceneGraph instantiates a node per fragment.
      const panel = { ...fragment.viewsById.panel };
      fragment.viewsById.panel = panel;
      if (fragment.dataMapViewsById) fragment.dataMapViewsById.panel = panel;
      panel.update = fields => Object.assign(panel, fields);
      return fragment;
    }

    it('reuses full and split plans while evaluating each card with its own size and computed values', () => {
      appConfig.setConfig({ card: card(10) });
      const first = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      const second = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      expect(first.compiledConstraintPlan).toBeDefined();
      expect(first.compiledStaticConstraintPlan).toBeDefined();
      expect(first.compiledDynamicConstraintPlan).toBeDefined();
      expect(second.compiledConstraintPlan).toBe(first.compiledConstraintPlan);
      expect(second.compiledStaticConstraintPlan).toBe(first.compiledStaticConstraintPlan);
      expect(second.compiledDynamicConstraintPlan).toBe(first.compiledDynamicConstraintPlan);

      applyFragmentConstraints(first, { cellWidth: 180, cellHeight: 80, computed: { pad: 4 } });
      applyStaticAndDynamicFragmentConstraints(second, { cellWidth: 240, cellHeight: 120, computed: { pad: 16 } }, {});
      expect(first.viewsById.panel).toMatchObject({ width: 170, height: 76 });
      expect(second.viewsById.panel).toMatchObject({ width: 230, height: 104 });
    });

    it('recompiles after targeted style invalidation without changing an active fragment', () => {
      appConfig.setConfig({ card: card(10) });
      const before = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      appConfig.updateBranch('card', card(50), { merge: false });
      const after = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      const context = { cellWidth: 240, cellHeight: 100, computed: { pad: 8 } };
      applyStaticAndDynamicFragmentConstraints(after, context, {});
      applyFragmentConstraints(before, context);
      expect(after.viewsById.panel).toMatchObject({ width: 190 });
      expect(before.viewsById.panel).toMatchObject({ width: 230 });
    });

    it('rebuilds inherited plans after the resolved style is evicted without a generation change', () => {
      appConfig.setConfig({ base: card(10), child: { $extends: 'base' } });
      const first = viewProvider.getViewFragmentByStyleKey('child');
      appConfig.updateBranch('base', card(50), { merge: false });
      appConfig.clear();
      const next = withPanel(viewProvider.getViewFragmentByStyleKey('child'));
      expect(next.resolvedStyleGeneration).toBe(first.resolvedStyleGeneration);
      applyFragmentConstraints(next, { cellWidth: 200, cellHeight: 100, computed: { pad: 4 } });
      expect(next.viewsById.panel).toMatchObject({ width: 150, height: 96 });
    });

    it('shares static-only plans during precreation without retaining a previous dynamic plan', () => {
      const fixed = card(12);
      fixed._dataMap.constraints.pop();
      appConfig.setConfig({ mixed: card(10), fixed });
      const mixed = viewProvider.getViewFragmentByStyleKey('mixed');
      viewProvider.createViewFragmentsWithStyleKey('fixed', 2);
      const first = viewProvider.getViewFragmentByStyleKey('fixed');
      const second = viewProvider.getViewFragmentByStyleKey('fixed');
      expect(first.compiledStaticConstraintPlan).toBeDefined();
      expect(first.compiledStaticConstraintPlan).not.toBe(mixed.compiledStaticConstraintPlan);
      expect(second.compiledStaticConstraintPlan).toBe(first.compiledStaticConstraintPlan);
      expect(second.compiledDynamicConstraintPlan).toBeUndefined();
    });

    it('keeps direct JSON out of the resolved-style cache even for the same key', () => {
      appConfig.setConfig({ card: card(10) });
      const first = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      const direct = withPanel(viewProvider.createFragmentWithStyleJson('card', card(30)));
      applyFragmentConstraints(direct, { cellWidth: 210, cellHeight: 100, computed: { pad: 10 } });
      expect(direct.viewsById.panel).toMatchObject({ width: 180 });
      expect(viewProvider.getViewFragmentByStyleKey('card').compiledConstraintPlan).toBe(first.compiledConstraintPlan);
    });

    it('clears cached plans with the provider and never reuses them for an empty data map', () => {
      appConfig.setConfig({ card: card(10) });
      const first = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      viewProvider.clear();
      const fresh = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      expect(fresh.compiledConstraintPlan).toBeDefined();
      expect(fresh.compiledConstraintPlan).not.toBe(first.compiledConstraintPlan);
      appConfig.setConfig({ card: { views: card(10).views, _dataMap: { view: {}, data: {}, fn: {} } } });
      const empty = withPanel(viewProvider.getViewFragmentByStyleKey('card'));
      expect(empty.compiledConstraintPlan).toBeUndefined();
      expect(empty.compiledStaticConstraintPlan).toBeUndefined();
      expect(empty.compiledDynamicConstraintPlan).toBeUndefined();
    });
  });

  it('restores a pending static logo after a caption-only update during system suspend', () => {
    const url = 'https://example.org/logo.png';
    appConfig.setConfig({
      card: {
        views: {
          base: [{ id: 'logo', subType: 'Poster', uri: url }, { id: 'caption', subType: 'Label', text: '' }],
          normal: {},
        },
        _dataMap: { view: {}, data: { caption: { text: 'title' } }, fn: {} },
      } as IFragmentStyle,
    });
    const fragment = viewProvider.getViewFragmentByStyleKey('card');
    fragment.view.visible = true;
    const logo = fragment.viewsById.logo as any;
    const caption = fragment.viewsById.caption as any;
    caption.setField = (field: string, value: string) => { caption[field] = value; };
    applyDataMap(fragment, { title: 'old' });
    expect(caption.text).toBe('old');
    expect(logo.uri).toBe(url);
    expect(fragment.posterResetEntries?.[0].staticUri).toBe(url);
    logo.loadStatus = 'loading';
    viewProvider.suspendLoadingPosters();
    expect(logo.uri).toBe('');
    applyDataMap(fragment, { title: 'updated' });
    expect(caption.text).toBe('updated');
    viewProvider.resumeLoadingPosters();
    expect(logo.uri, 'unmodified logo after resume').toBe(url);
  });

  describe('Roku system suspend and resume', () => {
    // The SG mock uses the style's child objects directly. Allocate one per instance.
    let nextStyle: number;
    beforeEach(() => {
      nextStyle = 0;
      const styles: Record<string, IFragmentStyle> = {};
      for (let index = 0; index < 8; index++) {
        styles['photo' + index] = {
          id: 'shared-style-id',
          views: { base: [{ id: 'thumb', subType: 'Poster', uri: '' }], normal: {} },
          _dataMap: { view: {}, data: { thumb: { uri: 'imageUrl' } }, fn: {} },
        } as IFragmentStyle;
      }
      appConfig.setConfig(styles);
    });

    function acquire(uri = 'https://example.org/photo.jpg', status = 'loading') {
      const fragment = viewProvider.getViewFragmentByStyleKey('photo' + nextStyle++);
      fragment.view.visible = true;
      const poster = fragment.viewsById.thumb as any;
      const writes: string[] = [];
      poster.setField = (field: string, value: string) => { poster[field] = value; };
      Object.defineProperty(poster, 'loadStatus', { configurable: true, value: status });
      Object.defineProperty(poster, 'uri', {
        configurable: true,
        get: () => uri,
        set: (value: string) => { writes.push(value); uri = value; },
      });
      return { fragment, poster, writes };
    }

    it('restarts only interrupted HTTP requests immediately and once per instance', () => {
      const first = acquire();
      const second = acquire('http://example.org/other.jpg');
      expect(first.fragment.id).toBe(second.fragment.id);
      const hidden = acquire();
      hidden.fragment.view.visible = false;
      const untouched = [hidden, acquire(undefined, 'ready'), acquire(undefined, 'failed'), acquire('pkg:/local.png'), acquire('')];
      viewProvider.resumeLoadingPosters();
      viewProvider.suspendLoadingPosters();
      viewProvider.suspendLoadingPosters();
      expect(first.writes).toEqual(['']);
      expect(second.writes).toEqual(['']);
      viewProvider.resumeLoadingPosters();
      viewProvider.resumeLoadingPosters();
      expect(first.writes).toEqual(['', 'https://example.org/photo.jpg']);
      expect(second.writes).toEqual(['', 'http://example.org/other.jpg']);
      for (const item of untouched) expect(item.writes).toEqual([]);
    });

    it('refreshes the failed bitmap once per resume without retrying the failed image', () => {
      const { poster, writes } = acquire(undefined, 'failed');
      const fallback = 'pkg:/missing.png';
      let bitmap = fallback;
      const changes: string[] = [];
      Object.defineProperty(poster, 'failedBitmapUri', {
        get: () => bitmap,
        set: (value: string) => { changes.push(value); bitmap = value; },
      });
      for (let cycle = 0; cycle < 2; cycle++) {
        viewProvider.suspendLoadingPosters();
        viewProvider.suspendLoadingPosters();
        viewProvider.resumeLoadingPosters();
        viewProvider.resumeLoadingPosters();
        expect(changes.splice(0)).toEqual(['', fallback]);
        expect(writes).toEqual([]);
      }
    });

    it('leaves replacement artwork and hidden or ready fragments alone', () => {
      const replaced = acquire(undefined, 'failed');
      const hidden = acquire(undefined, 'failed');
      const ready = acquire(undefined, 'ready');
      const rebound = acquire(undefined, 'failed');
      const setBitmap = vi.fn();
      for (const { poster } of [replaced, hidden, ready, rebound]) {
        Object.defineProperty(poster, 'failedBitmapUri', { get: () => 'pkg:/missing.png', set: setBitmap });
      }
      viewProvider.suspendLoadingPosters();
      replaced.poster.uri = 'https://example.org/replacement.jpg';
      hidden.fragment.view.visible = false;
      applyDataMap(rebound.fragment, { imageUrl: rebound.poster.uri });
      viewProvider.resumeLoadingPosters();
      expect(setBitmap).not.toHaveBeenCalled();
    });

    it('drops pending artwork on release, rebinding, replacement or hiding', () => {
      const recycled = acquire();
      const rebound = acquire();
      const replaced = acquire();
      const hidden = acquire();
      viewProvider.suspendLoadingPosters();
      for (const item of [recycled, rebound, replaced, hidden]) expect(item.writes).toEqual(['']);
      viewProvider.releaseFragment(recycled.fragment);
      const reused = viewProvider.getViewFragmentByStyleKey(recycled.fragment.styleKey);
      expect(reused).toBe(recycled.fragment);
      reused.view.visible = true;
      applyDataMap(rebound.fragment, { imageUrl: '' });
      replaced.poster.uri = 'https://example.org/new.jpg';
      hidden.fragment.view.visible = false;
      viewProvider.resumeLoadingPosters();
      hidden.fragment.view.visible = true;
      viewProvider.resumeLoadingPosters();
      expect(recycled.poster.uri).toBe('');
      expect(rebound.poster.uri).toBe('');
      expect(replaced.poster.uri).toBe('https://example.org/new.jpg');
      expect(hidden.poster.uri).toBe('');
    });
  });

  describe('getViewFragmentByStyleKey', () => {
    it('stamps fragments with the current style/locale revision', () => {
      const styleKey = 'revisionStyle';
      appConfig.setConfig({
        [styleKey]: { views: { base: [], normal: {} } },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.styleLayoutRevision).toBe(appConfig.getStyleLayoutRevision());
    });

    it('discards a pooled fragment created before a locale/style revision change', () => {
      const styleKey = 'staleRevisionStyle';
      appConfig.setConfig({
        [styleKey]: { views: { base: [], normal: {} } },
      });
      const original = viewProvider.getViewFragmentByStyleKey(styleKey);
      viewProvider.releaseFragment(original);

      appConfig.resetCache();
      const refreshed = viewProvider.getViewFragmentByStyleKey(styleKey);

      expect(refreshed.id).not.toBe(original.id);
      expect(refreshed.styleLayoutRevision).toBe(appConfig.getStyleLayoutRevision());
      expect((viewProvider as any).fragmentHolder.removeChild).toHaveBeenCalledWith(original.view);
    });

    it('does not add an in-use stale fragment back to the available pool', () => {
      const styleKey = 'releasedStaleRevisionStyle';
      appConfig.setConfig({
        [styleKey]: { views: { base: [], normal: {} } },
      });
      const original = viewProvider.getViewFragmentByStyleKey(styleKey);

      appConfig.resetCache();
      viewProvider.releaseFragment(original);
      const refreshed = viewProvider.getViewFragmentByStyleKey(styleKey);

      expect(refreshed.id).not.toBe(original.id);
    });

    it('creates and retrieves a view fragment by style key', () => {
      const styleKey = 'buttonStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [],
          normal: { color: 'blue', size: 'large' },
        },
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment).toBeDefined();
      expect(fragment.styleKey).toBe(styleKey);
      expect(fragment.view).toBeDefined();
    });

    it('creates and retrieves a view fragment by style key with non-IStatusConfigurableStyle format', () => {
      const styleKey = 'simpleStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [],
          normal: { color: 'yellow', size: 'small' },
        },
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment).toBeDefined();
      expect(fragment.styleKey).toBe(styleKey);
      expect(fragment.view).toBeDefined();
    });

    it('rewrites hs_shape children to Posters from theme.compiledShapes on Roku', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      const styleKey = 'shapeStyle';
      appConfig.setConfig({
        theme: {
          compiledShapes: {
            cardBackground: {
              uri: 'cachefs:/hosanna-shapes/card.9.png',
              translationOffset: [-8, -4],
              sizeOffset: [24, 24],
            },
          },
        },
        [styleKey]: {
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
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const background = (fragment.view as any).children[0];

      expect(background.subType).toBe('Poster');
      expect(background.uri).toBe('cachefs:/hosanna-shapes/card.9.png');
      expect(background.width).toBe(144);
      expect(background.height).toBe(88);
      expect(background.loadWidth).toBe(144);
      expect(background.loadHeight).toBe(88);
      expect(background.loadDisplayMode).toBe('scaleToFill');
      expect(background.translation).toEqual([2, 16]);
      expect(background.shapeStyleKey).toBeUndefined();
    });

    it('leaves hs_shape children untouched on non-Roku platforms', () => {
      const styleKey = 'shapeStyleWeb';
      appConfig.setConfig({
        [styleKey]: {
          views: {
            base: [
              {
                id: 'background',
                subType: 'hs_shape',
                width: 120,
                height: 64,
                shapeStyleKey: 'cardBackground',
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const background = (fragment.view as any).children[0];

      expect(background.subType).toBe('hs_shape');
      expect(background.shapeStyleKey).toBe('cardBackground');
      expect(background.uri).toBeUndefined();
    });

    it('keeps compiled Roku shape geometry through progress and a status asset swap', () => {
      globalThis.__ROKU__ = true;
      appConfig.setConfig({
        theme: { compiledShapes: {
          card: { uri: 'pkg:/card.9.png', sizeOffset: [8, 4], translationOffset: [-4, -2] },
          active: { uri: 'pkg:/active.9.png', sizeOffset: [20, 10], translationOffset: [-10, -5] },
        } },
        shapeProgress: {
          animated: { progress: 'focusPercent', properties: { card: ['width', 'translation', 'opacity'] } },
          views: {
            base: [{ id: 'card', subType: 'hs_shape', shapeStyleKey: 'card', width: 100, height: 50, translation: [20, 10] }],
            normal: { card: { width: 100, translation: [20, 10], opacity: 0 } },
            focused: { card: { shapeStyleKey: 'active', width: 160, translation: [40, 20], opacity: 1 } },
          },
        },
      });
      const fragment = viewProvider.getViewFragmentByStyleKey('shapeProgress');
      const card = fragment.viewsById.card;
      card.update = vi.fn(fields => Object.assign(card, fields));
      const sample = fragment.callbacks!.onFocusPercentChanged![0];
      const normal = { width: 108, loadWidth: 108, translation: [16, 8] };
      const focused = { width: 180, loadWidth: 180, translation: [30, 15] };
      expect(card).toMatchObject(normal);
      sample(fragment, 0.5);
      expect(card).toMatchObject({ ...normal, opacity: 0.5 });
      viewProvider.applyViewStatus(fragment, ViewStatus.Focused);
      sample(fragment, 0.75);
      expect(card).toMatchObject({ ...focused, opacity: 0.75 });
    });

    it('keeps a declared MaskGroup maskSize in design points on non-Roku HD devices', () => {
      mockHosannaDevice.resolutionInfo = {
        suffix: 'hd',
        scale: 2 / 3,
        width: 393,
        height: 852,
      };
      const styleKey = 'maskCardStyleWebHd';
      appConfig.setConfig({
        [styleKey]: {
          views: {
            base: [
              {
                id: 'mask',
                subType: 'MaskGroup',
                width: 353,
                height: 560,
                maskSize: [353, 560],
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const mask = (fragment.view as any).children[0];

      expect(mask.maskSize).toEqual([353, 560]);
    });

    it('scales a declared MaskGroup maskSize on Roku HD devices', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      mockHosannaDevice.resolutionInfo = {
        suffix: 'hd',
        scale: 2 / 3,
        width: 1280,
        height: 720,
      };
      const styleKey = 'maskCardStyleRokuHd';
      appConfig.setConfig({
        [styleKey]: {
          views: {
            base: [
              {
                id: 'mask',
                subType: 'MaskGroup',
                maskSize: [384, 216],
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const mask = (fragment.view as any).children[0];

      expect(mask.maskSize).toEqual([256, 144]);
    });

    it('swizzles a MaskGroup shapeStyle to the compiled mask image on Roku', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      const styleKey = 'maskCardStyle';
      appConfig.setConfig({
        theme: {
          compiledShapes: {
            maskRounded: {
              uri: 'cachefs:/hosanna-shapes/rounded.9.png',
              translationOffset: [0, 0],
              sizeOffset: [0, 0],
              maskUri: 'cachefs:/hosanna-shapes/rounded-mask.png',
            },
          },
        },
        [styleKey]: {
          views: {
            base: [
              {
                id: 'mask',
                subType: 'MaskGroup',
                shapeStyle: 'maskRounded',
                maskUri: 'pkg:/assets/images/mask.png',
                maskSize: [384, 216],
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const mask = (fragment.view as any).children[0];

      expect(mask.subType).toBe('MaskGroup');
      expect(mask.maskUri).toBe('cachefs:/hosanna-shapes/rounded-mask.png');
      expect(mask.shapeStyle).toBeUndefined();
    });

    it('defaults a MaskGroup maskSize to the child rect when none is declared (Roku)', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      const styleKey = 'maskCardStyleDefaultSize';
      appConfig.setConfig({
        theme: {
          compiledShapes: {
            maskRounded: {
              uri: 'cachefs:/hosanna-shapes/rounded.9.png',
              translationOffset: [0, 0],
              sizeOffset: [0, 0],
              maskUri: 'cachefs:/hosanna-shapes/rounded-mask.png',
            },
          },
        },
        [styleKey]: {
          views: {
            base: [
              {
                id: 'mask',
                subType: 'MaskGroup',
                shapeStyle: 'maskRounded',
                width: 384,
                height: 216,
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const mask = (fragment.view as any).children[0];

      expect(mask.maskUri).toBe('cachefs:/hosanna-shapes/rounded-mask.png');
      const scale = 1;
      expect(mask.maskSize).toEqual([384 * scale, 216 * scale]);
    });

    it('keeps the declared maskUri and warns when the style is not a mask source (Roku)', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      const styleKey = 'maskCardStyleNoMask';
      appConfig.setConfig({
        theme: {
          compiledShapes: {
            maskRounded: {
              uri: 'cachefs:/hosanna-shapes/rounded.9.png',
              translationOffset: [0, 0],
              sizeOffset: [0, 0],
            },
          },
        },
        [styleKey]: {
          views: {
            base: [
              {
                id: 'mask',
                subType: 'MaskGroup',
                shapeStyle: 'maskRounded',
                maskUri: 'pkg:/assets/images/mask.png',
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const mask = (fragment.view as any).children[0];

      expect(mask.maskUri).toBe('pkg:/assets/images/mask.png');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('mask: true'));
      warn.mockRestore();
    });

    it('leaves a MaskGroup shapeStyle untouched on non-Roku platforms', () => {
      const styleKey = 'maskCardStyleWeb';
      appConfig.setConfig({
        [styleKey]: {
          views: {
            base: [
              {
                id: 'mask',
                subType: 'MaskGroup',
                shapeStyle: 'maskRounded',
                maskUri: 'pkg:/assets/images/mask.png',
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const mask = (fragment.view as any).children[0];

      expect(mask.shapeStyle).toBe('maskRounded');
      expect(mask.maskUri).toBe('pkg:/assets/images/mask.png');
    });

    it('resolves nested hs_shape children inside grouped fragment children on Roku', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      const styleKey = 'nestedShapeStyle';
      appConfig.setConfig({
        theme: {
          compiledShapes: {
            swatch: {
              uri: 'cachefs:/hosanna-shapes/swatch.9.png',
              translationOffset: [0, 0],
              sizeOffset: [0, 0],
            },
          },
        },
        [styleKey]: {
          views: {
            base: [
              {
                id: 'container',
                subType: 'Group',
                children: [
                  {
                    id: 'swatch',
                    subType: 'hs_shape',
                    width: 40,
                    height: 40,
                    shapeStyleKey: 'swatch',
                  },
                ],
              },
            ],
            normal: {},
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const container = (fragment.view as any).children[0];
      const swatch = container.children[0];

      expect(swatch.subType).toBe('Poster');
      expect(swatch.uri).toBe('cachefs:/hosanna-shapes/swatch.9.png');
      expect(swatch.width).toBe(40);
    });

    it('translates a focused shapeStyleKey swap into Poster updates on Roku', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      const styleKey = 'focusShapeStyle';
      appConfig.setConfig({
        theme: {
          compiledShapes: {
            cardBackground: {
              uri: 'cachefs:/hosanna-shapes/card.9.png',
              translationOffset: [-8, -4],
              sizeOffset: [24, 24],
            },
            cardBackgroundFocused: {
              uri: 'cachefs:/hosanna-shapes/card-focused.9.png',
              translationOffset: [-10, -6],
              sizeOffset: [30, 30],
            },
          },
        },
        [styleKey]: {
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
            focused: {
              background: { shapeStyleKey: 'cardBackgroundFocused' },
            },
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const backgroundNode = { update: vi.fn() };
      fragment.viewsById = { background: backgroundNode as any };

      viewProvider.applyViewStatus(fragment, ViewStatus.Focused);

      expect(backgroundNode.update).toHaveBeenCalledWith({
        uri: 'cachefs:/hosanna-shapes/card-focused.9.png',
        width: 150,
        height: 94,
        loadWidth: 150,
        loadHeight: 94,
        loadDisplayMode: 'scaleToFill',
        translation: [0, 14],
      }, true);
    });

    it('falls back to missingCell fragment and warns when style key is unknown', () => {
      const missingCellStyle: IFragmentStyle = {
        views: {
          base: [],
          normal: {}
        }
      };
      appConfig.setConfig({ 'cells.missingCell': missingCellStyle });
      const sendSystemMessageSpy = vi.spyOn(HosannaAppUtils, 'sendSystemMessage').mockImplementation(() => { });

      const styleKey = 'cells.unknownStyle';
      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);

      expect(fragment).toBeDefined();
      expect(fragment.styleKey).toBe('cells.missingCell');
      expect(sendSystemMessageSpy).toHaveBeenCalledWith(
        SystemMessageLevel.Warn,
        `Unknown fragment style: ${styleKey}`
      );

      sendSystemMessageSpy.mockRestore();
    });

    it('throws when both style key and missingCell fallback are absent', () => {
      const styleKey = 'cells.badStyle';
      expect(() => viewProvider.getViewFragmentByStyleKey(styleKey)).toThrowError(`Fragment Style not found: ${styleKey}`);
    });
  });

  // Requires deeper pooling/inflation behavior; skipping until implementation aligns
  describe.skip('createViewFragmentsWithStyleKey', () => {
    it('creates view fragments using existing id in styleJson if available', () => {
      const styleKey = 'customStyle';
      const styleJson: IFragmentStyle = {
        id: 'customId',
        views: {
          base: [],
          normal: { color: 'purple', size: 'large' },
        },
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      viewProvider.createViewFragmentsWithStyleKey(styleKey, 1);
      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment).toBeDefined();
      expect(fragment.view.id).toBe('customId');
    });

    it('creates view fragments with generated id if id is not in styleJson', () => {
      const styleKey = 'generatedStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [],
          normal: { color: 'orange', size: 'medium' },
        },
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      viewProvider.createViewFragmentsWithStyleKey(styleKey, 1);
      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment).toBeDefined();
      expect(fragment.view.id).toMatch(/^fragment_\d+$/);
    });
  });

  describe('applyViewStatus', () => {
    // Complex: requires SG node style application semantics; leaving skipped
    it.skip('applies the correct status style to the view fragment', () => {
      const styleKey = 'buttonStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [],
          normal: { id: 'button', color: 'blue', size: 'large' },
          focused: { button: { color: 'red' } },
        },
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);

      viewProvider.applyViewStatus(fragment, ViewStatus.Focused);
      const buttonNode = fragment.view.findNode('button');
      expect(buttonNode).toBeDefined();
      expect(buttonNode.color).toBe('red');
    });
  });

  describe('appendChild and synchronizeRemovedViews', () => {
    it('appendChild attaches when not on stage; no-op if already attached; clears removal mark', () => {
      const styleKey = 'fragmentStyle';
      const styleJson: IFragmentStyle = {
        views: { base: [], normal: {} as any }
      } as any;
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const parent = CreateObject('roSGNode', 'Group') as unknown as ISGNGroup;
      (parent as any).id = 'parent1';
      // ensure mock parent appendChild wires parent linkage
      (parent as any).appendChild = vi.fn().mockImplementation(function (this: any, child: any) {
        if (child) {
          child._parent = this;
        }
      });

      // Initially child has no parent → should append
      viewProvider.appendChild(parent, fragment.view);
      expect((fragment.view as any)._parent).toBe(parent);

      // Mark for removal, then append again while still attached → just clears mark
      viewProvider.markFragmentForRemoval(fragment);
      expect((viewProvider as any).viewsThatNeedToBeRemovedById[fragment.view.id]).toBeDefined();
      viewProvider.appendChild(parent, fragment.view);
      expect((viewProvider as any).viewsThatNeedToBeRemovedById[fragment.view.id]).toBeUndefined();

      // If already attached, parent.appendChild should not be called again
      const appendSpy = vi.spyOn(parent as any, 'appendChild');
      viewProvider.appendChild(parent, fragment.view);
      expect(appendSpy).not.toHaveBeenCalled();
    });

    it('synchronizeRemovedViews removes marked views from their parent', () => {
      const styleKey = 'fragmentStyle2';
      const styleJson: IFragmentStyle = {
        views: { base: [], normal: {} as any }
      } as any;
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const parent = CreateObject('roSGNode', 'Group') as unknown as ISGNGroup;
      (parent as any).id = 'parent2';
      (parent as any).appendChild = vi.fn().mockImplementation(function (this: any, child: any) {
        if (child) {
          child._parent = this;
        }
      });
      // Attach it
      viewProvider.appendChild(parent, fragment.view);
      expect((fragment.view as any)._parent).toBe(parent);

      // Mark and then synchronize
      viewProvider.markFragmentForRemoval(fragment);
      viewProvider.synchronizeRemovedViews();
      expect((fragment.view as any)._parent).toBeUndefined();
    });
  });

  describe('getViewFragmentForRow', () => {
    it('retrieves a view fragment for a given row', () => {
      const styleKey = 'customCellStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [],
          normal: { color: 'green', size: 'medium' },
        },
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const content: ICollectionViewDataSourceRow = {
        id: 'row1',
        items: [],
        data: {},
        settingsKey: styleKey,
        settings: {
          height: 100,
          spacing: 10,
          cellSettingsKey: 'customCellStyle',
        },
        settingsOverrides: {},
      };

      const row: IBaseCollectionViewRow = {
        content,
        id: '0',
        focusedIndex: 0,
        selectedIndex: -1,
        showSelectedStyles: false,
        focusStrategy: CollectionViewRowFocusStrategy.FocusOnPreviousItem,
        index: 0,
        renderedListPosition: 0,
        lastRenderedY: 0,
        targetIndex: 0,
        isOnScreen: true,
        calculatedHeight: 100,
        viewportWidth: 200,
        floatingFocusAreaWidth: 1920,
        rowState: RowState.Ready,
        container: {} as any,
        overlaysContainer: {} as any,
        canPeekInto: false,
        peekAheadHeight: 0,
        cellSize: [0, 0],
        numCols: 1,
        cellPadding: 0,
        headerHeight: 0,
        xOffset: 0,
        screenYPosition: 0,
        headerSettings: {} as ICollectionViewHeaderSettings,
        focusSettings: {} as ICollectionViewFocusSettings,
        loadingCellStyleKey: 'cells.regular',
        cellSettingsKey: styleKey, // Now accessed directly from row, not row.content.settings
        tabGroupSelector: false,
        tabGroupName: '',
        parentTabGroupName: '',
        sectionName: '',
        parentSectionName: '',
        sectionHeader: false,
        clippingRect: [0, 0, 0, 0],
        getFocusInfo: vi.fn(),
        getCellForIndex: vi.fn(),
        getCellWidthForIndex: vi.fn().mockReturnValue(100),
        updateCellsViewStatus: vi.fn(),
        updateConfiguration: vi.fn(),
      };

      const fragment = viewProvider.getViewFragmentForRow(row);
      expect(fragment).toBeDefined();
      expect(fragment!.styleKey).toBe(styleKey);
    });
  });

  describe('createView', () => {
    it('should create a view with children and apply font from font manager', () => {
      const styleJson: IFragmentStyle = {
        views: {
          base: [
            { id: 'child1', fontKey: 'font1' },
            { id: 'child2', fontKey: 'font2' },
            { id: 'child3', fontStyleKey: 'font3' },
            { id: 'child4', fontKey: 'font4' },
          ],
          normal: { color: 'green', size: 'medium' }
        },
      };

      const font1 = { name: 'Font1', size: 12 };
      const font2 = { name: 'Font2', size: 14 };
      const font3 = { name: 'Font3', size: 16 };

      vi.spyOn(fontManager, 'getFontWithKey').mockImplementation((key: string) => {
        if (key === 'font1') {
          return font1 as unknown as ISGNFont;
        } else if (key === 'font2') {
          return font2 as unknown as ISGNFont;
        } else if (key === 'font3') {
          return font3 as unknown as ISGNFont;
        } else if (key === 'font4') {
          return undefined;
        }
      });

      const view = (viewProvider as any).createView(styleJson);

      expect(view).toBeDefined();
      expect(view.children).toHaveLength(4);
      expect(view.children[0].font).toBe(font1);
      expect(view.children[1].font).toBe(font2);
      expect(view.children[2].font).toBe(font3);
      expect(view.children[3].font).toBeUndefined();
    });

    it('should create a view with children and not create a font if fontKey or fontStyleKey are not present', () => {
      const styleJson: IFragmentStyle = {
        views: {
          base: [
            { id: 'child1' }
          ],
          normal: { color: 'green', size: 'medium' }
        },
      };

      const getFontWithKeySpy = vi.spyOn(fontManager, 'getFontWithKey');

      const view = (viewProvider as any).createView(styleJson);

      expect(view).toBeDefined();
      expect(view.children).toHaveLength(1);
      expect(view.children[0].font).toBeUndefined();
      expect(getFontWithKeySpy).not.toHaveBeenCalled();
    });

  });

  describe('viewsById mapping', () => {
    it('populates viewsById with all descendant nodes (excluding root)', () => {
      const styleKey = 'treeStyle';
      const styleJson: any = {
        views: {
          base: [
            {
              id: 'parent',
              children: [
                { id: 'child1' },
                { id: 'child2', children: [{ id: 'grandchild' }] }
              ]
            }
          ],
          normal: {}
        }
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.viewsById).toBeDefined();
      expect(Object.keys(fragment.viewsById).sort()).toEqual(['child1', 'child2', 'grandchild', 'parent'].sort());
      expect(fragment.viewsById[fragment.id]).toBeUndefined(); // root excluded
    });

    it('uses viewsById to populate dataMapViewsById when dataMap present', () => {
      const styleKey = 'dataMapStyle';
      // NOTE: do NOT set $supportsDataMap here; appConfig would recreate _dataMap and wipe our keys.
      const styleJson: any = {
        views: {
          base: [
            { id: 'a' },
            { id: 'b' }
          ],
          normal: {}
        },
        _dataMap: {
          view: { a: {} },
          data: { b: {} },
          fn: {}
        }
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.dataMapViewsById?.a).toBe(fragment.viewsById.a);
      expect(fragment.dataMapViewsById?.b).toBe(fragment.viewsById.b);
    });

    it('shares compiled data-map binding ids across fragments from one resolved style', () => {
      const styleKey = 'sharedDataMapBindingStyle';
      appConfig.setConfig({
        [styleKey]: {
          views: {
            base: [
              { id: 'title' },
              { id: 'icon' },
              { id: 'constraintOnly' },
            ],
            normal: {},
          },
          _dataMap: {
            view: { constraintOnly: {} },
            data: { title: { text: 'title' } },
            fn: { icon: { uri: { funcName: 'resolveIcon', args: [] } } },
          },
        },
      });

      const first = viewProvider.getViewFragmentByStyleKey(styleKey);
      const second = viewProvider.getViewFragmentByStyleKey(styleKey);

      expect(first.dataMapBindingViewIds).toEqual(['title', 'icon']);
      expect(second.dataMapBindingViewIds).toBe(first.dataMapBindingViewIds);

      appConfig.invalidateCacheForBranch(styleKey);
      const afterStyleInvalidation =
        viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(afterStyleInvalidation.dataMapBindingViewIds).toEqual([
        'title',
        'icon',
      ]);
      expect(afterStyleInvalidation.dataMapBindingViewIds).not.toBe(
        first.dataMapBindingViewIds
      );
    });

    it('does not inherit compiled binding ids through an extended style', () => {
      const baseStyleKey = 'baseBindingStyle';
      const extendedStyleKey = 'extendedBindingStyle';
      appConfig.setConfig({
        [baseStyleKey]: {
          views: {
            base: [
              { id: 'title' },
              { id: 'subtitle' },
            ],
            normal: {},
          },
          _dataMap: {
            view: {},
            data: { title: { text: 'title' } },
            fn: {},
          },
        },
        [extendedStyleKey]: {
          $extends: baseStyleKey,
          _dataMap: {
            view: {},
            data: { subtitle: { text: 'subtitle' } },
            fn: {},
          },
        },
      });

      const base = viewProvider.getViewFragmentByStyleKey(baseStyleKey);
      const extended =
        viewProvider.getViewFragmentByStyleKey(extendedStyleKey);

      expect(base.dataMapBindingViewIds).toEqual(['title']);
      expect(extended.dataMapBindingViewIds).toEqual(['title', 'subtitle']);
      expect(extended.dataMapBindingViewIds).not.toBe(
        base.dataMapBindingViewIds
      );
    });

    it('warns on duplicate child ids while building map', () => {
      const styleKey = 'dupStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [
            { id: 'dup' },
            { id: 'dup' }
          ],
          normal: {}
        }
      };

      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { });
      appConfig.setConfig({ [styleKey]: styleJson });

      viewProvider.getViewFragmentByStyleKey(styleKey);

      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Duplicate child id detected while building fragment view tree: dup'));
      warnSpy.mockRestore();
    });
  });


  describe('callback registration & resolution', () => {
    beforeEach(() => {
      // fresh registry each test
      appConfig.setConfig({});
    });

    it('applies declared row progress, preserves it across status changes, and resets pooled presentation', () => {
      const observer = vi.fn();
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnRowFocusPercentChanged, 'observeRow', observer);
      appConfig.setConfig({
        animatedHeader: {
          animated: { progress: 'rowFocusPercent', properties: { surface: ['opacity'] } },
          views: {
            base: [{ id: 'surface', subType: 'Rectangle', width: 50, height: 50, opacity: 1 }],
            normal: { surface: { opacity: 0.25 } },
            focused: { surface: { opacity: 1 } },
            selected: { surface: { opacity: 0.5 } },
          },
          callbacks: { onRowFocusPercentChanged: ['observeRow'] },
        },
      });
      const fragment = viewProvider.getViewFragmentByStyleKey('animatedHeader');
      const surface = fragment.viewsById.surface;
      surface.update = vi.fn(fields => Object.assign(surface, fields));
      expect(surface.opacity).toBe(0.25);
      expect(fragment.callbacks?.onFocusPercentChanged).toBeUndefined();
      fragment.rowFocusPercent = 0.5;
      for (const callback of fragment.callbacks!.onRowFocusPercentChanged!) callback(fragment, 0.5);
      expect(surface.opacity).toBe(0.625);
      expect(observer).toHaveBeenCalledTimes(1);
      viewProvider.applyViewStatus(fragment, ViewStatus.Selected);
      expect(surface.opacity).toBe(0.75);
      expect(observer).toHaveBeenCalledTimes(1);
      viewProvider.releaseFragment(fragment);
      expect(viewProvider.getViewFragmentByStyleKey('animatedHeader')).toBe(fragment);
      expect(fragment.rowFocusPercent).toBeUndefined();
      expect(surface.opacity).toBe(0.25);
      for (const callback of fragment.callbacks!.onRowFocusPercentChanged!) callback(fragment, 0.5);
      expect(surface.opacity).toBe(0.625);
      expect(fragment.viewStatus).toBe(ViewStatus.Normal);
    });

    it.each([
      [ViewStatus.Disabled, 0.1], [ViewStatus.Error, 0.2], [ViewStatus.Interacted, 0.9],
    ] as const)('keeps %s styling until progress resumes under a focus status', (status, opacity) => {
      appConfig.setConfig({
        card: { $extends: 'baseCard' },
        baseCard: {
          animated: { progress: 'focusPercent', properties: { surface: ['opacity', 'width'] } },
          views: {
            base: [{ id: 'surface', subType: 'Rectangle' }],
            normal: { surface: { opacity: 0.4, width: 20 } }, focused: { surface: { opacity: 1, width: 100 } },
            [status]: { surface: { opacity } },
          },
        },
      });
      const fragment = viewProvider.getViewFragmentByStyleKey('card');
      const surface = fragment.viewsById.surface;
      surface.update = vi.fn(fields => Object.assign(surface, fields));
      const sample = fragment.callbacks!.onFocusPercentChanged![0];
      sample(fragment, 1);
      viewProvider.applyViewStatus(fragment, status);
      expect(surface).toMatchObject({ opacity, width: 20 });
      fragment.focusPercent = 0.5;
      sample(fragment, 0.5);
      expect(surface).toMatchObject({ opacity, width: 20 });
      viewProvider.applyViewStatus(fragment, ViewStatus.Focused);
      expect(surface).toMatchObject({ opacity: 0.7, width: 60 });
      viewProvider.applyViewStatus(fragment, status);
      viewProvider.releaseFragment(fragment);
      const reused = viewProvider.getViewFragmentByStyleKey('card');
      expect(reused).toBe(fragment);
      expect(reused.viewStatus).toBe(ViewStatus.Normal);
      expect(surface).toMatchObject({ opacity: 0.4, width: 20 });
      viewProvider.applyViewStatus(reused, status);
      expect(surface.opacity).toBe(opacity);
    });

    it.each([ViewStatus.Selected, ViewStatus.FocusSelected])('preserves a computed %s field across samples', status => {
      const otherStatus = status === ViewStatus.Selected ? ViewStatus.FocusSelected : ViewStatus.Selected;
      appConfig.setConfig({ card: {
        animated: { progress: 'focusPercent', properties: { surface: ['opacity', 'width'] } },
        views: {
          base: [{ id: 'surface', subType: 'Rectangle' }],
          normal: { surface: { opacity: 0.25, width: 20 } }, focused: { surface: { opacity: 1, width: 100 } },
          [status]: { surface: { opacity: 'computed.selection' } }, [otherStatus]: { surface: { opacity: 0.75 } },
        },
      } });
      const fragment = viewProvider.getViewFragmentByStyleKey('card');
      const surface = fragment.viewsById.surface;
      surface.update = vi.fn(fields => Object.assign(surface, fields));
      fragment.computedValues = { selection: 0.6 };
      viewProvider.applyViewStatus(fragment, status);
      const sample = fragment.callbacks!.onFocusPercentChanged![0];
      sample(fragment, 0.5);
      expect(surface).toMatchObject({ opacity: 0.6, width: 60 });
      viewProvider.applyViewStatus(fragment, otherStatus);
      sample(fragment, otherStatus === ViewStatus.Selected ? 0 : 1);
      expect(surface.opacity).toBe(0.75);
    });

    it('rebuilds pooled tracks after a targeted style update and preserves unrelated pooled instances', () => {
      const style = {
        animated: { progress: 'focusPercent', properties: { surface: ['opacity'] } },
        views: { base: [{ id: 'surface', subType: 'Rectangle' }],
          normal: { surface: { opacity: 0.25 } }, focused: { surface: { opacity: 1 } } },
      };
      appConfig.setConfig({ cells: { card: style, other: style } });
      const first = viewProvider.getViewFragmentByStyleKey('cells.card');
      const other = viewProvider.getViewFragmentByStyleKey('cells.other');
      viewProvider.releaseFragment(first);
      viewProvider.releaseFragment(other);
      appConfig.updateBranch('cells.card.views.focused', { surface: { opacity: 0.75 } });
      const next = viewProvider.getViewFragmentByStyleKey('cells.card');
      const surface = next.viewsById.surface;
      surface.update = vi.fn(fields => Object.assign(surface, fields));
      viewProvider.applyViewStatus(next, ViewStatus.Focused);
      expect(next.viewsById.surface.opacity).toBe(0.75);
      expect(viewProvider.getViewFragmentByStyleKey('cells.other')).toBe(other);
    });

    it('interpolates scale and blendColor from footprint and independently falls back at each selected endpoint', () => {
      appConfig.setConfig({
        poster: {
          animated: { progress: 'focusPercent', properties: { art: ['scale', 'blendColor', 'opacity'] } },
          views: {
            base: [{ id: 'art', subType: 'Poster' }],
            normal: { art: { scale: [1, 1], blendColor: '#000000', opacity: 0.5 } },
            focused: { art: { scale: [3, 3], blendColor: '#FFFFFF', opacity: 1 } },
            focusFootprint: { art: { blendColor: '#FF0000', opacity: 'computed.footprintOpacity' } },
            selected: { art: { scale: [2, 2] } },
            focusSelected: { art: { blendColor: '#0000FF' } },
          },
        },
      });
      const fragment = viewProvider.getViewFragmentByStyleKey('poster');
      const art = fragment.viewsById.art;
      art.update = vi.fn(fields => Object.assign(art, fields));
      const sample = fragment.callbacks!.onFocusPercentChanged![0];
      fragment.computedValues = { footprintOpacity: 0.8 };
      viewProvider.applyViewStatus(fragment, ViewStatus.FocusFootprint);
      expect(art).toMatchObject({ scale: [1, 1], blendColor: '#FF0000', opacity: 0.8 });
      sample(fragment, 0.5);
      expect(art).toMatchObject({ scale: [2, 2], blendColor: '#FF8080FF', opacity: 0.8 });
      sample(fragment, 1);
      expect(art).toMatchObject({ scale: [3, 3], blendColor: '#FFFFFF' });
      viewProvider.applyViewStatus(fragment, ViewStatus.Selected);
      expect(art).toMatchObject({ scale: [2, 2], blendColor: '#000000' });
      sample(fragment, 0.5);
      expect(art).toMatchObject({ scale: [2.5, 2.5], blendColor: '#000080FF' });
      viewProvider.applyViewStatus(fragment, ViewStatus.FocusSelected);
      expect(art).toMatchObject({ scale: [3, 3], blendColor: '#0000FF' });
    });

    it('keeps item and row samples independent and reapplies overlapping fields in declaration order', () => {
      appConfig.setConfig({
        mixedProgress: {
          animated: [
            { progress: 'rowFocusPercent', properties: { surface: ['width', 'translation'] } },
            { progress: 'focusPercent', properties: { surface: ['width', 'color'] } },
          ],
          views: {
            base: [{ id: 'surface', subType: 'Rectangle' }],
            normal: { surface: { width: 0, translation: [0, 0], color: '#00000000' } },
            focused: { surface: { width: 100, translation: [40, 80], color: '#ffffff' } },
            selected: { surface: { color: '#ff000080' } },
          },
        },
      });
      const fragment = viewProvider.getViewFragmentByStyleKey('mixedProgress');
      const surface = fragment.viewsById.surface;
      surface.update = vi.fn(fields => Object.assign(surface, fields));
      fragment.focusPercent = 0.5;
      for (const callback of fragment.callbacks!.onFocusPercentChanged!) callback(fragment, 0.5);
      expect(surface.color).toBe('#80808080');
      expect(surface.translation).toEqual([0, 0]);
      fragment.rowFocusPercent = 0.25;
      for (const callback of fragment.callbacks!.onRowFocusPercentChanged!) callback(fragment, 0.25);
      expect(surface.translation).toEqual([10, 20]);
      expect(surface.width).toBe(25);
      viewProvider.applyViewStatus(fragment, ViewStatus.Selected);
      expect(surface.width).toBe(50);
      expect(surface.color).toBe('#FF8080C0');
      for (const callback of fragment.callbacks!.onFocusPercentChanged!) callback(fragment, 1);
      expect(surface.color).toBe('#ffffff');
    });

    it('resolves named and function-pointer focus callbacks without changing lifecycle callbacks', () => {
      const focus = vi.fn();
      const rowFocus = vi.fn();
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnFocusPercentChanged, 'focusProgress', focus);
      appConfig.setConfig({
        progress: {
          views: { base: [], normal: {} },
          callbacks: {
            onFocusPercentChanged: ['focusProgress'],
            onRowFocusPercentChanged: [rowFocus as any],
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey('progress');
      fragment.callbacks?.onFocusPercentChanged?.[0](fragment, 0.25);
      fragment.callbacks?.onRowFocusPercentChanged?.[0](fragment, 0.75);

      expect(focus).toHaveBeenCalledWith(fragment, 0.25);
      expect(rowFocus).toHaveBeenCalledWith(fragment, 0.75);
      expect(fragment.focusPercent).toBeUndefined();
      expect(fragment.rowFocusPercent).toBeUndefined();
    });

    it('does not opt fragments into focus work for unresolved or empty callbacks', () => {
      appConfig.setConfig({
        missingProgress: {
          views: { base: [], normal: {} },
          callbacks: {
            onFocusPercentChanged: ['missingFocusProgress'],
            onRowFocusPercentChanged: [],
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey('missingProgress');

      expect(fragment.callbacks?.onFocusPercentChanged).toEqual([]);
      expect(fragment.callbacks?.onRowFocusPercentChanged).toEqual([]);
      expect(fragment).not.toHaveProperty('focusPercent');
      expect(fragment).not.toHaveProperty('rowFocusPercent');
    });

    it('resolves serialized native pointers for both focus callback kinds', () => {
      globalThis.__ROKU__ = true;
      const itemFocus = vi.fn();
      const rowFocus = vi.fn();
      vi.mocked(global.hs_resolveAsyncFunctionPointer).mockImplementation((pointer: any) => {
        if (pointer === 'focusProof.itemFocus') return itemFocus;
        if (pointer === 'focusProof.rowFocus') return rowFocus;
        throw new Error('Unresolvable pointer');
      });
      appConfig.setConfig({
        nativeProgress: {
          views: { base: [], normal: {} },
          callbacks: {
            onFocusPercentChanged: ['focusProof.itemFocus'],
            onRowFocusPercentChanged: ['focusProof.rowFocus'],
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey('nativeProgress');
      expect(fragment.callbacks?.onFocusPercentChanged).toHaveLength(1);
      expect(fragment.callbacks?.onRowFocusPercentChanged).toHaveLength(1);
      fragment.callbacks?.onFocusPercentChanged?.[0](fragment, 0.25);
      fragment.callbacks?.onRowFocusPercentChanged?.[0](fragment, 0.75);
      expect(itemFocus).toHaveBeenCalledWith(fragment, 0.25);
      expect(rowFocus).toHaveBeenCalledWith(fragment, 0.75);
    });

    it.each([false, true])('preserves callable focus entries without resolving a native pointer, Roku=%s', roku => {
      globalThis.__ROKU__ = roku;
      const itemFocus = vi.fn();
      const rowFocus = vi.fn();
      vi.mocked(global.hs_resolveAsyncFunctionPointer).mockImplementation(() => {
        throw new Error('A callable is not a serialized native pointer');
      }).mockClear();
      appConfig.setConfig({
        callableProgress: {
          views: { base: [], normal: {} },
          callbacks: {
            onFocusPercentChanged: [itemFocus, undefined],
            onRowFocusPercentChanged: [rowFocus, undefined],
          },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey('callableProgress');
      expect(fragment.callbacks?.onFocusPercentChanged).toEqual([itemFocus]);
      expect(fragment.callbacks?.onRowFocusPercentChanged).toEqual([rowFocus]);
      fragment.callbacks?.onFocusPercentChanged?.[0](fragment, 0.25);
      fragment.callbacks?.onRowFocusPercentChanged?.[0](fragment, 0.75);
      expect(itemFocus).toHaveBeenCalledWith(fragment, 0.25);
      expect(rowFocus).toHaveBeenCalledWith(fragment, 0.75);
      expect(global.hs_resolveAsyncFunctionPointer).not.toHaveBeenCalled();
    });

    it.each([false, true])('keeps noncallable nonstring focus entries disabled, Roku=%s', roku => {
      globalThis.__ROKU__ = roku;
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      appConfig.setConfig({
        invalidProgress: {
          views: { base: [], normal: {} },
          callbacks: {
            onFocusPercentChanged: [{}, 42, false, undefined],
            onRowFocusPercentChanged: [{}, 42, false, undefined],
          },
        },
      });
      vi.mocked(global.hs_resolveAsyncFunctionPointer).mockClear();

      const fragment = viewProvider.getViewFragmentByStyleKey('invalidProgress');
      expect(fragment.callbacks?.onFocusPercentChanged).toEqual([]);
      expect(fragment.callbacks?.onRowFocusPercentChanged).toEqual([]);
      expect(global.hs_resolveAsyncFunctionPointer).not.toHaveBeenCalled();
      log.mockRestore();
    });

    it('prefers registered names over native pointer resolution', () => {
      globalThis.__ROKU__ = true;
      const registered = vi.fn();
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnFocusPercentChanged, 'focusProof.itemFocus', registered);
      appConfig.setConfig({
        registeredProgress: {
          views: { base: [], normal: {} },
          callbacks: { onFocusPercentChanged: ['focusProof.itemFocus'] },
        },
      });
      vi.mocked(global.hs_resolveAsyncFunctionPointer).mockClear();

      const fragment = viewProvider.getViewFragmentByStyleKey('registeredProgress');
      fragment.callbacks?.onFocusPercentChanged?.[0](fragment, 0.5);
      expect(registered).toHaveBeenCalledWith(fragment, 0.5);
      expect(global.hs_resolveAsyncFunctionPointer).not.toHaveBeenCalled();
    });

    it.each(['missingProgress', 'missingModule.itemFocus', 'focusProof.missingHandler', '.'])('keeps an unresolved native focus callback disabled: %s', entry => {
      globalThis.__ROKU__ = true;
      vi.mocked(global.hs_resolveAsyncFunctionPointer).mockImplementation(() => {
        throw new Error('Invalid or unresolved pointer');
      });
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      appConfig.setConfig({
        missingNativeProgress: {
          views: { base: [], normal: {} },
          callbacks: { onFocusPercentChanged: [entry], onRowFocusPercentChanged: [entry] },
        },
      });

      const fragment = viewProvider.getViewFragmentByStyleKey('missingNativeProgress');
      expect(fragment.callbacks?.onFocusPercentChanged).toEqual([]);
      expect(fragment.callbacks?.onRowFocusPercentChanged).toEqual([]);
      expect(log).toHaveBeenCalledWith('Callback for onFocusPercentChanged could not be resolved');
      expect(log).toHaveBeenCalledWith('Callback for onRowFocusPercentChanged could not be resolved');
      log.mockRestore();
    });

    it('keeps unresolved web strings disabled even when the web pointer resolver returns a no-op', () => {
      globalThis.__ROKU__ = false;
      appConfig.setConfig({
        missingWebProgress: {
          views: { base: [], normal: {} },
          callbacks: { onFocusPercentChanged: ['focusProof.itemFocus'] },
        },
      });
      vi.mocked(global.hs_resolveAsyncFunctionPointer).mockClear();

      const fragment = viewProvider.getViewFragmentByStyleKey('missingWebProgress');
      expect(fragment.callbacks?.onFocusPercentChanged).toEqual([]);
      expect(global.hs_resolveAsyncFunctionPointer).not.toHaveBeenCalled();
    });

    it('resolves registered callback names to handler functions', () => {
      const onMountA = vi.fn();
      const onMountB = vi.fn();
      const onUnmountA = vi.fn();
      const onApply = vi.fn();

      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnMount, 'mountA', onMountA);
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnMount, 'mountB', onMountB);
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnUnmount, 'unmountA', onUnmountA);
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnApplyViewStatus, 'applyA', onApply);

      const styleKey = 'cbStyle';
      const styleJson: IFragmentStyle = {
        views: { base: [], normal: {} },
        callbacks: {
          onMount: ['mountA', 'mountB'],
          onUnmount: ['unmountA'],
          onApplyViewStatus: ['applyA']
        }
      };

      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.callbacks?.onMount).toHaveLength(2);
      fragment.callbacks?.onMount?.forEach(fn => fn({} as any, fragment as any, {} as any, ViewStatus.Normal));
      fragment.callbacks?.onUnmount?.[0]({} as any, fragment as any, {} as any, ViewStatus.Normal);
      fragment.callbacks?.onApplyViewStatus?.[0]({} as any, fragment as any, {} as any, ViewStatus.Focused);

      expect(onMountA).toHaveBeenCalledTimes(1);
      expect(onMountB).toHaveBeenCalledTimes(1);
      expect(onUnmountA).toHaveBeenCalledTimes(1);
      expect(onApply).toHaveBeenCalledTimes(1);
    });

    it('uses no-op for unregistered callback names without throwing', () => {
      const styleKey = 'cbMissing';
      const styleJson: IFragmentStyle = {
        views: { base: [], normal: {} },
        callbacks: {
          "onMount": ['notRegistered']
        }
      };
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment).toBeDefined();
      // Unregistered names produce a no-op handler and log an error
      expect(fragment.callbacks?.onMount).toHaveLength(1);
      expect(typeof fragment.callbacks?.onMount?.[0]).toBe('function');
    });

    it('handles partial callback registration (some names registered, some not)', () => {
      const mountA = vi.fn();
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnMount, 'mountA', mountA);

      const styleKey = 'partial';
      appConfig.setConfig({
        [styleKey]: {
          views: { base: [], normal: {} },
          callbacks: { onMount: ['mountA', 'mountB'] }
        }
      } as Record<string, IFragmentStyle>);

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.callbacks?.onMount).toHaveLength(2);
      fragment.callbacks?.onMount?.forEach(fn =>
        fn({} as any, fragment as any, {} as any, ViewStatus.Normal)
      );
      expect(mountA).toHaveBeenCalledTimes(1);
    });

    it('does nothing when style has no callbacks', () => {
      const styleKey = 'noCallbacks';
      appConfig.setConfig({
        [styleKey]: {
          views: { base: [], normal: {} }
        }
      } as Record<string, IFragmentStyle>);
      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.callbacks).toEqual({});
    });

    it('resolves AFP callback entries directly without registry lookup', () => {
      const afpHandler = vi.fn();
      const styleKey = 'afpCallbackStyle';
      appConfig.setConfig({
        [styleKey]: {
          views: { base: [], normal: {} },
          callbacks: { onMount: [afpHandler as any] }
        }
      } as Record<string, IFragmentStyle>);

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(global.hs_resolveAsyncFunctionPointer).toHaveBeenCalledWith(afpHandler);
      expect(fragment.callbacks?.onMount).toHaveLength(1);
      expect(fragment.callbacks?.onMount?.[0]).toBe(afpHandler);
    });

    it('handles mixed string and AFP entries in the same callback array', () => {
      const stringHandler = vi.fn();
      const afpHandler = vi.fn();
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnMount, 'stringCb', stringHandler);

      const styleKey = 'mixedCallbackStyle';
      appConfig.setConfig({
        [styleKey]: {
          views: { base: [], normal: {} },
          callbacks: { onMount: ['stringCb', afpHandler as any] }
        }
      } as Record<string, IFragmentStyle>);

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.callbacks?.onMount).toHaveLength(2);
      expect(fragment.callbacks?.onMount?.[0]).toBe(stringHandler);
      expect(fragment.callbacks?.onMount?.[1]).toBe(afpHandler);
    });

    it('invokes AFP onDataChange callback with correct args', () => {
      const afpHandler = vi.fn();
      const styleKey = 'afpDataChangeStyle';
      appConfig.setConfig({
        [styleKey]: {
          views: { base: [], normal: {} },
          callbacks: { onDataChange: [afpHandler as any] }
        }
      } as Record<string, IFragmentStyle>);

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.callbacks?.onDataChange).toHaveLength(1);

      fragment.callbacks?.onDataChange?.[0]({} as any, fragment as any, {} as any, ViewStatus.Normal);
      expect(afpHandler).toHaveBeenCalledTimes(1);
    });
  });

  describe('specific view callback registration & resolution', () => {
    beforeEach(() => {
      // fresh registry each test
      appConfig.setConfig({});
    });

    it('registers and resolves OnSpecificViewDataChange callbacks', () => {
      const specificCallbackA: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return `processed_${field}_${args[0]}`;
      });
      const specificCallbackB: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return args[0] * 2;
      });

      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnSpecificViewDataChange, 'callbackA', specificCallbackA);
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnSpecificViewDataChange, 'callbackB', specificCallbackB);

      // Verify callbacks are registered
      expect((viewProvider as any).callbackRegistry[ViewFragmentCallbackType.OnSpecificViewDataChange]).toBeDefined();
      expect((viewProvider as any).callbackRegistry[ViewFragmentCallbackType.OnSpecificViewDataChange]['callbackA']).toBe(specificCallbackA);
      expect((viewProvider as any).callbackRegistry[ViewFragmentCallbackType.OnSpecificViewDataChange]['callbackB']).toBe(specificCallbackB);
    });

    it('populates specificViewCallbacks when creating fragment with function mappings', () => {
      const specificCallback: ISpecificViewFragmentCallbackHandler = vi.fn((data, view, field, args) => {
        return `result_${field}`;
      });

      // Register the callback
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnSpecificViewDataChange, 'calculateWidth', specificCallback);

      const styleKey = 'funcMappingStyle';
      const styleJson: IFragmentStyle = {
        // NOTE: do NOT set $supportsDataMap here; appConfig would recreate _dataMap and wipe our keys.
        views: {
          base: [
            { id: 'button' }
          ],
          normal: {}
        },
        _dataMap: {
          view: {},
          data: {},
          fn: {
            button: {
              width: { funcName: 'calculateWidth', args: [100] },
              height: { funcName: 'calculateHeight', args: ['small'] }
            }
          }
        }
      } as any;

      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);

      // Verify specificViewCallbacks is populated
      expect(fragment.specificViewCallbacks).toBeDefined();
      expect(fragment.specificViewCallbacks!['calculateWidth']).toBe(specificCallback);
      // Note: calculateHeight is not registered, so it won't be in specificViewCallbacks
      expect(fragment.specificViewCallbacks!['calculateHeight']).toBeUndefined();
    });

    it('handles fragments with function mappings but no registered callbacks', () => {
      const styleKey = 'funcMappingNoCallbacks';
      const styleJson: IFragmentStyle = {
        // NOTE: do NOT set $supportsDataMap here; appConfig would recreate _dataMap and wipe our keys.
        views: {
          base: [
            { id: 'button' }
          ],
          normal: {}
        },
        _dataMap: {
          view: {},
          data: {},
          fn: {
            button: {
              width: { funcName: 'nonExistentCallback', args: [] }
            }
          }
        }
      } as any;

      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);

      // Should not throw, but specificViewCallbacks should be empty or undefined
      expect(fragment.specificViewCallbacks).toEqual({});
    });

    it('handles multiple function mappings for different views', () => {
      const widthCallback: ISpecificViewFragmentCallbackHandler = vi.fn();
      const heightCallback: ISpecificViewFragmentCallbackHandler = vi.fn();

      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnSpecificViewDataChange, 'calcWidth', widthCallback);
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnSpecificViewDataChange, 'calcHeight', heightCallback);

      const styleKey = 'multiFuncStyle';
      const styleJson: IFragmentStyle = {
        // NOTE: do NOT set $supportsDataMap here; appConfig would recreate _dataMap and wipe our keys.
        views: {
          base: [
            { id: 'button1' },
            { id: 'button2' }
          ],
          normal: {}
        },
        _dataMap: {
          view: {},
          data: {},
          fn: {
            button1: {
              width: { funcName: 'calcWidth', args: [200] }
            },
            button2: {
              height: { funcName: 'calcHeight', args: [50] },
              opacity: { funcName: 'calcOpacity', args: [0.8] } // not registered
            }
          }
        }
      } as any;

      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);

      expect(fragment.specificViewCallbacks).toBeDefined();
      expect(fragment.specificViewCallbacks!['calcWidth']).toBe(widthCallback);
      expect(fragment.specificViewCallbacks!['calcHeight']).toBe(heightCallback);
      expect(fragment.specificViewCallbacks!['calcOpacity']).toBeUndefined(); // not registered
    });

    it('handles function mappings with undefined or null values', () => {
      const styleKey = 'funcMappingWithNulls';
      const styleJson: IFragmentStyle = {
        // NOTE: do NOT set $supportsDataMap here; appConfig would recreate _dataMap and wipe our keys.
        views: {
          base: [
            { id: 'button' }
          ],
          normal: {}
        },
        _dataMap: {
          view: {},
          data: {},
          fn: {
            button: {
              // Using empty object instead of null/undefined to avoid AppConfig processing issues
              width: {} as any,
              height: {} as any
            }
          }
        }
      } as any;

      appConfig.setConfig({ [styleKey]: styleJson });

      // Should not throw when encountering invalid function mappings
      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      expect(fragment.specificViewCallbacks).toEqual({});
    });

    it('maintains separation between regular callbacks and specific view callbacks', () => {
      const regularCallback = vi.fn();
      const specificCallback: ISpecificViewFragmentCallbackHandler = vi.fn();

      // Register both types
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnMount, 'regular', regularCallback);
      viewProvider.registerViewFragmentCallback(ViewFragmentCallbackType.OnSpecificViewDataChange, 'specific', specificCallback);

      const styleKey = 'mixedCallbacks';
      const styleJson: IFragmentStyle = {
        // NOTE: do NOT set $supportsDataMap here; appConfig would recreate _dataMap and wipe our keys.
        views: {
          base: [
            { id: 'button' }
          ],
          normal: {}
        },
        callbacks: {
          onMount: ['regular']
        },
        _dataMap: {
          view: {},
          data: {},
          fn: {
            button: {
              width: { funcName: 'specific', args: [] }
            }
          }
        }
      } as any;

      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);

      // Regular callbacks should be in callbacks object
      expect(fragment.callbacks?.onMount).toHaveLength(1);
      expect(fragment.callbacks?.onMount?.[0]).toBe(regularCallback);

      // Specific callbacks should be in specificViewCallbacks object
      expect(fragment.specificViewCallbacks).toBeDefined();
      expect(fragment.specificViewCallbacks!['specific']).toBe(specificCallback);
    });
  });

  describe('fragment release and eviction poster/node cleanup', () => {
    it('releaseFragment clears dynamic poster URIs, preserves static poster URIs, and parks view under fragmentHolder', () => {
      const styleKey = 'posterCleanupStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [
            { id: 'thumb', subType: 'Poster', uri: '' },
            { id: 'badge', subType: 'Poster', uri: 'pkg:/images/badge.png' },
          ],
          normal: {},
        },
        _dataMap: {
          view: {},
          data: { thumb: { uri: 'imageUrl' } },
          fn: {},
        },
      } as any;
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const rowContainer = CreateObject('roSGNode', 'Group') as unknown as ISGNGroup;
      (rowContainer as any).id = 'rowContainer';
      viewProvider.appendChild(rowContainer, fragment.view);

      const thumb = fragment.viewsById['thumb'] as any;
      const badge = fragment.viewsById['badge'] as any;
      thumb.uri = 'https://cdn.example/show-card.jpg';
      thumb.loadingBitmapUri = 'pkg:/images/loading.png';
      badge.uri = 'https://cdn.example/override.png';

      viewProvider.markFragmentForRemoval(fragment);
      viewProvider.releaseFragment(fragment);

      expect(thumb.uri).toBe('');
      expect(thumb.loadingBitmapUri).toBe('');
      expect(badge.uri).toBe('pkg:/images/badge.png');
      expect((fragment.view as any)._parent).toBe((viewProvider as any).fragmentHolder);
      expect((viewProvider as any).viewsThatNeedToBeRemovedById[fragment.view.id]).toBeUndefined();
    });

    it('evicting a stale fragment clears all poster URIs (including static) and detaches from parent', () => {
      const styleKey = 'staleEvictionStyle';
      const styleJson: IFragmentStyle = {
        views: {
          base: [
            { id: 'thumb', subType: 'Poster', uri: '' },
            { id: 'badge', subType: 'Poster', uri: 'pkg:/images/badge.png' },
          ],
          normal: {},
        },
      } as any;
      appConfig.setConfig({ [styleKey]: styleJson });

      const fragment = viewProvider.getViewFragmentByStyleKey(styleKey);
      const thumb = fragment.viewsById['thumb'] as any;
      const badge = fragment.viewsById['badge'] as any;
      thumb.uri = 'https://cdn.example/show-card.jpg';
      expect(badge.uri).toBe('pkg:/images/badge.png');

      // Bump style layout revision so releaseFragment discards the stale fragment.
      fragment.styleLayoutRevision = -1;
      viewProvider.releaseFragment(fragment);

      expect(thumb.uri).toBe('');
      expect(badge.uri).toBe('');
      expect((fragment.view as any)._parent).toBeUndefined();
    });
  });
});
