import { IBuildConfig } from '@hs-src/hosanna-ui/views/lib/BuildConfig';
import { IConfigurationLoader } from '@hs-src/hosanna-ui/lib/ConfigurationLoader';

import { BaseApp } from '@hs-src/hosanna-ui/lib/BaseApp';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { IHosannaDevice, PlatformType } from '@hs-src/hosanna-bridge-core/api';

import { __hosanna_integrateGeneratedInfo } from '@hs-generated-async/AsyncManager-generated-map';

import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { NavControllerView } from '@hs-src/hosanna-ui/views/aggregate-views/NavController';
import { IAggregateView } from '@hs-src/hosanna-ui/views/aggregate-views/IAggregateView';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState, ViewStruct } from '@hs-src/hosanna-ui/views/lib/view-api';
import {
  ExampleSpringboard,
  ExampleSpringboardView,
} from './rigs/ExampleSpringboard';
import { DeviceRegistry } from '@hs-src/hosanna-bridge-targets/common/device/DeviceRegistry';
import { ISpecificViewFragmentCallbackHandler, ViewFragmentCallbackHandler, ViewFragmentCallbackType } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { IViewFragmentProvider } from '@hs-src/hosanna-ui/views/lib/ViewFragmentProvider';
import { FragmentLayoutCacheRigView } from './rigs/views/FragmentLayoutCacheRig';
import { FragmentShapeFocusRigView } from './rigs/views/FragmentShapeFocusRig';
import { FragmentViewRigView } from './rigs/views/FragmentViewRig';
import { adjustFragmentLayout } from './rigs/collection-view/viewFragmentCallbacks';
import { ISGNLabel, ISGNRectangle } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { BaseCell } from '@hs-src/hosanna-list/BaseCell';
import { remote } from '@hs-src/hosanna-ui/lib/logging';
import type { ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';

const RENDERING_CERTIFICATION_OPEN_RIG_EVENT = 'hsRenderingCertificationOpenRig';

interface ExampleNavigationController {
  push(view: ViewStruct<ViewState>): void;
}

export class ExampleApp extends BaseApp {
  protected onLoop(): void { }

  protected override beforeLaunch() {
    if (this.launchArgs === undefined || this.launchArgs === null) {
      this.launchArgs = {};
    }
    if (this.launchArgs.noAutoOpenLastScreen === undefined || this.launchArgs.noAutoOpenLastScreen === null) {
      this.launchArgs.noAutoOpenLastScreen = true;
    }
    if (
      AppUtils.getPlatform() === PlatformType.Roku &&
      (this.launchArgs.appConfig === undefined || this.launchArgs.appConfig === null)
    ) {
      this.launchArgs.appConfig = 'roku';
    }
    super.beforeLaunch();
    console.info('Running ExampleApp beforeLaunch');

    __hosanna_integrateGeneratedInfo();
  }

  /*******************************************************************
   * Initialization
   *******************************************************************/

  protected runAppLaunchSequence(): HsPromise<void> {
    console.info('Running app launch sequence');
    return super.runAppLaunchSequence().then(() => {
      // Performance settings and instance pool preloading are now handled by BaseApp.runAppLaunchSequence()
      // DeviceRegistry and device registration still needed
      configurePerformanceSettings();
    });
  }

  protected onLaunch(): void {
    console.info('Starting App');
    this.prepareIOC();

    /*******************************************************************
     * Primitives
     *******************************************************************/

    // N.B. All Primitive rigs need to be mounted
    // Non-View Rigs (i.e. using SG views or renderers)
    // const view = new RectangleRigView();
    // const view = new LabelRigView();
    // const view = new ThumbnailVideoRigView();
    // const view = new PosterRigView();
    // const view = new DynamicCellRigView();
    // const view = new ViewFragmentRigView();
    // const view = new HorizontalRowRigView();
    // const view = new ListRigView();
    // const view = new MaskGroupRigView();
    // view.onMount(this);

    const view = new NavControllerView();

    //Investigate - this should have worked, imo.
    // view.setState({
    //   initialView: new ExampleSpringboardView(),
    // });
    console.info('setting root view');
    view.id = 'view';
    const resolution = AppUtils.resolve<IHosannaDevice>('hosannaDevice').resolutionInfo;
    view.setState({ width: resolution.width, height: resolution.height });
    this.setRootView(view);
    console.info('did add to aggregate view');
    view.onDidAddToAggregateView(this as unknown as IAggregateView);
    registerViewFragmentCallbacks();
    console.info('pushing springboard view');
    (view as unknown as ExampleNavigationController).push(ExampleSpringboard());

    remote.log(`[RLA] LAUNCHED`);
  }

  prepareIOC() {
    configureIOCContainer();
  }

  getAppMainMenu(): BaseView<ViewState> | undefined {
    return undefined;
  }

  override onSystemEvent(event: ISystemEvent): unknown {
    if ((event.type as string) === RENDERING_CERTIFICATION_OPEN_RIG_EVENT) {
      const rig = (event.data as Record<string, unknown>).rig;
      if (typeof rig !== 'string' || rig.length === 0) return false;
      const springboard = this.getNavController()?.currentView as ExampleSpringboardView | undefined;
      return springboard?.openRigForRenderingCertification(rig) ?? false;
    }
    return super.onSystemEvent(event);
  }
}


export function configurePerformanceSettings() {
  // Performance settings are now configured by AppPerformanceManager via HosannaDevice.configure()
  // This function now only handles DeviceRegistry and device registration
  AppUtils.register('deviceRegistry', new DeviceRegistry());
  // Use platform-initialized device (hosannaDevice) to avoid platform coupling
  const platformDevice = AppUtils.resolve('hosannaDevice');
  if (platformDevice) {
    AppUtils.register('device', platformDevice);
  }
}



/**
 * Configures the services used by the example application.
 */
export function configureIOCContainer() {
  console.info('Configuring IOC container');

  const buildConfigService = AppUtils.resolve<IBuildConfig>('buildConfig');
  const configurationLoader = AppUtils.resolve<IConfigurationLoader>('configurationLoader');

  const buildConfig = configurationLoader.loadBuildConfig();
  buildConfigService.loadConfig(buildConfig);

  // Device, app config, and performance manager are now configured by BaseApp.runAppLaunchSequence()
  // No need to configure them here to avoid duplicate calls
}

function registerViewFragmentCallbacks() {
  const viewFragmentProvider = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
  FragmentLayoutCacheRigView.registerCallbacks(viewFragmentProvider);
  FragmentShapeFocusRigView.registerCallbacks(viewFragmentProvider);
  FragmentViewRigView.registerCallbacks(viewFragmentProvider);
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnMount, 'logMountEvent', (host, fragment, data, status) => {
    console.info(`Fragment ${fragment.id} mounted with data:`, data);
  });
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnUnmount, 'logUnmountEvent', (host, fragment, data, status) => {
    console.info(`Fragment ${fragment.id} unmounted with data:`, data);
  });
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnApplyViewStatus, 'logApplyViewStatusEvent', (host, fragment, data, status) => {
    console.info(`Fragment ${fragment.id} apply view status with data:`, data, status);
  });
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnDataChange, 'adjustFragmentLayout', adjustFragmentLayout);
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnDataChange, 'logDataChangeEvent', (host, fragment, data, status) => {
    console.info(`Fragment ${fragment.id} data changed with data:`, data);
  });
  viewFragmentProvider.registerViewFragmentCallback<ISpecificViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnSpecificViewDataChange, 'getProgressWidth', (content, child, field, args) => {
    const fullWidth = args[0];
    const progress = content.progress;
    if (typeof fullWidth !== 'number' || typeof progress !== 'number') return undefined;
    console.info(`Data SPECIFICALLY changed with data:`, child.id, field, args, fullWidth * progress);
    return fullWidth * progress;
  });
  viewFragmentProvider.registerViewFragmentCallback<ISpecificViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnSpecificViewDataChange, 'getProgressHeight', (content, child, field, args) => {
    const height = args[0];
    console.info(`Data SPECIFICALLY changed with data:`, child.id, field, args, height);
    return height;
  });
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnDataChange, 'changeWidth', (host, fragment, data, status) => {
    console.info(`Fragment ${fragment.id} data changed with data:`, data);
    (host as BaseView<ViewState>).width = 600;
    (host as BaseView<ViewState>).height = 400;
  });
  viewFragmentProvider.registerViewFragmentCallback<ViewFragmentCallbackHandler>(ViewFragmentCallbackType.OnDataChange, 'getVariableCellLabelWidth', (host, fragment, data, status) => {
    const label = fragment.viewsById['label'] as ISGNLabel;
    const cellWidth = (host as BaseCell).getCellWidth();
    label.width = cellWidth;
    const background = fragment.viewsById['background'] as ISGNRectangle;
    background.width = cellWidth;
    background.color = data.color ?? '#ffff00';
  });
}
