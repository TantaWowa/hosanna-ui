import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
// Critical: File-level platform mocks to avoid IDE resolution issues
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));
import { IStyle, IStyleDictionary, IFragmentStyle, AppConfig } from './AppConfig';
import { WebSGFont } from '@hs-src/hosanna-bridge-targets/web/sg/WebSGFont';
import { readFileSync } from 'fs';
import * as path from 'path';
import { CollectionViewReadingDirection, ICollectionViewDataSourceRow } from '@hs-src/hosanna-list/CollectionViewAPI';
import type { CollectionViewState } from '@hs-src/hosanna-list/CollectionView';
import { JsonData } from '../../async/AsyncApi';
import * as FragmentConstraintLayoutCache from '../../lib/FragmentConstraintLayoutCache';
import { applyConstraintSplitToDataMap } from '../../lib/fragment-constraint-datamap-split';
import { ViewManager } from '../../lib/ViewManager';
import { prepareUITestEnv } from '../../lib/test-utils';
import type { IViewFragmentDataMap } from './AppConfig';
import { ReadingDirection } from '../../lib/locale';

/** Mirrors runtime `applyConstraintSplitToDataMap` after style resolution. */
function expectedDataMapWithConstraintSplit(base: IViewFragmentDataMap): IViewFragmentDataMap {
  const copy: IViewFragmentDataMap = {
    ...base,
    view: base.view ?? {},
    data: base.data ?? {},
    fn: base.fn ?? {},
  };
  applyConstraintSplitToDataMap(copy);
  return copy;
}

const styleConfigPath = path.resolve(__dirname, './AppConfig.test.json');
const styleConfig = JSON.parse(readFileSync(styleConfigPath, 'utf-8'));

//FIXME
describe('AppConfig Tests', () => {
  let appConfig: AppConfig;

  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          invalidateViewState: vi.fn(),
        } as Partial<ViewManager>,
        hosannaDevice: {
          resolutionInfo: {
            suffix: 'fhd',
            scale: 1.0,
            width: 1920,
            height: 1080,
          }
        }
      },
    });
    appConfig = new AppConfig();
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  afterEach(() => {
    (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = undefined;
  });

  describe('resolved style LRU', () => {
    it('keeps recently read styles through eviction, branch invalidation and shrinking', () => {
      appConfig.setConfig({ a: { width: 1 }, b: { width: 2 }, c: { width: 3 }, d: { width: 4 } });
      appConfig.setBounds({ maxEntries: 3 });
      const a = appConfig.get('a');
      const b = appConfig.get('b');
      const c = appConfig.get('c');
      expect(appConfig.get('b')).toBe(b);
      expect(appConfig.get('b')).toBe(b);
      appConfig.get('d');
      expect(appConfig.get('c')).toBe(c);
      appConfig.invalidateCacheForBranch('d');
      appConfig.setBounds({ maxEntries: 1 });
      expect(appConfig.get('c')).toBe(c);
      expect(appConfig.get('a')).not.toBe(a);
      appConfig.setBounds({ maxEntries: 0 });
      expect(appConfig.clear()).toBe(0);
      expect(appConfig.get('a')).not.toBe(appConfig.get('a'));
      appConfig.setBounds({ maxEntries: 1 });
      appConfig.get('b');
      expect(appConfig.clear()).toBe(1);
    });

    it('preserves the order of survivors when trimming and removing either end', () => {
      appConfig.setConfig({ a: 1, b: 2, c: 3, d: 4, e: 5 });
      for (const key of ['a', 'b', 'c', 'd', 'e']) {
        appConfig.get(key);
      }
      appConfig.invalidateCacheForBranch('a');
      appConfig.invalidateCacheForBranch('e');
      expect(appConfig.trim()).toBe(2);
      appConfig.invalidateCacheForBranch('d');
      expect(appConfig.clear()).toBe(0);
      appConfig.get('a');
      expect(appConfig.trim(0)).toBe(1);
    });

    it('restores cached styles, generations and LRU order after a failed locale reset', () => {
      appConfig.setConfig({ a: { width: 1 }, b: { width: 2 }, translations: { en: {}, es: {} } });
      const a = appConfig.get('a');
      appConfig.get('b');
      appConfig.get('a');
      const generation = appConfig.getResolvedStyleGeneration('a');
      const revision = appConfig.getStyleLayoutRevision();
      const reset = appConfig.resetCache.bind(appConfig);
      const mock = vi.spyOn(appConfig, 'resetCache').mockImplementationOnce(() => {
        reset();
        throw new Error('Simulated reset failure');
      });
      appConfig.setLocale('es');
      mock.mockRestore();
      expect(appConfig.getLocale()).toBe('en');
      expect(appConfig.getStyleLayoutRevision()).toBe(revision);
      expect(appConfig.getResolvedStyleGeneration('a')).toBe(generation);
      expect(appConfig.trim(1)).toBe(1);
      expect(appConfig.get('a')).toBe(a);
      appConfig.setLocale('es');
      expect(appConfig.clear()).toBe(0);
    });
  });

  describe('Initialization and Basic Functionality', () => {
    it('tracks config loaded state', () => {
      expect(appConfig.isLoaded()).toBe(false);
      appConfig.setConfig({});
      expect(appConfig.isLoaded()).toBe(true);
    });

    it('initializes with empty styles', () => {
      appConfig.setConfig({});
      expect(appConfig.get('nonExistentStyle')).toBeUndefined();
    });

    it('returns a supplied default only when a configuration is missing', () => {
      appConfig.setConfig({
        falseStyle: false,
        zeroStyle: 0,
        emptyStringStyle: '',
        nullStyle: null,
      });

      expect(appConfig.get('missingStyle', 'fallback')).toBe('fallback');
      expect(appConfig.get('', 'fallback')).toBe('fallback');
      expect(appConfig.get('   ', 'fallback')).toBe('fallback');
      expect(appConfig.get('falseStyle', true)).toBe(false);
      expect(appConfig.get('zeroStyle', 42)).toBe(0);
      expect(appConfig.get('emptyStringStyle', 'fallback')).toBe('');
      expect(appConfig.get<null | string>('nullStyle', 'fallback')).toBeNull();
    });

    it('resolves zero radii and false flags inside native Effect styles', () => {
      appConfig.setConfig({
        tokens: { radius: 0, fill: false },
        effect: { borderRadius: ['~tokens.radius'], gradientFillContent: '~tokens.fill' },
      });

      expect(appConfig.get('effect')).toEqual({ borderRadius: [0], gradientFillContent: false });
    });

    it('resetCache clears fragment constraint layout cache hooks', () => {
      const spy = vi.spyOn(FragmentConstraintLayoutCache, 'clearFragmentConstraintLayoutCache');
      appConfig.resetCache();
      expect(spy).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });

    it('getStyleLayoutRevision starts at zero until styles are invalidated', () => {
      expect(appConfig.getStyleLayoutRevision()).toBe(0);
    });

    it('getStyleLayoutRevision increments on setConfig', () => {
      appConfig.setConfig({ btn: { color: 'blue' } });
      expect(appConfig.getStyleLayoutRevision()).toBe(1);
    });

    it('getStyleLayoutRevision increments on set', () => {
      appConfig.setConfig({ row: { height: 10 } });
      const afterConfig = appConfig.getStyleLayoutRevision();
      appConfig.set('row', { height: 20 });
      expect(appConfig.getStyleLayoutRevision()).toBe(afterConfig + 1);
    });

    it('getStyleLayoutRevision increments on resetCache', () => {
      appConfig.setConfig({ x: {} });
      const afterConfig = appConfig.getStyleLayoutRevision();
      appConfig.resetCache();
      expect(appConfig.getStyleLayoutRevision()).toBe(afterConfig + 1);
    });

    it('resolves hs_shape fragment JSON untouched during app-config parsing (shape compilation happens in ShapeLoader)', () => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
      appConfig.setConfig({
        cells: {
          hero: {
            $supportsDataMap: true,
            views: {
              base: [
                {
                  id: 'background',
                  subType: 'hs_shape',
                  width: 240,
                  height: 96,
                  shapeStyleKey: 'primary',
                },
              ],
              normal: {},
            },
          },
        },
      });

      const resolved = appConfig.get<JsonData>('cells.hero')!;
      const views = resolved.views as JsonData;
      const baseViews = views.base as JsonData[];
      const background = baseViews[0];

      expect(background.subType).toBe('hs_shape');
      expect(background.shapeStyleKey).toBe('primary');
      expect(background.fallbackUri).toBeUndefined();
    });

    it('updates a config branch and invalidates only cached entries under that branch', () => {
      appConfig.setConfig({
        phoneConfigurator: {
          colors: {
            normal: '#111111',
            focused: '#222222',
          },
        },
        phonePreview: {
          card: {
            color: '~phoneConfigurator.colors.normal',
          },
        },
        unrelated: {
          color: 'blue',
        },
      });

      const initialPhoneConfig = appConfig.get<JsonData>('phoneConfigurator');
      const initialPhonePreview = appConfig.get<JsonData>('phonePreview.card');
      const initialUnrelated = appConfig.get<JsonData>('unrelated');
      const initialRevision = appConfig.getStyleLayoutRevision();

      appConfig.updateBranch('phoneConfigurator.colors', { normal: '#333333' });
      appConfig.invalidateCacheForBranch('phonePreview');

      expect(appConfig.get<JsonData>('phoneConfigurator')).not.toBe(initialPhoneConfig);
      expect(appConfig.get<JsonData>('phoneConfigurator.colors')).toEqual({
        normal: '#333333',
        focused: '#222222',
      });
      expect(appConfig.get<JsonData>('phonePreview.card')).not.toBe(initialPhonePreview);
      expect(appConfig.get<JsonData>('phonePreview.card')).toEqual({ color: '#333333' });
      expect(appConfig.get<JsonData>('unrelated')).toBe(initialUnrelated);
      expect(appConfig.getStyleLayoutRevision()).toBe(initialRevision);
    });

    it('adds and retrieves styles directly', () => {
      const styles = {
        button: { color: 'blue', size: 'large' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('button')).toEqual(styles.button);
    });
  });

  describe('recursive style resolution on Roku', () => {
    beforeEach(() => {
      (globalThis as typeof globalThis & { __ROKU__?: boolean }).__ROKU__ = true;
    });

    it('limits helper calls across 350 uncached cards and reuses a cached result', () => {
      const card = {
        id: 'Card', width: 720, height: 640, focusable: true, title: 'Featured', horizontalAlignment: 'start',
        palette: ['#222222', '#d0d0d0', '#ffeecc'],
        child: {
          title: 'More', width: 400, height: 80, enabled: true, font: 'Large',
          horizontalAlignment: 'start', textColor: '#222222',
        },
      };
      const count = 350;
      const styles: IStyleDictionary = {};
      for (let i = 0; i < count; i++) styles['card' + i] = card;
      appConfig.setConfig(styles);

      // Use operation counts so host speed and test runner load cannot mask a regression.
      const helpers = appConfig as unknown as {
        resolveLogicalStyleValue(value: string, key: string): string;
        isExactComputedReference(value: string): boolean;
        isConstraintBinding(value: unknown): boolean;
        substituteLocaleInString(value: IStyle): IStyle;
        replaceLocaleInUrl(value: string): string;
      };
      const logical = vi.spyOn(helpers, 'resolveLogicalStyleValue');
      const computed = vi.spyOn(helpers, 'isExactComputedReference');
      const constraint = vi.spyOn(helpers, 'isConstraintBinding');
      const locale = vi.spyOn(helpers, 'substituteLocaleInString');
      const url = vi.spyOn(helpers, 'replaceLocaleInUrl');
      const debug = vi.spyOn(console, 'debug').mockImplementation(() => {});
      try {
        const results = [];
        for (let i = 0; i < count; i++) results.push(appConfig.get<typeof card>('card' + i)!);
        expect(results.every(c => c.horizontalAlignment === 'left' && c.child.horizontalAlignment === 'left')).toBe(true);
        expect(appConfig.get('card' + (count - 1))).toBe(results[count - 1]);
        expect(logical.mock.calls.length).toBeLessThanOrEqual(count * 2);
        expect(computed).not.toHaveBeenCalled();
        expect(constraint).not.toHaveBeenCalled();
        expect(locale).not.toHaveBeenCalled();
        expect(url).not.toHaveBeenCalled();

        results[0].child.title = 'Changed';
        results[0].palette[0] = 'Changed';
        expect(results[1].child.title).toBe('More');
        expect(card.child.title).toBe('More');
        expect(results[1].palette[0]).toBe('#222222');
        expect(card.palette[0]).toBe('#222222');
        expect(card.child.horizontalAlignment).toBe('start');
      } finally {
        debug.mockRestore();
        logical.mockRestore();
        computed.mockRestore();
        constraint.mockRestore();
        locale.mockRestore();
        url.mockRestore();
      }
    });

    it('keeps explicit nulls and case-distinct keys when adjacent bindings consume their fields', () => {
      const view = {
        id: 'title', a: '${data.title}', b: 'computed.width', c: 'computed._nested-1',
        text: 'computed.', Title: 'start', title: 'end', optional: null, translation: ['computed.dx', 8],
      };
      appConfig.setConfig({ cell: { $supportsDataMap: true, views: [view] } });
      const cell = appConfig.get<JsonData>('cell')!;
      expect(cell.views[0]).toStrictEqual({
        id: 'title', text: 'computed.', Title: 'start', title: 'end', optional: null, translation: [0, 8],
      });
      expect(cell._dataMap.data.title).toEqual({ a: 'title' });
      expect(cell._dataMap.view.title).toEqual({ b: 'computed.width', c: 'computed._nested-1', 'translation.0': 'computed.dx' });
      expect(view.a).toBe('${data.title}');
      expect(view.translation).toEqual(['computed.dx', 8]);
    });

    it('collects callback bindings on the copy without mutating the source', () => {
      const card = { title: '$(titleChanged)', width: 300, color: '$(colorChanged)' };
      appConfig.setConfig({ card });
      expect(appConfig.get('card')).toEqual({
        width: 300, observe: { title: 'titleChanged', color: 'colorChanged' },
      });
      expect(card).toEqual({ title: '$(titleChanged)', width: 300, color: '$(colorChanged)' });
    });

    it('preserves dictionary keys that shadow built-in object members', () => {
      const special = JSON.parse('{"__proto__":"plain text","title":"Card"}');
      const shadow = { hasOwnProperty: 'other', title: 'Label' };
      appConfig.setConfig({ special, shadow });
      expect(appConfig.get('special')).toStrictEqual(special);
      expect(appConfig.get('shadow')).toStrictEqual(shadow);
    });

    it('resolves references, repeated URL tokens and constraints after a locale change', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        icon: 'pkg:/icons/card@locale.png',
        base: { horizOrigin: 'end', image: '~icon' },
        card: {
          $extends: 'base', $supportsDataMap: true,
          short: '/@locale', uri: 'HTTPS://cdn/@locale/card@locale.png', label: 'user@locale.com',
          views: [{ id: 'title', translation: ['{{constraint.pin(left, poster.right, 24)}}', 20] }],
        },
      });
      for (const locale of ['en', 'es', 'en']) {
        appConfig.setLocale(locale);
        const card = appConfig.get<JsonData>('card')!;
        expect(card.horizOrigin).toBe('right');
        expect(card.image).toBe('pkg:/icons/card-' + locale + '.png');
        expect(card.short).toBe('/-' + locale);
        expect(card.uri).toBe('HTTPS://cdn/-' + locale + '/card-' + locale + '.png');
        expect(card.label).toBe('user@locale.com');
        expect(card.views[0].translation).toEqual([0, 20]);
        expect(card._dataMap.constraints).toEqual([
          { viewId: 'title', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24] },
        ]);
      }
    });
  });

  describe('Style Merging and Extension', () => {
    it('replaces a cached object with explicit null and clears it for undefined', () => {
      appConfig.setConfig({ row: { height: 10 } });
      expect(appConfig.get('row')).toEqual({ height: 10 });
      const revision = appConfig.getStyleLayoutRevision();

      appConfig.set('row', null);
      expect(appConfig.get('row', 'missing')).toBeNull();
      expect(appConfig.getStyleLayoutRevision()).toBe(revision + 1);

      appConfig.set('row', undefined);
      expect(appConfig.get('row', 'missing')).toBe('missing');
      expect(appConfig.getStyleLayoutRevision()).toBe(revision + 2);
    });

    it('stores null for absent keys, existing arrays and explicit replacements', () => {
      appConfig.setConfig({ row: { height: 10 }, offsets: [1, 2] });
      appConfig.set('offsets', null);
      expect(appConfig.get('offsets', 'fallback')).toBeNull();
      appConfig.set('missing', null);
      appConfig.set('row', null, false);
      expect(appConfig.get('missing', 'fallback')).toBeNull();
      expect(appConfig.get('row', 'fallback')).toBeNull();
    });

    it('preserves sibling fields while replacing nested nulls and arrays', () => {
      appConfig.setConfig({ row: { size: { width: 10, height: 20 }, colors: ['red'] } });
      appConfig.set('row', { size: { height: null }, colors: ['blue'] });
      expect(appConfig.get('row')).toEqual({ size: { width: 10, height: null }, colors: ['blue'] });
    });

    it('extends a style with $extends key', () => {
      const styles = {
        baseStyle: { color: 'blue', font: 'Arial' },
        extendedStyle: { $extends: 'baseStyle', size: 'large' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('extendedStyle')).toEqual({
        color: 'blue',
        font: 'Arial',
        size: 'large',
      });
    });

    it('overrides properties in extended style', () => {
      const styles = {
        baseStyle: { color: 'blue', font: 'Arial' },
        overrideStyle: { $extends: 'baseStyle', color: 'red' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('overrideStyle')).toEqual({
        color: 'red',
        font: 'Arial',
      });
    });
  });

  describe('Lazy Style Resolution with ~ References', () => {
    beforeEach(() => {
      const styles = {
        colors: {
          primary: 'blue',
          secondary: 'green',
        },
        buttonStyle: {
          color: '~colors.primary',
          background: 'white',
        },
        extendedButtonStyle: {
          $extends: 'buttonStyle',
          color: '~colors.secondary',
        },
      };
      appConfig.setConfig(styles);
    });

    it('resolves ~ references correctly within styles', () => {
      expect(appConfig.get('buttonStyle')).toEqual({
        color: 'blue',
        background: 'white',
      });
    });

    it('resolves ~ references with overridden properties in extended styles', () => {
      expect(appConfig.get('extendedButtonStyle')).toEqual({
        color: 'green',
        background: 'white',
      });
    });

    it('caches resolved styles to prevent re-computation', () => {
      const initialStyle = appConfig.get('buttonStyle');
      const cachedStyle = appConfig.get('buttonStyle');
      expect(cachedStyle).toBe(initialStyle); // Reference equality
    });
  });

  describe('Complex Nested Style Composition', () => {
    beforeEach(() => {
      const styles = {
        colors: {
          primary: 'blue',
          highlight: 'yellow',
        },
        textStyles: {
          header: { font: 'Arial', color: '~colors.primary' },
          subHeader: { $extends: 'textStyles.header', color: '~colors.highlight' },
        },
        buttonStyles: {
          primaryButton: { $extends: 'textStyles.header', size: 'large' },
          highlightedButton: { $extends: 'textStyles.subHeader', border: '1px solid black' },
        },
      };
      appConfig.setConfig(styles);
    });

    it('composes styles with nested ~ references and $extends', () => {
      expect(appConfig.get('textStyles.header')).toEqual({
        font: 'Arial',
        color: 'blue',
      });

      expect(appConfig.get('textStyles.subHeader')).toEqual({
        font: 'Arial',
        color: 'yellow',
      });

      expect(appConfig.get('buttonStyles.primaryButton')).toEqual({
        font: 'Arial',
        color: 'blue',
        size: 'large',
      });

      expect(appConfig.get('buttonStyles.highlightedButton')).toEqual({
        font: 'Arial',
        color: 'yellow',
        border: '1px solid black',
      });
    });
  });

  describe('Error Handling and Warnings', () => {
    it('leaves ~ reference intact if not found', () => {
      const styles = {
        missingReferenceStyle: { color: '~colors.nonExistent' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('missingReferenceStyle')).toEqual({
        color: '~colors.nonExistent',
      });
    });

    it('returns empty for unknown styles', () => {
      expect(appConfig.get('unknownStyle')).toBeUndefined();
    });
  });

  describe('resolveRowStyleForRow', () => {
    beforeEach(() => {
      const styles = {
        baseStyle: { height: 100, spacing: 10 },
        overrideStyle: { height: 120 },
      };
      appConfig.setConfig(styles);
    });

    it('resolves style based on settingsKey', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row1',
        items: [],
        data: {},
        settingsKey: 'baseStyle',
        settingsOverrides: {},
      };
      appConfig.resolveRowStyle(row);
      expect(row.settings).toEqual({ height: 100, spacing: 10 });
    });

    it('resolves style based on settingsKey with overrides', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row2',
        items: [],
        data: {},
        settingsKey: 'baseStyle',
        settingsOverrides: { height: 120 },
      };
      appConfig.resolveRowStyle(row);
      expect(row.settings).toEqual({ height: 120, spacing: 10 });
    });

    it('does not override existing settings', () => {
      const row: ICollectionViewDataSourceRow = {
        id: 'row3',
        items: [],
        data: {},
        settingsKey: 'baseStyle',
        settings: { height: 100, spacing: 10 },
        settingsOverrides: {},
      };
      appConfig.resolveRowStyle(row);
      expect(row.settings).toEqual({ height: 100, spacing: 10 });
    });

  });

  describe('Additional Tests', () => {
    it('handles circular references gracefully', () => {
      const styles = {
        circularStyle: { $extends: 'circularStyle', color: 'blue' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('circularStyle')).toEqual({
        color: 'blue',
      });
    });

    // removed out-of-date test

    it('handles deeply nested styles', () => {
      const styles = {
        level1: {
          level2: {
            level3: {
              color: 'blue',
            },
          },
        },
        deepStyle: { color: '~level1.level2.level3.color' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('deepStyle')).toEqual({
        color: 'blue',
      });
    });

    it('handles different data types in styles', () => {
      const styles: { [key: string]: IStyle } = {
        stringStyle: 'blue',
        numberStyle: 42,
        arrayStyle: ['red', 'green', 'blue'],
        objectStyle: { color: 'blue', size: 'large' },
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('stringStyle')).toEqual('blue');
      expect(appConfig.get('numberStyle')).toEqual(42);
      expect(appConfig.get('arrayStyle')).toEqual(['red', 'green', 'blue']);
      expect(appConfig.get('objectStyle')).toEqual({ color: 'blue', size: 'large' });
    });

    it('handles edge cases with empty, null, and undefined values', () => {
      const styles: { [key: string]: IStyle } = {
        emptyStringStyle: '',
        nullStyle: null,
        undefinedStyle: undefined,
      };
      appConfig.setConfig(styles);

      expect(appConfig.get('emptyStringStyle')).toEqual('');
      expect(appConfig.get('nullStyle')).toBeNull();
      expect(appConfig.get('undefinedStyle')).toBeUndefined();
    });
  });

  //FIXME
  describe('Data Mapping in resolveNestedStyleValue with viewJson', () => {
    let appConfig: AppConfig;

    beforeEach(() => {
      appConfig = new AppConfig();
    });

    it('correctly maps data, cell, and function fields in viewJson', () => {
      const viewJson: IStyle = {
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              translation: [10, 20],
              size: '${view.width}', // Reference to a cell property
              uri: '${data.image.url}', // Reference to data property
              title: '${fn.getTitle}', // Reference to a function
            },
            {
              id: 'view2',
              visible: true,
              label: '${data.label}', // Reference to data property
              isLocked: '${data.rights.locked}', // Nested data reference
            },
            {
              id: 'view3',
              fontSize: '${view.font.size}', // Nested cell property
              subtitle: '${fn.getSubtitle}', // Reference to a different function
              backgroundColor: '#FFFFFF',
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toEqual({
        view: {
          view1: {
            size: 'width',
          },
          view3: {
            fontSize: 'font.size',
          },
        },
        data: {
          view1: {
            uri: 'image.url',
          },
          view2: {
            label: 'label',
            isLocked: 'rights.locked',
          },
        },
        fn: {
          view1: {
            title: { funcName: 'getTitle', args: [] },
          },
          view3: {
            subtitle: { funcName: 'getSubtitle', args: [] },
          },
        },
      });
    });

    it('no $supportsDataMap value, no mappings', () => {
      const viewJson: IStyle = {
        "someCell": {
          "views": {
            "base": [
              {
                "id": "poster",
                "subType": "Poster",
                "loadSync": true,
                "loadDisplayMode": "ScaleToFill",
                "loadWidth": "384",
                "loadHeight": "216",
                "width": "384",
                "height": "216",
                "scaleRotateCenter": [192, 108],
                "uri": "${data.imageUrl}",
                "scale": [1.0, 1.0],
                "opacity": 0.8
              },
              {
                "id": "label",
                "subType": "label",
                "text": "${data.title}",
                "fontKey": "~theme.fonts.text-regular-20",
                "color": "~theme.colors.lightGrey"
              }
            ],
            "normal": {
              "poster": {
                "scale": [1.0, 1.0],
                "opacity": 0.8
              },
              "label": {
                "fontKey": "~theme.fonts.text-regular-20",
                "color": "~theme.colors.lightGrey",
                "translation": [0, 0]
              }
            },
            "focused": {
              "poster": {
                "scale": [1.00, 1.00],
                "opacity": 1.0
              },
              "label": {
                "fontKey": "~theme.fonts.text-regular-24",
                "color": "~theme.colors.white",
                "translation": [0, 0]
              }
            }
          }

        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toBeUndefined();
    });

    it('$supportsDataMap: false, no mappings', () => {
      const viewJson: IStyle = {
        someCell: {
          $supportsDataMap: false,
          views: [
            {
              id: 'view1',
              size: '${view.width}',
              uri: '${data.image.url}',
              title: '${fn.getTitle}',
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toBeUndefined();
    });

    it('$supportsDataMap: true, no mappings', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              translation: [10, 20],
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toEqual({
        view: {},
        data: {},
        fn: {},
      });
    });

    it('$supportsDataMap: true, preserves explicit constraint mappings', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          _dataMap: {
            constraints: [
              { viewId: 'view1', property: 'x', fn: 'pin', args: ['cell', 'left', 'left', 10] }
            ],
          },
          views: [
            {
              id: 'view1',
              translation: [10, 20],
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toEqual(
        expectedDataMapWithConstraintSplit({
          view: {},
          data: {},
          fn: {},
          constraints: [
            { viewId: 'view1', property: 'x', fn: 'pin', args: ['cell', 'left', 'left', 10] },
          ],
        }),
      );
    });

    it('$supportsDataMap: true, compiles inline field constraints into constraint mappings', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          views: {
            base: [
              {
                id: 'poster',
                subType: 'Poster',
                width: 384,
                height: 216,
              },
              {
                id: 'titleLabel',
                subType: 'Label',
                text: '{{data.title}}',
                width: '{{constraint.fillX(cell.left, cell.right, 0, 40)}}',
                translation: [
                  '{{constraint.pin(left, poster.right, 24)}}',
                  '{{constraint.pin(top, poster.top, 0)}}',
                ],
              },
            ],
            normal: {},
          },
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews.views.base[1]).toEqual({
        id: 'titleLabel',
        subType: 'Label',
        text: '{{data.title}}',
      });
      expect(resolvedViews._dataMap).toEqual(
        expectedDataMapWithConstraintSplit({
          view: {},
          data: {},
          fn: {},
          constraints: [
            { viewId: 'titleLabel', property: 'width', fn: 'fillX', args: ['cell', 'left', 'cell', 'right', 0, 40] },
            { viewId: 'titleLabel', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24] },
            { viewId: 'titleLabel', property: 'y', fn: 'pin', args: ['poster', 'top', 'top', 0] },
          ],
        }),
      );
    });

    it('$supportsDataMap: true, preserves literal translation axis when only one axis is constrained', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              translation: ['{{constraint.pin(left, poster.right, 24)}}', 20],
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews.views[0].translation).toEqual([0, 20]);
      expect(resolvedViews._dataMap.constraints).toEqual([
        { viewId: 'view1', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24] },
      ]);
    });

    it('$supportsDataMap: true, preserves both fill anchors from inline constraints', () => {
      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'descriptionLabel',
              width: '{{constraint.fillX(titleLabel.left, cell.right, 0, 40)}}',
            },
          ],
        },
      });

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews._dataMap.constraints).toEqual([
        { viewId: 'descriptionLabel', property: 'width', fn: 'fillX', args: ['titleLabel', 'left', 'cell', 'right', 0, 40] },
      ]);
      expect(resolvedViews.views[0]).toEqual({ id: 'descriptionLabel' });
    });

    it('$supportsDataMap: true, compiles inline match constraints into constraint mappings', () => {
      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'background',
              width: '{{constraint.matchSize(cell)}}',
            },
            {
              id: 'titleBg',
              translation: [
                '{{constraint.matchFrame(titleLabel, -18, -12, -18, -12)}}',
                0,
              ],
            },
          ],
        },
      });

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews._dataMap.constraints).toEqual([
        { viewId: 'background', property: 'width', fn: 'matchSize', args: ['cell'] },
        { viewId: 'titleBg', property: 'x', fn: 'matchFrame', args: ['titleLabel', -18, -12, -18, -12] },
      ]);
      expect(resolvedViews.views).toEqual([{ id: 'background' }, { id: 'titleBg', translation: [0, 0] }]);
    });

    it('$supportsDataMap: true, sorts explicit and inline constraints by priority then author order', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          _dataMap: {
            constraints: [
              { viewId: 'view1', property: 'x', fn: 'pin', args: ['cell', 'left', 'left', 10], options: { priority: 50 } },
            ],
          },
          views: [
            {
              id: 'view1',
              width: '{{constraint.fillX(cell.left, cell.right, 0, 40, { priority: 25 })}}',
              translation: ['{{constraint.pin(left, poster.right, 24, 100)}}', 20],
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews._dataMap.constraints).toEqual([
        { viewId: 'view1', property: 'width', fn: 'fillX', args: ['cell', 'left', 'cell', 'right', 0, 40], options: { priority: 25 } },
        { viewId: 'view1', property: 'x', fn: 'pin', args: ['cell', 'left', 'left', 10], options: { priority: 50 } },
        { viewId: 'view1', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24], options: { priority: 100 } },
      ]);
    });

    it('$supportsDataMap: true, normalizes legacy explicit constraint priority before sorting', () => {
      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          _dataMap: {
            constraints: [
              { viewId: 'view1', property: 'x', fn: 'pin', args: ['cell', 'left', 'left', 10], priority: 50 },
            ],
          },
          views: [
            {
              id: 'view1',
              translation: ['{{constraint.pin(left, poster.right, 24, 100)}}', 20],
            },
          ],
        },
      } as IStyleDictionary);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews._dataMap.constraints).toEqual([
        { viewId: 'view1', property: 'x', fn: 'pin', args: ['cell', 'left', 'left', 10], options: { priority: 50 } },
        { viewId: 'view1', property: 'x', fn: 'pin', args: ['poster', 'left', 'right', 24], options: { priority: 100 } },
      ]);
    });

    it('$supportsDataMap: true, compiles inline constraint options into rule options', () => {
      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              width: '{{constraint.fillX(left, cell.right, 0, 40, { priority: 100, min: 120, max: 520 })}}',
              height: '{{constraint.aspectRatio(1.777, "width", { max: 360 })}}',
            },
          ],
        },
      });

      const resolvedViews = appConfig.get<JsonData>('someCell')!;

      expect(resolvedViews._dataMap.constraints).toEqual([
        { viewId: 'view1', property: 'height', fn: 'aspectRatio', args: [1.777, 'width'], options: { max: 360 } },
        { viewId: 'view1', property: 'width', fn: 'fillX', args: ['view1', 'left', 'cell', 'right', 0, 40], options: { priority: 100, min: 120, max: 520 } },
      ]);
    });

    it('$supportsDataMap: true, rejects malformed inline constraints with view id and expression', () => {
      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              translation: ['{{constraint.pin(left, poster.invalidEdge, 24)}}', 20],
            },
          ],
        },
      });

      expect(() => appConfig.get<JsonData>('someCell')).toThrow(/view1.*poster\.invalidEdge/);

      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              translation: ['{{constraint.pin(left, poster.right, 24, high)}}', 20],
            },
          ],
        },
      });

      expect(() => appConfig.get<JsonData>('someCell')).toThrow(/priority.*view1/);

      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              width: '{{constraint.fillX(left, cell.right, 0, 40, { minimum: 120 })}}',
            },
          ],
        },
      });

      expect(() => appConfig.get<JsonData>('someCell')).toThrow(/minimum.*view1.*constraint\.fillX/);

      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              width: '{{constraint.fillX(left, cell.right, 0, 40, { min: wide })}}',
            },
          ],
        },
      });

      expect(() => appConfig.get<JsonData>('someCell')).toThrow(/min.*view1.*constraint\.fillX/);

      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              width: '{{constraint.fillX(left, cell.right, 0, 40, { priority: 1.5 })}}',
            },
          ],
        },
      });

      expect(() => appConfig.get<JsonData>('someCell')).toThrow(/priority.*view1.*constraint\.fillX/);

      appConfig.setConfig({
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              width: '{{constraint.fillX(left, cell.right, 0, 40, { min: 520, max: 120 })}}',
            },
          ],
        },
      });

      expect(() => appConfig.get<JsonData>('someCell')).toThrow(/min > max.*view1.*constraint\.fillX/);
    });

    it('$supportsDataMap: true, preserves explicit computed mappings', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          _dataMap: {
            computed: [
              { name: 'titleLines', fn: 'select', args: ['focus', 2, 1] }
            ],
          },
          views: [
            {
              id: 'view1',
              maxLines: 1,
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toEqual({
        view: {},
        data: {},
        fn: {},
        computed: [
          { name: 'titleLines', fn: 'select', args: ['focus', 2, 1] }
        ],
      });
    });

    it('maps exact computed view properties into _dataMap.view and removes them from initial SG style', () => {
      const viewJson: IStyleDictionary = {
        someCell: {
          $supportsDataMap: true,
          _dataMap: {
            computed: [
              { name: 'titleLines', fn: 'select', args: ['focus', 2, 1] }
            ],
          },
          views: [
            {
              id: 'title',
              subType: 'Label',
              maxLines: 'computed.titleLines',
              text: 'computed.titleLines inline text is not v1 syntax',
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toEqual({
        view: {
          title: {
            maxLines: 'computed.titleLines',
          },
        },
        data: {},
        fn: {},
        computed: [
          { name: 'titleLines', fn: 'select', args: ['focus', 2, 1] }
        ],
      });
      expect((resolvedViews.views as JsonData[])[0]).not.toHaveProperty('maxLines');
      expect((resolvedViews.views as JsonData[])[0].text).toBe('computed.titleLines inline text is not v1 syntax');
    });

    it('$supportsDataMap: false, mappings', () => {
      const viewJson: IStyle = {
        someCell: {
          $supportsDataMap: false,
          views: [
            {
              id: 'view1',
              size: '${view.width}',
              uri: '${data.image.url}',
              title: '${fn.getTitle}',
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toBeUndefined();
    });

    it('$supportsDataMap: true, mappings', () => {
      const viewJson: IStyle = {
        someCell: {
          $supportsDataMap: true,
          views: [
            {
              id: 'view1',
              size: '${view.width}',
              uri: '${data.image.url}',
              title: '${fn.getTitle}',
            },
          ],
        },
      };
      appConfig.setConfig(viewJson);

      const resolvedViews = appConfig.get<JsonData>('someCell')!;
      expect(resolvedViews._dataMap).toEqual({
        view: {
          view1: {
            size: 'width',
          },
        },
        data: {
          view1: {
            uri: 'image.url',
          },
        },
        fn: {
          view1: {
            title: { funcName: 'getTitle', args: [] },
          },
        },
      });
    });
  });

  describe('AppConfig.test.json tests', () => {
    let appConfig: AppConfig;

    beforeEach(() => {
      appConfig = new AppConfig();
      appConfig.setConfig(styleConfig);
    });

    it('should retrieve color tokens', () => {
      expect(appConfig.get('theme.colors.black')).toBe('#000000');
      expect(appConfig.get('theme.colors.white')).toBe('#FFFFFF');
      expect(appConfig.get('theme.colors.red')).toBe('#EA1D2D');
    });

    it('should retrieve font tokens', () => {
      expect(appConfig.get('theme.fonts.heading-56')).toBe('Ag-heading, 56');
      expect(appConfig.get('theme.fonts.body4')).toBe('Ag-regular, 20');
      expect(appConfig.get('theme.fonts.body-bold4')).toBe('Ag-semibold, 16');
    });

    it('should retrieve some text settings', () => {
      const text = appConfig.get<JsonData>('text.es.settings')!;
      expect(text).toBeDefined();
      expect(text).toHaveProperty('login.email');
      expect(text['login.email']).toBe('Correo electrónico');
    });
    it('retrieves style with ... format', () => {
      expect(appConfig.get('text.es.settings.login.email')).toBe('Correo electrónico');
    });

    it('should retrieve row settings', () => {
      const rowSettings = appConfig.get<JsonData>('collectionViews.rows.regular.settings')!;
      expect(rowSettings).toBeDefined();
      expect(rowSettings).toHaveProperty('class');
      expect(rowSettings.class).toBe('HorizontalRow');
    });

  });

  describe('appConfig.get with $RES$ substitution', () => {
    const runTestWithResolution = (resolutionSuffix: string) => {
      it(`correctly resolves $RES$ to "${resolutionSuffix}"`, () => {
        const viewJson: IStyle = {
          someCell: {
            $supportsDataMap: true,
            views: [
              {
                id: 'view1',
                uri: '${data.image.$RES$url}', // test $RES$ usage
                title: '${fn.getTitle}',
              },
            ],
          },
        };

        appConfig['resolutionSuffix'] = resolutionSuffix;
        appConfig.setConfig(viewJson);

        const resolvedViews = appConfig.get<JsonData>('someCell')!;

        expect(resolvedViews._dataMap).toEqual({
          data: {
            view1: {
              uri: `image.${resolutionSuffix}url`, // expected substitution
            },
          },
          view: {},
          fn: {
            view1: {
              title: { funcName: 'getTitle', args: [] },
            },
          },
        });
      });
    };

    runTestWithResolution('-fhd');
    runTestWithResolution('-hd');
  });

  describe('appConfig.get with @locale substitution', () => {
    it('correctly resolves @locale to -en when locale is en', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        cells: {
          hero: {
            views: {
              base: [
                {
                  id: 'poster',
                  uri: 'pkg:/assets/images/hero@locale.png',
                },
              ],
            },
          },
        },
      });
      appConfig.setLocale('en');

      const resolved = appConfig.get<JsonData>('cells.hero')!;
      expect(resolved.views.base[0].uri).toBe('pkg:/assets/images/hero-en.png');
    });

    it('correctly resolves @locale to -es when locale is es', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        cells: {
          hero: {
            views: {
              base: [
                {
                  id: 'poster',
                  uri: 'pkg:/assets/images/hero@locale.png',
                },
              ],
            },
          },
        },
      });
      appConfig.setLocale('es');

      const resolved = appConfig.get<JsonData>('cells.hero')!;
      expect(resolved.views.base[0].uri).toBe('pkg:/assets/images/hero-es.png');
    });

    it('uses default locale (en) when setLocale not called', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        cells: {
          hero: {
            views: {
              base: [
                {
                  id: 'poster',
                  uri: 'pkg:/assets/images/hero@locale.png',
                },
              ],
            },
          },
        },
      });
      // currentLanguage defaults to 'en'

      const resolved = appConfig.get<JsonData>('cells.hero')!;
      expect(resolved.views.base[0].uri).toBe('pkg:/assets/images/hero-en.png');
    });

    it('clears cache on setLocale so @locale is re-resolved', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        cells: {
          hero: {
            views: {
              base: [
                {
                  id: 'poster',
                  uri: 'pkg:/assets/images/hero@locale.png',
                },
              ],
            },
          },
        },
      });
      appConfig.setLocale('en');
      const resolvedEn = appConfig.get<JsonData>('cells.hero')!;
      expect(resolvedEn.views.base[0].uri).toBe('pkg:/assets/images/hero-en.png');

      appConfig.setLocale('es');
      const resolvedEs = appConfig.get<JsonData>('cells.hero')!;
      expect(resolvedEs.views.base[0].uri).toBe('pkg:/assets/images/hero-es.png');
    });

    it('resolves @locale in ~ reference values', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        cells: {
          heroUri: 'pkg:/assets/images/hero@locale.png',
          hero: {
            views: {
              base: [
                {
                  id: 'poster',
                  uri: '~cells.heroUri',
                },
              ],
            },
          },
        },
      });
      appConfig.setLocale('es');

      const resolved = appConfig.get<JsonData>('cells.hero')!;
      expect(resolved.views.base[0].uri).toBe('pkg:/assets/images/hero-es.png');
    });

    it('substitutes @locale for top-level string style entries (cached get path)', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        assets: { poster: 'pkg:/images/p@locale.png' },
      });
      appConfig.setLocale('en');
      expect(appConfig.get<string>('assets.poster')).toBe('pkg:/images/p-en.png');
    });

    it('does not rewrite @locale in non-URL-like strings (e.g. copy/emails)', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        copy: { line: 'Contact us at help@locale.com' },
      });
      appConfig.setLocale('en');
      expect(appConfig.get<string>('copy.line')).toBe('Contact us at help@locale.com');
    });

    it('substitutes @locale in root-relative web asset paths', () => {
      appConfig.setConfig({
        translations: { en: {}, es: {} },
        web: { img: '/assets/hero@locale.png' },
      });
      appConfig.setLocale('es');
      expect(appConfig.get<string>('web.img')).toBe('/assets/hero-es.png');
    });
  });

  describe('locale direction and logical layout values', () => {
    it('exposes locale, infers RTL language tags, and notifies removable subscribers', () => {
      appConfig.setConfig({ translations: { en: {}, ar: {} } });
      const handler = vi.fn();
      const subscriptionId = appConfig.subscribeLocaleChanges(handler);

      expect(appConfig.getLocale()).toBe('en');
      expect(appConfig.getReadingDirection()).toBe(ReadingDirection.LeftToRight);

      appConfig.setLocale('ar');
      expect(appConfig.getLocale()).toBe('ar');
      expect(appConfig.getReadingDirection()).toBe(ReadingDirection.RightToLeft);
      expect(handler).toHaveBeenCalledWith({
        locale: 'ar',
        previousLocale: 'en',
        readingDirection: ReadingDirection.RightToLeft,
      });

      appConfig.unsubscribeLocaleChanges(subscriptionId);
      appConfig.setLocale('en');
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('treats setting the active locale as a true no-op', () => {
      appConfig.setConfig({
        translations: { en: { title: 'Cats' }, ar: { title: 'قطط' } },
        card: { color: 'cream' },
      });
      const handler = vi.fn();
      appConfig.subscribeLocaleChanges(handler);
      const revision = appConfig.getStyleLayoutRevision();
      const cachedCard = appConfig.get<JsonData>('card');

      appConfig.setLocale('en');

      expect(appConfig.getStyleLayoutRevision()).toBe(revision);
      expect(appConfig.get<JsonData>('card')).toBe(cachedCard);
      expect(handler).not.toHaveBeenCalled();
      expect(appConfig.get<JsonData>('locale')).toEqual({ title: 'Cats' });
    });

    it('keeps locale assignment atomic when installing the locale branch fails', () => {
      appConfig.setConfig({
        translations: { en: { title: 'Cats' }, ar: { title: 'قطط' } },
      });
      const handler = vi.fn();
      appConfig.subscribeLocaleChanges(handler);
      const revision = appConfig.getStyleLayoutRevision();
      const resetSpy = vi.spyOn(appConfig, 'resetCache').mockImplementation(() => {
        throw new Error('cache reset failed');
      });
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      appConfig.setLocale('ar');

      expect(appConfig.getLocale()).toBe('en');
      expect(appConfig.getReadingDirection()).toBe(ReadingDirection.LeftToRight);
      expect(appConfig.getStyleLayoutRevision()).toBe(revision);
      expect(appConfig.get<JsonData>('locale')).toEqual({ title: 'Cats' });
      expect(handler).not.toHaveBeenCalled();
      resetSpy.mockRestore();
      consoleSpy.mockRestore();
    });

    it('notifies subscribers synchronously after the locale is committed', () => {
      appConfig.setConfig({ translations: { en: {}, ar: {} } });
      const observations: string[] = [];
      appConfig.subscribeLocaleChanges((event) => {
        observations.push(`${event.locale}:${appConfig.getLocale()}:${appConfig.getReadingDirection()}`);
      });

      appConfig.setLocale('ar');
      observations.push('returned');

      expect(observations).toEqual(['ar:ar:rtl', 'returned']);
    });

    it('allows locale metadata to override language-prefix inference', () => {
      appConfig.setConfig({
        translations: { en: {}, 'az-Arab': {} },
        locales: {
          'az-Arab': { readingDirection: ReadingDirection.RightToLeft },
        },
      });

      appConfig.setLocale('az-Arab');
      expect(appConfig.getReadingDirection()).toBe(ReadingDirection.RightToLeft);
    });

    it('hands the shared direction directly to CollectionView state', () => {
      appConfig.setConfig({ translations: { en: {}, ar: {} } });
      appConfig.setLocale('ar');

      const collectionState: Pick<CollectionViewState, 'readingDirection'> = {
        readingDirection: appConfig.getReadingDirection(),
      };

      expect(collectionState.readingDirection).toBe(CollectionViewReadingDirection.RightToLeft);
      expect(CollectionViewReadingDirection.LeftToRight).toBe(ReadingDirection.LeftToRight);
      expect(CollectionViewReadingDirection.RightToLeft).toBe(ReadingDirection.RightToLeft);
    });

    it('resolves start/end alignment values when styles are resolved', () => {
      appConfig.setConfig({
        translations: { en: {}, ar: {} },
        title: {
          horizontalAlignment: 'start',
          horizAlign: 'end',
          horizOrigin: 'start',
        },
      });

      appConfig.setLocale('en');
      expect(appConfig.get<JsonData>('title')).toMatchObject({
        horizontalAlignment: 'left',
        horizAlign: 'right',
        horizOrigin: 'left',
      });

      appConfig.setLocale('ar');
      expect(appConfig.get<JsonData>('title')).toMatchObject({
        horizontalAlignment: 'right',
        horizAlign: 'left',
        horizOrigin: 'right',
      });
    });

    it('resolves inline and explicit logical constraint edges and mirrors margins/spans in RTL', () => {
      appConfig.setConfig({
        translations: { en: {}, ar: {} },
        cell: {
          $supportsDataMap: true,
          _dataMap: {
            view: {},
            data: {},
            fn: {},
            constraints: [
              {
                viewId: 'explicitTitle',
                property: 'x',
                fn: 'pin',
                args: ['cell', 'start', 'end', 0],
              },
              {
                viewId: 'explicitFill',
                property: 'width',
                fn: 'fillX',
                args: ['cell', 'start', 'cell', 'end', 24, 8],
              },
            ],
          },
          views: {
            base: [
              {
                id: 'inlineTitle',
                translation: ['{{constraint.pin(start, cell.end, 8)}}', 0],
              },
              {
                id: 'durationBadge',
                translation: ['{{constraint.pin(end, mediaMask.end, -8)}}', 0],
              },
              {
                id: 'physicalPin',
                translation: ['{{constraint.pin(right, mediaMask.right, -8)}}', 0],
              },
              {
                id: 'bodyText',
                width: '{{constraint.fillX(cell.start, cell.end, 96, 24)}}',
              },
              {
                id: 'betweenSiblings',
                width: '{{constraint.fillX(icon.end, badge.start, 12, 8)}}',
              },
              {
                id: 'physicalFill',
                width: '{{constraint.fillX(cell.left, cell.right, 10, 20)}}',
              },
            ],
            normal: {},
          },
        },
      });

      appConfig.setLocale('en');
      const ltrResolved = appConfig.get<JsonData>('cell')!;
      expect(ltrResolved._dataMap.constraints).toEqual(expect.arrayContaining([
        expect.objectContaining({ viewId: 'explicitTitle', args: ['cell', 'left', 'right', 0] }),
        expect.objectContaining({ viewId: 'explicitFill', args: ['cell', 'left', 'cell', 'right', 24, 8] }),
        expect.objectContaining({ viewId: 'inlineTitle', args: ['cell', 'left', 'right', 8] }),
        expect.objectContaining({ viewId: 'durationBadge', args: ['mediaMask', 'right', 'right', -8] }),
        expect.objectContaining({ viewId: 'physicalPin', args: ['mediaMask', 'right', 'right', -8] }),
        expect.objectContaining({ viewId: 'bodyText', args: ['cell', 'left', 'cell', 'right', 96, 24] }),
        expect.objectContaining({ viewId: 'betweenSiblings', args: ['icon', 'right', 'badge', 'left', 12, 8] }),
        expect.objectContaining({ viewId: 'physicalFill', args: ['cell', 'left', 'cell', 'right', 10, 20] }),
      ]));

      appConfig.setLocale('ar');
      const rtlResolved = appConfig.get<JsonData>('cell')!;
      expect(rtlResolved._dataMap.constraints).toEqual(expect.arrayContaining([
        expect.objectContaining({ viewId: 'explicitTitle', args: ['cell', 'right', 'left', 0] }),
        expect.objectContaining({ viewId: 'explicitFill', args: ['cell', 'left', 'cell', 'right', 8, 24] }),
        expect.objectContaining({ viewId: 'inlineTitle', args: ['cell', 'right', 'left', -8] }),
        expect.objectContaining({ viewId: 'durationBadge', args: ['mediaMask', 'left', 'left', 8] }),
        expect.objectContaining({ viewId: 'physicalPin', args: ['mediaMask', 'right', 'right', -8] }),
        expect.objectContaining({ viewId: 'bodyText', args: ['cell', 'left', 'cell', 'right', 24, 96] }),
        expect.objectContaining({ viewId: 'betweenSiblings', args: ['badge', 'right', 'icon', 'left', 8, 12] }),
        expect.objectContaining({ viewId: 'physicalFill', args: ['cell', 'left', 'cell', 'right', 10, 20] }),
      ]));
    });
  });

  describe('Fragment callback name maps', () => {
    let appConfig: AppConfig;

    beforeEach(() => {
      appConfig = new AppConfig();
    });

    it('inherits optional focus callbacks while allowing a derived style to disable one channel', () => {
      appConfig.setConfig({
        baseProgress: {
          views: { base: [], normal: {} },
          callbacks: {
            onFocusPercentChanged: ['animateCell'],
            onRowFocusPercentChanged: ['animateRow'],
          },
        },
        rowProgress: {
          $extends: 'baseProgress',
          callbacks: { onFocusPercentChanged: [] },
        },
      });

      const resolved = appConfig.get<IFragmentStyle>('rowProgress');

      expect(resolved?.callbacks?.onFocusPercentChanged).toEqual([]);
      expect(resolved?.callbacks?.onRowFocusPercentChanged).toEqual(['animateRow']);
    });

    it('retains callback name arrays on a base fragment style', () => {
      appConfig.setConfig({
        fragmentBase: {
          views: { base: [], normal: {} },
          callbacks: {
            onMount: ['baseMount'],
            onApplyViewStatus: ['baseApply']
          }
        }
      });

      const style = appConfig.get<JsonData>('fragmentBase')!;
      expect(style.callbacks).toBeDefined();
      expect(style.callbacks.onMount).toEqual(['baseMount']);
      expect(style.callbacks.onApplyViewStatus).toEqual(['baseApply']);
      expect(style.callbacks.onUnmount).toBeUndefined();
    });

    it('merges callbacks from $extends without overwriting existing arrays', () => {
      appConfig.setConfig({
        fragmentBase: {
          views: { base: [], normal: {} },
          callbacks: {
            onMount: ['baseMount']
          }
        },
        fragmentExtended: {
          $extends: 'fragmentBase',
          views: { base: [], normal: {} },
          callbacks: {
            onUnmount: ['extUnmount']
          }
        }
      });

      const style = appConfig.get<JsonData>('fragmentExtended')!;
      expect(style.callbacks.onMount).toEqual(['baseMount']);
      expect(style.callbacks.onUnmount).toEqual(['extUnmount']);
    });

    it('overrides existing callback arrays when redefined in extending style', () => {
      appConfig.setConfig({
        fragmentBase: {
          views: { base: [], normal: {} },
          callbacks: {
            onMount: ['baseMount'],
            onApplyViewStatus: ['baseApply']
          }
        },
        fragmentOverride: {
          $extends: 'fragmentBase',
          views: { base: [], normal: {} },
          callbacks: {
            onMount: ['overrideMount'],
            onApplyViewStatus: ['overrideApply'],
            onUnmount: ['overrideUnmount']
          }
        }
      });

      const style = appConfig.get<JsonData>('fragmentOverride')!;
      expect(style.callbacks.onMount).toEqual(['overrideMount']); // overridden
      expect(style.callbacks.onApplyViewStatus).toEqual(['overrideApply']); // overridden
      expect(style.callbacks.onUnmount).toEqual(['overrideUnmount']); // added
    });

    it('handles missing callbacks object gracefully', () => {
      appConfig.setConfig({
        fragmentNoCallbacks: { views: { base: [], normal: {} } }
      });
      const style = appConfig.get<JsonData>('fragmentNoCallbacks')!;
      expect(style.callbacks).toBeUndefined();
    });
  });

  describe('parseFunctionMapping', () => {
    let appConfig: AppConfig;

    beforeEach(() => {
      appConfig = new AppConfig();
    });

    it('parses simple function name without arguments', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('getTitle()');
      expect(result).toEqual({
        funcName: 'getTitle',
        args: []
      });
    });

    it('parses function with single string argument', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('getTitle("Hello World")');
      expect(result).toEqual({
        funcName: 'getTitle',
        args: ['Hello World']
      });
    });

    it('parses function with single quoted string argument', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']("getTitle('Hello World')");
      expect(result).toEqual({
        funcName: 'getTitle',
        args: ['Hello World']
      });
    });

    it('parses function with numeric argument', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('calculateWidth(150.5)');
      expect(result).toEqual({
        funcName: 'calculateWidth',
        args: [150.5]
      });
    });

    it('parses function with boolean arguments', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('setVisibility(true, false)');
      expect(result).toEqual({
        funcName: 'setVisibility',
        args: [true, false]
      });
    });

    it('parses function with null and undefined arguments', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('handleData(null, undefined)');
      expect(result).toEqual({
        funcName: 'handleData',
        args: [null, undefined]
      });
    });

    it('parses function with mixed argument types', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('complexFunc("string", 42, true, null)');
      expect(result).toEqual({
        funcName: 'complexFunc',
        args: ['string', 42, true, null]
      });
    });

    it('parses function with multiple numeric arguments', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('calculate(10, 20, 30.5)');
      expect(result).toEqual({
        funcName: 'calculate',
        args: [10, 20, 30.5]
      });
    });

    it('handles empty string argument', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('setText("")');
      expect(result).toEqual({
        funcName: 'setText',
        args: ['']
      });
    });

    it('handles zero as argument', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('setOpacity(0)');
      expect(result).toEqual({
        funcName: 'setOpacity',
        args: [0]
      });
    });

    it('handles function names without parentheses (backward compatibility)', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('invalidFunctionCall');
      expect(result).toEqual({
        funcName: 'invalidFunctionCall',
        args: []
      });
    });

    it('handles function calls with extra whitespace', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('  getTitle  (  "test"  ,  123  )  ');
      expect(result).toEqual({
        funcName: 'getTitle',
        args: ['test', 123]
      });
    });

    it('parses complex nested function-like strings', () => {
      const result = (appConfig as AppConfig)['parseFunctionMapping']('formatDate("2023-10-20", "YYYY-MM-DD")');
      expect(result).toEqual({
        funcName: 'formatDate',
        args: ['2023-10-20', 'YYYY-MM-DD']
      });
    });
  });

});

describe('inherited fragments with realized native fonts', () => {
  let config: AppConfig;
  let font: WebSGFont;

  beforeEach(() => {
    vi.stubGlobal('__ROKU__', false);
    vi.stubGlobal('GetGlobalAA', () => ({}));
    font = new WebSGFont();
    config = new AppConfig();
    config.setConfig({ cells: {
      base: { $supportsDataMap: true, views: { base: [
        { id: 'status', subType: 'Label', fontKey: 'body', text: '${data.status}' },
      ] } },
      full: { $extends: 'cells.base', width: 343 },
      replaced: { $extends: 'cells.base', views: { base: [
        { id: 'title', subType: 'Label', text: '${data.title}' },
      ] } },
    } });
    const base = config.get<IFragmentStyle>('cells.base');
    // ViewFragmentProvider caches realized fonts in the resolved fragment style.
    base.views.base[0].font = font;
  });

  afterEach(() => vi.unstubAllGlobals());

  it('preserves the native font identity when extending a realized fragment', () => {
    const full = config.get<IFragmentStyle>('cells.full');
    expect(full.views.base[0].font).toBe(font);
    expect(font.subtype()).toBe('Font');
    expect(config.get<JsonData>('cells.full')._dataMap.data.status.text).toBe('status');
    expect(config.get<IFragmentStyle>('cells.base').views.base[0].font).toBe(font);
  });

  it('removes replaced view bindings without traversing the native font graph', () => {
    const replaced = config.get<IFragmentStyle>('cells.replaced');
    expect(replaced.views.base[0].id).toBe('title');
    const replacedBindings = config.get<JsonData>('cells.replaced')._dataMap as IViewFragmentDataMap;
    expect(replacedBindings.data.status).toBeUndefined();
    expect(replacedBindings.data.title.text).toBe('title');
    const baseBindings = config.get<JsonData>('cells.base')._dataMap as IViewFragmentDataMap;
    expect(baseBindings.data.status.text).toBe('status');
    expect(config.get<IFragmentStyle>('cells.base').views.base[0].font).toBe(font);
  });
});

describe('inherited responsive card fragments', () => {
  it('removes replaced array bindings without reading named fields on native arrays', () => {
    const config = new AppConfig();
    config.setConfig({ cells: {
      base: { $supportsDataMap: true, views: { base: [
        { id: 'title', text: '${data.title}', translation: [0, 0] },
      ] } },
      derived: { $extends: 'cells.base', views: { base: [] } },
    } });
    const base = config.get<{ views: { base: IStyle[] }; _dataMap: IViewFragmentDataMap }>('cells.base');
    // Roku arrays reject named indexing; JavaScript normally returns undefined.
    base.views.base = new Proxy(base.views.base, {
      get(target, key, receiver) {
        if (key === 'id') throw new Error('Attempt to use a non-numeric array index not allowed.');
        return Reflect.get(target, key, receiver);
      },
    });
    const derived = config.get<{ views: { base: IStyle[] }; _dataMap: IViewFragmentDataMap }>('cells.derived');
    expect(derived.views.base).toEqual([]);
    expect(derived._dataMap.data.title).toBeUndefined();
    expect(base._dataMap.data.title.text).toBe('title');
  });

  it('drops bindings from replaced views without mutating the base maps', () => {
    const config = new AppConfig();
    config.setConfig({ cells: {
      base: {
        $supportsDataMap: true,
        views: { base: [
          { id: 'title', text: '${data.title}', width: '${view.width}' },
          { id: 'removed', text: '${fn.format(undefined)}' },
        ] },
      },
      static: { $extends: 'cells.base', views: { base: [{ id: 'title', text: 'Static title' }] } },
      rebound: { $extends: 'cells.base', views: { base: [{ id: 'title', text: '${fn.format(undefined)}' }] } },
    } });
    const derived = config.get<{ views: { base: { text: string }[] }; _dataMap: IViewFragmentDataMap }>('cells.static');
    expect(derived.views.base[0].text).toBe('Static title');
    expect(derived._dataMap.data.title).toBeUndefined();
    expect(derived._dataMap.view.title).toBeUndefined();
    expect(derived._dataMap.fn.removed).toBeUndefined();
    const rebound = config.get<{ _dataMap: IViewFragmentDataMap }>('cells.rebound');
    expect(rebound._dataMap.data.title).toBeUndefined();
    expect(rebound._dataMap.fn.title.text).toEqual({ funcName: 'format', args: [undefined] });
    const base = config.get<{ _dataMap: IViewFragmentDataMap }>('cells.base');
    expect(base._dataMap.data.title.text).toBe('title');
    expect(base._dataMap.view.title.width).toBe('width');
  });

  it('drops bindings when a style reference replaces the inherited view subtree', () => {
    const config = new AppConfig();
    config.setConfig({
      staticViews: { base: [{ id: 'title', text: 'Static title' }] },
      cells: {
        base: { $supportsDataMap: true, views: { base: [{ id: 'title', text: '${data.title}' }] } },
        derived: { $extends: 'cells.base', views: { base: '~staticViews' } },
      },
    });
    const derived = config.get<{ views: { base: { text: string }[] }; _dataMap: IViewFragmentDataMap }>('cells.derived');
    expect(derived.views.base[0].text).toBe('Static title');
    expect(derived._dataMap.data.title).toBeUndefined();
    const base = config.get<{ _dataMap: IViewFragmentDataMap }>('cells.base');
    expect(base._dataMap.data.title.text).toBe('title');
  });

  it('preserves undefined function arguments in inherited bindings', () => {
    const config = new AppConfig();
    config.setConfig({ cells: {
      base: { $supportsDataMap: true, views: { base: [{ id: 'title', text: '${fn.format(undefined)}' }] } },
      full: { $extends: 'cells.base', width: 343 },
    } });
    const full = config.get<{ _dataMap: IViewFragmentDataMap }>('cells.full');
    expect(full._dataMap.fn.title.text).toEqual({ funcName: 'format', args: [undefined] });
  });

  it('keeps data and computed-axis bindings when a full-width card extends its base', () => {
    const config = new AppConfig();
    config.setConfig({ cells: {
      base: {
        $supportsDataMap: true,
        width: 297,
        height: 215,
        _dataMap: { computed: [{ name: 'footerY', fn: 'subtract', args: ['cell.height', 40] }] },
        views: { base: [{ id: 'title', text: '${data.title}', translation: [0, 'computed.footerY'] }] },
      },
      full: { $extends: 'cells.base', width: 343, height: 241 },
    } });
    const full = config.get<{ views: { base: { translation: number[] }[] }; _dataMap: IViewFragmentDataMap }>('cells.full');
    expect(full.views.base[0].translation).toEqual([0, 0]);
    expect(full._dataMap.data.title.text).toBe('title');
    expect(full._dataMap.view.title['translation.1']).toBe('computed.footerY');
    expect(full._dataMap.computed).toHaveLength(1);
  });

  it('invalidates stale cached entries and dependent styles on set()', () => {
    const config = new AppConfig();
    config.setConfig({
      palette: { primary: '#111111', secondary: '#222222' },
      card: { $extends: 'palette', color: '~palette.primary' },
    });

    const beforePalette = config.get<{ primary: string; secondary: string }>('palette');
    const beforeCard = config.get<{ primary: string; secondary: string; color: string }>('card');
    expect(beforePalette).toEqual({ primary: '#111111', secondary: '#222222' });
    expect(beforeCard).toEqual({ primary: '#111111', secondary: '#222222', color: '#111111' });

    config.set('palette', { primary: '#999999' }, true);

    const afterPalette = config.get<{ primary: string; secondary: string }>('palette');
    const afterCard = config.get<{ primary: string; secondary: string; color: string }>('card');
    expect(afterPalette).toEqual({ primary: '#999999', secondary: '#222222' });
    expect(afterCard).toEqual({ primary: '#999999', secondary: '#222222', color: '#999999' });
    expect(afterPalette).not.toBe(beforePalette);
    expect(afterCard).not.toBe(beforeCard);
  });

  it('clears transient activeDataMap after resolving styles and after resolution errors', () => {
    const config = new AppConfig();
    config.setConfig({
      cells: {
        valid: {
          $supportsDataMap: true,
          views: { base: [{ id: 'title', text: '${data.title}' }] },
        },
        broken: {
          $supportsDataMap: true,
          views: { base: [{ id: 'title', x: '{{constraint.unknownFn(poster)}}' }] },
        },
      },
    });

    config.get('cells.valid');
    expect((config as unknown as { activeDataMap: unknown }).activeDataMap).toBeNull();

    expect(() => config.get('cells.broken')).toThrow();
    expect((config as unknown as { activeDataMap: unknown }).activeDataMap).toBeNull();
  });
});
