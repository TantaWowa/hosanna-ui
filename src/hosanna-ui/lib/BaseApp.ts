import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { getDisplayChangeNotifications, HOSANNA_DISPLAY_SETUP_DID_CHANGE_NOTIFICATION, HOSANNA_HINGE_DID_CHANGE_NOTIFICATION } from './display-notifications';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { HsPromise, runSequentially } from '@hs-src/hosanna-bridge-core/Promises';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import {
  IROSGNodeEvent,
  ISGNGroup,
  ISGNNode,
  ISGNRectangle,
  ISGNStandardMessageDialog,
} from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { PlatformAppInitializer } from '@hs-platform/PlatformAppInitializer';

import { BaseView } from '../views/lib/BaseView';
import { DialogManagerView } from '../views/dialogs/DialogManager';
import { ToastManagerView } from '../views/toasts/ToastManager';
import type { ToastHandle, ToastManagerOptions, ToastOptions } from '../views/toasts/ToastManager';
import { IHosannaView, INavigationPresentationOptions, INavController, ViewState, ViewStruct } from '../views/lib/view-api';

import { IObserver } from './IObserver';
import { IViewManager } from './IViewManager';
import { IRemoteDebugCommand } from './debugger/remote-debug-types';
import { IAppConfig } from '../views/lib/AppConfig';
import { INodePool } from './NodePool';
import { IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import {
  DeviceLayoutOrientation,
  Expression,
  HOSANNA_DEFAULT_DESIGN_HEIGHT,
  HOSANNA_DEFAULT_DESIGN_WIDTH,
  IHosannaDevice,
  parseExpression,
  PlatformType,
} from '@hs-src/hosanna-bridge-core/api';
import {
  HsMainCommandType,
  ITextToSpeechManager,
  IHosannaScene,
  ILaunchArgs,
  ISystemEvent,
  SystemEventType,
  IInstancePool,
  IAppPerformanceSettings,
  ISystemMessageEventData,
  ISystemDeviceInfoEventData,
} from '../hosanna-api';
import type { MemoryPressureResponder } from './MemoryPressureResponder';
import { SharedDeeplinkInfo } from '../deeplinking/SharedDeeplinkInfo';
import { RemoteDebugClient } from './debugger/RemoteDebugClient';
import { MCPRemoteDebugClient } from './debugger/MCPRemoteDebugClient';
import { initRemoteLogging } from './logging';
import { AsyncCommand, IAsyncCommandHandler, ITaskConfigJson, type JsonData } from '../async/AsyncApi';
import { loadShapesForAppConfig } from './shapes/ShapeLoader';
import { ensureAppConfigAssetBundles } from './AppConfigAssetBundles';
import { IBuildConfig } from '../views/lib/BuildConfig';
import type { IViewFragmentProvider } from '../views/lib/ViewFragmentProvider';
import { IConfigurationLoader, APP_CONFIG_SOURCE_PATH_KEY } from './ConfigurationLoader';
import { IConfigurationValidator } from './ConfigurationValidator';
import { configureFragmentPerfInstrumentation } from './FragmentPerfInstrumentation';
import type { IInputAdapterManager } from './input/input-api';
import { InputAdapterManager } from './input/InputAdapterManager';
import { IAppPerformanceManager } from '@hs-src/hosanna-bridge-targets/common/device/AppPerformanceManager';
import { HOSANNA_ROKU_SUSPENSION_CHANGED, HsNotification } from './notification-api';
import {
  HOSANNA_ORIENTATION_DID_CHANGE_NOTIFICATION,
  HOSANNA_ORIENTATION_WILL_CHANGE_NOTIFICATION,
  HosannaOrientationChangeEvent,
  HosannaOrientationChangeOptions,
  HosannaOrientationChangeSource,
  HosannaOrientationState,
  IOrientationController,
} from './orientation/orientation-api';
import { IKeyboardInsetsService } from './keyboard/keyboard-insets-api';
import {
  HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION,
  HosannaDeviceMetricsChangeEvent,
  HosannaDeviceMetricsChangeReason,
  HosannaDeviceMetricsState,
} from './device-metrics-api';
import {
  handleHosannaDebugOverlayInputEvent,
  mountHosannaDebugOverlay,
} from './debug-overlay/HosannaDebugOverlay';
import { syncHosannaDeviceLayoutInfo } from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import {
  IHosannaCurrentDesignResolution,
  IHosannaDeviceUpdateManager,
} from './HosannaDeviceUpdateManager';

import { __hosanna_integrateGeneratedInfo } from '@hs-generated-async/AsyncManager-generated-map';
import { SystemMessageManager } from '@hs-src/hosanna-bridge-lib/SystemMessageManager';
import {
  showFocusedHSNode,
  showFocusedSGNode,
  restoreLostFocus,
  printHSTree,
  printSGTree,
  printCVTree,
  toggleFocusDebug,
  printFullTree,
  printPoolStats,
  printViewsWithErrors,
  focusRoot,
  dumpAppState,
  clearViewsWithErrors,
  type IAppDebugContext,
} from './app-debug-utils';
import { resolveHosannaTestLaunchMetadata } from './RuntimeLaunchParams';

const DEFAULT_REMOTE_DEBUG_HOST = '127.0.0.1';

interface IRemoteDebugConfig {
  host: string;
  deviceAppServerPort: number;
  webAppServerPort: number;
  managementServerPort: number;
  isEnabled: boolean;
  mcpEnabled: boolean;
  appName?: string;
  assignPortConnectionTimeoutMs?: number;
  focusTracing?: boolean;
}

function normalizeRemoteDebugHost(host: unknown): string {
  return typeof host === 'string' && host.trim() !== '' ? host : DEFAULT_REMOTE_DEBUG_HOST;
}

function readTestLaunchSearch(): string {
  if (!__WEB__) return '';
  try {
    const globals = globalThis as unknown as Record<string, unknown>;
    const stored = globals.__HS_WEB_LAUNCH_SEARCH;
    if (typeof stored === 'string') return stored;
    const location = globals.location as { search?: unknown } | undefined;
    return typeof location?.search === 'string' ? location.search : '';
  } catch {
    return '';
  }
}

function decodeTestLaunchParam(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

export function resolveHosannaTestLaunchArgs(
  launchArgs: ILaunchArgs | undefined,
  search: string = readTestLaunchSearch(),
): ILaunchArgs {
  const queryArgs: ILaunchArgs = {};
  const normalized = search.startsWith('?') ? search.slice(1) : search;
  for (const pair of normalized.split('&')) {
    if (!pair) continue;
    const separator = pair.indexOf('=');
    const key = decodeTestLaunchParam(separator >= 0 ? pair.slice(0, separator) : pair);
    const value = decodeTestLaunchParam(separator >= 0 ? pair.slice(separator + 1) : '');
    if (
      key === 'hsTestMode' ||
      key === 'hsTestRunId' ||
      key === 'hsTestPlatform' ||
      key === 'hsTestDebugHost' ||
      key === 'hsTestDeviceAppPort' ||
      key === 'hsTestWebAppPort' ||
      key === 'hsTestManagementPort'
    ) {
      (queryArgs as Record<string, unknown>)[key] = value;
    }
  }
  return { ...queryArgs, ...(launchArgs ?? {}) };
}

export function resolveRemoteDebugHost(
  configuredHost: unknown,
  launchArgs: ILaunchArgs | undefined,
  isProduction?: boolean,
): string {
  if (isProduction === undefined) {
    isProduction = false;
    if (__PROD__) {
      isProduction = true;
    }
  }
  const resolvedLaunchArgs = resolveHosannaTestLaunchArgs(launchArgs);
  const testMode = resolvedLaunchArgs.hsTestMode === true || resolvedLaunchArgs.hsTestMode === 'true';
  const testDebugHost = resolvedLaunchArgs.hsTestDebugHost;
  if (!isProduction && testMode && typeof testDebugHost === 'string' && testDebugHost.trim() !== '') {
    return testDebugHost.trim();
  }
  return normalizeRemoteDebugHost(configuredHost);
}

export function isHosannaTestLaunch(
  launchArgs: ILaunchArgs | undefined,
  isProduction?: boolean,
): boolean {
  if (isProduction === undefined) {
    isProduction = false;
    if (__PROD__) {
      isProduction = true;
    }
  }
  if (isProduction) return false;
  return resolveHosannaTestLaunchMetadata(
    launchArgs as unknown as Record<string, unknown> | undefined,
  ).testMode;
}

export function resolveRemoteDebugPort(
  configuredPort: number,
  testPort: unknown,
  launchArgs: ILaunchArgs | undefined,
  isProduction?: boolean,
): number {
  if (isProduction === undefined) {
    isProduction = false;
    if (__PROD__) {
      isProduction = true;
    }
  }
  const resolvedLaunchArgs = resolveHosannaTestLaunchArgs(launchArgs);
  const testMode = isHosannaTestLaunch(resolvedLaunchArgs, isProduction);
  let parsedPort: unknown = testPort;
  if (typeof testPort === 'string') {
    const normalizedPort = testPort.trim();
    if (!/^\d+$/.test(normalizedPort)) {
      return configuredPort;
    }
    parsedPort = normalizedPort.split('').reduce((port, digit) => port * 10 + digit.charCodeAt(0) - 48, 0);
  }
  if (
    !isProduction &&
    testMode &&
    typeof parsedPort === 'number' &&
    Number.isInteger(parsedPort) &&
    parsedPort > 0 &&
    parsedPort <= 65_535
  ) {
    return parsedPort;
  }
  return configuredPort;
}

function readSceneFieldEventData(event: IROSGNodeEvent<unknown>): IHosannaCurrentDesignResolution | undefined {
  const data = event.getData();
  return isRecord(data) ? data as IHosannaCurrentDesignResolution : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

/**
 * The main application base class.
 * Handles app lifecycle, dependency injection, scene/view management, main loop, and dialog management.
 * Extend this class to implement your application logic.
 */
export class BaseApp extends BaseView<ViewState> implements IObserver {
  /** System service for platform/system-level operations. */
  systemService!: ISystemService;
  /** Timer service for scheduling and ticking. */
  timerService!: TimerService;
  /** Focus manager for handling focus across views. */
  focusManager!: IFocusManager;

  /** Audio guide manager for handling audio guide events. */
  textToSpeechManager!: ITextToSpeechManager;

  /** Optional object ID for this app instance. */
  _oid?: string | undefined;
  /** The root scene object. */
  protected scene!: IHosannaScene;
  /** The root view of the application. */
  rootView?: BaseView<ViewState, ISGNGroup>;
  /** List of child views. */
  children: BaseView<ViewState, ISGNGroup>[] = [];
  /** List of subviews. */
  subViews: BaseView<ViewState, ISGNGroup>[] = [];
  /** Application ID. */
  id = 'app';

  /** Node pool for view management. */
  nodePool!: INodePool;

  /** Convenience accessor to the app config. */
  appConfig!: IAppConfig;

  _hid = 'app'; // DEBUG, on Web ONLY - on roku device, this will be generated by the system
  isLoopRunning = false;
  /** The background rectangle node. */
  backgroundRectangle!: ISGNRectangle;
  /** Accumulated time for main loop. */
  protected accumulatedTime = 0;
  /** Target frames per second for the main loop. */
  protected __targetFramePerSecond = 60;

  /** Remote debug client instance. */
  private remoteDebugClient!: RemoteDebugClient;
  /** Build config is immutable for one app process; avoid repeated file reads and validation. */
  private cachedRemoteDebugConfig?: IRemoteDebugConfig;


  launchArgs: ILaunchArgs = {};
  private orientationController?: IOrientationController;
  private metricsHandledOrientationChangeKey?: string;

  /**
   * Called before the app launch sequence begins.
   * Override to add custom pre-launch logic.
   */
  protected beforeLaunch(): void {
    this.configureMetadata();
    const appInitializer = new PlatformAppInitializer();
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore strange error happens here
    appInitializer.beforePlatformLaunch(this);
  }

  /**
   * Loads and applies style metadata from the style config file.
   * Called during app initialization.
   */
  protected configureMetadata() {
    __hosanna_integrateGeneratedInfo();
  }

  /**
   * Loads build config from the canonical runtime configuration file.
   * Called during app initialization.
   */
  protected loadBuildConfig(): IRemoteDebugConfig | undefined {
    if (this.cachedRemoteDebugConfig) {
      return this.cachedRemoteDebugConfig;
    }

    try {
      const configurationLoader = AppUtils.resolve<IConfigurationLoader>('configurationLoader');
      const configurationValidator = AppUtils.resolve<IConfigurationValidator>('configurationValidator');

      console.info('📋 Loading build configuration...');
      const buildConfigJson = configurationLoader.loadBuildConfig(this.launchArgs);

      console.info('🔍 Validating build configuration...');
      const validation = configurationValidator.validateBuildConfig(buildConfigJson);

      if (!validation.isValid) {
        console.error('❌ Build config validation failed:');
        validation.errors.forEach(error => console.error(`   - ${error}`));
        // Don't throw - validation failures are warnings for build config
      }

      if (validation.warnings.length > 0) {
        console.warn('⚠️ Build config validation warnings:');
        validation.warnings.forEach(warning => console.warn(`   - ${warning}`));
      }

      const buildConfig = AppUtils.resolve<IBuildConfig>('buildConfig');
      buildConfig.loadConfig(buildConfigJson);

      configureFragmentPerfInstrumentation(buildConfigJson as JsonData);

      // Extract remote debug configuration from build config.
      const remoteDebugHost = buildConfig.getConfig<string>('remoteDebug.host');
      const deviceAppServerPort = buildConfig.getConfig<number>('remoteDebug.deviceAppServerPort');
      const webAppServerPort = buildConfig.getConfig<number>('remoteDebug.webAppServerPort');
      const remoteDebugIsEnabled = buildConfig.getConfig<boolean>('remoteDebug.isEnabled');
      const appName = buildConfig.getConfig<string>('remoteDebug.appName');
      const assignPortConnectionTimeoutMs = buildConfig.getConfig<number>('remoteDebug.assignPortConnectionTimeoutMs');
      const mcpIsEnabled = buildConfig.getConfig<boolean>('mcp.isEnabled');
      const focusTracing = buildConfig.getConfig<boolean>('mcp.focusTracing');
      const testLaunchArgs = resolveHosannaTestLaunchArgs(this.launchArgs);

      const remoteDebugConfig = {
        host: resolveRemoteDebugHost(remoteDebugHost, testLaunchArgs),
        deviceAppServerPort: resolveRemoteDebugPort(
          deviceAppServerPort,
          testLaunchArgs.hsTestDeviceAppPort,
          testLaunchArgs,
        ),
        webAppServerPort: resolveRemoteDebugPort(
          webAppServerPort,
          testLaunchArgs.hsTestWebAppPort,
          testLaunchArgs,
        ),
        managementServerPort: resolveRemoteDebugPort(
          59150,
          testLaunchArgs.hsTestManagementPort,
          testLaunchArgs,
        ),
        isEnabled: remoteDebugIsEnabled,
        mcpEnabled: mcpIsEnabled,
        appName,
        assignPortConnectionTimeoutMs,
        focusTracing: focusTracing === true,
      };

      console.info(`✅ Build configuration loaded (${Object.keys(buildConfigJson).length} settings, remote debug: ${remoteDebugIsEnabled ? 'enabled' : 'disabled'})`);
      this.cachedRemoteDebugConfig = remoteDebugConfig;
      return this.cachedRemoteDebugConfig;

    } catch (error) {
      console.error('❌ Failed to load build configuration:', error);
      // Return undefined to use defaults - don't crash the app
      return undefined;
    }
  }

  protected loadDebugFlags(): ReturnType<BaseApp['loadBuildConfig']> {
    console.warn('[BaseApp] loadDebugFlags is deprecated; use loadBuildConfig instead.');
    return this.loadBuildConfig();
  }

  /**
   * True when build config requests the MCP-extended remote debug client.
   * RemoteDebugClient remains the standard debugger protocol client; MCPRemoteDebugClient
   * layers additional MCP-specific tools and tracing on top of it.
   * Pass the result of {@link loadBuildConfig} when already loaded to avoid a second read.
   */
  protected isMcpRemoteDebugEnabled(
    remoteDebugConfig?: NonNullable<ReturnType<BaseApp['loadBuildConfig']>>
  ): boolean {
    if (isHosannaTestLaunch(this.launchArgs)) {
      return true;
    }
    const cfg = remoteDebugConfig !== undefined ? remoteDebugConfig : this.loadBuildConfig();
    if (cfg?.mcpEnabled !== undefined) {
      return cfg.mcpEnabled === true;
    }
    return false;
  }

  /**
   * Called after the app launch sequence completes.
   * Override to add custom logic after launch.
   */
  protected onLaunch(): void { }

  /**
   * Called on each main loop iteration.
   * Override to implement per-frame logic.
   */
  protected onLoop(): void { }

  /** Interval ID for the main loop (web only). */
  private loopIntervalId?: ReturnType<typeof setTimeout>;
  /** Frames per second for the main loop. */
  private fps: number = 60;
  /** Dialog manager view instance. */
  protected dialogManager!: DialogManagerView;
  /** Non-modal toast overlay manager. */
  protected toastManager!: ToastManagerView;
  /** The main app holder group node. */
  private appHolderGroup!: ISGNGroup;

  /**
   * Constructs a new BaseApp instance.
   * @param scene - The root scene object.
   * @param doNotbegin - If true, does not auto-start the app.
   */
  constructor(scene: IHosannaScene, launchArgs?: ILaunchArgs) {
    super();

    // DEBUG: Log the number of BaseApp instances
    const aa = GetGlobalAA() as Record<string, unknown>;
    const count = ((aa.__hs_base_app_count as number | undefined) ?? 0) + 1;
    aa.__hs_base_app_count = count;
    console.info(`[BaseApp] Instance #${count}`);
    if (count > 1) {
      console.error('[BaseApp] WARNING: Multiple BaseApp instances detected');
    }

    this.scene = scene;
    this.launchArgs = launchArgs ?? {};
    console.info('AAAA');
    console.info('AAAA');
    console.info('AAAA');
    console.info('AAAA');
    console.info('AAAA');
    console.info('Launch args:', this.launchArgs);
    this.begin();
  }

  /** BaseApp creates the container that its BaseView services depend on. */
  protected override shouldDeferViewInitialization(): boolean {
    return true;
  }

  /**
   * Begins the application launch sequence.
   * Initializes scene, IoC, views, and starts the main loop.
   */
  begin() {
    console.info('App begin');
    this.prepareScene();
    this.observeSceneDesignResolutionChanges();
    this.configureIoC();
    this.assignBaseIOCServices();
    this.initializeViewNotifications();
    this.beforeLaunch();
    // CRITICAL: Resolve IoC dependencies BEFORE creating views
    // Views (like DialogManagerView) extend BaseView which uses @inject() decorators
    // These decorators resolve dependencies during construction, so services must be resolved first
    this.resolveIOCDependencies();
    this.startMemoryPressureResponder();
    // Now that IoC dependencies are resolved, we can safely create views
    this.addSceneLevelViews();
    this.beginAppLaunch();
    this.startLoop();
    let launchSequence = this.runAppLaunchSequence();
    if (__ROKU__) {
      // Unwind startup promise callbacks before constructing the application UI.
      launchSequence = launchSequence.then(() => new HsPromise<void>((resolve) => {
        setTimeout(() => resolve(), 0);
      }));
    }
    launchSequence
      .then(() => {
        console.info('Launch sequence completed: App is ready');
        // Connect remote debug and wire RemoteLogger before onLaunch so remote.log() works in app launch code.
        this.connectRemoteDebugClient();
        this.onLaunch();
        this.registerInputAdapters();
        this.startOrientationController();
        this.startKeyboardInsetsService();
        new PlatformAppInitializer().afterPlatformLaunch(this);
        // this.startLoop();
      })
      .catch((error) => {
        const details: { message?: unknown; stack?: unknown } | null | undefined = error;
        console.error('App launch sequence error:', error);
        console.error('App launch sequence error type:', typeof error);
        console.error('App launch sequence error message:', details?.message || '(no message)');
        console.error('App launch sequence error stack:', details?.stack || '(no stack)');
        // Note: JSON.stringify with a replacer arg (e.g. Object.getOwnPropertyNames(error))
        // is unsupported on Roku; the transpiler rejects it (JsonStringifyReplacerNotSupported).
        console.error(error);
      });
  }

  /*******************************************************************
   * Launch initialization
   *******************************************************************/

  /**
   * Called automatically at the start of the app launch sequence.
   */
  private beginAppLaunch() {
    this.onAppLaunchBegin();
  }

  /**
   * Call this method to finish the app launch sequence.
   */
  finishAppLaunch() {
    this.onAppLaunchFinish();
  }

  /**
   * Override to add logic at the start of the app launch.
   */
  protected onAppLaunchBegin() { }

  /**
   * Override to add logic at the end of the app launch.
   */
  protected onAppLaunchFinish() { }

  /*******************************************************************
   * View Initialization
   *******************************************************************/

  /**
   * Prepares the main scene for the app.
   * Sets up scene properties and renderer.
   */
  private prepareScene() {
    this.scene.id = 'mainScene';
    this.scene.backgroundColor = '#000000';
    if (__ROKU__) {
      // The XML backdrop covers frames before begin(). Hide it only after the
      // scene background is black so it cannot cover the runtime app views.
      // eslint-disable-next-line @hosanna-eslint/no-find-node-method
      const startupBackdrop = this.scene.findNode('hs_startupBackdrop') as ISGNRectangle | undefined;
      if (startupBackdrop) {
        startupBackdrop.visible = false;
      }
    }
    this.renderer = this.scene;
    GetGlobalAA().scene = this.scene;
    // Cache the global node (shared across threads on Roku) so post-process and other async callbacks can access it
    if (__ROKU__) {
      const sceneWithGlobal = this.scene as unknown as { global?: unknown };
      if (sceneWithGlobal.global) {
        GetGlobalAA().global = sceneWithGlobal.global;
      }
    }
    // Roku: The main scene has a Poster as child(0). That node still participates in the
    // render tree when `uri` is unset, which tends to show as an unwanted grey layer behind the app even
    // though we set scene.backgroundColor to black. Hiding the poster keeps the launch / app background correct.
    hs_native_roku(`
      ' Child 0 is the template Poster; leave it invisible so it does not tint the scene background.
      firstSceneChild = m.scene.getChild(0)
      if firstSceneChild <> invalid and firstSceneChild.subtype() = "Poster"
        firstSceneChild.visible = false
      end if
      return invalid
      `);
    this.prepareSceneWeb();
  }

  /**
   * Mounts the scene in web environments.
   */
  private prepareSceneWeb() {
    this.scene.mount();
  }

  private observeSceneDesignResolutionChanges(): void {
    if (AppUtils.getPlatform() === PlatformType.Roku) {
      return;
    }
    try {
      this.scene.observeFieldScoped(
        'currentDesignResolution',
        this.onCurrentDesignResolutionFieldChanged.bind(this)
      );
    } catch (error) {
      console.warn('[BaseApp] Could not observe currentDesignResolution:', error);
    }
  }

  private onCurrentDesignResolutionFieldChanged(event: IROSGNodeEvent<unknown>): void {
    this.onCurrentDesignResolutionChanged(readSceneFieldEventData(event));
  }

  /**
   * Registers input adapters for the current platform.
   * Web gets keyboard + debug + mouse + touch adapters.
   * Uses PlatformAppInitializer to select the Roku or web implementation.
   */
  private registerInputAdapters() {
    const manager = AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false);
    if (!manager) return;

    const appInitializer = new PlatformAppInitializer();
    if (appInitializer.registerInputAdapters) {
      appInitializer.registerInputAdapters(manager, this);
    }
  }

  /**
   * Adds scene-level views such as the app holder and dialog manager.
   */
  private addSceneLevelViews() {
    console.info('[BaseApp] adding scene level views');

    // eslint-disable-next-line @hosanna-eslint/no-find-node-method
    const existingHolderCreatedInScene = this.scene.findNode('hs_appHolderGroup') as ISGNGroup | undefined;

    if (existingHolderCreatedInScene) {
      console.warn('[BaseApp] Reusing existing appHolderGroup (was already present in scene)');
      this.appHolderGroup = existingHolderCreatedInScene;
    } else {
      this.appHolderGroup = this.scene.createChild('Group');
      this.appHolderGroup.id = 'hs_appHolderGroup';
      console.info(`[BaseApp] Created appHolderGroup with id: ${this.appHolderGroup.id}`);
    }

    this.addDialogManager();

    const popupHolder = this.appHolderGroup.createChild('Group');
    popupHolder.id = 'hs_popupHolder';
    GetGlobalAA().popupHolder = popupHolder;

    this.addToastManager();
  }

  private addToastManager(): void {
    this.toastManager = new ToastManagerView();
    this.toastManager.id = 'toastManager';
    this.addChild(this.toastManager, this);
    this.toastManager.renderer!.id = 'hs_toastHolder';
    this.appHolderGroup.appendChild(this.toastManager.renderer!);
  }

  private initializeSystemMessageManager() {
    const systemMessageManager = AppUtils.resolve<SystemMessageManager>('systemMessageManager');
    systemMessageManager.init(this.appHolderGroup);
    if (this.toastManager?.renderer) {
      // SceneGraph appendChild duplicates an existing child entry instead of moving it.
      this.appHolderGroup.removeChild(this.toastManager.renderer);
      this.appHolderGroup.appendChild(this.toastManager.renderer);
    }
  }

  /**
   * Prepares the background rectangle for the app.
   * Creates and inserts a rectangle node if not already present.
   */
  prepareBackground() {
    console.info('[BaseApp] 🎨 prepareBackground() CALLED');
    console.info('[BaseApp]   backgroundRectangle exists:', !!this.backgroundRectangle);
    console.info('[BaseApp]   appHolderGroup exists:', !!this.appHolderGroup);

    if (this.backgroundRectangle) {
      console.info('[BaseApp] ⏭️ Background rectangle already exists, skipping creation');
      return;
    }

    console.info('[BaseApp] 🎨 Creating background rectangle...');
    this.backgroundRectangle = CreateObject<ISGNRectangle>('roSGNode', 'Rectangle');
    this.backgroundRectangle.width = 1920;
    this.backgroundRectangle.id = 'hs_backgroundRectangle';
    this.backgroundRectangle.height = 1080;
    const configuredBg = this.appConfig.get<string | undefined>('appSettings.backgroundRectangleColor');
    this.backgroundRectangle.color =
      typeof configuredBg === 'string' && configuredBg.trim() !== ''
        ? configuredBg
        : '#000000';

    console.debug('[BaseApp] 🎨 Inserting background rectangle at index 0 of appHolderGroup...');
    console.debug('[BaseApp]   appHolderGroup children BEFORE:', this.appHolderGroup.getChildCount());
    this.appHolderGroup.insertChild(this.backgroundRectangle, 0);
    console.debug('[BaseApp]   appHolderGroup children AFTER:', this.appHolderGroup.getChildCount());
    console.debug('[BaseApp] ✅ Background rectangle created and inserted');
  }

  /**
   * Sets the root view of the application.
   * @param view - The root view to set.
   */
  setRootView(view: BaseView<ViewState, ISGNGroup>) {
    console.debug('═══════════════════════════════════════════════════════');
    console.debug('[BaseApp] 🎯 setRootView() CALLED');
    console.debug('[BaseApp]   View:', view?.id || view.constructor.name || 'unknown');
    console.debug('[BaseApp]   Current rootView:', this.rootView?.id || this.rootView?.constructor?.name || 'none');
    console.debug('[BaseApp]   appHolderGroup exists:', !!this.appHolderGroup);
    console.debug('[BaseApp]   backgroundRectangle exists:', !!this.backgroundRectangle);

    if (this.rootView) {
      console.warn('[BaseApp] ⚠️ WARNING: setRootView() called multiple times!');
      console.warn('[BaseApp]   Previous rootView:', this.rootView?.id || this.rootView.constructor.name);
      console.warn('[BaseApp]   New rootView:', view?.id || view.constructor.name);
    }

    this.rootView = view;
    this.prepareBackground();
    this.initializeSystemMessageManager();
    AppUtils.register('rootView', this);
    this.addChild(view, this);
    view.onDidAddToAggregateView(null as never);
    view.isPresented = true;
    view.onAppear();
    this.children.pop();
    //we will splice the children so that view is at index 0
    this.children.splice(0, 0, view);
    this.appHolderGroup.insertChild(view.renderer!, 1);
    console.info('[BaseApp] ✅ setRootView() COMPLETED');
    console.info('[BaseApp]   Root view set to:', this.rootView?.id || this.rootView.constructor.name);
    console.info('[BaseApp]   Background rectangle created:', !!this.backgroundRectangle);
    console.info('[BaseApp]   appHolderGroup children count:', this.appHolderGroup.getChildCount());
    console.info('═══════════════════════════════════════════════════════');

    this.scene.appendChild(this.nodePool.holder!);

    this.focusManager.addDebugView();
    let debugOverlayHost: ISGNGroup = this.scene;
    if (!__ROKU__) {
      debugOverlayHost = this.scene.getDebugOverlayGroup?.() ?? this.scene;
    }
    const debugOverlay = mountHosannaDebugOverlay(debugOverlayHost, {
      launchArgs: this.launchArgs as Record<string, unknown>,
    });
    const inputAdapterManager = AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false);
    if (debugOverlay) {
      inputAdapterManager?.setSystemKeyHandler?.(
        event => handleHosannaDebugOverlayInputEvent(event),
      );
    } else {
      inputAdapterManager?.setSystemKeyHandler?.(undefined);
    }
    this.focusManager._setFocusUnlocked();
    this.focusManager.setFocus(view, true);
  }

  /**
   * Adds the dialog manager view to the app.
   * Sets up dialog event handlers.
   */
  addDialogManager() {
    console.info('adding dialog manager');
    this.dialogManager = new DialogManagerView();
    this.dialogManager.id = 'dialogManager';
    this.addChild(this.dialogManager, this);
    this.dialogManager.renderer!.id = 'dialogManagerRenderer';
    this.appHolderGroup.appendChild(this.dialogManager.renderer!);
    this.dialogManager.setShowOnScreen(false);

    this.dialogManager.onLastDialogDismissed = () => {
      console.info('Last dialog dismissed');
      console.info('IGNORING ');
      this.dialogManager.setShowOnScreen(false);
      this.focusManager.setFocus(this.rootView!);
    };
    this.dialogManager.onDialogDismissed = () => {
      console.info('Dialog dismissed');
      // this.focusManager._setFocusUnlocked();
    };
    this.dialogManager.onDialogPresented = () => {
      console.info('Dialog presented');
      this.logAppHolderChildOrder('before showing dialog manager');
      this.dialogManager.setShowOnScreen(true);
      this.logAppHolderChildOrder('after showing dialog manager');
    };
    console.info('Finished adding dialog manager');
  }

  private logAppHolderChildOrder(reason: string): void {
    if (!this.appHolderGroup) {
      console.info(`[BaseApp] appHolderGroup missing while logging child order: ${reason}`);
      return;
    }
    const childIds: string[] = [];
    const count = this.appHolderGroup.getChildCount();
    for (let i = 0; i < count; i++) {
      const child: ISGNNode | undefined = this.appHolderGroup.getChild(i);
      childIds.push(child?.id || `<child-${i}>`);
    }
    console.info(`[BaseApp] appHolderGroup child order (${reason}): ${childIds.join(' > ')}`);
  }

  /**
   * Replaces the current root view with a new one.
   * @param newRootView - The new root view to set.
   */
  replaceRootView(newRootView: BaseView<ViewState>) {
    const oldRootView = this.rootView;
    if (oldRootView) {
      this.removeChild(oldRootView);
      this.removeSubView(oldRootView);
      oldRootView.onWillRemoveFromAggregateView(undefined as never);
      oldRootView.isPresented = false;
      oldRootView.onDisappear();
      oldRootView.onDidRemoveFromAggregateView(undefined as never);
      // Release returns views to the pool, unsubscribes notifications (see toggleNotificationSubscription),
      // and tears down subtree resources. Without this, old roots stay subscribed and never pool.
      oldRootView.release();
    }
    this.setRootView(newRootView);
    this.focusManager.setFocus(newRootView, true);
  }

  /*******************************************************************
   * Dialog Methods
   *******************************************************************/

  /**
   * Shows a dialog by passing it to the dialog manager.
   * @param dialogView - The dialog view to show.
   * @param options - Transition options for the dialog presentation.
   */
  showDialog(dialogView: ViewStruct<ViewState>, options: INavigationPresentationOptions = {}) {
    console.info('showing dialog - passing to dialog manager');
    this.dialogManager.addDialog(dialogView, options);
  }

  /**
   * Creates the renderer for this view.
   * @returns The ISGNGroup renderer.
   */
  protected override createRenderer(): ISGNGroup {
    return this.scene;
  }

  restoreLostFocus(): BaseView<ViewState> {
    console.warn('App needs to restore focus, due to lost focus!');

    const scene: IHosannaScene = GetGlobalAA()?.scene ?? this.scene;
    if (scene) {
      scene.setFocus(true);
    }

    const targetView = this.dialogManager.getIsShowingDialog()
      ? this.dialogManager
      : this.rootView!;

    if (this.dialogManager.getIsShowingDialog()) {
      console.info('A dialog is showing, restoring focus to dialog manager');
    } else {
      console.info('No dialog is showing, restoring focus to root view');
    }

    this.focusManager.setFocus(targetView, true);
    return targetView;
  }

  /*******************************************************************
   * IOC Methods
   *******************************************************************/

  /**
   * Resolves system-level IoC dependencies and registers services.
   * CRITICAL: Resolve services in dependency order - services that other services depend on must be resolved first.
   * For example, TimerService depends on systemService, so systemService must be resolved before timerService.
   */
  private resolveIOCDependencies() {
    console.info('resovling system level services on', this.constructor.name);
    // Resolve systemService FIRST - TimerService depends on it (constructor calls systemService.now())
    this.systemService = AppUtils.resolve<ISystemService>('systemService');
    // Now resolve timerService - it can safely access systemService in its constructor
    this.timerService = AppUtils.resolve<TimerService>('timerService');
    this.viewManager = AppUtils.resolve<IViewManager>('viewManager');
    this.focusManager = AppUtils.resolve<IFocusManager>('focusManager');
    this.textToSpeechManager = AppUtils.resolve<ITextToSpeechManager>('textToSpeechManager');
    AppUtils.register('app', this);
    GetGlobalAA().app = this;
    console.info('resolved services');
  }

  /**
   * Configures the IoC container for the current platform.
   */
  private configureIoC(): void {
    const platform = AppUtils.getPlatform();
    const appInitializer = new PlatformAppInitializer();
    console.info('Configuring IOC for platform', platform);
    console.info('PlatformAppInitializer type:', appInitializer.constructor.name);
    const container = appInitializer.createIOCContainer(this.getCustomIOCServices());
    container.register('inputAdapterManager', new InputAdapterManager());
    console.info(`Created IoC container: ${container}`);
    this.applyLaunchArgs();
  }

  private applyLaunchArgs() {
    const hosannaDevice = AppUtils.resolve<IHosannaDevice>('hosannaDevice');
    const rawExpression = this.launchArgs.expression;
    const globalAA = GetGlobalAA() as Record<string, unknown>;
    let expression: Expression;
    if (typeof rawExpression === 'string') {
      expression = parseExpression(rawExpression);
    } else if (typeof globalAA.__hs_expression === 'string') {
      expression = parseExpression(globalAA.__hs_expression);
    } else {
      expression = Expression.TV;
    }
    hosannaDevice.expression = expression;
    globalAA.__hs_expression = expression;

    if (this.launchArgs.contentId && this.launchArgs.mediaType) {
      console.info('Applying launch args:', this.launchArgs);
      if (this.launchArgs.mediaType === 'hosannaCommand') {
        console.info('Launching hosannaCommand:', this.launchArgs.contentId);
        this.processHosannaLaunchCommand(this.launchArgs.contentId, this.launchArgs as Record<string, unknown>);
      }
      const sharedDeeplinkInfo = AppUtils.resolve<SharedDeeplinkInfo>('sharedDeeplinkInfo');
      sharedDeeplinkInfo.configure({
        contentId: this.launchArgs.contentId,
        mediaType: this.launchArgs.mediaType,
      });
    }
  }

  /**
   * Executes a hosanna debug command by id. Public so RemoteDebugClient can invoke
   * when it receives printHSTree, printSGTree, etc. via WebSocket.
   */
  executeHosannaCommand(commandId: string, data?: Record<string, unknown>): void {
    this.processHosannaLaunchCommand(commandId, data);
  }

  protected processHosannaLaunchCommand(commandId: string, data?: Record<string, unknown>) {
    // Pass this (BaseApp) directly - avoids Roku closure invocation issue where
    // app.restoreLostFocus() fails with "Function Call Operator attempted on non-function"
    // because hosanna closures (hs_function_create) are not natively callable with () in BrightScript.
    const appContext = this as unknown as IAppDebugContext;

    try {
      switch (commandId) {
        case 'clearRegistry': {
          console.warn('Resetting registry and exiting app');
          const hosannaDevice = AppUtils.resolve<IHosannaDevice>('hosannaDevice');
          hosannaDevice.deviceRegistry.deleteAll();
          const a = undefined as unknown as string[];
          a[1] = 'crash';
          break;
        }
        case 'showFocusedHSNode':
          showFocusedHSNode(appContext);
          break;
        case 'showFocusedSGNode':
          showFocusedSGNode(appContext);
          break;
        case 'restoreLostFocus':
          restoreLostFocus(appContext);
          break;
        case 'printHSTree': {
          // hs:disable-next-line HS-1019
          const opts = data != null ? { full: data.full === true, root_id: typeof data.root_id === 'string' ? data.root_id : undefined } : undefined;
          printHSTree(appContext, opts);
          break;
        }
        case 'printSGTree': {
          // hs:disable-next-line HS-1019
          const opts = data != null ? { full: data.full === true, root_id: typeof data.root_id === 'string' ? data.root_id : undefined } : undefined;
          printSGTree(appContext, opts);
          break;
        }
        case 'printCVTree': {
          // hs:disable-next-line HS-1019
          const opts = data != null ? { full: data.full === true, root_id: typeof data.root_id === 'string' ? data.root_id : undefined } : undefined;
          printCVTree(undefined, appContext, opts);
          break;
        }
        case 'toggleFocusDebug':
          toggleFocusDebug(appContext);
          break;
        case 'printFullTree': {
          // hs:disable-next-line HS-1019
          const opts = data != null ? { full: data.full === true, root_id: typeof data.root_id === 'string' ? data.root_id : undefined } : undefined;
          printFullTree(appContext, opts);
          break;
        }
        case 'printPoolStats':
          printPoolStats(appContext);
          break;
        case 'printViewsWithErrors':
          printViewsWithErrors(appContext);
          break;
        case 'focusRoot':
          focusRoot(appContext);
          break;
        case 'dumpAppState':
          dumpAppState(appContext);
          break;
        case 'clearViewsWithErrors':
          clearViewsWithErrors(appContext);
          break;
        default:
          console.warn('Unknown hosannaCommand:', commandId);
      }
    } catch (error) {
      console.error('Error executing hosannaCommand:', commandId, error);
    }
  }

  private handleInputEvent(event: ISystemEvent) {
    // console.info('Received input event:', event);
    const eventData = event.data;
    const mediaType = eventData?.mediaType;
    const contentId = eventData?.contentId;
    if (mediaType && contentId) {
      if (mediaType === 'hosannaCommand') {
        this.processHosannaLaunchCommand(contentId, eventData as Record<string, unknown>);
        return;
      }
      console.info('Handling input event:', eventData);
      const sharedDeeplinkInfo = AppUtils.resolve<SharedDeeplinkInfo>('sharedDeeplinkInfo');
      sharedDeeplinkInfo.configure({
        contentId: contentId,
        mediaType: mediaType,
      });
    }
  }

  /**
   * Override to provide custom IoC services for the app.
   * @returns An array of custom IoC service mappings.
   */
  protected getCustomIOCServices(): IOCServiceMap {
    return [];
  }

  /** Last tick time for the main loop. */
  private lastTickTime: number = 0;

  /**
   * Starts the main application loop.
   * Handles per-frame updates and service ticking.
   */
  protected startLoop(): void {
    console.info('Starting Main Loop');
    this.isLoopRunning = true;
    hs_native_roku('return invalid'); // roku does not use intervals like this - the loop is run by main thread
    if (!__ROKU__) {
      const clock = this.timerService?.frameClock;
      if (clock) {
        clock.start();
        return;
      }
    }

    const interval = 1000 / this.fps;
    //TODO need an interval service with the app framework.
    this.loopIntervalId = setInterval(() => {
      const now = this.systemService.now();
      const delta = now - this.lastTickTime;
      //FIXME - now time on web is reporting incorrect times
      // const delta = 16;
      // hs_native_roku(`? " delta: " delta`); // roku does not use intervals like this - the loop is run by main thread
      this.lastTickTime = now;
      this.tick(delta);
    }, interval);
  }

  /** Number of frames rendered in the current second. */
  private framesThisSecond = 0;
  /** Time elapsed since the last FPS reset. */
  private elapsedSinceLastFpsReset = 0;

  /**
   * Main tick handler for the app loop.
   * @param delta - Time elapsed since the last tick (ms).
   */
  protected tick(delta: number) {
    if (!this.isLoopRunning) return;
    // hs_native_roku(`? " delta: " delta`); // roku does not use intervals like this - the loop is run by main thread

    // console.info('ticking', delta);
    this.elapsedSinceLastFpsReset += delta;

    // Count the frame regardless of whether we throttle rendering
    this.framesThisSecond++;

    // Reset FPS counter once every second
    if (this.elapsedSinceLastFpsReset >= 1000) {
      this.framesThisSecond = 0;
      this.elapsedSinceLastFpsReset = 0;
    }

    // const targetFrameInterval = 1000 / this.__targetFramePerSecond;
    // if (this.accumulatedTime >= targetFrameInterval) {
    // Do your once-per-frame logic
    this.onLoop();
    this.systemService._tick(delta);
    this.timerService._tick(delta);
    const inputAdapterManager = AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false);
    if (inputAdapterManager) {
      inputAdapterManager._tick(delta);
    }
    //FIXME - disabled error check for now
    //TODO - make it so error catching is configurable
    // try {
    this.viewManager._tick();
    this.focusManager._tick();
    // } catch (error) {
    //   // this.viewManager.registerControlWithError({ error: error as Error, errorType: DebugErrorType.GeneralError });

    //   console.info('UNCAUGHT TICK ERROR', (error as Error).message);
    //   console.debug(error);
    //   throw error;
    // }
    // }
  }

  /**
   * Stops the main application loop.
   */
  stopLoop(): void {
    this.isLoopRunning = false;
    hs_native_roku('return invalid'); // roku does not use intervals like this - the loop is run by main thread
    if (!__ROKU__) this.timerService?.frameClock?.stop();
    if (this.loopIntervalId !== undefined) {
      clearInterval(this.loopIntervalId);
      this.loopIntervalId = undefined;
    }
  }

  /**
   * Sets the frames per second for the main loop.
   * @param fps - The desired frames per second.
   */
  setFPS(fps: number): void {
    this.fps = fps;
    if (this.loopIntervalId !== undefined) {
      this.stopLoop();
      this.startLoop();
    }
  }

  connectRemoteDebugClient(isWeb: boolean = false) {
    const platform = AppUtils.getPlatform();

    // Load debug configuration for remote debug setup
    const remoteDebugConfig = this.loadBuildConfig();
    if (!remoteDebugConfig) {
      console.warn('No remote debug configuration found');
      return;
    }

    if (!isWeb && !remoteDebugConfig.isEnabled && !isHosannaTestLaunch(this.launchArgs)) {
      console.info('[BaseApp] Remote debug is disabled');
      return;
    }

    let isRemoteDebugClientConfigured = false;
    if (!this.remoteDebugClient) {
      if (this.isMcpRemoteDebugEnabled(remoteDebugConfig)) {
        console.info('[BaseApp] Creating MCPRemoteDebugClient with MCP extensions enabled');
        this.remoteDebugClient = new MCPRemoteDebugClient();
      } else {
        console.info('[BaseApp] Creating standard RemoteDebugClient');
        this.remoteDebugClient = new RemoteDebugClient();
      }
      this.remoteDebugClient.configure(
        this,
        remoteDebugConfig.webAppServerPort,
        remoteDebugConfig.deviceAppServerPort,
        remoteDebugConfig.assignPortConnectionTimeoutMs,
        remoteDebugConfig.appName,
        remoteDebugConfig.managementServerPort,
      );
      isRemoteDebugClientConfigured = true;
      AppUtils.register('remoteDebugClient', this.remoteDebugClient);
      initRemoteLogging();
      console.info('[BaseApp] Remote debug client registered; RemoteLogger initialized');
      // Note: Focus tracing is now controlled via MCP SetFocusTracing command.
      // MCPRemoteDebugClient implements IFocusTraceHook and registers with FocusManager.
    }
    if (!this.remoteDebugClient.getIsConnected()) {
      if (!isRemoteDebugClientConfigured) {
        this.remoteDebugClient.configure(
          this,
          remoteDebugConfig.webAppServerPort,
          remoteDebugConfig.deviceAppServerPort,
          remoteDebugConfig.assignPortConnectionTimeoutMs,
          remoteDebugConfig.appName,
          remoteDebugConfig.managementServerPort,
        );
      }
      console.info('[BaseApp] Connecting to remote debug server...');

      console.info(`[BaseApp] Platform ${platform} - using multi-app flow`);
      this.remoteDebugClient.connect(normalizeRemoteDebugHost(remoteDebugConfig.host));
    } else {
      console.info('[BaseApp] Already connected to remote debug server');
    }
  }

  /**
   * Handles on-device debugging commands.
   * @param command - The debug command to execute.
   */
  processRemoteDebugCommand(command: IRemoteDebugCommand) {
    if (!this.remoteDebugClient) {
      if (this.isMcpRemoteDebugEnabled()) {
        this.remoteDebugClient = new MCPRemoteDebugClient();
      } else {
        this.remoteDebugClient = new RemoteDebugClient();
      }
      this.remoteDebugClient.configure(this);
      AppUtils.register('remoteDebugClient', this.remoteDebugClient);
    }
    this.remoteDebugClient.processRemoteDebugCommand(command);
  }

  /*******************************************************************
   * Dialog Methods
   *******************************************************************/

  /**
   * Shows the main menu, making it visible and focusable.
   * @param animated - Whether to animate the menu appearance.
   */
  showMainMenu(animated = true) {
    const mainMenu = this.getAppMainMenu();
    if (mainMenu) {
      mainMenu.opacity = 1;
      mainMenu.canReceiveFocus = true;
    }
  }

  /**
   * Hides the main menu, making it invisible and unfocusable.
   * @param animated - Whether to animate the menu disappearance.
   */
  hideMainMenu(animated = true) {
    const mainMenu = this.getAppMainMenu();
    if (mainMenu) {
      mainMenu.opacity = 0;
      mainMenu.canReceiveFocus = false;
    }
  }

  /**
   * Returns the main menu view for the app, if any.
   * Override to provide your main menu view.
   * @returns The main menu view, or undefined if not present.
   */
  getAppMainMenu(): BaseView<ViewState> | undefined {
    return undefined;
  }

  /**
   * Returns the dialog manager for the app, if any.
   * @returns The dialog manager view, or undefined if not present.
   */
  getAppDialogManager(): DialogManagerView | undefined {
    return this.dialogManager;
  }

  /** Returns the app-owned toast overlay manager. */
  getAppToastManager(): ToastManagerView | undefined {
    return this.toastManager;
  }

  /** Configures manager-wide toast behavior while the manager is idle. */
  configureToastManager(options: ToastManagerOptions): boolean {
    return this.toastManager?.configure(options) ?? false;
  }

  /** Presents passive toast content above all other app views. */
  showToast(toast: ViewStruct<ViewState>, options?: ToastOptions): ToastHandle {
    return this.toastManager.present(toast, options);
  }

  /**
   * Returns the modal input surface when a dialog is open, otherwise the app root.
   * Pointer adapters must hit-test this view so modal input cannot fall through to
   * controls underneath the dialog.
   */
  getInputRootView(): BaseView<ViewState, ISGNGroup> | undefined {
    const dialogManager = this.getAppDialogManager();
    return dialogManager?.getIsShowingDialog()
      ? dialogManager
      : this.rootView;
  }

  override getNavController(): INavController | undefined {
    // This is the main app, so we do not have a nav controller
    return this.rootView?.getNavController();
  }

  supportsOrientationChange(target: DeviceLayoutOrientation | string): boolean {
    const supported = this.getOrientationController().supportsOrientationChange(target);
    console.info('[OrientationDebug] BaseApp.supportsOrientationChange', {
      target,
      supported,
    });
    return supported;
  }

  canChangeOrientation(event: HosannaOrientationChangeEvent): boolean {
    const visibleRoot = this.getVisibleOrientationRoot();
    const rootCanChange = this.rootView?.canChangeOrientation(event) !== false;
    const visibleRootCanChange = !visibleRoot || visibleRoot === this.rootView
      ? true
      : visibleRoot.canChangeOrientation(event) !== false;
    const canChange = rootCanChange && visibleRootCanChange;
    console.info('[OrientationDebug] BaseApp.canChangeOrientation', {
      canChange,
      rootCanChange,
      visibleRootCanChange,
      rootView: this.rootView?.constructor?.name,
      visibleRoot: visibleRoot?.constructor?.name,
      previous: event.previous,
      current: event.current,
    });
    return canChange;
  }

  requestOrientationChange(
    target: DeviceLayoutOrientation | string,
    options?: HosannaOrientationChangeOptions
  ): HsPromise<boolean> {
    return this.getOrientationController().requestOrientationChange(target, options);
  }

  unlockOrientation(): HsPromise<void> {
    return this.getOrientationController().unlockOrientation();
  }

  handleOrientationWillChange(event: HosannaOrientationChangeEvent): void {
    const visibleRoot = this.getVisibleOrientationRoot();
    console.info('[OrientationDebug] BaseApp.handleOrientationWillChange', {
      rootView: this.rootView?.constructor?.name,
      visibleRoot: visibleRoot?.constructor?.name,
      previous: event.previous,
      current: event.current,
    });
    this.onWillChangeOrientation(event);
    this.rootView?.onWillChangeOrientation(event);
    if (visibleRoot && visibleRoot !== this.rootView) {
      visibleRoot.onWillChangeOrientation(event);
    }
    new HsNotification(HOSANNA_ORIENTATION_WILL_CHANGE_NOTIFICATION, event).dispatch();
  }

  handleOrientationDidChange(event: HosannaOrientationChangeEvent): void {
    const changeKey = this.getOrientationChangeKey(event);
    if (this.metricsHandledOrientationChangeKey === changeKey) {
      this.metricsHandledOrientationChangeKey = undefined;
      return;
    }

    const previousMetrics = this.getDeviceMetricsState(event.previous);
    this.refreshDeviceLayoutForMetrics();
    const visibleRoot = this.getVisibleOrientationRoot();
    this.dispatchOrientationDidChange(event, visibleRoot);
    this.dispatchDeviceMetricsDidChange(previousMetrics, event.source, ['orientation'], event);
    this.invalidateDeviceMetricsViews(visibleRoot);
  }

  private dispatchOrientationDidChange(
    event: HosannaOrientationChangeEvent,
    visibleRoot: IHosannaView<ViewState> | undefined
  ): void {
    console.info('[OrientationDebug] BaseApp.handleOrientationDidChange', {
      rootView: this.rootView?.constructor?.name,
      visibleRoot: visibleRoot?.constructor?.name,
      previous: event.previous,
      current: event.current,
    });
    this.onDidChangeOrientation(event);
    this.rootView?.onDidChangeOrientation(event);
    if (visibleRoot && visibleRoot !== this.rootView) {
      visibleRoot.onDidChangeOrientation(event);
    }
    new HsNotification(HOSANNA_ORIENTATION_DID_CHANGE_NOTIFICATION, event).dispatch();
  }

  handleRuntimeDeviceMetricsDidChange(
    source: HosannaOrientationChangeSource | 'system' = 'system',
    options: { configureDevice?: boolean; force?: boolean } = {}
  ): void {
    const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
    if (!device) {
      return;
    }
    if (options.configureDevice === true) {
      device.configure();
    }
    this.onCurrentDesignResolutionChanged({
      reason: source === 'web-emulation' ? 'device' : 'viewport',
      source,
      orientation: device.deviceLayoutOrientation,
      expression: device.expression,
      devicePreset: device.devicePreset,
      designWidth: device.resolutionInfo?.width,
      designHeight: device.resolutionInfo?.height,
      dpi: device.deviceDpi,
      screenInfo: device.getScreenInfo?.() ?? device.screenInfo,
    });
  }

  onCurrentDesignResolutionChanged(update: IHosannaCurrentDesignResolution | undefined): void {
    const deviceUpdateManager = AppUtils.resolve<IHosannaDeviceUpdateManager>('deviceUpdateManager');
    const previous = this.getDeviceMetricsState();
    const result = deviceUpdateManager.applyCurrentDesignResolution(update);
    this.broadcastCurrentDesignResolutionToAsyncTasks(update);

    const current = this.getDeviceMetricsState();
    const visibleRoot = this.getVisibleOrientationRoot();
    const source = this.getDesignResolutionChangeSource(update);
    let orientationEvent: HosannaOrientationChangeEvent | undefined;
    if (result.orientationChanged) {
      orientationEvent = this.createOrientationChangeEventFromMetrics(previous, current, source);
      this.metricsHandledOrientationChangeKey = this.getOrientationChangeKey(orientationEvent);
      this.dispatchOrientationDidChange(orientationEvent, visibleRoot);
    }

    this.dispatchDeviceMetricsDidChange(previous, orientationEvent?.source ?? source, result.reasons, orientationEvent);
    this.invalidateDeviceMetricsViews(visibleRoot);
  }

  private getVisibleOrientationRoot(): IHosannaView<ViewState> | undefined {
    return this.rootView?.getNavController?.()?.currentView ?? this.rootView;
  }

  private invalidateOrientationView(view: IHosannaView<ViewState> | undefined, role: string): void {
    if (!view) {
      return;
    }
    console.info('[OrientationDebug] BaseApp.invalidateOrientationView', {
      role,
      view: view.constructor?.name,
      hid: (view as BaseView<ViewState>)._hid,
    });
    this.viewManager.forceInvalidateViewState(view as BaseView<ViewState, ISGNGroup>);
    this.viewManager.invalidateViewLayout(view);
  }

  private invalidateDeviceMetricsViews(visibleRoot: IHosannaView<ViewState> | undefined): void {
    this.invalidateOrientationView(this.rootView, 'root');
    if (visibleRoot && visibleRoot !== this.rootView) {
      this.invalidateOrientationView(visibleRoot, 'visible-root');
    }
    this.invalidateOrientationView(this.toastManager, 'toast');
  }

  private refreshDeviceLayoutForMetrics(): boolean {
    const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
    if (!device) {
      return false;
    }
    return syncHosannaDeviceLayoutInfo(device);
  }

  private dispatchDeviceMetricsDidChange(
    previous: HosannaDeviceMetricsState,
    source: HosannaOrientationChangeSource | 'system',
    reasons: HosannaDeviceMetricsChangeReason[],
    orientationEvent?: HosannaOrientationChangeEvent
  ): void {
    const current = this.getDeviceMetricsState(orientationEvent?.current);
    const notification: HosannaDeviceMetricsChangeEvent = {
      previous,
      current,
      reasons,
      source,
      orientationEvent,
    };
    console.info('[OrientationDebug] BaseApp.dispatchDeviceMetricsDidChange', notification);
    new HsNotification(HOSANNA_DEVICE_METRICS_DID_CHANGE_NOTIFICATION, notification).dispatch();
    const display = getDisplayChangeNotifications(notification);
    if (display.setup) new HsNotification(HOSANNA_DISPLAY_SETUP_DID_CHANGE_NOTIFICATION, display.setup).dispatch();
    if (display.hinge) new HsNotification(HOSANNA_HINGE_DID_CHANGE_NOTIFICATION, display.hinge).dispatch();
  }

  private getDeviceMetricsState(state?: Partial<HosannaOrientationState>): HosannaDeviceMetricsState {
    const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
    const layout = device?.layoutInfo;
    if (layout) {
      return {
        displayEnvironment: layout.displayEnvironment,
        orientation: state?.orientation ?? layout.orientation,
        designWidth: state?.designWidth ?? layout.designWidth,
        designHeight: state?.designHeight ?? layout.designHeight,
        revision: layout.revision,
        mode: layout.mode,
        dpi: state?.dpi ?? layout.dpi,
        device: state?.device ?? layout.devicePreset,
        expression: state?.expression ?? layout.expression,
        isTv: layout.isTv,
        isWeb: layout.isWeb,
        isCompact: layout.isCompact,
        isPortrait: layout.isPortrait,
        isLandscape: layout.isLandscape,
        viewportWidth: layout.viewportWidth,
        viewportHeight: layout.viewportHeight,
        hostScreenWidth: layout.hostScreenWidth,
        hostScreenHeight: layout.hostScreenHeight,
        screenWidth: layout.hostScreenWidth,
        screenHeight: layout.hostScreenHeight,
        devicePixelRatio: layout.devicePixelRatio,
        safeAreaTop: layout.safeAreaTop,
        safeAreaRight: layout.safeAreaRight,
        safeAreaBottom: layout.safeAreaBottom,
        safeAreaLeft: layout.safeAreaLeft,
        horizontalPadding: layout.horizontalPadding,
        verticalPadding: layout.verticalPadding,
        topPadding: layout.topPadding,
        bottomPadding: layout.bottomPadding,
        contentX: layout.contentX,
        contentY: layout.contentY,
        contentWidth: layout.contentWidth,
        contentHeight: layout.contentHeight,
        contentBottomInset: layout.contentBottomInset,
      };
    }
    const screenInfo = device?.screenInfo;
    return {
      displayEnvironment: screenInfo?.displayEnvironment,
      orientation: state?.orientation ?? device?.deviceLayoutOrientation ?? DeviceLayoutOrientation.Landscape,
      designWidth: state?.designWidth ?? device?.resolutionInfo?.width ?? HOSANNA_DEFAULT_DESIGN_WIDTH,
      designHeight: state?.designHeight ?? device?.resolutionInfo?.height ?? HOSANNA_DEFAULT_DESIGN_HEIGHT,
      dpi: state?.dpi ?? device?.deviceDpi,
      device: state?.device ?? device?.devicePreset,
      expression: state?.expression ?? device?.expression,
      viewportWidth: screenInfo?.viewportWidth,
      viewportHeight: screenInfo?.viewportHeight,
      screenWidth: screenInfo?.screenWidth,
      screenHeight: screenInfo?.screenHeight,
      devicePixelRatio: screenInfo?.devicePixelRatio,
    };
  }

  private getOrientationChangeKey(event: HosannaOrientationChangeEvent): string {
    return [
      event.previous.orientation,
      event.previous.designWidth,
      event.previous.designHeight,
      event.current.orientation,
      event.current.designWidth,
      event.current.designHeight,
    ].join('|');
  }

  private createOrientationChangeEventFromMetrics(
    previous: HosannaDeviceMetricsState,
    current: HosannaDeviceMetricsState,
    source: HosannaOrientationChangeSource
  ): HosannaOrientationChangeEvent {
    return {
      previous,
      current,
      source,
      target: current.orientation,
      isEmulated: source === 'web-emulation',
    };
  }

  private getDesignResolutionChangeSource(
    update: IHosannaCurrentDesignResolution | undefined
  ): HosannaOrientationChangeSource | 'system' {
    switch (update?.source) {
      case 'web-emulation':
      case 'app-request':
      case 'system':
        return update.source;
      default:
        return 'system';
    }
  }

  private handleSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): unknown {
    AppUtils.resolve<IHosannaDeviceUpdateManager>('deviceUpdateManager').onSystemDeviceInfoEvent(event);
    this.broadcastSystemDeviceInfoEventToAsyncTasks(event);
    return undefined;
  }

  private broadcastSystemDeviceInfoEventToAsyncTasks(event: ISystemEvent<ISystemDeviceInfoEventData>): void {
    this.resolveAsyncCommandHandlerForDeviceUpdates()?.broadcastSystemDeviceInfoEvent?.(event);
  }

  private broadcastCurrentDesignResolutionToAsyncTasks(update: IHosannaCurrentDesignResolution | undefined): void {
    this.resolveAsyncCommandHandlerForDeviceUpdates()?.broadcastCurrentDesignResolution?.(update);
  }

  private resolveAsyncCommandHandlerForDeviceUpdates(): IAsyncCommandHandler | undefined {
    try {
      return AppUtils.resolve<IAsyncCommandHandler>('asyncCommandHandler', false);
    } catch {
      return undefined;
    }
  }

  onWillChangeOrientation(_event: HosannaOrientationChangeEvent): void {
    // Override in apps that need to prepare before orientation changes.
  }

  onDidChangeOrientation(_event: HosannaOrientationChangeEvent): void {
    // Override in apps that need to react after orientation changes.
  }

  private startOrientationController(): void {
    try {
      this.getOrientationController().start(this);
    } catch (error) {
      console.warn('[BaseApp] Could not start orientation controller:', error);
    }
  }

  private startKeyboardInsetsService(): void {
    try {
      // required resolve: only the required path consults the lazy IoC registry
      AppUtils.resolve<IKeyboardInsetsService>('keyboardInsetsService').start();
    } catch (error) {
      console.warn('[BaseApp] Could not start keyboard insets service:', error);
    }
  }

  private startMemoryPressureResponder(): void {
    try {
      const responder = AppUtils.resolveOptional<MemoryPressureResponder>('memoryPressureResponder');
      responder?.start({ getRootView: () => this.rootView });
    } catch (error) {
      console.warn('[BaseApp] Could not start memory pressure responder:', error);
    }
  }

  private configureMemoryPressureResponder(): void {
    try {
      const responder = AppUtils.resolveOptional<MemoryPressureResponder>('memoryPressureResponder');
      const performanceSettings = AppUtils.resolve<IAppPerformanceSettings>('performanceSettings', false);
      responder?.configure(performanceSettings?.memory);
    } catch (error) {
      console.warn('[BaseApp] Could not configure memory pressure responder:', error);
    }
  }

  private getOrientationController(): IOrientationController {
    if (!this.orientationController) {
      this.orientationController = AppUtils.resolve<IOrientationController>('orientationController');
    }
    return this.orientationController;
  }

  exitApp() {
    console.info('Exiting app');
    this.scene.mainCommand = {
      command: HsMainCommandType.ExitApp,
    };
  }

  isRokuSuspended = false;

  /** Shared by the Scene's Instant Resume handlers and the Hermes renderer. */
  onRokuSuspend(_args: object): void {
    if (this.isRokuSuspended) return;
    this.isRokuSuspended = true;
    new HsNotification(HOSANNA_ROKU_SUSPENSION_CHANGED, true).dispatch();
  }

  onRokuResume(_args: object): void {
    if (!this.isRokuSuspended) return;
    this.isRokuSuspended = false;
    new HsNotification(HOSANNA_ROKU_SUSPENSION_CHANGED, false).dispatch();
  }

  /**
   *
   * @param event Event which was processed in main.brs
   * On Web emulator, this is called directly from the Brs classes that dispatch the event. e.g. roAudioGuide, will call HosannaAppUtils.getApp().onSystemEvent(event);
   */
  onSystemEvent(event: ISystemEvent): unknown {
    // Handle system events here if needed
    // This method can be overridden by subclasses to handle specific system events
    //TODO check event type and send it to correct place
    //e.g - if this is an audio guide event, send it to audio guide manager (which we should store on this, injected in
    // Audio guide events are usually `roTextToSpeechEvent`
    if (event) {
      switch (event.type) {
        case SystemEventType.RoTextToSpeechEvent:
          console.info('Received RoTextToSpeechEvent:', event.data, 'Type:', event.type);
          this.textToSpeechManager.onSystemAudioGuideEvent(event);
          break;
        case SystemEventType.RoDeviceInfoEvent:
          return this.handleSystemDeviceInfoEvent(event as ISystemEvent<ISystemDeviceInfoEventData>);
        case SystemEventType.RoInputEvent:
          this.handleInputEvent(event);
          break;
        case SystemEventType.HsSystemMessageEvent:
          console.info('Received HsSystemMessageEvent:', event.data, 'Type:', event.type);
          this.handleSystemMessageEvent(event);
          break;
        default:
          console.info('Received unhandled system event:', event.data, 'Type:', event.type);
          break;
      }
    }
  }

  /**
   * Handles system message events sent from task threads.
   * Forwards the message to SystemMessageManager for display.
   * @param event - The system message event.
   */
  private handleSystemMessageEvent(event: ISystemEvent): void {
    const eventData = event.data as ISystemMessageEventData;
    if (eventData && eventData.level && eventData.text) {
      const systemMessageManager = AppUtils.resolve<SystemMessageManager>('systemMessageManager');
      // Call addMessage directly since we're on the main thread
      systemMessageManager.addMessage(eventData.level, eventData.text);
    } else {
      console.warn('[BaseApp] Invalid system message event data:', eventData);
    }
  }

  /**
   * Launch Sequence support
   */

  /**
   * Runs the default app launch sequence.
   * @returns A promise that resolves when the launch sequence completes.
   */
  protected runAppLaunchSequence(): HsPromise<void> {
    console.info('[BaseApp] 🚀 Starting app launch sequence...');
    return runSequentially([
      () => {
        console.info('[BaseApp] 📋 Step 1/8: Loading build config...');
        return new HsPromise<void>((resolve) => {
          try {
            this.loadBuildConfig();
            console.info('[BaseApp] ✅ Step 1/8: Build config loaded');
            resolve();
          } catch (error) {
            console.error('[BaseApp] ❌ Step 1/8: Failed to load build config:', error);
            resolve(); // Continue even if build config fails
          }
        });
      },
      () => {
        console.info('[BaseApp] 🔧 Step 2/8: Initializing async services...');
        return this.initializeAsyncServices().then(() => {
          console.info('[BaseApp] ✅ Step 2/8: Async services initialized');
        }).catch((error) => {
          console.error('[BaseApp] ❌ Step 2/8: Failed to initialize async services:', error);
          throw error;
        });
      },
      () => {
        console.info('[BaseApp] 🎨 Step 3/8: Loading app config...');
        console.info('[BaseApp] App config launch args:', this.launchArgs);
        return this.loadAppConfig().then(() => {
          console.info('[BaseApp] ✅ Step 3/8: App config loaded');
        }).catch((error) => {
          console.error('[BaseApp] ❌ Step 3/8: Failed to load app config:', error);
          throw error;
        });
      },
      () => {
        console.info('[BaseApp] 📚 Step 4/8: Initializing class registry...');
        return this.initializeClassRegistry().then(() => {
          console.info('[BaseApp] ✅ Step 4/8: Class registry initialized');
        }).catch((error) => {
          console.error('[BaseApp] ❌ Step 4/8: Failed to initialize class registry:', error);
          // Continue even if initialization fails (will use defaults)
          console.info('[BaseApp] ✅ Step 4/8: Class registry initialization skipped (with defaults)');
        });
      },
      () => {
        console.info('[BaseApp] ⚙️ Step 5/8: Configuring device and performance...');
        return new HsPromise<void>((resolve) => {
          try {
            // Configure device first (needed for app config resolution)
            const hosannaDevice = AppUtils.resolve<IHosannaDevice>('hosannaDevice');
            if (hosannaDevice) {
              hosannaDevice.configure();
            }

            // Configure app config (needs device resolution info)
            const appConfig = AppUtils.resolve<IAppConfig>('appConfig');
            if (appConfig) {
              appConfig.configure();
            }

            // Configure performance manager (needs app config and device quality)
            // Note: Class registry should already be initialized in Step 4/6 on web
            const appPerformanceManager = AppUtils.resolve<IAppPerformanceManager>('appPerformanceManager');
            if (appPerformanceManager) {
              appPerformanceManager.configure().then(() => {
                this.configureMemoryPressureResponder();
                console.info('[BaseApp] ✅ Step 5/8: Device and performance configured');
                resolve();
              }).catch((error) => {
                console.error('[BaseApp] ❌ Step 5/8: Performance manager configuration failed:', error);
                // Continue even if performance manager fails (will use defaults)
                this.configureMemoryPressureResponder();
                console.info('[BaseApp] ✅ Step 5/8: Device and performance configured (with defaults)');
                resolve();
              });
            } else {
              this.configureMemoryPressureResponder();
              console.info('[BaseApp] ✅ Step 5/8: Device and performance configured');
              resolve();
            }
          } catch (error) {
            console.error('[BaseApp] ❌ Step 5/8: Failed to configure device and performance:', error);
            resolve(); // Continue even if configuration fails (will use defaults)
          }
        });
      },
      () => {
        console.info('[BaseApp] 🧩 Step 6/8: Loading theme shapes...');
        return this.loadShapes().then(() => {
          console.info('[BaseApp] ✅ Step 6/8: Theme shapes loaded');
        }).catch((error) => {
          console.error('[BaseApp] ❌ Step 6/8: Failed to load theme shapes:', error);
          throw error;
        });
      },
      () => {
        console.info('[BaseApp] 🖼️ Step 7/8: Precreating SG views...');
        return this.precreateSGViews().then(() => {
          console.info('[BaseApp] ✅ Step 7/8: SG views precreated');
        }).catch((error) => {
          console.error('[BaseApp] ❌ Step 7/8: Failed to precreate SG views:', error);
          throw error;
        });
      },
      () => {
        console.info('[BaseApp] 📦 Step 8/8: Preloading instance pools...');
        return this.preloadInstancePool().then(() => {
          console.info('[BaseApp] ✅ Step 8/8: Instance pools preloaded');
        }).catch((error) => {
          console.error('[BaseApp] ❌ Step 8/8: Failed to preload instance pools:', error);
          // Don't throw - continue even if preloading fails (pools will be created on demand)
          console.warn('[BaseApp] ⚠️ Continuing without preloaded pools - items will be created on demand');
        });
      },
    ]).then(() => {
      console.info('[BaseApp] ✅ Default launch sequence completed successfully.');
    }).catch((error) => {
      console.error('[BaseApp] ❌ Launch sequence failed:', error);
      throw error;
    });
  }

  /**
   * Initializes the class registry for the current platform.
   * Skips initialization on Roku (uses different reflection mechanism).
   * @returns A promise that resolves when the class registry is initialized.
   */
  private initializeClassRegistry(): HsPromise<void> {
    return new HsPromise<void>((resolve) => {
      try {
        // Skip initialization on Roku platform (uses different reflection mechanism)
        if (__ROKU__) {
          // Roku platform, skip initialization
          console.info('[BaseApp] ✅ Step 4/7: Class registry initialization skipped (Roku platform)');
          resolve();
          return;
        }

        // Initialize class registry for the browser simulator
        const initPromises: Promise<void>[] = [];

        // Web platform - use web-specific initialization
        if (__WEB__) {
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore- dynamic import on roku
          initPromises.push(
            // eslint-disable-next-line @typescript-eslint/ban-ts-comment
            // @ts-ignore- dynamic import on roku
            import('@hs-src/hosanna-bridge-targets/web/sg/sg-global-functions-web')
              .then((webGlobals) => {
                if (webGlobals.hs_initializeClassRegistry) {
                  return webGlobals.hs_initializeClassRegistry();
                }
                return Promise.resolve();
              })
          );
        }

        Promise.all(initPromises)
          .then(() => {
            resolve();
          })
          .catch((error) => {
            console.error('[BaseApp] Failed to initialize class registry:', error);
            // Continue even if initialization fails (will use defaults)
            resolve();
          });
      } catch (error) {
        console.error('[BaseApp] Failed to initialize class registry:', error);
        resolve(); // Continue even if initialization fails (will use defaults)
      }
    });
  }

  /**
   * Loads the application configuration, including style JSON.
   * @returns A promise that resolves when the configuration is loaded.
   */
  loadAppConfig(): HsPromise<void> {
    return new HsPromise<void>((resolve, reject) => {
      try {
        console.info('🎨 Loading application configuration...');

        const configurationLoader = AppUtils.resolve<IConfigurationLoader>('configurationLoader');
        const configurationValidator = AppUtils.resolve<IConfigurationValidator>('configurationValidator');

        configurationLoader.loadAppConfig(this.launchArgs).then((config: JsonData & { appSettings?: { configVariant?: unknown } }) => {
          console.info(`✅ [BaseApp] App config applied with appSettings.configVariant=${String(config.appSettings?.configVariant ?? '<missing>')}`);
          const resolvedSource = (config as Record<string, unknown>)[APP_CONFIG_SOURCE_PATH_KEY];
          if (typeof resolvedSource === 'string') {
            console.info(`[BaseApp] App config loaded from: ${resolvedSource}`);
          } else {
            console.warn('[BaseApp] App config source path is unavailable (not emitted by loader).');
          }
          console.info('🔍 Validating application configuration...');
          const validation = configurationValidator.validateAppConfig(config);

          if (!validation.isValid) {
            console.error('❌ App configuration validation failed:');
            validation.errors.forEach(error => console.error(`   - ${error}`));
            // For app config, validation failures might be fatal in production
            const env = configurationLoader.getEnvironment();
            if (env === 'prod') {
              console.error('💥 Fatal error in production - app configuration validation failed');
              const error = new Error(`App configuration validation failed: ${validation.errors.join('; ')}`);
              configurationLoader.showConfigurationError('App configuration error', error.message);
              reject(error);
              return;
            }
          }

          if (validation.warnings.length > 0) {
            console.warn('⚠️ App configuration validation warnings:');
            validation.warnings.forEach(warning => console.warn(`   - ${warning}`));
          }

          ensureAppConfigAssetBundles(config).then(() => {
            this.appConfig.setConfig(config);
            this.nodePool.hydratePristineDefaultsFromLoadedConfig();
            console.info('✅ Application configuration loaded successfully');
            resolve();
          }, (error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            console.error('❌ Required AppConfig asset bundle failed:', error);
            configurationLoader.showConfigurationError('App configuration assets unavailable', message);
            reject(error);
          });
        }).catch((error) => {
          console.error('❌ Failed to load application configuration:', error);
          reject(error);
        });
      } catch (error) {
        console.error('❌ Failed to initialize application configuration loading:', error);
        reject(error);
      }
    });
  }

  /**
   * Pre-creates SceneGraph (SG) views and populates the node pool.
   * @returns A promise that resolves when SG views are pre-created.
   */
  precreateSGViews(): HsPromise<void> {
    console.info('creating preview views');
    return new HsPromise<void>((resolve) => {
      console.info('Pre-creating SG views...');
      // const nodePool = AppUtils.resolve<INodePool>('nodePool');
      // nodePool.prepopulate('Label', 2);
      // nodePool.prepopulate('Rectangle', 2);
      // nodePool.prepopulate('Poster', 2);
      // // nodePool.prepopulate('Label', 20);
      // nodePool.prepopulate('Rectangle', 20);
      // nodePool.prepopulate('Poster', 20);
      resolve();
    });
  }

  /**
   * Compiles `theme.shapes` into `theme.compiledShapes`.
   *
   * Runs automatically during the launch sequence, and can be called again at
   * any time (e.g. after a theme/config reload — `setConfig` wipes
   * `theme.compiledShapes`, so shapes must be reloaded). Fragments created
   * before a reload must be recreated to pick up new shape styles.
   *
   */
  loadShapes(): HsPromise<void> {
    return loadShapesForAppConfig(this.appConfig);
  }

  /**
   * Initializes asynchronous services and prepopulates the async command pool.
   * @returns A promise that resolves when async services are initialized.
   */
  initializeAsyncServices(): HsPromise<void> {
    console.info('[BaseApp] Initializing async services... - START');
    return new HsPromise<void>((resolve, reject) => {
      try {
        console.info('[BaseApp] [PROMISE] Initializing async services...');
        const instancePool = AppUtils.resolve<IInstancePool>('instancePool');
        console.info('[BaseApp] ✅ Resolved instancePool:', instancePool);

        console.info('[BaseApp] Prepopulating asyncCommand pool...');
        instancePool.prepopulate('asyncCommand', AsyncCommand, 10);
        console.info('[BaseApp] ✅ Instance pool prepopulated');

        console.info('[BaseApp] Resolving asyncCommandHandler...');
        const asyncCommandHandler = AppUtils.resolve<IAsyncCommandHandler>('asyncCommandHandler');
        console.info('[BaseApp] ✅ Resolved asyncCommandHandler:', asyncCommandHandler);

        // Load task configuration from build config.
        console.info('[BaseApp] Loading task configuration from build config...');
        const buildConfig = AppUtils.resolve<IBuildConfig>('buildConfig');
        const tasksConfig = buildConfig.getConfig<ITaskConfigJson>('tasks', { default: 1 });

        // Validate tasks config structure
        let taskConfig: ITaskConfigJson = { default: 1 }; // Default fallback
        if (tasksConfig && typeof tasksConfig === 'object' && !Array.isArray(tasksConfig)) {
          // Validate that all values are numbers
          const isValid = Object.values(tasksConfig).every(count => typeof count === 'number' && count >= 0 && Number.isInteger(count));
          if (isValid) {
            taskConfig = { ...tasksConfig };
            console.info('[BaseApp] ✅ Loaded task configuration from build config:', taskConfig);
          } else {
            console.warn('[BaseApp] ⚠️ Invalid tasks config in build config (values must be non-negative integers), using default: { default: 1 }');
          }
        } else {
          console.warn('[BaseApp] ⚠️ No valid "tasks" config found in build config, using default: { default: 1 }');
        }

        if (taskConfig.imageGenerator === undefined) {
          taskConfig.imageGenerator = 1;
        }

        console.info('[BaseApp] Starting asyncCommandHandler with task config:', taskConfig);
        asyncCommandHandler.start(taskConfig);
        console.info('[BaseApp] ✅ AsyncCommandHandler started successfully');

        console.info('[BaseApp] [PROMISE] Async services initialized');
        resolve();
      } catch (e: unknown) {
        const error = e as Error;
        console.error('[BaseApp] ❌ Error in initializeAsyncServices:', error.message);
        console.error('[BaseApp] Error type:', typeof error);
        console.error('[BaseApp] Error message:', error.message || '(no message)');
        console.error('[BaseApp] Error stack:', error.stack || '(no stack)');
        reject(error);
      }
    });
  }

  preloadInstancePool(): HsPromise<void> {
    return new HsPromise<void>((resolve) => {
      try {
        const instancePool = AppUtils.resolve<IInstancePool>('instancePool');
        if (!instancePool) {
          console.warn('[BaseApp] Instance pool not available, skipping preload');
          resolve();
          return;
        }

        const performanceSettings = AppUtils.resolve<IAppPerformanceSettings>('performanceSettings', false);
        if (!performanceSettings) {
          console.warn('[BaseApp] Performance settings not available, skipping instance pool preload');
          resolve();
          return;
        }

        const cellPoolSettings = performanceSettings.cellPoolSettings ?? [];
        if (cellPoolSettings.length > 0) {
          const viewFragmentProvider = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
          console.info(`[BaseApp] Preloading ${cellPoolSettings.length} cell fragment configurations...`);
          for (const configItem of cellPoolSettings) {
            try {
              viewFragmentProvider.createViewFragmentsWithStyleKey(configItem.styleKey, configItem.count);
              console.debug(`[BaseApp] Preloaded ${configItem.count} fragments of ${configItem.styleKey}`);
            } catch (error) {
              console.error(`[BaseApp] Failed to preload cell fragments for ${configItem.styleKey}:`, error);
            }
          }
        }

        const instancePoolSettings = performanceSettings.instancePoolSettings ?? [];
        if (instancePoolSettings.length === 0) {
          console.info('[BaseApp] No instance pool settings configured, skipping preload');
          resolve();
          return;
        }

        console.info(`[BaseApp] Preloading ${instancePoolSettings.length} instance pool configurations...`);
        for (const configItem of instancePoolSettings) {
          try {
            instancePool.prepopulate(configItem.styleKey, configItem.clazz, configItem.count);
            console.debug(`[BaseApp] Preloaded ${configItem.count} instances of ${configItem.styleKey} || 'unknown class'})`);
          } catch (error) {
            console.error(`[BaseApp] Failed to preload ${configItem.styleKey}:`, error);
            // Continue with other items even if one fails
          }
        }
        console.info('[BaseApp] Instance pool preload completed');
        resolve();
      } catch (error) {
        console.error('[BaseApp] Error during instance pool preload:', error);
        resolve(); // Don't fail the launch sequence if preload fails
      }
    });
  }


  protected showSystemDialog(title: string, message: string) {
    const dialog = CreateObject<ISGNStandardMessageDialog>('roSGNode', 'StandardMessageDialog');
    dialog.title = title;
    dialog.message = [message];
    dialog.buttons = ["OK"];
    const globalAA = GetGlobalAA();
    const scene: { dialog: ISGNStandardMessageDialog | null; setFocus(focus: boolean): void } = globalAA?.scene;
    scene.dialog = dialog;

    const cleanupDialogObservers = () => {
      dialog.unobserveFieldScoped('buttonSelected');
      dialog.unobserveFieldScoped('wasClosed');
    };
    dialog.observeFieldScoped('buttonSelected', () => {
      console.info('Dialog button selected, closing dialog');
      cleanupDialogObservers();
      scene.dialog = null;
      dialog.close = true;
      scene.setFocus(true);
    });
    dialog.observeFieldScoped('wasClosed', () => {
      cleanupDialogObservers();
      scene.setFocus(true);
    });
  }
}
