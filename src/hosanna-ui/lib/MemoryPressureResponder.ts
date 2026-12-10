import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IFontManager } from '@hs-src/hosanna-bridge-lib/FontManager';
import type {
  HosannaMemoryPressureEvent,
  HosannaMemoryPressureListener,
  IHosannaMemoryPressureManager,
} from '@hs-src/hosanna-bridge-lib/memory-pressure';
import {
  DEFAULT_ROKU_GC_MIN_INTERVAL_MS,
  ThrottledGarbageCollector,
} from '@hs-src/hosanna-bridge-lib/roku-gc';
import type { ISGNGroup } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import {
  AggregateViewHibernationPolicy,
  IAppMemoryManagementConfig,
  IInstancePool,
  IMemoryPressureActionResult,
  IMemoryPressureResponder,
} from '../hosanna-api';
import type { BaseView } from '../views/lib/BaseView';
import type { IAppConfig } from '../views/lib/AppConfig';
import type { IViewFragmentProvider } from '../views/lib/ViewFragmentProvider';
import type { IHosannaView, INavController, ITabController, ViewState } from '../views/lib/view-api';
import {
  getAggregateViewHibernationPolicyFromSettings,
  isNavControllerUnderTabController,
} from '../views/aggregate-views/aggregate-transition-hibernation-policy';
import {
  clearFragmentConstraintLayoutCache,
  setFragmentConstraintLayoutCacheBounds,
} from './FragmentConstraintLayoutCache';
import { drainClosurePool } from './closure-arena';
import type { MeasurementUtils } from './MeasurementUtils';
import type { INodePool } from './NodePool';

interface IHibernatableOffscreenAggregateView extends IHosannaView<ViewState> {
  currentView?: IHosannaView<ViewState>;
  hibernateViewsWhenChangingTabs?: boolean;
  hibernateOffscreenViews?(): number;
}

export interface IMemoryPressureResponderDependencies {
  memoryPressureManager?: IHosannaMemoryPressureManager;
  instancePool?: IInstancePool;
  nodePool?: INodePool;
  viewFragmentProvider?: IViewFragmentProvider;
  fontManager?: IFontManager;
  appConfig?: IAppConfig;
  measurementUtils?: MeasurementUtils;
  getRootView?: () => BaseView<ViewState, ISGNGroup> | undefined;
  gc?: ThrottledGarbageCollector;
  gcMinIntervalMs?: number;
  now?: () => number;
  gcRunner?: () => unknown;
}

export interface IMemoryPressureResponderStartOptions {
  getRootView?: () => BaseView<ViewState, ISGNGroup> | undefined;
}

/**
 * Coordinates framework pool/cache trimming, texture eviction, off-screen view
 * hibernation, and throttled Roku garbage collection in response to
 * {@link HosannaMemoryPressureManager} warnings.
 */
export class MemoryPressureResponder implements IMemoryPressureResponder {
  private readonly deps?: IMemoryPressureResponderDependencies;
  private readonly gc: ThrottledGarbageCollector;
  private getRootView?: () => BaseView<ViewState, ISGNGroup> | undefined;
  private listener?: HosannaMemoryPressureListener;
  private subscribedManager?: IHosannaMemoryPressureManager;
  private hibernateOffscreenViewsOnPressure = false;
  private preVideoPlaybackGcEnabled = false;
  private preVideoPlaybackGcHook?: () => void;

  constructor(deps?: IMemoryPressureResponderDependencies) {
    this.deps = deps;
    this.getRootView = deps?.getRootView;
    this.gc =
      deps?.gc ??
      new ThrottledGarbageCollector({
        minIntervalMs: deps?.gcMinIntervalMs ?? DEFAULT_ROKU_GC_MIN_INTERVAL_MS,
        now: deps?.now,
        runner: deps?.gcRunner,
      });
  }

  start(options?: IMemoryPressureResponderStartOptions): void {
    if (options?.getRootView) {
      this.getRootView = options.getRootView;
    }
    const manager = this.resolveMemoryPressureManager();
    if (!manager) {
      return;
    }
    this.stop();
    const listener: HosannaMemoryPressureListener = (event: HosannaMemoryPressureEvent) => {
      this.handleMemoryPressure(event);
    };
    this.listener = listener;
    this.subscribedManager = manager;
    manager.addListener(listener);
  }

  stop(): void {
    if (this.subscribedManager && this.listener) {
      this.subscribedManager.removeListener(this.listener);
    }
    this.listener = undefined;
    this.subscribedManager = undefined;
  }

  configure(config?: IAppMemoryManagementConfig): void {
    if (!config) {
      return;
    }
    if (config.instancePool) {
      this.resolveInstancePool(true)?.setBounds?.(config.instancePool);
    }
    if (config.nodePool) {
      this.resolveNodePool(true)?.setBounds?.(config.nodePool);
    }
    if (config.fragmentPool) {
      this.resolveViewFragmentProvider(true)?.setBounds?.(config.fragmentPool);
    }
    if (config.fontCache) {
      this.resolveFontManager(true)?.setBounds?.(config.fontCache);
    }
    if (config.styleCache) {
      this.resolveAppConfig(true)?.setBounds?.(config.styleCache);
    }
    if (config.constraintCache) {
      setFragmentConstraintLayoutCacheBounds(config.constraintCache);
    }
    if (config.measurementCache) {
      this.resolveMeasurementUtils(true)?.setBounds?.(config.measurementCache);
    }
    if (config.gcMinIntervalMs !== undefined) {
      this.gc.setMinIntervalMs(config.gcMinIntervalMs);
    }
    if (config.hibernateOffscreenViewsOnPressure !== undefined) {
      this.hibernateOffscreenViewsOnPressure = config.hibernateOffscreenViewsOnPressure === true;
    }
    if (config.gcBeforeVideoPlayback !== undefined) {
      this.preVideoPlaybackGcEnabled = config.gcBeforeVideoPlayback === true;
    }
  }

  setPreVideoPlaybackGcEnabled(enabled: boolean): void {
    this.preVideoPlaybackGcEnabled = enabled === true;
  }

  setPreVideoPlaybackGcHook(hook: (() => void) | undefined): void {
    this.preVideoPlaybackGcHook = hook;
  }

  /**
   * Optional pre-video-playback GC hook invoked by {@link VideoPlayerView}
   * before starting native video playback.
   */
  onBeforeVideoPlayback(): boolean {
    let triggered = false;
    if (this.preVideoPlaybackGcHook) {
      try {
        this.preVideoPlaybackGcHook();
        triggered = true;
      } catch (error) {
        console.warn('[MemoryPressureResponder] Pre-video-playback GC hook failed:', error);
      }
    }
    if (this.preVideoPlaybackGcEnabled) {
      if (this.gc.maybeRun()) {
        triggered = true;
      }
    }
    return triggered;
  }

  handleMemoryPressure(event: HosannaMemoryPressureEvent): IMemoryPressureActionResult {
    const result: IMemoryPressureActionResult = {
      level: event.level,
      evictedInstances: 0,
      evictedNodes: 0,
      evictedFragments: 0,
      evictedFragmentTextures: 0,
      evictedFonts: 0,
      evictedStyles: 0,
      evictedConstraints: 0,
      evictedMeasurementLabels: 0,
      evictedClosureShells: 0,
      hibernatedViews: 0,
      gcTriggered: false,
    };

    if (event.level === 'low') {
      result.hibernatedViews = this.hibernateOffscreenViews();
      const instancePool = this.resolveInstancePool();
      if (instancePool && instancePool.trim) {
        result.evictedInstances = instancePool.trim();
      }
      const nodePool = this.resolveNodePool();
      if (nodePool && nodePool.trim) {
        result.evictedNodes = nodePool.trim();
      }
      const fragmentProvider = this.resolveViewFragmentProvider();
      if (fragmentProvider) {
        if (fragmentProvider.trim) {
          result.evictedFragments = fragmentProvider.trim();
        }
        if (fragmentProvider.evictUnusedTextures) {
          result.evictedFragmentTextures = fragmentProvider.evictUnusedTextures();
        }
      }
      result.evictedConstraints = clearFragmentConstraintLayoutCache();
      const measurementUtils = this.resolveMeasurementUtils();
      if (measurementUtils) {
        result.evictedMeasurementLabels = measurementUtils.clear();
      }
      const appConfig = this.resolveAppConfig();
      if (appConfig && appConfig.trim) {
        result.evictedStyles = appConfig.trim();
      }
      result.evictedClosureShells = drainClosurePool();
      return result;
    }

    if (event.level === 'critical') {
      // Hibernate off-screen views first so released SG nodes/renderers are drained below.
      result.hibernatedViews = this.hibernateOffscreenViews();
      const instancePool = this.resolveInstancePool();
      if (instancePool && instancePool.clear) {
        result.evictedInstances = instancePool.clear();
      }
      const nodePool = this.resolveNodePool();
      if (nodePool && nodePool.clear) {
        result.evictedNodes = nodePool.clear();
      }
      const fragmentProvider = this.resolveViewFragmentProvider();
      if (fragmentProvider && fragmentProvider.clear) {
        result.evictedFragments = fragmentProvider.clear();
      }
      const fontManager = this.resolveFontManager();
      if (fontManager && fontManager.clear) {
        result.evictedFonts = fontManager.clear();
      }
      const appConfig = this.resolveAppConfig();
      if (appConfig && appConfig.clear) {
        result.evictedStyles = appConfig.clear();
      }
      result.evictedConstraints = clearFragmentConstraintLayoutCache();
      const measurementUtils = this.resolveMeasurementUtils();
      if (measurementUtils) {
        result.evictedMeasurementLabels = measurementUtils.clear();
      }
      result.evictedClosureShells = drainClosurePool();
      result.gcTriggered = this.gc.maybeRun();
      return result;
    }

    return result;
  }

  private hibernateOffscreenViews(): number {
    const rootView = this.getRootView?.();
    if (!rootView) {
      return 0;
    }

    const policy = getAggregateViewHibernationPolicyFromSettings();
    const stack: IHibernatableOffscreenAggregateView[] = [rootView as unknown as IHibernatableOffscreenAggregateView];
    const visited: IHibernatableOffscreenAggregateView[] = [];
    let hibernatedCount = 0;

    while (stack.length > 0) {
      const view = stack.pop();
      if (!view || visited.indexOf(view) !== -1) {
        continue;
      }
      visited.push(view);

      if ((view as ITabController).isTabController === true) {
        if (this.hibernateOffscreenViewsOnPressure || view.hibernateViewsWhenChangingTabs === true) {
          hibernatedCount += view.hibernateOffscreenViews?.() ?? 0;
        }
        if (view.currentView) {
          stack.push(view.currentView as unknown as IHibernatableOffscreenAggregateView);
        }
      } else if ((view as INavController).isNavController === true) {
        const navEnabled =
          this.hibernateOffscreenViewsOnPressure ||
          (!isNavControllerUnderTabController(view) && policy !== AggregateViewHibernationPolicy.Never);
        if (navEnabled) {
          hibernatedCount += view.hibernateOffscreenViews?.() ?? 0;
        }
        if (view.currentView) {
          stack.push(view.currentView as unknown as IHibernatableOffscreenAggregateView);
        }
      }

      const children = view.children;
      if (children) {
        for (let i = 0; i < children.length; i++) {
          if (children[i]) {
            stack.push(children[i] as unknown as IHibernatableOffscreenAggregateView);
          }
        }
      }
      const subViews = view.subViews;
      if (subViews) {
        for (let i = 0; i < subViews.length; i++) {
          if (subViews[i]) {
            stack.push(subViews[i] as unknown as IHibernatableOffscreenAggregateView);
          }
        }
      }
    }

    return hibernatedCount;
  }

  private resolveMemoryPressureManager(): IHosannaMemoryPressureManager | undefined {
    if (this.deps?.memoryPressureManager) {
      return this.deps.memoryPressureManager;
    }
    return this.safeResolve<IHosannaMemoryPressureManager>('memoryPressureManager', true);
  }

  private resolveInstancePool(instantiate = false): IInstancePool | undefined {
    if (this.deps?.instancePool) {
      return this.deps.instancePool;
    }
    return this.safeResolve<IInstancePool>('instancePool', instantiate);
  }

  private resolveNodePool(instantiate = false): INodePool | undefined {
    if (this.deps?.nodePool) {
      return this.deps.nodePool;
    }
    return this.safeResolve<INodePool>('nodePool', instantiate);
  }

  private resolveViewFragmentProvider(instantiate = false): IViewFragmentProvider | undefined {
    if (this.deps?.viewFragmentProvider) {
      return this.deps.viewFragmentProvider;
    }
    return this.safeResolve<IViewFragmentProvider>('viewFragmentProvider', instantiate);
  }

  private resolveFontManager(instantiate = false): IFontManager | undefined {
    if (this.deps?.fontManager) {
      return this.deps.fontManager;
    }
    return this.safeResolve<IFontManager>('fontManager', instantiate);
  }

  private resolveAppConfig(instantiate = false): IAppConfig | undefined {
    if (this.deps?.appConfig) {
      return this.deps.appConfig;
    }
    return this.safeResolve<IAppConfig>('appConfig', instantiate);
  }

  private resolveMeasurementUtils(instantiate = false): MeasurementUtils | undefined {
    if (this.deps?.measurementUtils) {
      return this.deps.measurementUtils;
    }
    return this.safeResolve<MeasurementUtils>('measurementUtils', instantiate);
  }

  private safeResolve<T>(key: string, instantiate = false): T | undefined {
    try {
      return instantiate ? AppUtils.resolveOptional<T>(key) : AppUtils.resolve<T>(key, false);
    } catch {
      return undefined;
    }
  }
}
