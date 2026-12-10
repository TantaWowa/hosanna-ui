import { FocusPercentRecyclingListenerProbe } from './scenarios/FocusPercentRecyclingListenerProbe';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { IConfigurationLoader } from '@hs-src/hosanna-ui/lib/ConfigurationLoader';
import { IBuildConfig } from '@hs-src/hosanna-ui/views/lib/BuildConfig';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { __hosanna_integrateGeneratedInfo } from '@hs-generated-async/AsyncManager-generated-map';
import {
  CollectionViewHorizontalScrollScenario,
  configureHorizontalScrollScenario,
} from './scenarios/CollectionViewHorizontalScrollScenario';
import {
  CollectionViewVerticalLongPressScenario,
  configureVerticalLongPressScenario,
} from './scenarios/CollectionViewVerticalLongPressScenario';
import { VerticalFocusAnimationType } from '@hs-src/hosanna-list/CollectionViewAPI';
import {
  CollectionViewMixedListenersScenario,
  configureMixedListenersScenario,
} from './scenarios/CollectionViewMixedListenersScenario';
import {
  CollectionViewRecyclingScenario,
  configureRecyclingScenario,
} from './scenarios/CollectionViewRecyclingScenario';

const COLLECTION_VIEW_HORIZONTAL_FIXED_SCENARIO = 'cv-horizontal-scroll-fixed';
const COLLECTION_VIEW_HORIZONTAL_FLOATING_SCENARIO = 'cv-horizontal-scroll-floating';
const COLLECTION_VIEW_HORIZONTAL_HYBRID_SCENARIO = 'cv-horizontal-scroll-hybrid';
const COLLECTION_VIEW_VERTICAL_LONGPRESS_FIXED_SCENARIO = 'cv-vertical-longpress-fixed';
const COLLECTION_VIEW_VERTICAL_LONGPRESS_FLOATING_SCENARIO = 'cv-vertical-longpress-floating';
const COLLECTION_VIEW_VERTICAL_LONGPRESS_HYBRID_SCENARIO = 'cv-vertical-longpress-hybrid';
const COLLECTION_VIEW_VERTICAL_LONGPRESS_FOCUSABLE_HEADERS_FIXED_SCENARIO = 'cv-vertical-longpress-focusable-headers-fixed';
const COLLECTION_VIEW_VERTICAL_LONGPRESS_FOCUSABLE_HEADERS_FLOATING_SCENARIO = 'cv-vertical-longpress-focusable-headers-floating';
const COLLECTION_VIEW_VERTICAL_LONGPRESS_FOCUSABLE_HEADERS_HYBRID_SCENARIO = 'cv-vertical-longpress-focusable-headers-hybrid';
const ROKU_SCENARIO = '__HS_PERF_SCENARIO__';

export class PerformanceApp extends BaseApp {
  protected onLoop(): void { }

  protected override beforeLaunch(): void {
    super.beforeLaunch();
    __hosanna_integrateGeneratedInfo();
  }

  protected override runAppLaunchSequence(): HsPromise<void> {
    return super.runAppLaunchSequence().then(() => {
      AppUtils.register('deviceRegistry', new DeviceRegistry());
      const device = AppUtils.resolve('hosannaDevice');
      if (device) AppUtils.register('device', device);
    });
  }

  protected onLaunch(): void {
    const buildConfig = AppUtils.resolve<IBuildConfig>('buildConfig');
    const loader = AppUtils.resolve<IConfigurationLoader>('configurationLoader');
    buildConfig.loadConfig(loader.loadBuildConfig());

    const launchArgs = this.launchArgs as unknown as Record<string, unknown> | undefined;
    const defaultScenario = ROKU_SCENARIO.startsWith('__HS_') ? COLLECTION_VIEW_HORIZONTAL_FIXED_SCENARIO : ROKU_SCENARIO;
    const scenarioId = String(launchArgs?.performanceScenario ?? defaultScenario);

    const navigation = new NavControllerView();
    navigation.id = 'performance-test-root';
    this.setRootView(navigation);
    navigation.onDidAddToAggregateView(this as unknown as IAggregateView);
    let scenarioView;
    if (scenarioId === COLLECTION_VIEW_HORIZONTAL_FIXED_SCENARIO) {
      configureHorizontalScrollScenario(scenarioId, 'rows.performanceHorizontal');
      scenarioView = CollectionViewHorizontalScrollScenario();
    } else if (scenarioId === COLLECTION_VIEW_HORIZONTAL_FLOATING_SCENARIO) {
      configureHorizontalScrollScenario(scenarioId, 'rows.performanceHorizontalFloating');
      scenarioView = CollectionViewHorizontalScrollScenario();
    } else if (scenarioId === COLLECTION_VIEW_HORIZONTAL_HYBRID_SCENARIO) {
      configureHorizontalScrollScenario(scenarioId, 'rows.performanceHorizontalHybrid');
      scenarioView = CollectionViewHorizontalScrollScenario();
    } else if (scenarioId === COLLECTION_VIEW_VERTICAL_LONGPRESS_FIXED_SCENARIO) {
      configureVerticalLongPressScenario(scenarioId, VerticalFocusAnimationType.Fixed);
      scenarioView = CollectionViewVerticalLongPressScenario();
    } else if (scenarioId === COLLECTION_VIEW_VERTICAL_LONGPRESS_FLOATING_SCENARIO) {
      configureVerticalLongPressScenario(scenarioId, VerticalFocusAnimationType.Floating);
      scenarioView = CollectionViewVerticalLongPressScenario();
    } else if (scenarioId === COLLECTION_VIEW_VERTICAL_LONGPRESS_HYBRID_SCENARIO) {
      configureVerticalLongPressScenario(scenarioId, VerticalFocusAnimationType.Hybrid);
      scenarioView = CollectionViewVerticalLongPressScenario();
    } else if (scenarioId === COLLECTION_VIEW_VERTICAL_LONGPRESS_FOCUSABLE_HEADERS_FIXED_SCENARIO) {
      configureVerticalLongPressScenario(scenarioId, VerticalFocusAnimationType.Fixed, true);
      scenarioView = CollectionViewVerticalLongPressScenario();
    } else if (scenarioId === COLLECTION_VIEW_VERTICAL_LONGPRESS_FOCUSABLE_HEADERS_FLOATING_SCENARIO) {
      configureVerticalLongPressScenario(scenarioId, VerticalFocusAnimationType.Floating, true);
      scenarioView = CollectionViewVerticalLongPressScenario();
    } else if (scenarioId === COLLECTION_VIEW_VERTICAL_LONGPRESS_FOCUSABLE_HEADERS_HYBRID_SCENARIO) {
      configureVerticalLongPressScenario(scenarioId, VerticalFocusAnimationType.Hybrid, true);
      scenarioView = CollectionViewVerticalLongPressScenario();
    } else if (scenarioId === 'cv-horizontal-scroll-mixed-listeners') {
      configureMixedListenersScenario(false);
      scenarioView = CollectionViewMixedListenersScenario();
    } else if (scenarioId === 'cv-vertical-longpress-mixed-listeners') {
      configureMixedListenersScenario(true);
      scenarioView = CollectionViewMixedListenersScenario();
    } else if (scenarioId === 'cv-horizontal-disabled-recycling') {
      configureRecyclingScenario(false);
      scenarioView = CollectionViewRecyclingScenario();
    } else if (scenarioId === 'cv-grid-mixed-recycling') {
      configureMixedListenersScenario(true);
      configureRecyclingScenario(false, true);
      scenarioView = CollectionViewRecyclingScenario();
    } else if (scenarioId === 'cv-vertical-mixed-recycling') {
      configureMixedListenersScenario(true);
      configureRecyclingScenario(true, false, new FocusPercentRecyclingListenerProbe());
      scenarioView = CollectionViewRecyclingScenario();
    } else {
      throw new Error(`Unknown performance scenario: ${scenarioId}`);
    }
    navigation.push(scenarioView);
  }
}
