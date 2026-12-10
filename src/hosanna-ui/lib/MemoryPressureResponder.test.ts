import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { FontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';
import { attachTaskMemoryPressureGcListener } from '@hs-src/hosanna-bridge-lib/roku-gc';
import { setClosurePoolDrainHandlerForTests } from '@hs-src/hosanna-bridge-core/closure-pool';
import { addWebGlobals } from '@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web';
import { VideoControl } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import type { ISGNPoster, ISGNVideo } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  AggregateViewHibernationPolicy,
  IReusable,
} from '../hosanna-api';
import { AppConfig, isFragmentStyleStale } from '../views/lib/AppConfig';
import type { IViewFragment } from '../views/lib/AppConfig';
import { ViewFragmentProvider } from '../views/lib/ViewFragmentProvider';
import { prepareUITestEnv } from './test-utils';
import {
  clearFragmentConstraintLayoutCache,
  DEFAULT_CONSTRAINT_LAYOUT_CACHE_MAX_ENTRIES,
  fragmentConstraintLayoutCache,
  getCachedConstraintLayout,
  getFragmentConstraintLayoutCacheBounds,
  getFragmentConstraintLayoutCacheSize,
  setCachedConstraintLayout,
  setFragmentConstraintLayoutCacheBounds,
  trimFragmentConstraintLayoutCache,
} from './FragmentConstraintLayoutCache';
import { InstancePool } from './InstancePool';
import { NodePool } from './NodePool';
import { MeasurementUtils } from './MeasurementUtils';
import { MemoryPressureResponder } from './MemoryPressureResponder';
import { NotificationCenter } from './NotificationCenter';
import { ViewPhase } from './renderer-api';
import { VideoPlayerView } from '../views/primitives/VideoPlayer';
import { NavControllerView } from '../views/aggregate-views/NavController';
import { TabControllerView } from '../views/aggregate-views/TabController';

function setupWebUiEnv(extraServices: Record<string, unknown> = {}) {
  const mockHosannaDevice = {
    resolutionInfo: { suffix: 'fhd', scale: 1.0, width: 1920, height: 1080 },
  };
  const globalAA: Record<string, unknown> = {
    __hs_container: {
      hosannaDevice: mockHosannaDevice,
      ...extraServices,
    },
  };
  prepareUITestEnv(globalAA, {
    createElement: () => ({
      style: {},
      clientHeight: 36,
      clientWidth: 100,
      appendChild: vi.fn(),
      removeChild: vi.fn(),
      setAttribute: vi.fn(),
      getBoundingClientRect: () => ({ width: 100, height: 36, top: 0, left: 0, right: 100, bottom: 36 }),
    }),
    body: {
      appendChild: vi.fn(),
      removeChild: vi.fn(),
    },
  });
  return { globalAA, mockHosannaDevice };
}

class PoolItemA implements IReusable {
  _hid = '';
  _cacheKey?: string;
  released = false;
  onWillRelease(): void {
    this.released = true;
  }
}

class PoolItemB implements IReusable {
  _hid = '';
  _cacheKey?: string;
}

describe('Bounded framework pools and caches', () => {
  afterEach(() => {
    setFragmentConstraintLayoutCacheBounds({ maxEntries: DEFAULT_CONSTRAINT_LAYOUT_CACHE_MAX_ENTRIES });
    clearFragmentConstraintLayoutCache();
  });

  it('bounds InstancePool per class and total, and supports trim() and clear()', () => {
    const pool = new InstancePool();
    pool.setBounds({ maxIdlePerClass: 3, maxTotalIdle: 4, maxIdleByClass: { PoolItemA: 2 } });
    expect(pool.getBounds()).toEqual({
      maxIdlePerClass: 3,
      maxTotalIdle: 4,
      maxIdleByClass: { PoolItemA: 2 },
    });

    const aItems = [
      pool.get('PoolItemA', PoolItemA),
      pool.get('PoolItemA', PoolItemA),
      pool.get('PoolItemA', PoolItemA),
    ];
    for (const item of aItems) {
      pool.release(item);
    }
    expect(pool.getPoolCounts().PoolItemA.free).toBe(2);

    const bItems = [
      pool.get('PoolItemB', PoolItemB),
      pool.get('PoolItemB', PoolItemB),
      pool.get('PoolItemB', PoolItemB),
    ];
    for (const item of bItems) {
      pool.release(item);
    }
    // maxTotalIdle = 4 evicts from the largest bucket when over total cap
    const countsAfterCap = pool.getPoolCounts();
    expect(countsAfterCap.PoolItemA.free + countsAfterCap.PoolItemB.free).toBeLessThanOrEqual(4);

    // trim() halves each bucket by default; explicit target trims to exact count
    pool.setBounds({ maxIdlePerClass: 10, maxTotalIdle: 20, maxIdleByClass: {} });
    pool.prepopulate('PoolItemA', PoolItemA, 6);
    const trimmedHalf = pool.trim();
    expect(trimmedHalf).toBeGreaterThan(0);
    expect(pool.getPoolCounts().PoolItemA.free).toBeLessThanOrEqual(4);

    pool.trim(1);
    expect(pool.getPoolCounts().PoolItemA.free).toBe(1);

    const cleared = pool.clear();
    expect(cleared).toBeGreaterThanOrEqual(1);
    expect(pool.getPoolCounts().PoolItemA.free).toBe(0);
    expect(pool.getPoolCounts().PoolItemB.free).toBe(0);
  });

  it('bounds NodePool, detaches evicted nodes, clears evicted poster URIs, and supports trim()/clear()', () => {
    addWebGlobals();
    const pool = new NodePool();
    pool.setBounds({ maxIdlePerType: 2, maxTotalIdle: 3 });
    expect(pool.getBounds()).toEqual({
      maxIdlePerType: 2,
      maxTotalIdle: 3,
      maxIdleByType: {},
    });

    const p1 = pool.get<ISGNPoster>('Poster');
    const p2 = pool.get<ISGNPoster>('Poster');
    const p3 = pool.get<ISGNPoster>('Poster');
    p1.uri = 'https://example.com/1.jpg';
    p2.uri = 'https://example.com/2.jpg';
    p3.uri = 'https://example.com/3.jpg';

    pool.release(p1);
    pool.release(p2);
    pool.release(p3);

    // Over-cap poster p3 was evicted rather than parked in holder
    expect(pool.getPoolCounts().availableNodesById.Poster).toBe(2);
    expect(p3.uri).toBe('');
    expect(p3.getParent()).toBeUndefined();

    // trim(1) evicts oldest idle poster p1 and detaches it from holder
    expect(pool.trim(1)).toBe(1);
    expect(pool.getPoolCounts().availableNodesById.Poster).toBe(1);
    expect(p1.uri).toBe('');
    expect(p1.getParent()).toBeUndefined();

    // clear() drains remaining idle poster p2
    expect(pool.clear()).toBe(1);
    expect(pool.getPoolCounts().availableNodesById.Poster).toBe(0);
    expect(p2.uri).toBe('');
    expect(p2.getParent()).toBeUndefined();
  });

  it('bounds ViewFragmentProvider, evicts unused textures with restore on reuse, and supports trim()/clear()', () => {
    const appConfig = new AppConfig();
    setupWebUiEnv({ appConfig });
    const fontManager = new FontManager();
    (GetGlobalAA().__hs_container as Record<string, unknown>).fontManager = fontManager;
    appConfig.configure();
    appConfig.setConfig({
      cells: {
        card: {
          $supportsDataMap: true,
          views: {
            base: [
              { id: 'heroPoster', subType: 'Poster', uri: '' },
              { id: 'badgePoster', subType: 'Poster', uri: 'pkg:/images/badge.png', loadingBitmapUri: 'pkg:/images/loading.png' },
            ],
            normal: {
              badgePoster: { uri: 'pkg:/images/badge.png', loadingBitmapUri: 'pkg:/images/loading.png' },
            },
          },
          dataMap: {
            heroPoster: { uri: 'imageUrl' },
          },
        },
      },
    });
    const provider = new ViewFragmentProvider();
    provider.setBounds({ maxIdlePerStyleKey: 2, maxTotalIdle: 4 });

    const f1 = provider.getViewFragmentByStyleKey('cells.card')!;
    const f2 = provider.getViewFragmentByStyleKey('cells.card')!;
    const f3 = provider.getViewFragmentByStyleKey('cells.card')!;

    (f1.viewsById.heroPoster as ISGNPoster).uri = 'https://example.com/a.jpg';
    (f2.viewsById.heroPoster as ISGNPoster).uri = 'https://example.com/b.jpg';
    (f3.viewsById.heroPoster as ISGNPoster).uri = 'https://example.com/c.jpg';

    const f3BadgePoster = f3.viewsById.badgePoster as ISGNPoster;
    provider.releaseFragment(f1);
    provider.releaseFragment(f2);
    // f3 exceeds maxIdlePerStyleKey=2 and is discarded immediately
    provider.releaseFragment(f3);

    expect(provider.getFragmentCounts().availableFragmentsById['cells.card']).toBe(2);
    expect(f3BadgePoster.uri).toBe('');
    expect(f3.applyEffectStyle).toBeUndefined();
    expect(f3.view.getParent()).toBeUndefined();

    // Evicting unused textures clears static poster URIs on remaining idle fragments
    const evictedTexCount = provider.evictUnusedTextures();
    expect(evictedTexCount).toBe(2);
    expect((f2.viewsById.badgePoster as ISGNPoster).uri).toBe('');
    expect((f2.viewsById.badgePoster as ISGNPoster).loadingBitmapUri).toBe('');
    expect(f2.staticPostersEvicted).toBe(true);

    // Reusing an idle fragment restores static poster URIs automatically
    const reused = provider.getViewFragmentByStyleKey('cells.card')!;
    expect(reused.id).toBe(f2.id);
    expect(reused.staticPostersEvicted).toBe(false);
    expect((reused.viewsById.badgePoster as ISGNPoster).uri).toBe('pkg:/images/badge.png');
    expect((reused.viewsById.badgePoster as ISGNPoster).loadingBitmapUri).toBe('pkg:/images/loading.png');

    // Re-release and test trim() and clear()
    provider.releaseFragment(reused);
    expect(provider.trim(1)).toBe(1);
    expect(provider.getFragmentCounts().availableFragmentsById['cells.card']).toBe(1);

    expect(provider.clear()).toBe(1);
    expect(provider.getFragmentCounts().availableFragmentsById['cells.card']).toBe(0);
  });

  it('bounds FontManager cache with LRU eviction and supports trim() and clear()', () => {
    setupWebUiEnv();
    const fontManager = new FontManager();
    fontManager.setBounds({ maxEntries: 2 });
    expect(fontManager.getBounds()).toEqual({ maxEntries: 2 });

    const f1 = fontManager.getFontWithKey('pkg:/fonts/a.ttf,20');
    const f2 = fontManager.getFontWithKey('pkg:/fonts/b.ttf,24');
    expect(f1).toBeDefined();
    expect(f2).toBeDefined();

    // Touch f1 so f2 is LRU, then add f3 to evict f2
    expect(fontManager.getFontWithKey('pkg:/fonts/a.ttf,20')).toBe(f1);
    const f3 = fontManager.getFontWithKey('pkg:/fonts/c.ttf,28');
    expect(f3).toBeDefined();

    // f1 and f3 are still cached; trimming to 1 evicts f1
    expect(fontManager.trim(1)).toBe(1);
    expect(fontManager.clear()).toBe(1);
    expect(fontManager.clear()).toBe(0);
  });

  it('bounds AppConfig style cache and preserves fragment style generations on trim()/clear()', () => {
    const config = new AppConfig();
    config.setConfig({
      a: { width: 10 },
      b: { width: 20 },
      c: { width: 30 },
    });
    config.setBounds({ maxEntries: 2 });
    expect(config.getBounds()).toEqual({ maxEntries: 2 });

    expect(config.get('a')).toEqual({ width: 10 });
    const genA = config.getResolvedStyleGeneration('a');
    const revisionBefore = config.getStyleLayoutRevision();
    expect(genA).toBeGreaterThan(0);

    expect(config.get('b')).toEqual({ width: 20 });
    expect(config.get('c')).toEqual({ width: 30 }); // evicts 'a' from cachedStyles

    // Live fragment created with 'a' must NOT be falsely marked stale by cache eviction or clear()
    const liveFragment = {
      styleKey: 'a',
      styleLayoutRevision: revisionBefore,
      resolvedStyleGeneration: genA,
    } as IViewFragment;
    expect(isFragmentStyleStale(liveFragment, config)).toBe(false);

    expect(config.trim(1)).toBe(1);
    expect(isFragmentStyleStale(liveFragment, config)).toBe(false);

    expect(config.clear()).toBe(1);
    expect(config.getStyleLayoutRevision()).toBe(revisionBefore);
    expect(isFragmentStyleStale(liveFragment, config)).toBe(false);

    // Re-resolving 'a' after clear() keeps the same style generation
    expect(config.get('a')).toEqual({ width: 10 });
    expect(config.getResolvedStyleGeneration('a')).toBe(genA);

    // Updating a branch AFTER its cached style was evicted by clear() MUST invalidate its generation
    config.clear();
    config.updateBranch('a', { width: 99 });
    expect(isFragmentStyleStale(liveFragment, config)).toBe(true);
    expect(config.get('a')).toEqual({ width: 99 });
    expect(config.getResolvedStyleGeneration('a')).not.toBe(genA);
  });

  it('bounds FragmentConstraintLayoutCache with LRU eviction and supports trim() and clear()', () => {
    setFragmentConstraintLayoutCacheBounds({ maxEntries: 2 });
    expect(getFragmentConstraintLayoutCacheBounds()).toEqual({ maxEntries: 2 });

    setCachedConstraintLayout('k1', { nodes: [{ viewId: 'v1', width: 10 }] });
    setCachedConstraintLayout('k2', { nodes: [{ viewId: 'v2', width: 20 }] });
    // Touch k1 so k2 is oldest
    expect(getCachedConstraintLayout('k1')?.nodes[0].width).toBe(10);

    setCachedConstraintLayout('k3', { nodes: [{ viewId: 'v3', width: 30 }] });
    expect(getFragmentConstraintLayoutCacheSize()).toBe(2);
    expect(getCachedConstraintLayout('k2')).toBeUndefined();
    expect(getCachedConstraintLayout('k1')).toBeDefined();
    expect(getCachedConstraintLayout('k3')).toBeDefined();

    expect(trimFragmentConstraintLayoutCache(1)).toBe(1);
    expect(fragmentConstraintLayoutCache.size()).toBe(1);

    expect(clearFragmentConstraintLayoutCache()).toBe(1);
    expect(fragmentConstraintLayoutCache.size()).toBe(0);
  });

  it('bounds MeasurementUtils label caches and detaches evicted labels on trim()/clear()', () => {
    const previousFontFace = global.FontFace;
    global.FontFace = vi.fn().mockImplementation(() => {
      const face = { load: vi.fn() };
      face.load.mockResolvedValue(face);
      return face;
    }) as unknown as typeof FontFace;
    try {
      const appConfig = new AppConfig();
      setupWebUiEnv({
        appConfig,
        fontManager: {
          getFontWithKey: (key: string) => ({ uri: '', size: Number(key.split(',')[1]) || 24 }),
        },
      });
      if (!global.document.fonts) {
        (global.document as unknown as { fonts: { add: ReturnType<typeof vi.fn> } }).fonts = { add: vi.fn() };
      }
      const measurementUtils = new MeasurementUtils();
      measurementUtils.setBounds({ maxLabels: 2, maxSimpleLabels: 2 });
      expect(measurementUtils.getBounds()).toEqual({ maxLabels: 2, maxSimpleLabels: 2 });

      const baseMeasure = { fontStyleKey: '', size: [100, 30], wrap: false, maxLines: 1, numLines: 1, lineSpacing: 0, monospacedDigits: false };
      measurementUtils.getTextSize({ ...baseMeasure, text: 'a', fontKey: 'Medium,20' });
      measurementUtils.getTextSize({ ...baseMeasure, text: 'b', fontKey: 'Medium,24' });
      measurementUtils.getTextSize({ ...baseMeasure, text: 'c', fontKey: 'Medium,28' });

      expect(measurementUtils.holder.getChildCount()).toBe(2);
      expect(measurementUtils.trim(1)).toBe(1);
      expect(measurementUtils.holder.getChildCount()).toBe(1);
      expect(measurementUtils.clear()).toBe(1);
      expect(measurementUtils.holder.getChildCount()).toBe(0);

      // maxLabels=0 keeps the temporary node attached through localBoundingRect(), then detaches it
      measurementUtils.setBounds({ maxLabels: 0 });
      const measured = measurementUtils.getTextSize({ ...baseMeasure, text: 'd', fontKey: 'Medium,32' });
      expect(measured).toBeDefined();
      expect(measurementUtils.holder.getChildCount()).toBe(0);
    } finally {
      global.FontFace = previousFontFace;
    }
  });

  it('NavControllerView and TabControllerView hibernateOffscreenViews skip active views', () => {
    const activeView = { _hid: 'v-top', viewPhase: ViewPhase.Mounted, hibernateView: vi.fn() };
    const buriedView = { _hid: 'v-buried', viewPhase: ViewPhase.Mounted, hibernateView: vi.fn() };
    const alreadyHibernating = { _hid: 'v-hib', viewPhase: ViewPhase.Hibernating, hibernateView: vi.fn() };

    const nav = Object.create(NavControllerView.prototype) as NavControllerView;
    nav.currentView = activeView as unknown as never;
    nav.viewStack = [buriedView, alreadyHibernating, activeView] as unknown as never;

    expect(nav.hibernateOffscreenViews()).toBe(1);
    expect(buriedView.hibernateView).toHaveBeenCalledTimes(1);
    expect(alreadyHibernating.hibernateView).not.toHaveBeenCalled();
    expect(activeView.hibernateView).not.toHaveBeenCalled();

    const activeTab = { _hid: 'tab-active', viewPhase: ViewPhase.Mounted, hibernateView: vi.fn(), hibernateOffscreenViews: vi.fn(() => 0) };
    const inactiveTab = { _hid: 'tab-hidden', viewPhase: ViewPhase.Mounted, hibernateView: vi.fn(), hibernateOffscreenViews: vi.fn(() => 1) };
    const tabController = Object.create(TabControllerView.prototype) as TabControllerView;
    tabController.currentView = activeTab as unknown as never;
    (tabController as unknown as { activeViews: Record<string, unknown> }).activeViews = { home: activeTab, live: inactiveTab };

    expect(tabController.hibernateOffscreenViews()).toBe(2);
    expect(inactiveTab.hibernateOffscreenViews).toHaveBeenCalledTimes(1);
    expect(inactiveTab.hibernateView).toHaveBeenCalledTimes(1);
    expect(activeTab.hibernateView).not.toHaveBeenCalled();
  });
});

describe('MemoryPressureResponder', () => {
  beforeEach(() => {
    clearFragmentConstraintLayoutCache();
    setupWebUiEnv();
  });

  afterEach(() => {
    clearFragmentConstraintLayoutCache();
  });

  function makeResponderHarness(options?: {
    hibernationPolicy?: AggregateViewHibernationPolicy;
    hibernateTabs?: boolean;
    hibernateOffscreenViewsOnPressure?: boolean;
    gcMinIntervalMs?: number;
  }) {
    setupWebUiEnv({
      performanceSettings: {
        cellPoolSettings: [],
        instancePoolSettings: [],
        animationsEnabled: true,
        forceHDGraphics: false,
        aggregateViewHibernationPolicy: options?.hibernationPolicy ?? AggregateViewHibernationPolicy.Never,
      },
    });

    let nowMs = 50_000;
    const gcRunner = vi.fn();
    const memoryPressureManager = new HosannaMemoryPressureManager();

    const instancePool = {
      setBounds: vi.fn(),
      trim: vi.fn(() => 4),
      clear: vi.fn(() => 8),
    };
    const nodePool = {
      setBounds: vi.fn(),
      trim: vi.fn(() => 5),
      clear: vi.fn(() => 10),
    };
    const viewFragmentProvider = {
      setBounds: vi.fn(),
      trim: vi.fn(() => 2),
      evictUnusedTextures: vi.fn(() => 3),
      clear: vi.fn(() => 6),
    };
    const fontManager = {
      setBounds: vi.fn(),
      trim: vi.fn(() => 1),
      clear: vi.fn(() => 4),
    };
    const appConfig = {
      setBounds: vi.fn(),
      trim: vi.fn(() => 7),
      clear: vi.fn(() => 14),
    };
    const measurementUtils = {
      setBounds: vi.fn(),
      trim: vi.fn(() => 1),
      clear: vi.fn(() => 2),
    };

    const callOrder: string[] = [];
    const navHibernate = vi.fn(() => {
      callOrder.push('hibernateOffscreen');
      return 2;
    });
    const tabHibernate = vi.fn(() => {
      callOrder.push('hibernateTabs');
      return 1;
    });
    nodePool.clear.mockImplementation(() => {
      callOrder.push('nodePool.clear');
      return 10;
    });

    const rootNav = {
      _hid: 'nav-1',
      isNavController: true,
      viewPhase: ViewPhase.Mounted,
      hibernateOffscreenViews: navHibernate,
      children: [],
    };
    const rootTab = {
      _hid: 'tab-1',
      isTabController: true,
      viewPhase: ViewPhase.Mounted,
      hibernateViewsWhenChangingTabs: options?.hibernateTabs ?? false,
      hibernateOffscreenViews: tabHibernate,
      currentView: rootNav,
      children: [rootNav],
    };
    const rootView = {
      _hid: 'root-1',
      children: [options?.hibernateTabs !== undefined ? rootTab : rootNav],
    };

    const responder = new MemoryPressureResponder({
      memoryPressureManager,
      instancePool: instancePool as unknown as InstancePool,
      nodePool: nodePool as unknown as NodePool,
      viewFragmentProvider: viewFragmentProvider as unknown as ViewFragmentProvider,
      fontManager: fontManager as unknown as FontManager,
      appConfig: appConfig as unknown as AppConfig,
      measurementUtils: measurementUtils as unknown as MeasurementUtils,
      getRootView: () => rootView as unknown as never,
      gcMinIntervalMs: options?.gcMinIntervalMs ?? 10_000,
      now: () => nowMs,
      gcRunner,
    });

    if (options?.hibernateOffscreenViewsOnPressure) {
      responder.configure({ hibernateOffscreenViewsOnPressure: true });
    }
    responder.start();

    return {
      memoryPressureManager,
      responder,
      instancePool,
      nodePool,
      viewFragmentProvider,
      fontManager,
      appConfig,
      measurementUtils,
      navHibernate,
      tabHibernate,
      gcRunner,
      callOrder,
      advanceTime: (ms: number) => {
        nowMs += ms;
      },
    };
  }

  it('handles Low pressure by trimming pools, clearing layout caches, evicting fragment textures, and skipping GC', () => {
    const h = makeResponderHarness({ hibernationPolicy: AggregateViewHibernationPolicy.Never });
    setCachedConstraintLayout('layout-1', { nodes: [{ viewId: 'v1', width: 50 }] });

    h.memoryPressureManager.report({
      level: 'low',
      source: 'roku-app-memory',
      scope: 'application',
      usagePercent: 85,
    });

    expect(h.instancePool.trim).toHaveBeenCalledTimes(1);
    expect(h.nodePool.trim).toHaveBeenCalledTimes(1);
    expect(h.viewFragmentProvider.trim).toHaveBeenCalledTimes(1);
    expect(h.viewFragmentProvider.evictUnusedTextures).toHaveBeenCalledTimes(1);
    expect(h.appConfig.trim).toHaveBeenCalledTimes(1);
    expect(h.measurementUtils.clear).toHaveBeenCalledTimes(1);
    expect(getFragmentConstraintLayoutCacheSize()).toBe(0);
    // Hibernation disabled by default (Never)
    expect(h.navHibernate).not.toHaveBeenCalled();
    // Low pressure does not drain pools or run GC
    expect(h.instancePool.clear).not.toHaveBeenCalled();
    expect(h.nodePool.clear).not.toHaveBeenCalled();
    expect(h.fontManager.clear).not.toHaveBeenCalled();
    expect(h.gcRunner).not.toHaveBeenCalled();
  });

  it('hibernates off-screen NavController and TabController views on Low pressure when enabled', () => {
    const navHarness = makeResponderHarness({
      hibernationPolicy: AggregateViewHibernationPolicy.Balanced,
    });
    navHarness.memoryPressureManager.report({
      level: 'low',
      source: 'roku-app-memory',
      scope: 'application',
      usagePercent: 85,
    });
    expect(navHarness.navHibernate).toHaveBeenCalledTimes(1);

    const tabHarness = makeResponderHarness({
      hibernateTabs: true,
    });
    tabHarness.memoryPressureManager.report({
      level: 'low',
      source: 'roku-app-memory',
      scope: 'application',
      usagePercent: 85,
    });
    expect(tabHarness.tabHibernate).toHaveBeenCalledTimes(1);
  });

  it('handles Critical pressure by hibernating first, draining all pools/caches, and throttling RunGarbageCollector', () => {
    const h = makeResponderHarness({
      hibernationPolicy: AggregateViewHibernationPolicy.Aggressive,
      gcMinIntervalMs: 10_000,
    });
    setCachedConstraintLayout('layout-crit', { nodes: [{ viewId: 'v1', width: 50 }] });

    h.memoryPressureManager.report({
      level: 'critical',
      source: 'roku-app-memory',
      scope: 'application',
      usagePercent: 95,
    });

    expect(h.callOrder[0]).toBe('hibernateOffscreen');
    expect(h.callOrder).toContain('nodePool.clear');
    expect(h.instancePool.clear).toHaveBeenCalledTimes(1);
    expect(h.nodePool.clear).toHaveBeenCalledTimes(1);
    expect(h.viewFragmentProvider.clear).toHaveBeenCalledTimes(1);
    expect(h.fontManager.clear).toHaveBeenCalledTimes(1);
    expect(h.appConfig.clear).toHaveBeenCalledTimes(1);
    expect(h.measurementUtils.clear).toHaveBeenCalledTimes(1);
    expect(getFragmentConstraintLayoutCacheSize()).toBe(0);
    expect(h.gcRunner).toHaveBeenCalledTimes(1);

    // Repeat critical within 10s throttles GC while still draining pools
    h.advanceTime(4000);
    h.memoryPressureManager.report({
      level: 'critical',
      source: 'roku-app-memory',
      scope: 'application',
      usagePercent: 97,
    });
    expect(h.nodePool.clear).toHaveBeenCalledTimes(2);
    expect(h.gcRunner).toHaveBeenCalledTimes(1);

    // After throttle window passes, GC runs again
    h.advanceTime(6000);
    h.memoryPressureManager.report({
      level: 'critical',
      source: 'roku-app-memory',
      scope: 'application',
      usagePercent: 98,
    });
    expect(h.gcRunner).toHaveBeenCalledTimes(2);
  });

  it('applies IAppMemoryManagementConfig bounds and optional pre-video-playback GC hook', () => {
    const h = makeResponderHarness({ gcMinIntervalMs: 5000 });
    const customHook = vi.fn();

    // Disabled by default
    expect(h.responder.onBeforeVideoPlayback()).toBe(false);
    expect(h.gcRunner).not.toHaveBeenCalled();

    h.responder.configure({
      instancePool: { maxIdlePerClass: 12 },
      nodePool: { maxIdlePerType: 16 },
      fragmentPool: { maxIdlePerStyleKey: 8 },
      fontCache: { maxEntries: 16 },
      styleCache: { maxEntries: 64 },
      constraintCache: { maxEntries: 48 },
      measurementCache: { maxLabels: 8 },
      gcMinIntervalMs: 3000,
      gcBeforeVideoPlayback: true,
    });

    expect(h.instancePool.setBounds).toHaveBeenCalledWith({ maxIdlePerClass: 12 });
    expect(h.nodePool.setBounds).toHaveBeenCalledWith({ maxIdlePerType: 16 });
    expect(h.viewFragmentProvider.setBounds).toHaveBeenCalledWith({ maxIdlePerStyleKey: 8 });
    expect(h.fontManager.setBounds).toHaveBeenCalledWith({ maxEntries: 16 });
    expect(h.appConfig.setBounds).toHaveBeenCalledWith({ maxEntries: 64 });
    expect(getFragmentConstraintLayoutCacheBounds()).toEqual({ maxEntries: 48 });
    expect(h.measurementUtils.setBounds).toHaveBeenCalledWith({ maxLabels: 8 });

    h.responder.setPreVideoPlaybackGcHook(customHook);
    expect(h.responder.onBeforeVideoPlayback()).toBe(true);
    expect(customHook).toHaveBeenCalledTimes(1);
    expect(h.gcRunner).toHaveBeenCalledTimes(1);

    // Second immediate call runs custom hook but throttles GC
    h.advanceTime(1000);
    expect(h.responder.onBeforeVideoPlayback()).toBe(true);
    expect(customHook).toHaveBeenCalledTimes(2);
    expect(h.gcRunner).toHaveBeenCalledTimes(1);
  });

  it('invokes optional pre-video-playback GC hook from VideoPlayerView right before starting playback', () => {
    const onBeforeVideoPlayback = vi.fn(() => true);
    setupWebUiEnv({
      memoryPressureResponder: { onBeforeVideoPlayback },
    });

    const callOrder: string[] = [];
    onBeforeVideoPlayback.mockImplementation(() => {
      callOrder.push('preVideoGc');
      return true;
    });

    let currentControl: VideoControl = VideoControl.None;
    const fakeRenderer = {
      get control() {
        return currentControl;
      },
      set control(value: VideoControl) {
        callOrder.push(`control:${value}`);
        currentControl = value;
      },
    } as unknown as ISGNVideo;

    const fakePlayer = Object.create(VideoPlayerView.prototype) as unknown as {
      applyRendererControl: (renderer: ISGNVideo, control: VideoControl) => void;
    };

    fakePlayer.applyRendererControl(fakeRenderer, VideoControl.Pause);
    expect(onBeforeVideoPlayback).not.toHaveBeenCalled();

    fakePlayer.applyRendererControl(fakeRenderer, VideoControl.Play);
    expect(onBeforeVideoPlayback).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['control:pause', 'preVideoGc', 'control:play']);

    fakePlayer.applyRendererControl(fakeRenderer, VideoControl.Prebuffer);
    fakePlayer.applyRendererControl(fakeRenderer, VideoControl.Replay);
    expect(onBeforeVideoPlayback).toHaveBeenCalledTimes(3);
  });

  it('lazy-instantiates memoryPressureResponder and memoryPressureManager through IoCContainer and trims/drains pools', () => {
    const container = new IoCContainer([
      { key: 'memoryPressureManager', clazz: HosannaMemoryPressureManager },
      { key: 'memoryPressureResponder', clazz: MemoryPressureResponder },
      { key: 'instancePool', clazz: InstancePool },
    ]);
    const appUtilsInst = AppUtils.instance as unknown as { __hs_global: Record<string, unknown> };
    const containerGlobal = (container as unknown as { __hs_global: Record<string, unknown> }).__hs_global;
    const prevGlobal = appUtilsInst.__hs_global;
    appUtilsInst.__hs_global = containerGlobal;

    try {
      const responder = AppUtils.resolveOptional<MemoryPressureResponder>('memoryPressureResponder');
      expect(responder).toBeDefined();
      responder!.start();

      const instancePool = AppUtils.resolveOptional<InstancePool>('instancePool')!;
      instancePool.prepopulate('PoolItemA', PoolItemA, 6);
      expect(instancePool.getPoolCounts().PoolItemA.free).toBe(6);

      const manager = AppUtils.resolveOptional<HosannaMemoryPressureManager>('memoryPressureManager')!;
      manager.report({
        level: 'low',
        source: 'roku-app-memory',
        scope: 'application',
        usagePercent: 85,
      });
      expect(instancePool.getPoolCounts().PoolItemA.free).toBe(3);

      manager.report({
        level: 'critical',
        source: 'roku-app-memory',
        scope: 'application',
        usagePercent: 95,
      });
      expect(instancePool.getPoolCounts().PoolItemA.free).toBe(0);
      responder!.stop();
    } finally {
      appUtilsInst.__hs_global = prevGlobal;
    }
  });

  it('drains the global closure pool on low and critical pressure and leaves it intact on normal', () => {
    const drainSpy = vi.fn(() => 14);
    setClosurePoolDrainHandlerForTests(drainSpy);
    try {
      const responder = new MemoryPressureResponder({});

      const normalRes = responder.handleMemoryPressure({
        level: 'normal',
        source: 'roku-app-memory',
        scope: 'application',
        usagePercent: 40,
        revision: 1,
        timestampMs: 1000,
      });
      expect(normalRes.evictedClosureShells).toBe(0);
      expect(drainSpy).not.toHaveBeenCalled();

      const lowRes = responder.handleMemoryPressure({
        level: 'low',
        source: 'roku-app-memory',
        scope: 'application',
        usagePercent: 85,
        revision: 2,
        timestampMs: 2000,
      });
      expect(lowRes.evictedClosureShells).toBe(14);
      expect(drainSpy).toHaveBeenCalledTimes(1);

      const criticalRes = responder.handleMemoryPressure({
        level: 'critical',
        source: 'roku-app-memory',
        scope: 'application',
        usagePercent: 96,
        revision: 3,
        timestampMs: 3000,
      });
      expect(criticalRes.evictedClosureShells).toBe(14);
      expect(drainSpy).toHaveBeenCalledTimes(2);

      // Task thread pressure listener also drains thread-local closure pools on low and critical
      const manager = new HosannaMemoryPressureManager();
      const gcRunner = vi.fn();
      const handle = attachTaskMemoryPressureGcListener(manager, { runner: gcRunner, minIntervalMs: 0 });
      manager.report({ level: 'low', source: 'roku-app-memory', scope: 'application', usagePercent: 84 });
      expect(drainSpy).toHaveBeenCalledTimes(3);
      expect(gcRunner).not.toHaveBeenCalled();

      manager.report({ level: 'critical', source: 'roku-app-memory', scope: 'application', usagePercent: 96 });
      expect(drainSpy).toHaveBeenCalledTimes(4);
      expect(gcRunner).toHaveBeenCalledTimes(1);
      handle.dispose();
    } finally {
      setClosurePoolDrainHandlerForTests(undefined);
    }
  });

  it('skips handlers unsubscribed mid-dispatch in NotificationCenter', () => {
    const center = new NotificationCenter();
    const calls: string[] = [];
    const second = () => {
      calls.push('second');
    };
    const first = () => {
      calls.push('first');
      center.unsubscribe('test-event', second);
    };
    center.subscribe('test-event', first);
    center.subscribe('test-event', second);

    center.dispatch({ name: 'test-event', data: undefined });
    expect(calls).toEqual(['first']);
  });
});
