import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  FocusDevRelayClientBase,
  FocusSnapshotRelayPayload,
  isRemoteDebugCvRecordingEnabled,
  isRemoteDebugRecordingRelayEnabled,
  isRemoteDebugScreenRecordingEnabled,
  setFocusDevRelay,
} from '@hs-src/hosanna-bridge-core/focus-dev-relay';
import type { IFocusManager } from '@hs-src/hosanna-bridge-lib/IFocusManager';
import { Expression, IDeviceRegistry, IHosannaDevice, PlatformType, parseExpression } from '@hs-src/hosanna-bridge-core/api';
import type { PlatformCapabilities } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { ISGNScene, ISGNGroup, IROSGNodeEvent } from '@hs-src/hosanna-bridge-targets/common/sg-api';
import { JsonData } from '../../async/AsyncApi';
import { IInstancePool, SystemEventType } from '../../hosanna-api';
import { InstancePool } from '../InstancePool';
import { NodePool } from '../NodePool';
import type { IViewFragmentProvider } from '../../views/lib/ViewFragmentProvider';
import { BaseApp } from '../BaseApp';
import { resolveHosannaTestLaunchMetadata } from '../RuntimeLaunchParams';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { HsDate } from '@hs-src/hosanna-bridge-core/hs-date';
import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import {
  IRemoteDebugCommand,
  IWebSocketClient,
  RemoteDebugCommand,
} from './remote-debug-types';
import type {
  IGetFocusedViewPayload,
  RemoteDebugRequestPayloadMap,
  RemoteDebugResponsePayloadMap,
} from './remote-debug-payloads';
import { validateInboundRequest, validateOutboundResponse } from './remote-debug-validation';
import {
  getFullHSTreeData,
  getSGTreeData,
  updateSGFields,
  getRemoteIoCDataTree,
  getRemoteIoCDataById,
  getHighlightItem,
  getHighlightItemSelect,
  resetLastSelectedView,
  startHighlighting,
  stopHighlighting,
  selectHsElementByHid,
  hideSelectedElementHighlight,
  getRegistryView,
  removeRegistry,
  updateRegistry,
  getTextToSpeechData,
  getCollectionViewData,
  findCollectionViewsIterative,
  findCollectionViewInstanceById,
  findViewByHidInCollectionView,
  getFragmentData,
  getFragmentDataForView,
  getFragmentChildMappedProperties,
  findSGNodeForHosannaView,
  findSGNodeByHid,
  findSGNodeByIdOrHid,
  getErrorsList,
  selectSGElementById,
  getCollectionViewRowDetails,
  highlightSGElementById,
  highlightHsElementByHid,
  simulatePressOKById,
  simulatePressOKByCoordinates,
  updateIoCField,
  safe_get_path_not_nested,
  setHSField,
  getSubViewByHid,
  getSubViewById,
  updateCollectionViewRowFields,
  refreshCollectionView,
  clearRegistry,
  addRegistry,
  getCollectionViewDynamicCellDetails,
  updateCollectionViewDynamicCellFields,
  safe_set_path,
  getStateDataWithDefaultValues,
  getCorrectSGNodeData,
  getSGNodeData,
  setHighlightingEnabled,
  isHighlightingCurrentlyEnabled,
  setDebuggerHiddenSubtrees,
  isSGNode,
  getDebuggerHid,
  getLastEmulatorSelection,
  setLastEmulatorSelection,
  getCvSearchContext,
} from './remote-debug-api';
import { BaseView } from '@hs-src/hosanna-ui/views/lib/BaseView';
import { ViewState } from '@hs-src/hosanna-ui/views/lib/view-api';
import { AppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { safeParseInt } from '@hs-src/hosanna-ui/views/lib/utils';
import { getDevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';
import { DebugFileSystemUtil } from './DebugFileSystemUtil';
import { getNodeBoundView } from './remote-debug-sg';
import { isDebugRecord } from './remote-debug-utils';
import { FileManager } from '@hs-src/hosanna-ui/lib/files/FileManager';
import type { IInputAdapterManager, IUIInputAdapter } from '@hs-src/hosanna-ui/lib/input/input-api';

type DebugTouchPhase = 'start' | 'move' | 'end' | 'cancel';

interface DebugNativeTouchInputEvent {
  phase: DebugTouchPhase;
  sceneX: number;
  sceneY: number;
  pointerId?: number;
  pointerType?: string;
  timestamp?: number;
}

interface DebugTouchInputAdapter extends IUIInputAdapter {
  handleNativeTouchEvent(event: DebugNativeTouchInputEvent): void;
}

interface PortAssignmentResponse {
  ok: boolean;
  status: number;
  statusText?: string;
  _jsonData?: unknown;
  json?: unknown;
}

function hasDebugCommand(data: Record<string, unknown>): data is Record<string, unknown> & IRemoteDebugCommand {
  if (typeof data.command !== 'string' || !data.command) return false;
  if (data.id != null && typeof data.id !== 'string') return false;
  return data.message == null || typeof data.message === 'string' || typeof data.message === 'object';
}

const MAX_RECONNECT_ATTEMPTS = 5;

/**
 * Minimum required extension version (semver format).
 * This version is sent with every command to ensure compatibility with the remote debug server.
 */
const minExtensionVersion = '1.2.0';

/**
 * Helper function to find a view by label in the tree structure
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function findViewInTree(tree: JsonData, label: string): JsonData | undefined {
  if (!tree || typeof tree !== 'object') return undefined;
  if (tree.label === label) return tree;
  if (tree.children && Array.isArray(tree.children)) {
    for (const child of tree.children) {
      const found = findViewInTree(child, label);
      if (found) return found;
    }
  }
  return undefined;
}

function readGlobalRecord(): Record<string, unknown> {
  try {
    return GetGlobalAA() as unknown as Record<string, unknown>;
  } catch {
    return {};
  }
}

function readLaunchSearch(): string {
  if (AppUtils.getPlatform() !== PlatformType.Web) return '';
  try {
    const g = globalThis as unknown as Record<string, unknown>;
    const stored = g.__HS_WEB_LAUNCH_SEARCH;
    if (typeof stored === 'string') {
      return stored.startsWith('?') ? stored : `?${stored}`;
    }
    const locationLike = g.location as { search?: unknown } | undefined;
    return typeof locationLike?.search === 'string' ? locationLike.search : '';
  } catch {
    return '';
  }
}

function parseLaunchParams(search: string): Record<string, string> {
  const params: Record<string, string> = {};
  const normalized = search.startsWith('?') ? search.slice(1) : search;
  if (!normalized) return params;

  // URLSearchParams is not supported by the Roku compiler (by design), so the
  // query string is parsed with a plain loop and decodeURIComponent instead.
  const pairs = normalized.split('&');
  for (const pair of pairs) {
    if (!pair) continue;
    const equalsIndex = pair.indexOf('=');
    const rawKey = equalsIndex >= 0 ? pair.slice(0, equalsIndex) : pair;
    const rawValue = equalsIndex >= 0 ? pair.slice(equalsIndex + 1) : '';
    const key = decodeLaunchParam(rawKey);
    if (!key) continue;
    params[key] = decodeLaunchParam(rawValue);
  }
  return params;
}

function decodeLaunchParam(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

function buildDeviceInfoPayload(): RemoteDebugResponsePayloadMap[RemoteDebugCommand.GetDeviceInfo] {
  const unavailable: Record<string, string> = {};
  const aa = readGlobalRecord();
  const search = readLaunchSearch();
  const params = parseLaunchParams(search);
  let device: IHosannaDevice | undefined;
  try {
    device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
  } catch (e) {
    unavailable.hosannaDevice = serializeCaughtError(e);
  }

  const devicePresetName = device?.devicePreset ?? (typeof aa.__hs_device_preset === 'string' ? aa.__hs_device_preset : params.device);
  const native: Record<string, unknown> = {};
  const app: Record<string, unknown> = {};
  const playback: Record<string, unknown> = {};

  const nativeDeviceInfo = device?.deviceInfo;
  if (nativeDeviceInfo) {
    try { native.model = nativeDeviceInfo.GetModel(); } catch (e) { unavailable['native.GetModel'] = serializeCaughtError(e); }
    try { native.modelDisplayName = nativeDeviceInfo.GetModelDisplayName(); } catch (e) { unavailable['native.GetModelDisplayName'] = serializeCaughtError(e); }
    try { native.modelType = nativeDeviceInfo.GetModelType(); } catch (e) { unavailable['native.GetModelType'] = serializeCaughtError(e); }
    try { native.friendlyName = nativeDeviceInfo.GetFriendlyName(); } catch (e) { unavailable['native.GetFriendlyName'] = serializeCaughtError(e); }
    try { native.firmwareVersion = nativeDeviceInfo.GetVersion(); } catch (e) { unavailable['native.GetVersion'] = serializeCaughtError(e); }
    try { native.osVersion = nativeDeviceInfo.GetOSVersion(); } catch (e) { unavailable['native.GetOSVersion'] = serializeCaughtError(e); }
    try { native.uiResolution = nativeDeviceInfo.GetUIResolution(); } catch (e) { unavailable['native.GetUIResolution'] = serializeCaughtError(e); }
    try { native.videoMode = nativeDeviceInfo.GetVideoMode(); } catch (e) { unavailable['native.GetVideoMode'] = serializeCaughtError(e); }
    try { native.graphicsPlatform = nativeDeviceInfo.GetGraphicsPlatform(); } catch (e) { unavailable['native.GetGraphicsPlatform'] = serializeCaughtError(e); }
    try { native.supportedGraphicsResolutions = nativeDeviceInfo.GetSupportedGraphicsResolutions(); } catch (e) { unavailable['native.GetSupportedGraphicsResolutions'] = serializeCaughtError(e); }
    try { native.generalMemoryLevel = nativeDeviceInfo.GetGeneralMemoryLevel(); } catch (e) { unavailable['native.GetGeneralMemoryLevel'] = serializeCaughtError(e); }
    try { native.countryCode = nativeDeviceInfo.GetCountryCode(); } catch (e) { unavailable['native.GetCountryCode'] = serializeCaughtError(e); }
    try { native.userCountryCode = nativeDeviceInfo.GetUserCountryCode(); } catch (e) { unavailable['native.GetUserCountryCode'] = serializeCaughtError(e); }
    try { native.preferredCaptionLanguage = nativeDeviceInfo.GetPreferredCaptionLanguage(); } catch (e) { unavailable['native.GetPreferredCaptionLanguage'] = serializeCaughtError(e); }
    try { native.timeZone = nativeDeviceInfo.GetTimeZone(); } catch (e) { unavailable['native.GetTimeZone'] = serializeCaughtError(e); }
    try { native.locale = nativeDeviceInfo.GetCurrentLocale(); } catch (e) { unavailable['native.GetCurrentLocale'] = serializeCaughtError(e); }
    try { native.clockFormat = nativeDeviceInfo.GetClockFormat(); } catch (e) { unavailable['native.GetClockFormat'] = serializeCaughtError(e); }
    try { native.modelDetails = nativeDeviceInfo.GetModelDetails(); } catch (e) { unavailable['native.GetModelDetails'] = serializeCaughtError(e); }
    // Diagnostic codec matrix for formats used by Hosanna playback. Keep these
    // codec-only queries separate from profile/level-specific checks such as 4K.
    // Roku OS versions before 14.1 require lower-case associative-array keys.
    const audioDecodeCapabilities: Record<string, unknown> = {};
    try { audioDecodeCapabilities.aac = nativeDeviceInfo.CanDecodeAudio({ codec: 'aac' }); } catch (e) { unavailable['native.CanDecodeAudio.aac'] = serializeCaughtError(e); }
    try { audioDecodeCapabilities.ac3 = nativeDeviceInfo.CanDecodeAudio({ codec: 'ac3' }); } catch (e) { unavailable['native.CanDecodeAudio.ac3'] = serializeCaughtError(e); }
    try { audioDecodeCapabilities.eac3 = nativeDeviceInfo.CanDecodeAudio({ codec: 'eac3' }); } catch (e) { unavailable['native.CanDecodeAudio.eac3'] = serializeCaughtError(e); }
    native.audioDecodeCapabilities = audioDecodeCapabilities;

    const videoDecodeCapabilities: Record<string, unknown> = {};
    try { videoDecodeCapabilities.h264 = nativeDeviceInfo.CanDecodeVideo({ codec: 'h264' }); } catch (e) { unavailable['native.CanDecodeVideo.h264'] = serializeCaughtError(e); }
    try { videoDecodeCapabilities.hevc = nativeDeviceInfo.CanDecodeVideo({ codec: 'hevc' }); } catch (e) { unavailable['native.CanDecodeVideo.hevc'] = serializeCaughtError(e); }
    try { videoDecodeCapabilities.vp9 = nativeDeviceInfo.CanDecodeVideo({ codec: 'vp9' }); } catch (e) { unavailable['native.CanDecodeVideo.vp9'] = serializeCaughtError(e); }
    native.videoDecodeCapabilities = videoDecodeCapabilities;
    try { native.soundEffectsVolume = nativeDeviceInfo.GetSoundEffectsVolume(); } catch (e) { unavailable['native.GetSoundEffectsVolume'] = serializeCaughtError(e); }
    try { native.channelClientId = nativeDeviceInfo.GetChannelClientId(); } catch (e) { unavailable['native.GetChannelClientId'] = serializeCaughtError(e); }
    try { native.rida = nativeDeviceInfo.GetRIDA(); } catch (e) { unavailable['native.GetRIDA'] = serializeCaughtError(e); }
    try { native.ridaDisabled = nativeDeviceInfo.IsRIDADisabled(); } catch (e) { unavailable['native.IsRIDADisabled'] = serializeCaughtError(e); }
    try { native.audioGuideEnabled = nativeDeviceInfo.IsAudioGuideEnabled(); } catch (e) { unavailable['native.IsAudioGuideEnabled'] = serializeCaughtError(e); }
  }

  const appInfo = device?.appInfo;
  if (appInfo) {
    try { app.id = appInfo.GetID(); } catch (e) { unavailable['app.GetID'] = serializeCaughtError(e); }
    try { app.title = appInfo.GetTitle(); } catch (e) { unavailable['app.GetTitle'] = serializeCaughtError(e); }
    try { app.version = appInfo.GetVersion(); } catch (e) { unavailable['app.GetVersion'] = serializeCaughtError(e); }
    if (AppUtils.getPlatform() === PlatformType.Roku) {
      try { app.subTitle = appInfo.GetValue('subtitle'); } catch (e) { unavailable['app.GetValue.subtitle'] = serializeCaughtError(e); }
    } else {
      try { app.subTitle = appInfo.GetSubtitle(); } catch (e) { unavailable['app.GetSubtitle'] = serializeCaughtError(e); }
    }
    try { app.devId = appInfo.GetDevID(); } catch (e) { unavailable['app.GetDevID'] = serializeCaughtError(e); }
    try { app.isDev = appInfo.IsDev(); } catch (e) { unavailable['app.IsDev'] = serializeCaughtError(e); }
  }

  try {
    const playbackInfo = AppUtils.resolve<Record<string, unknown>>('sharedHosannaDevicePlaybackInfo', false);
    if (playbackInfo) {
      playback.fourKSupportInfo = playbackInfo.fourKSupportInfo;
      playback.drmSupportInfo = playbackInfo.drmSupportInfo;
    }
  } catch (e) {
    unavailable.playback = serializeCaughtError(e);
  }

  const globalDeviceInfo = {
    expression: aa.__hs_expression,
    designWidth: aa.__hs_design_width,
    designHeight: aa.__hs_design_height,
    deviceOrientation: aa.__hs_device_orientation,
    devicePreset: aa.__hs_device_preset,
    deviceDpi: aa.__hs_device_dpi,
    dpiScale: aa.__hs_dpi_scale,
    designOffsetX: aa.__hs_design_offset_x,
    designOffsetY: aa.__hs_design_offset_y,
    webCapSceneScaleAtOne: aa.__hs_web_cap_scene_scale_at_one,
  };

  return {
    capturedAt: HsDate.now(),
    platform: String(AppUtils.getPlatform()),
    platformId: readPlatformCapability('platformId'),
    platformOS: readPlatformCapability('os'),
    hosanna: {
      expression: device?.expression,
      orientation: device?.deviceLayoutOrientation,
      deviceDpi: device?.deviceDpi,
      devicePreset: device?.devicePreset,
      deviceQuality: device?.deviceQuality,
      resolutionInfo: device?.resolutionInfo,
      screenInfo: device?.screenInfo,
      global: globalDeviceInfo,
    },
    launch: { search, params },
    preset: devicePresetName ? getDevicePreset(devicePresetName) : undefined,
    native,
    app,
    playback,
    unavailable,
  };
}

function readPlatformCapability(field: 'platformId' | 'os'): string | undefined {
  try {
    const capabilities = AppUtils.resolve<PlatformCapabilities>('platformCapabilities', false);
    const value = capabilities?.[field];
    return value === undefined ? undefined : String(value);
  } catch {
    return undefined;
  }
}

/**
 * Parses and validates inbound request payload. Returns typed payload when valid.
 */
function parseAndValidateRequest<T extends keyof RemoteDebugRequestPayloadMap>(
  command: IRemoteDebugCommand,
  cmd: T
): { payload: RemoteDebugRequestPayloadMap[T] | undefined; valid: boolean; violations: string[] } {
  if (!command.message) {
    const result = validateInboundRequest(cmd, undefined);
    return { payload: result.payload, valid: result.valid, violations: result.violations };
  }
  let parsed: unknown;
  try {
    parsed = typeof command.message === 'string' ? JSON.parse(command.message) : command.message;
  } catch (e) {
    if (__REMOTE_LOGGING__) {
      console.error(`[RemoteDebug] Failed to parse message for ${cmd}:`, e);
    }
    return { payload: undefined, valid: false, violations: [`Failed to parse message: ${e}`] };
  }
  const result = validateInboundRequest(cmd, parsed);
  return { payload: result.payload, valid: result.valid, violations: result.violations };
}

/**
 * Serializes caught values for SetError payloads.
 * - `JSON.stringify(new Error())` yields "{}" (non-enumerable fields) — never use that for errors.
 * - `e.stack ?? e.message` can be undefined for some errors → must not return undefined or the wire
 *   payload becomes ambiguous; a thrown string "{}" must not round-trip as an empty-looking error.
 */
function serializeCaughtError(e: unknown): string {
  if (e instanceof Error) {
    const fromStack = e.stack?.trim();
    const fromMsg = `${e.name}: ${e.message}`.trim();
    const combined = fromStack || fromMsg;
    if (combined) {
      return combined;
    }
    return 'Error (no message or stack)';
  }
  if (typeof e === 'string') {
    if (e === '' || e === '{}') {
      return `Threw string: ${JSON.stringify(e)}`;
    }
    return e;
  }
  try {
    const s = JSON.stringify(e);
    if (s !== '{}') {
      return s;
    }
  } catch {
    /* fall through */
  }
  const fallback = String(e);
  if (fallback === '[object Object]' || fallback === '{}') {
    return `Unserializable thrown value (${e})`;
  }
  return fallback;
}

/**
 * RemoteDebugClient provides methods for handling remote debug commands and updating debug state.
 */
export class RemoteDebugClient extends FocusDevRelayClientBase {
  /** Reference to the BaseApp instance being debugged. */
  protected app!: BaseApp;
  /** Reference to the root scene object. */
  protected scene!: ISGNScene;

  private wsClient?: IWebSocketClient;
  private debugUrl: string = '';
  private reconnectAttempts = 0;
  private isConnected = false;
  private registry = AppUtils.resolve<IDeviceRegistry>('deviceRegistry');
  private appId: string = '';
  private appName: string = '';
  private assignedPort?: number;
  private webAppServerPort: number = 59151; // Default fallback
  private deviceAppServerPort: number = 59152; // Default fallback
  private managementServerPort: number = 59150;
  /** If set, sent to management server on assign-port so server releases port if WebSocket never connects within this ms. */
  private assignPortConnectionTimeoutMs?: number;
  /** Subscribers notified when the WebSocket opens (and immediately if already connected). */
  private connectionOpenListeners: Array<() => void> = [];

  @inject({ eager: true }) protected focusManager!: IFocusManager;

  /**
   * Constructs a new RemoteDebugClient.
   * @param app - The BaseApp instance to debug.
   */
  constructor() {
    super();
  }

  getIsConnected(): boolean {
    return this.isConnected;
  }

  private _keyEventNotificationsEnabled = false;

  getIsKeyEventNotificationsEnabled(): boolean {
    return this._keyEventNotificationsEnabled;
  }

  setKeyEventNotificationsEnabled(enabled: boolean): void {
    this._keyEventNotificationsEnabled = enabled;
  }

  private getKeyEventNotificationSupport(recorder?: string): {
    supported: boolean;
    requiredBuildFlag?: 'REMOTE_DEBUG_CV_RECORDING' | 'REMOTE_DEBUG_SCREEN_RECORDING';
    warning?: string;
  } {
    if (recorder === 'screen') {
      if (isRemoteDebugScreenRecordingEnabled()) {
        return { supported: true };
      }
      return {
        supported: false,
        requiredBuildFlag: 'REMOTE_DEBUG_SCREEN_RECORDING',
        warning: 'Device screen recording requires REMOTE_DEBUG_SCREEN_RECORDING=true in the Roku hsconfig dev build. Rebuild and redeploy the app.',
      };
    }

    if (recorder === 'cv') {
      if (isRemoteDebugCvRecordingEnabled()) {
        return { supported: true };
      }
      if (isRemoteDebugScreenRecordingEnabled()) {
        return {
          supported: true,
          warning: 'Device CV recording is using legacy REMOTE_DEBUG_SCREEN_RECORDING support. Prefer REMOTE_DEBUG_CV_RECORDING=true for CV recorder builds.',
        };
      }
      return {
        supported: false,
        requiredBuildFlag: 'REMOTE_DEBUG_CV_RECORDING',
        warning: 'Device CV recording requires REMOTE_DEBUG_CV_RECORDING=true in the Roku hsconfig dev build. Rebuild and redeploy the app.',
      };
    }

    if (isRemoteDebugRecordingRelayEnabled()) {
      return { supported: true };
    }
    return {
      supported: false,
      requiredBuildFlag: 'REMOTE_DEBUG_CV_RECORDING',
      warning: 'Device recording requires REMOTE_DEBUG_CV_RECORDING=true for CV recorder or REMOTE_DEBUG_SCREEN_RECORDING=true for Screen Recorder in the Roku hsconfig dev build.',
    };
  }

  /**
   * Register a callback when the remote debug WebSocket connects (or immediately if already connected).
   * Used to flush early `remote.log()` calls that occur before `on_open`.
   */
  addOnConnectionOpenListener(listener: () => void): void {
    this.connectionOpenListeners.push(listener);
    if (this.isConnected) {
      try {
        listener();
      } catch (e) {
        if (__REMOTE_LOGGING__) {
          console.warn('[RemoteDebugger] connectionOpen listener error', e);
        }
      }
    }
  }

  getAppId(): string {
    return this.appId;
  }

  /** AppId for server requests; never empty (fallback 'app' if not configured). */
  protected getEffectiveAppId(): string {
    return this.appId && this.appId.trim() ? this.appId : 'app';
  }

  private getTestRunId(): string | undefined {
    if (__PROD__) return undefined;
    const launchArgs = (this.app as unknown as { launchArgs?: Record<string, unknown> } | undefined)?.launchArgs;
    return resolveHosannaTestLaunchMetadata(launchArgs).testRunId;
  }

  /**
   * Resolves the BaseApp instance via fallback chain: this.app → GetGlobalAA().app → IoC container.
   * Uses Hosanna's Roku-compatible global AA.
   * @returns BaseApp instance or undefined if not available
   */
  private resolveApp(): BaseApp | undefined {
    if (this.app) return this.app;

    // Use this.app; fallback to GetGlobalAA().app or IoC.
    const aa = GetGlobalAA() as { app?: BaseApp };
    const globalApp = aa != undefined ? aa.app : undefined;
    if (globalApp) return globalApp;

    // Final fallback: IoC container (use isRequired=false to avoid throwing)
    try {
      return AppUtils.resolve && AppUtils.resolve('app', false);
    } catch {
      return undefined;
    }
  }

  /**
   * Resolves a view by _hid or id using a fallback chain:
   * 1. Direct lookup via getSubViewByHid
   * 2. SG node lookup → boundView._hid resolution
   * 3. CollectionView child lookup
   * @param rawId - The _hid or id to search for
   * @param appView - The root app view to search within
   * @returns The resolved view and its _hid, or undefined if not found
   */
  private resolveViewByIdOrHid(rawId: string, appView: BaseView<ViewState>): { view: BaseView<ViewState>; _hid: string } | undefined {
    let view = getSubViewByHid(rawId, appView);
    let resolvedHid = rawId;

    // Fallback 1: SG node → boundView lookup (prefer _hid for fragment nodes)
    if (!view && this.scene) {
      const sgNode = findSGNodeByIdOrHid(this.scene, rawId, rawId);
      let boundHid: string | undefined;
      if (sgNode) boundHid = getNodeBoundView(sgNode)?._hid;
      if (boundHid) {
        resolvedHid = boundHid;
        view = getSubViewByHid(resolvedHid, appView);
      }
    }

    // Fallback 2: CollectionView children
    if (!view) {
      view = findViewByHidInCollectionView(resolvedHid, appView) as BaseView<ViewState> | undefined;
    }

    return view ? { view, _hid: resolvedHid } : undefined;
  }

  configure(
    app: BaseApp,
    webAppServerPort?: number,
    deviceAppServerPort?: number,
    assignPortConnectionTimeoutMs?: number,
    configAppName?: string,
    managementServerPort?: number,
  ) {
    this.app = app;
    this.scene = GetGlobalAA().scene;

    // Store port configuration for fallback use
    if (webAppServerPort !== undefined) {
      this.webAppServerPort = webAppServerPort;
    }
    if (deviceAppServerPort !== undefined) {
      this.deviceAppServerPort = deviceAppServerPort;
    }
    if (assignPortConnectionTimeoutMs !== undefined) {
      this.assignPortConnectionTimeoutMs =
        assignPortConnectionTimeoutMs > 0 ? assignPortConnectionTimeoutMs : undefined;
    }
    if (managementServerPort !== undefined) {
      this.managementServerPort = managementServerPort;
    }

    // Read globalThis for Web and Roku platforms (both support multi-app debugging)
    // On actual Roku devices (BrightScript), globalThis access must be wrapped in try-catch
    const platform = AppUtils.getPlatform();
    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebugger] configure() called - platform:', platform);
    }

    if (configAppName && typeof configAppName === 'string' && configAppName.trim()) {
      this.appName = configAppName.trim();
      this.appId = this.appName.toLowerCase().replace(/\s+/g, '-');
      if (__REMOTE_LOGGING__) {
        console.debug('[RemoteDebugger] Using config app name - appName:', this.appName, 'appId:', this.appId);
      }
      this.installFocusDevRelay();
      return;
    }

    // On Web, try to read from globalThis (Roku doesn't support globalThis)
    if (platform === PlatformType.Web) {
      try {
        let envAppName: unknown;
        if (typeof globalThis !== 'undefined') {
          const env: typeof globalThis & { __VITE_HOSANNA_APP_NAME_FOR_TEST?: unknown; __VITE_HOSANNA_APP_NAME?: unknown } = globalThis;
          envAppName = env.__VITE_HOSANNA_APP_NAME_FOR_TEST || env.__VITE_HOSANNA_APP_NAME;
          if (__REMOTE_LOGGING__) {
            console.debug('[RemoteDebugger] globalThis.__VITE_HOSANNA_APP_NAME:', envAppName);
          }
        }

        if (envAppName && typeof envAppName === 'string' && envAppName.trim()) {
          this.appName = envAppName.trim();
          this.appId = this.appName.toLowerCase().replace(/\s+/g, '-');
          if (__REMOTE_LOGGING__) {
            console.debug('[RemoteDebugger] Using env app name - appName:', this.appName, 'appId:', this.appId);
          }
          return;
        }
      } catch (e) {
        // Ignore - fall through to app-based identification
        if (__REMOTE_LOGGING__) {
          console.debug('[RemoteDebugger] Error reading app name from globalThis:', e);
        }
      }
    }

    // Try to use app's _hid or constructor name for better identification (safe on all platforms)
    const hid = app?._hid;
    if (hid && hid !== 'app') {
      this.appName = String(hid);
      // Use app name directly as appId (no timestamp needed for unique names)
      this.appId = this.appName.toLowerCase().replace(/\s+/g, '-');
      this.installFocusDevRelay();
      return;
    }
    try {
      const name = app?.constructor?.name;
      if (name && typeof name === 'string') {
        this.appName = String(name).replace(/App$/, '').toLowerCase();
        // Use app name directly as appId (constructor names are unique)
        this.appId = this.appName;
        this.installFocusDevRelay();
        return;
      }
    } catch {
      // Ignore - fall through to getAppName()
    }
    this.appName = this.getAppName();
    // Ensure appId is never empty (required for /assign-port)
    if (!this.appId || typeof this.appId !== 'string' || !this.appId.trim()) {
      this.appId = String(this.appName || 'app');
    }
    this.installFocusDevRelay();
  }

  /**
   * Registers this client as the focus-dev-relay so FocusManager stays debugger-agnostic.
   * Called from configure() alongside app/scene setup (same lifecycle as injected focusManager).
   */
  private installFocusDevRelay(): void {
    if (!isRemoteDebugRecordingRelayEnabled()) return;
    // Pass `this` as the relay client — avoids closures which mis-transpile on Roku.
    setFocusDevRelay(this);
  }

  /**
   * Focus relay: called when a key is pressed (from FocusManager via focus-dev-relay).
   */
  override relayOnKeyDown(keyName: string, focus: FocusSnapshotRelayPayload): void {
    if (!this.getIsConnected() || !this.getIsKeyEventNotificationsEnabled()) return;
    this.sendExternalDebugResponse(RemoteDebugCommand.NotifyKeyEvent, {
      key: keyName,
      id: focus.id,
      _hid: focus._hid,
      name: focus.name,
    });
  }

  /**
   * Focus relay: called when focused view changes (from FocusManager via focus-dev-relay).
   */
  override relayOnFocusedViewChanged(focus: FocusSnapshotRelayPayload): void {
    if (!this.getIsConnected() || !this.getIsKeyEventNotificationsEnabled()) return;
    this.sendExternalDebugResponse(RemoteDebugCommand.GetFocusedView, {
      id: focus.id,
      _hid: focus._hid,
      name: focus.name,
    });
  }

  /**
   * Gets the app type based on platform
   */
  private getAppType(): 'web' | 'device' {
    const platform = AppUtils.getPlatform();
    return platform === PlatformType.Web ? 'web' : 'device';
  }

  private getConnectionExpression(): Expression {
    try {
      const device = AppUtils.resolve<IHosannaDevice>('hosannaDevice', false);
      if (device?.expression) {
        return parseExpression(device.expression);
      }
    } catch {
      // Ignore and fall back to global/default expression.
    }

    const globalExpression = (GetGlobalAA() as Record<string, unknown>).__hs_expression;
    return typeof globalExpression === 'string' ? parseExpression(globalExpression) : Expression.TV;
  }

  private getConnectionPlatform(): string {
    return AppUtils.getPlatform();
  }

  private getConnectionCapability(field: 'platformId' | 'os'): string | undefined {
    try {
      const capabilities = AppUtils.resolve<PlatformCapabilities>('platformCapabilities', false);
      const value = capabilities?.[field];
      return value === undefined ? undefined : String(value);
    } catch {
      return undefined;
    }
  }

  /*******************************************************************
   * Debug Methods
   *******************************************************************/

  /**
   * Starts the remote debugger by initializing and connecting the WebSocketClient.
   * Requests port assignment from the management server for multi-app support
   * unless the caller supplies an explicit direct port.
   */
  connect(ip: string, port?: number) {
    // Ensure appId is never empty for assign-port and logging (e.g. if configure() wasn't called)
    if (!this.appId || !this.appId.trim()) {
      this.appId = 'app';
      if (!this.appName || !this.appName.trim()) {
        this.appName = 'app';
      }
    }
    const platform = AppUtils.getPlatform();
    const appType = this.getAppType();
    if (__REMOTE_LOGGING__) {
      console.debug(`[RemoteDebugger] connect() called - ip=${ip}, port=${port}, platform=${platform}, appType=${appType}, appName=${this.appName}, appId=${this.appId}`);
    }

    // Multi-app flow for every platform when no explicit direct port is provided.
    if (port == undefined) {
      if (__REMOTE_LOGGING__) {
        console.debug(`[RemoteDebugger] Platform ${platform} using connectWithPortAssignment`);
      }
      this.connectWithPortAssignment(ip, appType);
      return;
    }

    // Direct-port connection for callers that intentionally bypass port assignment.
    const finalPort = port ?? (appType === 'web' ? this.webAppServerPort : this.deviceAppServerPort);
    this.assignedPort = finalPort;
    if (__REMOTE_LOGGING__) {
      console.debug(`[RemoteDebugger] connect(ip=${ip}, port=${finalPort}) -> connectToPort (direct-port path)`);
    }
    this.connectToPort(ip, finalPort);
  }

  /**
   * Extracts a human-readable app name from the appId (removes timestamp suffix)
   */
  private getAppName(): string {
    // If we already have a stored app name, use it
    if (this.appName) {
      return this.appName;
    }

    // Extract name part before the last dash (timestamp)
    // e.g., "hosanna-1770276445000" -> "hosanna"
    //       "exampleapp-1770276445000" -> "exampleapp"
    //       "app-1770276445000-1234" -> "app" (fallback)
    const parts = this.appId.split('-');
    if (parts.length > 1) {
      // If it starts with "app-", try to get a better name
      if (parts[0] === 'app' && parts.length > 2) {
        // Format: app-{timestamp}-{random} - not very useful
        return 'app';
      }
      // Remove last part (timestamp) and join the rest
      const name = parts.slice(0, -1).join('-');
      return name || 'app';
    }
    return this.appId || 'app';
  }

  /**
   * Requests port assignment from management server and connects
   */
  private connectWithPortAssignment(ip: string, appType: 'web' | 'device') {
    const managementPort = this.managementServerPort;
    const appName = this.getAppName();
    // Only include appName if it's meaningful (not just "app")
    const appNameParam = appName && appName !== 'app' ? `&appName=${encodeURIComponent(appName)}` : '';
    const timeoutParam =
      this.assignPortConnectionTimeoutMs != undefined && this.assignPortConnectionTimeoutMs > 0
        ? `&timeoutMs=${this.assignPortConnectionTimeoutMs}`
        : '';
    const expressionParam = `&expression=${encodeURIComponent(this.getConnectionExpression())}`;
    const platformParam = `&platform=${encodeURIComponent(this.getConnectionPlatform())}`;
    const platformId = this.getConnectionCapability('platformId');
    const platformOS = this.getConnectionCapability('os');
    const platformIdParam = platformId ? `&platformId=${encodeURIComponent(platformId)}` : '';
    const platformOSParam = platformOS ? `&platformOS=${encodeURIComponent(platformOS)}` : '';
    const managementUrl = `http://${ip}:${managementPort}/assign-port?appId=${encodeURIComponent(this.appId)}&appType=${appType}${appNameParam}${expressionParam}${platformParam}${platformIdParam}${platformOSParam}${timeoutParam}`;

    if (__REMOTE_LOGGING__) {

      console.debug(`[RemoteDebugger] Requesting port assignment from management server at ${managementUrl}...`);

    }
    fetch(managementUrl)
      .then((response: PortAssignmentResponse) => {
        // Status 0 means network error (connection refused, timeout, etc.)
        if (response.status === 0) {
          throw new Error(`Failed to connect to management server at ${ip}:${managementPort}. Is the debugger running?`);
        }
        if (!response.ok) {
          throw new Error(`Management server returned ${response.status}: ${response.statusText || 'Unknown error'}`);
        }
        // On Roku, HsPromise strips function references when passing values between
        // .then() handlers (BrightScript serialization loses functions).
        // The Roku fetch polyfill stores parsed data as plain properties:
        //   _jsonData: the already-parsed JSON object (survives serialization)
        //   _textData: the raw text string (survives serialization)
        // On web, response.json() works normally as a function.
        if (response._jsonData !== undefined) {
          return response._jsonData;
        }
        const json = response.json;
        if (typeof json === 'function') {
          return json.call(response);
        }
        // Last resort: json might be a plain property (not a function)
        if (json !== undefined) {
          return json;
        }
        throw new Error('No JSON data in response');
      })
      .then((data: unknown) => {
        let assignedPort: unknown;
        if (isDebugRecord(data)) assignedPort = data.port;
        if (typeof assignedPort === 'string') assignedPort = safeParseInt(assignedPort, 10);
        if (typeof assignedPort !== 'number' || !assignedPort) {
          throw new Error('No port assigned by management server');
        }

        if (__REMOTE_LOGGING__) {

          console.debug(`[RemoteDebugger] Assigned port: ${assignedPort} for app "${this.appId}"`);

        }
        this.assignedPort = assignedPort;
        this.connectToPort(ip, assignedPort);
      })
      .catch((error: unknown) => {
        let errMsg: unknown;
        if (isDebugRecord(error)) errMsg = error.message;
        if (!errMsg) errMsg = String(error);
        if (__REMOTE_LOGGING__) {
          console.warn('[RemoteDebugger] Failed to request port assignment: ' + errMsg + '. Falling back to configured port.');
        }
        // Fallback to configured port (or default if not configured) for backwards compatibility
        const fallbackPort = appType === 'web' ? this.webAppServerPort : this.deviceAppServerPort;
        this.assignedPort = fallbackPort;
        this.connectToPort(ip, fallbackPort);
      });
  }

  /**
   * Connects to a specific port
   */
  private connectToPort(ip: string, port: number) {
    //FIXME - we should have a way to turn this off in our debug-flags
    if (__REMOTE_LOGGING__) {
      console.debug(`[RemoteDebugger] Starting remote debugger on ${ip}:${port} (appId: ${this.getEffectiveAppId()})`);
    }

    if (this.wsClient) {
      this.disconnnect();
    }
    this.wsClient = CreateObject<IWebSocketClient>('roSGNode', 'WebSocketClient');
    if (!this.wsClient) {
      if (__REMOTE_LOGGING__) {
        console.error('[RemoteDebugger] Failed to create WebSocketClient');
      }
      return;
    }

    this.wsClient.observeFieldScoped('on_open', this.onWsOpen.bind(this));
    this.wsClient.observeFieldScoped('on_close', this.onWsClose.bind(this));
    this.wsClient.observeFieldScoped('on_message', this.onWsMessage.bind(this));
    this.wsClient.observeFieldScoped('on_error', this.onWsError.bind(this));

    this.wsClient.protocols = [];
    this.wsClient.headers = [];
    this.wsClient.log_level = 'INFO';

    this.debugUrl = `ws://${ip}:${port?.toString()?.trim()}`;
    if (__REMOTE_LOGGING__) {
      console.debug(`[RemoteDebugger] Remote URL : ${this.debugUrl}`);
      console.debug('[RemoteDebugger] Attempting to open WebSocket connection...');
      console.debug(`[RemoteDebugger] Setting wsClient.open = ${this.debugUrl} (triggers BRS WebSocketClient.open)`);
    }

    this.wsClient.open = this.debugUrl;
    this.reconnectAttempts = 0;
  }

  disconnnect() {
    if (this.wsClient) {
      if (__REMOTE_LOGGING__) {
        console.debug('[RemoteDebugger] Stopping remote debugger');
      }
      this.wsClient.close = [1000, 'Remote debugger stopped'];
      this.wsClient.unobserveFieldScoped('on_open');
      this.wsClient.unobserveFieldScoped('on_close');
      this.wsClient.unobserveFieldScoped('on_message');
      this.wsClient.unobserveFieldScoped('on_error');
      this.wsClient = undefined;
    }
  }

  /**
   * OUT:
   * Dispatches a remote debug command to the debugger, via the WebSocket.
   * @param command - The remote debug command to send.
   */
  dispatchRemoteDebugCommand(command: IRemoteDebugCommand) {
    this.send(command);
  }

  /**
   * IN:
   * Handles an incoming debug command from the remote debugger, via the WebSocket.
   * @param command - The debug command to execute.
   */
  processRemoteDebugCommand(command: IRemoteDebugCommand) {
    const c = command.command;
    if (
      c === RemoteDebugCommand.GetHsViews ||
      c === RemoteDebugCommand.GetHsViewByHid ||
      c === RemoteDebugCommand.SetHSFields ||
      c === RemoteDebugCommand.GetSGViews ||
      c === RemoteDebugCommand.GetSGViewById ||
      c === RemoteDebugCommand.FindSGNodeForHosannaView
    ) {
      this.processRemoteDebugCommandPart1(command);
      return;
    }
    if (
      c === RemoteDebugCommand.SetSGFields ||
      c === RemoteDebugCommand.GetCollectionView ||
      c === RemoteDebugCommand.GetCollectionViewDetailsByIndex ||
      c === RemoteDebugCommand.GetCollectionViewDetails ||
      c === RemoteDebugCommand.SetCollectionViewFields ||
      c === RemoteDebugCommand.SetCollectionViewFieldsByIndex
    ) {
      this.processRemoteDebugCommandPart2(command);
      return;
    }
    if (
      c === RemoteDebugCommand.RefreshCollectionView ||
      c === RemoteDebugCommand.GetFragment ||
      c === RemoteDebugCommand.GetFragmentChildMappedProperties ||
      c === RemoteDebugCommand.GetIOC ||
      c === RemoteDebugCommand.GetInstancePool ||
      c === RemoteDebugCommand.GetDeviceInfo ||
      c === RemoteDebugCommand.GetStyles ||
      c === RemoteDebugCommand.GetFileSystemTree ||
      c === RemoteDebugCommand.GetFileSystemEntry ||
      c === RemoteDebugCommand.ReadFileSystemFile ||
      c === RemoteDebugCommand.RenameFileSystemEntry ||
      c === RemoteDebugCommand.DeleteFileSystemEntry
    ) {
      this.processRemoteDebugCommandPart3(command);
      return;
    }
    if (
      c === RemoteDebugCommand.GetIoCDetails ||
      c === RemoteDebugCommand.SetIoCFields ||
      c === RemoteDebugCommand.GetRegistry ||
      c === RemoteDebugCommand.RemoveRegistry ||
      c === RemoteDebugCommand.UpdateRegistry ||
      c === RemoteDebugCommand.ClearRegistry
    ) {
      this.processRemoteDebugCommandPart4(command);
      return;
    }
    if (
      c === RemoteDebugCommand.AddRegistryItem ||
      c === RemoteDebugCommand.SendEvent ||
      c === RemoteDebugCommand.SelectItem ||
      c === RemoteDebugCommand.SetHighlightingEnabled ||
      c === RemoteDebugCommand.SetDebuggerHiddenSubtrees ||
      c === RemoteDebugCommand.HideSelectedElementHighlight
    ) {
      this.processRemoteDebugCommandPart5(command);
      return;
    }
    if (
      c === RemoteDebugCommand.HighlightElementByHid ||
      c === RemoteDebugCommand.HighlightItem ||
      c === RemoteDebugCommand.HighlightItemSelect ||
      c === RemoteDebugCommand.StartHighlighting ||
      c === RemoteDebugCommand.StopHighlighting ||
      c === RemoteDebugCommand.GetTextToSpeech
    ) {
      this.processRemoteDebugCommandPart6(command);
      return;
    }
    if (
      c === RemoteDebugCommand.ToggleTextToSpeech ||
      c === RemoteDebugCommand.PauseTextToSpeech ||
      c === RemoteDebugCommand.ResumeTextToSpeech ||
      c === RemoteDebugCommand.ClearTextToSpeechQueue ||
      c === RemoteDebugCommand.GetFocusedView ||
      c === RemoteDebugCommand.SetFocusedView
    ) {
      this.processRemoteDebugCommandPart7(command);
      return;
    }
    this.processRemoteDebugCommandPart8(command);
  }

  private processRemoteDebugCommandPart1(command: IRemoteDebugCommand): void {
    switch (command.command) {
      // Hosanna Panel
      case RemoteDebugCommand.GetHsViews: {
        try {
          // Parse optional payload for targeted retrieval (backwards compatible - void payload returns full tree)
          // command.message may be a JSON string or already-parsed object
          let payload: {
            rootHid?: string;
            rootId?: string;
            maxDepth?: number;
            maxChildren?: number;
            skipCVExpansion?: boolean;
          } | undefined;
          if (typeof command.message === 'string' && command.message) {
            try { payload = JSON.parse(command.message); } catch { payload = undefined; }
          } else if (typeof command.message === 'object') {
            payload = command.message as typeof payload;
          }

          // Start from the app itself (BaseApp) to include all children including dialogManager
          // BaseApp extends BaseView, so it can be traversed like any view
          let rootView = this.app as unknown as BaseView<ViewState>;

          const rootId = payload && payload.rootId ? payload.rootId : undefined;
          const rootHid = payload && payload.rootHid ? payload.rootHid : undefined;

          // Find specific root view if requested (rootId takes precedence)
          if (rootId) {
            const foundById = getSubViewById(rootId, rootView);
            if (foundById) {
              rootView = foundById;
            } else {
              if (__REMOTE_LOGGING__) {
                console.warn('[RemoteDebug] GetHsViews: rootId not found, using app root', rootId);
              }
            }
          } else if (rootHid) {
            const foundByHid = getSubViewByHid(rootHid, rootView);
            if (foundByHid) {
              rootView = foundByHid;
            } else {
              if (__REMOTE_LOGGING__) {
                console.warn('[RemoteDebug] GetHsViews: rootHid not found, using app root', rootHid);
              }
            }
          }

          // Build hierarchy options from payload
          const options = payload ? {
            maxDepth: payload.maxDepth,
            maxChildren: payload.maxChildren,
            skipCVExpansion: payload.skipCVExpansion,
          } : undefined;

          const data = getFullHSTreeData(this.scene, rootView, options);
          const errorsData = getErrorsList();
          this.sendDebugResponse(RemoteDebugCommand.GetHsViews, { data, errorsData });
        } catch (error) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(error) });
        }
        break;
      }
      case RemoteDebugCommand.GetHsViewByHid: {
        const { payload: parsedData, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.GetHsViewByHid);
        if (!valid || !parsedData) {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] GetHsViewByHid: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `GetHsViewByHid validation failed: ${violations?.join(', ')}` });
          break;
        }

        // Special handling for WebSGScene mainScene - return scene metadata, not root view
        if (parsedData._hid === 'mainScene') {
          // For mainScene, return scene metadata - scene doesn't have state or other nested paths
          // mainScene is not an HS view, so it doesn't have state, renderer, or other HS view properties
          const sceneData: JsonData = {
            id: 'mainScene',
            _hid: 'mainScene',
            label: 'WebSGScene',
            children: [], // Children are already in the tree structure
            isCompositeView: false,
            // Explicitly don't include state, renderer, or other HS view properties
            // since mainScene is a SceneGraph scene, not an HS view
          };

          // Don't add nested paths for mainScene - it's not an HS view
          // If path is requested, return empty response or just the base sceneData

          const errorsData = getErrorsList();
          this.sendDebugResponse(RemoteDebugCommand.GetHsViewByHid, { data: sceneData, errorsData });
          break;
        }

        // Search from BaseApp to include all children (rootView, dialogManager, etc.)
        // BaseApp extends BaseView, so it can be searched like any view
        // Support lookup by _hid or id (id takes precedence if both provided)
        let view: BaseView<ViewState> | undefined;
        const appView = this.app as unknown as BaseView<ViewState>;

        if (parsedData.id) {
          // Look up by user-defined id
          view = getSubViewById(parsedData.id, appView);
        } else if (parsedData._hid) {
          // Look up by internal _hid
          view = getSubViewByHid(parsedData._hid, appView);
        }

        // Special handling for rootView navigation from SG panel
        if (!view && parsedData._hid === 'rootView') {
          view = this.app.rootView!;
        }

        // Special handling for BaseApp itself (when HID is "app")
        if (!view && parsedData._hid === 'app' && this.app._hid === 'app') {
          view = appView;
        }

        if (!view) {
          const identifier = parsedData.id ?? parsedData._hid;
          const lookupType = parsedData.id ? 'id' : 'HID';
          if (__REMOTE_LOGGING__) {
            console.error(`View not found by ${lookupType}`, identifier);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `View not found by ${lookupType}: ${identifier}` });
          break;
        }

        let data = safe_get_path_not_nested(parsedData.path, view);
        if (data) {
          const errorsData = getErrorsList();
          if (parsedData.path === 'state') {
            const updatedData = getStateDataWithDefaultValues(data, view);
            if (updatedData) {
              if (__REMOTE_LOGGING__) {
                console.debug('[RemoteDebugClient] setting data with default values');
              }
              data = updatedData;
            }
          }
          // Include _renderer._id and _renderer._hid for Navigate to SG when view has renderer
          const viewAny = view as unknown as { _renderer?: unknown };
          if (typeof data === 'object' && data !== undefined && viewAny?._renderer != null) {
            const rendererHid = getDebuggerHid(viewAny._renderer);
            if (rendererHid != null) {
              data = { ...data, _renderer: { _id: rendererHid, _hid: rendererHid } };
            }
          }

          this.sendDebugResponse(RemoteDebugCommand.GetHsViewByHid, { data, errorsData });
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('Path not found', parsedData.path);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `Path not found: ${parsedData.path} on view ${parsedData._hid}` });
        }
        break;
      }
      case RemoteDebugCommand.SetHSFields: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetHSFields);
        if (valid && parsedData) {
          const identifier = parsedData._hid;
          if (!identifier) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] SetHSFields: no _hid provided for HS element', parsedData);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No _hid provided' });
            break;
          }
          // Search from BaseApp to include all children (rootView, dialogManager, etc.)
          const view = getSubViewByHid(identifier, this.app as unknown as BaseView<ViewState>);
          if (!view) {
            if (__REMOTE_LOGGING__) {
              console.error('View not found with _hid:', identifier);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'View not found' });
            break;
          }

          const result = setHSField({ ...parsedData, id: parsedData._hid }, view);
          if (!result) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] SetHSFields: setHSField returned undefined', parsedData);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'setHSField returned undefined' });
            break;
          }
          if (!result?.isOk) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, result.sourceCommand);
          } else {
            // Send success response so MCP client doesn't timeout
            this.sendDebugResponse(RemoteDebugCommand.SetHSFields, { success: true });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] SetHSFields: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }

      // SG Panel
      case RemoteDebugCommand.GetSGViews: {
        let data: JsonData;
        try {
          data = getSGTreeData(this.scene);
        } catch (_sgErr) {
          data = { children: [], id: 'error', _hid: 'error', label: 'Error', isCompositeView: false };
        }
        const errorsData = getErrorsList();
        this.sendDebugResponse(RemoteDebugCommand.GetSGViews, { data, errorsData });
        break;
      }
      case RemoteDebugCommand.GetSGViewById: {
        const { payload: parsedData, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.GetSGViewById);
        if (!valid || !parsedData) {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] GetSGViewById: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `GetSGViewById validation failed: ${violations.join(', ')}` });
          break;
        }
        const data = getCorrectSGNodeData(this.scene, parsedData);

        if (data) {
          const errorsData = getErrorsList();
          this.sendDebugResponse(RemoteDebugCommand.GetSGViewById, { data, errorsData });
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('Data not found for path: ', parsedData.path);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `SG node data not found for id: ${parsedData.id}, path: ${parsedData.path}` });
        }
        break;
      }
      case RemoteDebugCommand.FindSGNodeForHosannaView: {
        if (__REMOTE_LOGGING__) {
          console.warn('=== Processing FindSGNodeForHosannaView on server ===');
        }
        const { payload: parsedData, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.FindSGNodeForHosannaView);
        if (!valid || !parsedData) {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] FindSGNodeForHosannaView: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `FindSGNodeForHosannaView validation failed: ${violations.join(', ')}` });
          break;
        }

        // Search from BaseApp to include all children (rootView, dialogManager, etc.)
        const view = getSubViewByHid(parsedData._hid, this.app as unknown as BaseView<ViewState>);
        if (!view) {
          if (__REMOTE_LOGGING__) {
            console.error('Hosanna view not found', parsedData._hid);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `Hosanna view not found: ${parsedData._hid}` });
          break;
        }

        const sgNode = findSGNodeForHosannaView(view);

        if (sgNode) {
          const data = safe_get_path_not_nested(parsedData.path || '', sgNode);
          if (data) {
            this.sendDebugResponse(RemoteDebugCommand.FindSGNodeForHosannaView, data);
          } else {
            if (__REMOTE_LOGGING__) {
              console.error('Path not found for SG node:', parsedData.path);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `Path not found for SG node: ${parsedData.path}` });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('SG node not found for Hosanna view', parsedData._hid);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `SG node not found for Hosanna view: ${parsedData._hid}` });
        }

        break;
      }
    }
  }

  private processRemoteDebugCommandPart2(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.SetSGFields: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetSGFields);
        if (valid && parsedData) {
          if (__REMOTE_LOGGING__) {
            console.debug('[RemoteDebugClient] Setting SG fields: ', parsedData);
          }
          const result = updateSGFields(parsedData, this.scene);

          if (!result.isOk) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, result.sourceCommand);
          } else {
            this.sendDebugResponse(RemoteDebugCommand.SetSGFields, { success: true });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] SetSGFields: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'SetSGFields: invalid or missing payload' });
        }
        break;
      }

      // Collection View Panel
      case RemoteDebugCommand.GetCollectionView: {
        try {
          const data = getCollectionViewData(this.app.rootView!);
          this.sendDebugResponse(RemoteDebugCommand.GetCollectionView, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.GetCollectionViewDetailsByIndex: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.GetCollectionViewDetailsByIndex);
        if (valid && parsedData) {
          try {
            let data: JsonData | undefined;

            if (parsedData?.type === 'row') {
              data = getCollectionViewRowDetails(
                { index: parsedData.index, path: parsedData.path },
                this.app.rootView!
              );
            } else if (parsedData?.type === 'cell') {
              data = getCollectionViewDynamicCellDetails(
                {
                  index: parsedData.index,
                  rowIndex: parsedData.rowIndex ?? 0,
                  path: parsedData.path,
                },
                this.app.rootView!
              );
            } else if (parsedData?.type === 'collectionView') {
              // For collection view itself, use HID to find the view
              // Search from BaseApp to include all children (rootView, dialogManager, etc.)
              const hid = parsedData._hid;
              const view = hid ? getSubViewByHid(hid, this.app as unknown as BaseView<ViewState>) : undefined;
              if (view) {
                data = safe_get_path_not_nested(parsedData.path || '', view);
              }
            }

            if (data) {
              this.sendDebugResponse(RemoteDebugCommand.GetCollectionViewDetailsByIndex, data);
            } else {
              this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Data not found' });
            }
          } catch (e) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] GetCollectionViewDetailsByIndex: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'GetCollectionViewDetailsByIndex: invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.GetCollectionViewDetails: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.GetCollectionViewDetails);
        if (valid && parsedData) {
          try {
            const view = findViewByHidInCollectionView(
              parsedData._hid,
              this.app as unknown as BaseView<ViewState>,
              parsedData.fragmentId
            );

            let data;

            if (view) {
              const path = parsedData.path ?? '';
              const viewIsSGNode = isSGNode(view);

              // Build full root data from view first (for dataMap/dataMapValues drill-down)
              let baseData: JsonData | undefined;
              if (viewIsSGNode) {
                baseData = { ...getSGNodeData(view), isFragmentChild: true };
              } else if ('callFunc' in view && typeof view.callFunc === 'function') {
                // Roku SG nodes might need callFunc to get fields
                try {
                  const fields: unknown = view.callFunc('getFields', []);

                  if (Array.isArray(fields)) {
                    const fieldsData: JsonData = { isFragmentChild: true };
                    for (const field of fields) {
                      if (typeof field !== 'string') continue;
                      try {
                        fieldsData[field] = view.callFunc('getField', [field]);
                      } catch (_fieldErr) {
                        fieldsData[field] = '<error>';
                      }
                    }
                    baseData = fieldsData;
                  } else {
                    baseData = safe_get_path_not_nested('', view);
                  }
                } catch (_callFuncErr) {
                  baseData = safe_get_path_not_nested('', view);
                }
              } else {
                // Fallback for views without getFields/getField (e.g. some Roku wrappers).
                // Object.keys(view) can crash on Roku roSGNode - wrap in try/catch.
                let viewKeys: string[] = [];
                try {
                  viewKeys = Object.keys(view);
                } catch (_keysErr) {
                  // Roku native nodes don't support Object.keys; use safe fallback
                }
                const hasUri = viewKeys.includes('uri');
                const hasWidth = viewKeys.includes('width');
                const hasHeight = viewKeys.includes('height');
                const hasText = viewKeys.includes('text');
                const isLikelyPoster = hasUri && hasWidth && hasHeight;
                const isLikelyLabel = hasText && hasWidth && hasHeight;
                const isLikelySGNode =
                  isLikelyPoster || isLikelyLabel || (hasWidth && hasHeight && viewKeys.length > 5);

                const source: unknown = view;
                const hasFields = isDebugRecord(source);
                if (isLikelySGNode && hasFields) {
                  // Extract all enumerable properties from the view object
                  const fieldsData: JsonData = { isFragmentChild: true };
                  for (const key of viewKeys) {
                    try {
                      const val = source[key];
                      // Don't include functions, and handle complex objects safely
                      if (typeof val === 'function') {
                        continue;
                      }
                      // For primitive types and simple objects, include directly
                      if (val === undefined || typeof val === 'string' || typeof val === 'boolean' || Array.isArray(val)) {
                        fieldsData[key] = val;
                      } else if (typeof val === 'number') {
                        fieldsData[key] = val;
                      } else if (typeof val === 'object') {
                        // For objects, try to convert to string representation
                        try {
                          fieldsData[key] = String(val);
                        } catch {
                          fieldsData[key] = '<object>';
                        }
                      }
                    } catch (_fieldErr) {
                      // Skip field if error
                    }
                  }
                  baseData = fieldsData;
                } else {
                  baseData = safe_get_path_not_nested('', view);
                }
              }

              // Web only: add dataMap and dataMapValues when selected view is a fragment/fragment child
              const fullData: JsonData | undefined = baseData;
              if (fullData && typeof fullData === 'object' && this.app?.rootView && AppUtils.getPlatform() === PlatformType.Web) {
                const fragmentEnrichment = getFragmentDataForView(this.app.rootView, view);
                if (fragmentEnrichment) {
                  if (fragmentEnrichment.dataMap != undefined) {
                    (fullData as Record<string, unknown>).dataMap = fragmentEnrichment.dataMap;
                  }
                  if (fragmentEnrichment.dataMapValues != undefined && Object.keys(fragmentEnrichment.dataMapValues).length > 0) {
                    (fullData as Record<string, unknown>).dataMapValues = fragmentEnrichment.dataMapValues;
                  }
                }
              }

              // Resolve path against full response so drill-down into dataMap/dataMapValues works
              if (path !== '' && fullData != undefined) {
                data = safe_get_path_not_nested(path, fullData);
              } else {
                data = fullData;
              }
            } else {
              data = getCorrectSGNodeData(this.scene, parsedData);
            }

            if (data) {
              this.sendDebugResponse(RemoteDebugCommand.GetCollectionViewDetails, data);
            } else {
              this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Data not found' });
            }
          } catch (e) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] GetCollectionViewDetails error', { error: e });
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `GetCollectionViewDetails error: ${serializeCaughtError(e)}` });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] GetCollectionViewDetails: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'GetCollectionViewDetails: invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.SetCollectionViewFields: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetCollectionViewFields);
        if (valid && parsedData) {
          const identifier = parsedData._hid;
          if (!identifier) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] SetCollectionViewFields: no _hid provided', parsedData);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'SetCollectionViewFields: no _hid provided' });
            break;
          }
          const appView = this.app as unknown as BaseView<ViewState>;
          let view = getSubViewByHid(identifier, appView);
          if (!view) {
            view = findViewByHidInCollectionView(identifier, appView, parsedData.fragmentId) as BaseView<ViewState> | undefined;
          }
          if (!view) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'View not found' });
            break;
          }
          if (isSGNode(view)) {
            const sgNode = findSGNodeForHosannaView(view);
            const sgId = sgNode ? (sgNode as { id?: string }).id ?? identifier : identifier;
            const result = updateSGFields(
              { id: sgId, _hid: identifier, path: parsedData.path, field: parsedData.field, value: parsedData.value },
              this.scene
            );
            if (!result.isOk) {
              this.sendDebugResponse(RemoteDebugCommand.SetError, result.sourceCommand);
            }
          } else {
            const result = setHSField({ ...parsedData, id: identifier }, view);
            if (!result) {
              if (__REMOTE_LOGGING__) {
                console.error('[RemoteDebug] SetCollectionViewFields: setHSField returned undefined', parsedData);
              }
              break;
            }
            if (!result.isOk) {
              this.sendDebugResponse(RemoteDebugCommand.SetError, result.sourceCommand);
            }
          }
        }
        break;
      }
      case RemoteDebugCommand.SetCollectionViewFieldsByIndex: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetCollectionViewFieldsByIndex);
        if (valid && parsedData) {
          let data: JsonData | undefined;
          if (parsedData?.type === 'row') {
            data = updateCollectionViewRowFields(
              {
                index: parsedData.index,
                path: parsedData.path,
                field: parsedData.field,
                value: parsedData.value,
              },
              this.app.rootView!
            );
          } else if (parsedData?.type === 'cell') {
            data = updateCollectionViewDynamicCellFields(
              {
                index: parsedData.index,
                rowIndex: parsedData.rowIndex ?? 0,
                path: parsedData.path,
                field: parsedData.field,
                value: parsedData.value,
              },
              this.app.rootView!
            );
          } else if (parsedData?.type === 'collectionView' && parsedData._hid) {
            // For collection view itself, use HID to find the view and update field
            // Search from BaseApp to include all children (rootView, dialogManager, etc.)
            const view = getSubViewByHid(parsedData._hid, this.app as unknown as BaseView<ViewState>);
            if (view) {
              data = safe_set_path(parsedData.path, parsedData.field, parsedData.value, view);
            }
          }

          if (!data?.isOk) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, data?.sourceCommand || { error: 'Failed to update collection view row fields' });
          }
        }
        break;
      }
    }
  }

  private processRemoteDebugCommandPart3(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.RefreshCollectionView: {

        const result = refreshCollectionView(this.app.rootView!);

        if (!result.isOk) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, result?.sourceCommand || { error: 'Failed to refresh collection view' });
        }

        break;
      }

      //Fragment Panel (deferred to avoid blocking WebSocket handler)
      case RemoteDebugCommand.GetFragment: {
        const rootView = this.app.rootView!;
        const correlationId = command.id;
        const runGetFragment = () => {
          try {
            const data = getFragmentData(rootView);
            this.sendDebugResponseWithId(RemoteDebugCommand.GetFragment, data, correlationId);
          } catch (e) {
            this.sendDebugResponseWithId(
              RemoteDebugCommand.SetError,
              { error: serializeCaughtError(e) },
              correlationId
            );
          }
        };
        if (!__ROKU__) {
          if (AppUtils.getPlatform() === PlatformType.Web && typeof requestIdleCallback === 'function') {
            globalThis.requestIdleCallback(runGetFragment, { timeout: 100 });
            break;
          }
        }
        setTimeout(runGetFragment, 0);
        break;
      }
      case RemoteDebugCommand.GetFragmentChildMappedProperties: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.GetFragmentChildMappedProperties);
        if (valid && parsedData) {
          try {
            const data = getFragmentChildMappedProperties(parsedData, this.app.rootView!);
            this.sendDebugResponse(RemoteDebugCommand.GetFragmentChildMappedProperties, data);
          } catch (e) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
          }
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload for GetFragmentChildMappedProperties' });
        }
        break;
      }

      // IOC Panel
      case RemoteDebugCommand.GetIOC: {
        try {
          const data = getRemoteIoCDataTree();
          this.sendDebugResponse(RemoteDebugCommand.GetIOC, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.GetInstancePool: {
        const sendResponse = this.sendDebugResponse.bind(this);
        const runGetInstancePool = () => {
          try {
            const instancePool = AppUtils.resolve<IInstancePool>('instancePool') as InstancePool;
            const counts = instancePool.getPoolCounts();
            const properties: Array<{ key: string; value: string }> = [];
            const classNames = Object.keys(counts).sort();
            for (let i = 0; i < classNames.length; i++) {
              const className = classNames[i];
              const c = counts[className];
              const inUse = Math.max(0, c.total - c.free);
              properties.push({
                key: className,
                value: `in use: ${inUse}, free: ${c.free}, total: ${c.total}`,
              });
            }
            const inUseSnapshot = instancePool.getInUseSnapshotForDebug();
            const danglingInstances = instancePool.getDanglingRowsForDebug();

            let nodePoolPayload: JsonData = {};
            try {
              const nodePool = AppUtils.resolve('nodePool') as NodePool;
              const nodeCounts = nodePool.getPoolCounts();
              nodePoolPayload = {
                counts: nodeCounts,
                inUseSnapshot: nodePool.getInUseSnapshotForDebug(),
                danglingNodes: nodePool.getDanglingRowsForDebug(),
              };
            } catch {
              nodePoolPayload = {};
            }

            let fragmentDangling: JsonData[] = [];
            try {
              const vfp = AppUtils.resolve<IViewFragmentProvider>('viewFragmentProvider');
              fragmentDangling = vfp.getDanglingFragmentsForDebug();
            } catch {
              fragmentDangling = [];
            }

            sendResponse(RemoteDebugCommand.GetInstancePool, {
              properties,
              instancePool: {
                counts,
                inUseSnapshot,
                danglingInstances,
              },
              nodePool: nodePoolPayload,
              fragmentDangling,
            });
          } catch (e) {
            sendResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
          }
        };
        if (!__ROKU__) {
          if (AppUtils.getPlatform() === PlatformType.Web && typeof requestIdleCallback === 'function') {
            globalThis.requestIdleCallback(runGetInstancePool, { timeout: 100 });
            break;
          }
        }
        setTimeout(runGetInstancePool, 0);
        break;
      }
      case RemoteDebugCommand.GetDeviceInfo: {
        try {
          this.sendDebugResponse(RemoteDebugCommand.GetDeviceInfo, buildDeviceInfoPayload());
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.GetStyles: {
        try {
          const appConfig = AppUtils.resolve<AppConfig>('appConfig');
          const keys = appConfig?.getAllStyleKeys() ?? [];
          let tree: JsonData = {};
          try {
            tree = appConfig?.getStylesSnapshotForDebug() ?? {};
          } catch {
            tree = {};
          }
          this.sendDebugResponse(RemoteDebugCommand.GetStyles, { keys, tree });
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.GetFileSystemTree: {
        const { payload, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.GetFileSystemTree);
        if (!valid) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `GetFileSystemTree validation failed: ${violations.join(', ')}` });
          break;
        }
        let treePayload: { root?: string; maxDepth?: number } = {};
        if (payload) {
          treePayload = payload;
        }
        this.sendFileSystemResponse(
          RemoteDebugCommand.GetFileSystemTree,
          this.debugFileSystemUtil().getTree(treePayload),
          command.id
        );
        break;
      }
      case RemoteDebugCommand.GetFileSystemEntry: {
        const { payload, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.GetFileSystemEntry);
        if (!valid || !payload) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `GetFileSystemEntry validation failed: ${violations.join(', ')}` });
          break;
        }
        this.sendFileSystemResponse(
          RemoteDebugCommand.GetFileSystemEntry,
          this.debugFileSystemUtil().getEntry(payload),
          command.id
        );
        break;
      }
      case RemoteDebugCommand.ReadFileSystemFile: {
        const { payload, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.ReadFileSystemFile);
        if (!valid || !payload) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `ReadFileSystemFile validation failed: ${violations.join(', ')}` });
          break;
        }
        this.sendFileSystemResponse(
          RemoteDebugCommand.ReadFileSystemFile,
          this.debugFileSystemUtil().readFile(payload),
          command.id
        );
        break;
      }
      case RemoteDebugCommand.RenameFileSystemEntry: {
        const { payload, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.RenameFileSystemEntry);
        if (!valid || !payload) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `RenameFileSystemEntry validation failed: ${violations.join(', ')}` });
          break;
        }
        this.sendFileSystemResponse(
          RemoteDebugCommand.RenameFileSystemEntry,
          this.debugFileSystemUtil().renameEntry(payload),
          command.id
        );
        break;
      }
      case RemoteDebugCommand.DeleteFileSystemEntry: {
        const { payload, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.DeleteFileSystemEntry);
        if (!valid || !payload) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: `DeleteFileSystemEntry validation failed: ${violations.join(', ')}` });
          break;
        }
        this.sendFileSystemResponse(
          RemoteDebugCommand.DeleteFileSystemEntry,
          this.debugFileSystemUtil().deleteEntry(payload),
          command.id
        );
        break;
      }
    }
  }

  private debugFileSystemUtil(): DebugFileSystemUtil {
    let fileManager: FileManager | undefined;
    try {
      fileManager = AppUtils.resolve<FileManager>('fileManager', false);
    } catch {
      fileManager = undefined;
    }
    return new DebugFileSystemUtil(fileManager ?? new FileManager());
  }

  private sendFileSystemResponse<T extends keyof RemoteDebugResponsePayloadMap>(
    command: T,
    response: { then: (onFulfilled: (payload: RemoteDebugResponsePayloadMap[T]) => void, onRejected: (error: unknown) => void) => unknown },
    requestId?: string
  ): void {
    response.then(
      (payload) => this.sendDebugResponseWithId(command, payload, requestId),
      (error) => this.sendDebugResponseWithId(
        RemoteDebugCommand.SetError,
        { error: serializeCaughtError(error) },
        requestId
      )
    );
  }

  private processRemoteDebugCommandPart4(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.GetIoCDetails: {
        let parsedData: { id: string; path: string } | undefined;
        const { payload, valid } = parseAndValidateRequest(command, RemoteDebugCommand.GetIoCDetails);
        if (valid && payload) {
          parsedData = payload;
        } else if (command.message && typeof command.message === 'string' && !command.message.trim().startsWith('{')) {
          parsedData = { id: String(command.message), path: '' };
        }
        if (parsedData) {
          try {
            const data = getRemoteIoCDataById(parsedData);
            if (!data) {
              this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Path not found' });
              break;
            }
            this.sendDebugResponse(RemoteDebugCommand.GetIoCDetails, data);
          } catch (e) {
            const errMsg = e instanceof Error ? e.message : String(e);
            this.sendDebugResponse(RemoteDebugCommand.SetError, {
              error: `IoC serialization failed: ${errMsg}`,
            });
          }
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No message provided or invalid payload' });
        }
        break;
      }
      case RemoteDebugCommand.SetIoCFields: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetIoCFields);
        if (valid && parsedData) {
          const result = updateIoCField(parsedData);
          if (!result.isOk) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, result.sourceCommand);
          }
        }
        break;
      }

      // Registry Panel
      case RemoteDebugCommand.GetRegistry: {
        try {
          const data = getRegistryView(this.registry);

          if (data) {
            this.sendDebugResponse(RemoteDebugCommand.GetRegistry, data);
          } else {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No registry data' });
          }
        } catch (e) {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] GetRegistry failed', e);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.RemoveRegistry: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.RemoveRegistry);
        if (valid && parsedData) {
          try {
            removeRegistry(parsedData.key, this.registry);
            this.sendDebugResponse(RemoteDebugCommand.GetRegistry, getRegistryView(this.registry));
          } catch (e) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
          }
        }
        break;
      }
      case RemoteDebugCommand.UpdateRegistry: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.UpdateRegistry);
        if (valid && parsedData) {
          try {
            updateRegistry(parsedData.key, parsedData.value, this.registry);
            this.sendDebugResponse(RemoteDebugCommand.GetRegistry, getRegistryView(this.registry));
          } catch (e) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
          }
        }
        break;
      }
      case RemoteDebugCommand.ClearRegistry: {
        const result = clearRegistry(this.registry);

        if (!result.isOk) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Failed to clear registry' });
          break;
        }
        this.sendDebugResponse(RemoteDebugCommand.GetRegistry, getRegistryView(this.registry));
        break;
      }
    }
  }

  private processRemoteDebugCommandPart5(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.AddRegistryItem: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.AddRegistryItem);
        if (!valid || !parsedData) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload for AddRegistryItem' });
          break;
        }
        try {
          const result = addRegistry(parsedData.key, parsedData.value, this.registry);
          if (!result.isOk) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Failed to add registry item' });
            break;
          }
          this.sendDebugResponse(RemoteDebugCommand.GetRegistry, getRegistryView(this.registry));
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }

      // Event Panel
      case RemoteDebugCommand.SendEvent: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SendEvent);
        if (valid && parsedData) {
          if (this.app) {
            this.app.onSystemEvent({
              type: parsedData.type as SystemEventType,
              data: parsedData.data,
            });
            // Send success response so MCP client doesn't timeout
            this.sendDebugResponse(RemoteDebugCommand.SendEvent, { success: true, type: parsedData.type });
          } else {
            if (__REMOTE_LOGGING__) {
              console.error('No app found');
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not found' });
          }
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }

      // Highlighting Panel
      case RemoteDebugCommand.SelectItem: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SelectItem);
        if (valid && parsedData) {
          if (parsedData.type === 'HS' || parsedData.type === 'CV') {
            const hid = parsedData._hid;
            if (!hid) {
              if (__REMOTE_LOGGING__) {
                console.error('[RemoteDebug] SelectItem: no _hid provided for HS/CV element', parsedData);
              }
              this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No _hid provided' });
              break;
            }
            const selectOptions = { fragmentId: parsedData?.fragmentId };
            if (this.app) {
              selectHsElementByHid(hid, this.app as unknown as BaseView<ViewState>, selectOptions);
              // Send success response so MCP client doesn't timeout
              this.sendDebugResponse(RemoteDebugCommand.SelectItem, { success: true, _hid: hid, type: parsedData.type });
            } else {
              if (__REMOTE_LOGGING__) {
                console.error('[RemoteDebug] SelectItem: app not found');
              }
              this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not found' });
            }
          } else if (parsedData.type === 'SG') {
            const node = findSGNodeByIdOrHid(this.scene, parsedData.id ?? '', parsedData._hid);
            if (node) {
              selectSGElementById(node as ISGNGroup);
              // Send success response so MCP client doesn't timeout
              this.sendDebugResponse(RemoteDebugCommand.SelectItem, { success: true, id: parsedData.id, type: 'SG' });
            } else {
              this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Node not found' });
            }
          } else {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Unknown type: ' + parsedData.type });
          }
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.SetHighlightingEnabled: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetHighlightingEnabled);
        if (valid && parsedData) {
          const enabled = parsedData.enabled === true;
          setHighlightingEnabled(enabled);
          // Send success response so MCP client doesn't timeout
          this.sendDebugResponse(RemoteDebugCommand.SetHighlightingEnabled, { success: true, enabled });
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.SetDebuggerHiddenSubtrees: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetDebuggerHiddenSubtrees);
        if (valid && parsedData) {
          setDebuggerHiddenSubtrees(parsedData.hiddenRootHids ?? []);
          this.sendDebugResponse(RemoteDebugCommand.SetDebuggerHiddenSubtrees, { success: true });
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.HideSelectedElementHighlight: {
        hideSelectedElementHighlight();
        // Send success response so MCP client doesn't timeout
        this.sendDebugResponse(RemoteDebugCommand.HideSelectedElementHighlight, { success: true });
        break;
      }
    }
  }

  private processRemoteDebugCommandPart6(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.HighlightElementByHid: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.HighlightElementByHid);
        if (valid && parsedData) {
          if (parsedData.type === 'SG' && (parsedData.id || parsedData._hid)) {
            const node = findSGNodeByIdOrHid(this.scene, parsedData.id ?? '', parsedData._hid);
            if (node) {
              highlightSGElementById(node as ISGNGroup);
            } else {
              highlightSGElementById(undefined);
            }
          } else {
            // HS/CV or any message with _hid/id: resolve app and highlight by Hosanna view (extension may omit type)
            const hid = parsedData._hid ?? parsedData.id;
            if (hid == null || hid === '') {
              highlightSGElementById(undefined);
              highlightHsElementByHid(undefined);
              this.sendDebugResponse(RemoteDebugCommand.HighlightElementByHid, { success: true, cleared: true });
              break;
            }
            const app = this.resolveApp();
            if (app) {
              highlightHsElementByHid(
                hid,
                app as unknown as BaseView<ViewState>,
                {
                  fragmentId: parsedData?.fragmentId,
                  highlightCell: parsedData?.highlightCell,
                }
              );
            } else {
              highlightHsElementByHid(undefined);
            }
          }
          // Send success response so MCP client doesn't timeout
          this.sendDebugResponse(RemoteDebugCommand.HighlightElementByHid, { success: true });
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.HighlightItem: {
        resetLastSelectedView();

        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.HighlightItem);
        if (valid && parsedData) {
          getHighlightItem(parsedData.x, parsedData.y, this.app as unknown as BaseView<ViewState>, true); // Force highlighting for device simulator
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] HighlightItem: invalid or missing payload', command);
          }
        }
        break;
      }
      case RemoteDebugCommand.HighlightItemSelect: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.HighlightItemSelect);
        if (valid && parsedData) {
          // Search from BaseApp to include all children (rootView, dialogManager, etc.) for Screen Simulator
          const targetHid = getHighlightItemSelect({
            x: parsedData.x,
            y: parsedData.y,
            view: this.app as unknown as BaseView<ViewState>,
            isParent: parsedData.isParent || false
          });

          if (targetHid) {
            // Search from BaseApp to include all children (rootView, dialogManager, etc.)
            let view = getSubViewByHid(targetHid, this.app as unknown as BaseView<ViewState>);
            let foundViaCvSearch = false;

            if (!view) {
              const cvResult = findViewByHidInCollectionView(targetHid, this.app as unknown as BaseView<ViewState>);
              if (cvResult) {
                // Wrap SG node results as a view-like object so downstream code can access _hid
                view = cvResult as unknown as BaseView<ViewState>;
                foundViaCvSearch = true;
              }
            }

            if (view) {
              let elementType = 'HS';
              const appView = this.app as unknown as BaseView<ViewState>;

              if (foundViaCvSearch) {
                // Already found via CV search — we know it's a CV element
                elementType = 'CV';
              } else {
                const isInCollectionView = findCollectionViewsIterative(appView)
                  .some((cv) => {
                    const cvData = cv as { id: string; _hid?: string; label: string; type: string };
                    const cvInstance = findCollectionViewInstanceById(cvData.id, appView);

                    if (cvInstance && view) {
                      if (view._hid === cvInstance._hid) return true;

                      if (view.isDescendantOf) {
                        return view.isDescendantOf(cvInstance);
                      }

                      return findViewByHidInCollectionView(view._hid || '', appView) !== undefined;
                    }
                    return false;
                  });

                if (isInCollectionView) {
                  elementType = 'CV';
                }
              }

              // Ensure CV context is set so we can get the cell for fragmentId
              if (elementType === 'CV') {
                findViewByHidInCollectionView(targetHid, appView);
              }
              const cvCtx = getCvSearchContext();
              const cell = cvCtx?.cell as { _hid?: string } | undefined;
              const cellHid = cell ? getDebuggerHid(cell) : undefined;
              const fragmentId = elementType === 'CV' && cellHid ? `frag_${cellHid}` : undefined;
              setLastEmulatorSelection({
                _hid: targetHid,
                type: elementType === 'CV' ? 'DynamicCell' : ((view as { constructor?: { name?: string } }).constructor?.name ?? 'HS'),
                ...(fragmentId != null && { fragmentId }),
                timestamp: HsDate.now(),
              });

              const sgNode = findSGNodeByHid(this.scene, view._hid || '');
              if (sgNode) {
                this.send({
                  command: RemoteDebugCommand.HighlightElementByHid,
                  message: JSON.stringify({ id: sgNode.id, _hid: targetHid, type: 'SG' }),
                });
              }

              if (elementType === 'CV') {
                const cvHighlightPayload: Record<string, unknown> = {
                  _hid: targetHid,
                  type: elementType,
                };
                if (fragmentId != null) {
                  cvHighlightPayload.fragmentId = fragmentId;
                }
                if (cellHid != null) {
                  cvHighlightPayload.cvTreeHid = cellHid;
                }
                this.sendDebugResponse(RemoteDebugCommand.HighlightItemSelect, { id: targetHid });
                this.send({
                  command: RemoteDebugCommand.HighlightElementByHid,
                  message: JSON.stringify(cvHighlightPayload),
                });
              } else {
                this.sendDebugResponse(RemoteDebugCommand.HighlightItemSelect, { id: targetHid });
                this.send({
                  command: RemoteDebugCommand.HighlightElementByHid,
                  message: JSON.stringify({ _hid: targetHid, type: elementType }),
                });
              }
            }
          } else {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No view found at coordinates' });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] HighlightItemSelect: invalid or missing payload', command);
          }
        }
        break;
      }
      case RemoteDebugCommand.StartHighlighting: {
        startHighlighting();
        // Send success response so MCP client doesn't timeout
        this.sendDebugResponse(RemoteDebugCommand.StartHighlighting, { success: true });
        break;
      }
      case RemoteDebugCommand.StopHighlighting: {
        stopHighlighting();
        // Send success response so MCP client doesn't timeout
        this.sendDebugResponse(RemoteDebugCommand.StopHighlighting, { success: true });
        break;
      }

      // Text to Speech Panel
      case RemoteDebugCommand.GetTextToSpeech: {
        try {
          const data = getTextToSpeechData();
          this.sendDebugResponse(RemoteDebugCommand.GetTextToSpeech, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
    }
  }

  private processRemoteDebugCommandPart7(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.ToggleTextToSpeech: {
        try {
          const isEnabled = this.app.textToSpeechManager.getEnabled();
          this.app.textToSpeechManager.setEnabled(!isEnabled);
          const data = getTextToSpeechData();
          this.sendDebugResponse(RemoteDebugCommand.GetTextToSpeech, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.PauseTextToSpeech: {
        try {
          if (!this.app?.textToSpeechManager) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'TextToSpeechManager not available' });
            break;
          }
          this.app.textToSpeechManager.pause();
          const data = getTextToSpeechData();
          this.sendDebugResponse(RemoteDebugCommand.GetTextToSpeech, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.ResumeTextToSpeech: {
        try {
          if (!this.app?.textToSpeechManager) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'TextToSpeechManager not available' });
            break;
          }
          this.app.textToSpeechManager.resume();
          const data = getTextToSpeechData();
          this.sendDebugResponse(RemoteDebugCommand.GetTextToSpeech, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }
      case RemoteDebugCommand.ClearTextToSpeechQueue: {
        try {
          if (!this.app?.textToSpeechManager) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'TextToSpeechManager not available' });
            break;
          }
          this.app.textToSpeechManager.clearQueue();
          const data = getTextToSpeechData();
          this.sendDebugResponse(RemoteDebugCommand.GetTextToSpeech, data);
        } catch (e) {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
        }
        break;
      }

      // Focus Manager
      case RemoteDebugCommand.GetFocusedView: {
        const { payload: parsedData } = parseAndValidateRequest(command, RemoteDebugCommand.GetFocusedView);
        const emulatorSel = getLastEmulatorSelection();
        const focusedView = this.focusManager?.focusedView as { id?: string; _hid?: string; constructor?: { name: string } } | undefined;

        let payload: { id?: string; _hid?: string; name?: string; fragmentId?: string };
        let resolvedHid: string | undefined;

        if (emulatorSel?._hid) {
          // Prefer emulator selection when user recently clicked in screen emulator
          resolvedHid = emulatorSel._hid;
          payload = {
            id: emulatorSel.fragmentId ?? emulatorSel._hid,
            _hid: emulatorSel._hid,
            name: emulatorSel.type,
            ...(emulatorSel.fragmentId != null && { fragmentId: emulatorSel.fragmentId }),
          };
        } else if (focusedView) {
          resolvedHid = focusedView._hid;
          payload = {
            id: focusedView.id,
            _hid: resolvedHid,
            name: focusedView.constructor?.name,
          };
        } else {
          payload = { id: undefined, _hid: undefined, name: undefined };
        }

        this.sendDebugResponse(RemoteDebugCommand.GetFocusedView, payload);
        // Show highlighter immediately so "Go to Focused View" doesn't require extra tree clicks
        const shouldHighlight = parsedData == null ||
          (parsedData as IGetFocusedViewPayload).highlight !== false;
        if (resolvedHid && shouldHighlight) {
          const app = this.resolveApp();
          if (app) {
            highlightHsElementByHid(resolvedHid, app as unknown as BaseView<ViewState>);
          }
        }
        break;
      }
      case RemoteDebugCommand.SetFocusedView: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetFocusedView);
        if (valid && parsedData) {
          const rawId = parsedData._hid ?? parsedData.id;
          if (!rawId) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] SetFocusedView: no _hid/id provided for HS element', parsedData);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No _hid or id provided' });
            break;
          }
          const app = this.resolveApp();
          if (!app) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
            break;
          }
          const appView = app as unknown as BaseView<ViewState>;
          const resolved = this.resolveViewByIdOrHid(rawId, appView);
          if (!resolved) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'View not found' });
            break;
          }
          this.focusManager.setFocus(resolved.view, true);
          if (isHighlightingCurrentlyEnabled()) {
            highlightHsElementByHid(resolved._hid, appView);
          }
          // Send success response so MCP client doesn't timeout
          this.sendDebugResponse(RemoteDebugCommand.SetFocusedView, {
            success: true,
            id: resolved.view.id,
            _hid: resolved._hid,
          });
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, {
            error: 'No _hid or id provided',
          });
        }
        break;
      }

      // Hibernate
    }
  }

  private processRemoteDebugCommandPart8(command: IRemoteDebugCommand): void {
    switch (command.command) {
      case RemoteDebugCommand.SetHibernate: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetHibernate);
        if (valid && parsedData) {
          const rawId = parsedData._hid ?? parsedData.id;
          if (!rawId) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] SetHibernate: no _hid/id provided for HS element', parsedData);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No _hid or id provided' });
            break;
          }
          const app = this.resolveApp();
          if (!app) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
            break;
          }
          const appView = app as unknown as BaseView<ViewState>;
          const resolved = this.resolveViewByIdOrHid(rawId, appView);
          if (resolved) {
            resolved.view.hibernateView();
            // Send success response so MCP client doesn't timeout
            this.sendDebugResponse(RemoteDebugCommand.SetHibernate, { success: true, _hid: resolved._hid });
          } else {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Node not found' });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] SetHibernate: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }

      // WakeUp
      case RemoteDebugCommand.SetWakeUp: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetWakeUp);
        if (valid && parsedData) {
          const rawId = parsedData._hid ?? parsedData.id;
          if (!rawId) {
            if (__REMOTE_LOGGING__) {
              console.error('[RemoteDebug] SetWakeUp: no _hid/id provided for HS element', parsedData);
            }
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'No _hid or id provided' });
            break;
          }
          const app = this.resolveApp();
          if (!app) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'App not available' });
            break;
          }
          const appView = app as unknown as BaseView<ViewState>;
          const resolved = this.resolveViewByIdOrHid(rawId, appView);
          if (resolved) {
            resolved.view.wakeView();
            // Send success response so MCP client doesn't timeout
            this.sendDebugResponse(RemoteDebugCommand.SetWakeUp, { success: true, _hid: resolved._hid });
          } else {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Node not found' });
          }
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] SetWakeUp: invalid or missing payload', command);
          }
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }

      // Send Key Event (ECP-style key injection into the Roku input manager)
      case RemoteDebugCommand.SendKeyEvent: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SendKeyEvent);
        if (valid && parsedData) {
          const inputManager = GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] as { onKeyEvent(key: string, pressed: boolean): boolean } | undefined;
          inputManager?.onKeyEvent(parsedData.key, parsedData.pressed);
          this.sendDebugResponse(RemoteDebugCommand.SendKeyEvent, { success: !!inputManager, key: parsedData.key, pressed: parsedData.pressed });
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }
      case RemoteDebugCommand.SendTouchSequence: {
        const correlationId = command.id;
        const sendSequenceResponse = (data: RemoteDebugResponsePayloadMap[RemoteDebugCommand.SendTouchSequence]) => {
          this.sendDebugResponseWithId(RemoteDebugCommand.SendTouchSequence, data, correlationId);
        };
        const { payload: parsedData, valid, violations } = parseAndValidateRequest(command, RemoteDebugCommand.SendTouchSequence);
        if (!valid || !parsedData) {
          sendSequenceResponse({
            success: false,
            error: violations.length > 0 ? violations.join('; ') : 'Invalid or missing payload',
          });
          break;
        }

        const inputAdapterManager = AppUtils.resolve<IInputAdapterManager>('inputAdapterManager', false);
        const touchAdapter = inputAdapterManager?.getAdapter<DebugTouchInputAdapter>('touch');
        const hasTouchSink = !!touchAdapter?.handleNativeTouchEvent;
        if (!hasTouchSink) {
          sendSequenceResponse({
            success: false,
            error: 'No touch input adapter is registered for this runtime',
          });
          break;
        }

        const pointerId = parsedData.pointerId ?? 0;
        const pointerType = parsedData.pointerType ?? 'touch';
        const sequenceStartedAt = HsDate.now();
        const sequenceState = { failed: false, dispatchedEvents: 0 };
        const dispatchTouchEvent = (event: typeof parsedData.events[number], eventIndex: number): void => {
          if (sequenceState.failed) return;
          const timestamp = sequenceStartedAt + event.atMs;
          try {
            touchAdapter!.handleNativeTouchEvent({
              phase: event.phase,
              sceneX: event.x,
              sceneY: event.y,
              pointerId,
              pointerType,
              timestamp,
            });
          } catch (error) {
            sequenceState.failed = true;
            this.sendDebugResponseWithId(
              RemoteDebugCommand.SetError,
              { error: serializeCaughtError(error) },
              correlationId
            );
            return;
          }

          sequenceState.dispatchedEvents++;
          if (eventIndex === parsedData.events.length - 1) {
            sendSequenceResponse({
              success: true,
              dispatchedEvents: sequenceState.dispatchedEvents,
              durationMs: parsedData.events[parsedData.events.length - 1].atMs,
              coordinateSpace: 'scene',
            });
          }
        };
        for (let eventIndex = 0; eventIndex < parsedData.events.length; eventIndex++) {
          const event = parsedData.events[eventIndex];
          if (event.atMs === 0) {
            dispatchTouchEvent(event, eventIndex);
          } else {
            setTimeout(() => dispatchTouchEvent(event, eventIndex), event.atMs);
          }
        }
        break;
      }
      case RemoteDebugCommand.SetKeyEventNotifications: {
        try {
          const payload = typeof command.message === 'string' ? JSON.parse(command.message) : command.message;
          const enabled = (payload as { enabled?: boolean })?.enabled ?? false;
          const recorder = (payload as { recorder?: string })?.recorder;
          const support = this.getKeyEventNotificationSupport(recorder);
          this.setKeyEventNotificationsEnabled(enabled && support.supported);
          this.sendDebugResponse(RemoteDebugCommand.SetKeyEventNotifications, {
            success: true,
            enabled: enabled && support.supported,
            ...(recorder === 'cv' || recorder === 'screen' ? { recorder } : {}),
            ...support,
          });
        } catch {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid payload' });
        }
        break;
      }

      // Simulate Key Event
      case RemoteDebugCommand.SimulateKeyEvent: {
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SimulateKeyEvent);
        if (valid && parsedData) {
          const dataType = parsedData.type;
          const data = parsedData.data;

          if (dataType === 'id') {
            simulatePressOKById(data as string, this.app.rootView!);
          } else if (dataType === 'coordinates') {
            const coords = data as { x: number; y: number };
            simulatePressOKByCoordinates(coords.x, coords.y, this.app.rootView!);
          }
          stopHighlighting();
          // Send success response so MCP client doesn't timeout
          this.sendDebugResponse(RemoteDebugCommand.SimulateKeyEvent, { success: true, type: dataType });
        } else {
          this.sendDebugResponse(RemoteDebugCommand.SetError, { error: 'Invalid or missing payload' });
        }
        break;
      }

      // Scene Overflow
      case RemoteDebugCommand.SetSceneOverflow: {
        if (AppUtils.getPlatform() !== PlatformType.Web) {
          return;
        }
        const { payload: parsedData, valid } = parseAndValidateRequest(command, RemoteDebugCommand.SetSceneOverflow);
        if (valid && parsedData) {
          try {
            const scene: { div: HTMLElement } | undefined = GetGlobalAA().scene;
            if (scene) {
              scene.div.style.overflow = parsedData.value ? 'visible' : 'hidden';
            }
            this.sendDebugResponse(RemoteDebugCommand.SetSceneOverflow, { success: true });
          } catch (e) {
            this.sendDebugResponse(RemoteDebugCommand.SetError, { error: serializeCaughtError(e) });
          }
        }
        break;
      }
      //default - delegate hosannaCommand-style strings (printHSTree, printSGTree, etc.) to BaseApp
      default: {
        const cmdStr = String(command.command ?? '');
        const hosannaCommands = [
          'showFocusedHSNode',
          'showFocusedSGNode',
          'restoreLostFocus',
          'printHSTree',
          'printSGTree',
          'printCVTree',
          'toggleFocusDebug',
          'printFullTree',
          'printPoolStats',
          'printViewsWithErrors',
          'focusRoot',
          'dumpAppState',
          'clearViewsWithErrors',
        ];
        if (hosannaCommands.indexOf(cmdStr) >= 0) {
          this.app.executeHosannaCommand(cmdStr);
        } else {
          if (__REMOTE_LOGGING__) {
            console.error('Unknown debug command', command);
          }
        }
        break;
      }
    }
  }


  /**
   * Sends a JSON message over the WebSocket.
   * Automatically includes minExtensionVersion with every command.
   */
  protected send(data: JsonData) {
    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebug] send() called with command:', data?.command, 'id:', data?.id);
    }
    try {
      if (!this.wsClient) {
        if (__REMOTE_LOGGING__) {
          console.warn('[RemoteDebugger] send called before socket initialized');
        }
        return;
      }

      if (!this.isConnected) {
        if (__REMOTE_LOGGING__) {
          console.warn('[RemoteDebugger] Not connected, cannot dispatch data', data);
        }
        return;
      }

      // Include minExtensionVersion with every command
      const commandWithVersion = {
        ...data,
        minExtensionVersion: minExtensionVersion,
      };

      const message = JSON.stringify(commandWithVersion);
      if (__REMOTE_LOGGING__) {
        console.debug('[RemoteDebug] Sending message via WebSocket:', message.substring(0, 200));
      }
      this.wsClient.send = [message];
    } catch (e) {
      if (__REMOTE_LOGGING__) {
        console.error('[RemoteDebugger] Failed to send message', { error: e, command: data.command });
      }
    }
  }

  /**
   * Sends a debug response back to the remote debugger.
   * @param command - The command type being responded to.
   * @param data - The response data payload (typed per command).
   */
  protected sendDebugResponse<T extends keyof RemoteDebugResponsePayloadMap>(
    command: T,
    data: RemoteDebugResponsePayloadMap[T]
  ) {
    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebug] sendDebugResponse called for command:', command);
    }
    if (__DEV__) {
      validateOutboundResponse(command as RemoteDebugCommand, data);
    }
    const wirePayload = this.buildDebugResponseWirePayload(command, data);
    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebug] wirePayload built, id:', wirePayload?.id, 'calling send()');
    }
    this.send(wirePayload);
    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebug] send() returned');
    }
  }

  /**
   * Sends a response with an explicit correlation id after deferred work has
   * outlived the inbound command dispatch scope.
   */
  protected sendDebugResponseWithId<T extends keyof RemoteDebugResponsePayloadMap>(
    command: T,
    data: RemoteDebugResponsePayloadMap[T],
    requestId: string | undefined
  ): void {
    if (!requestId) {
      this.sendDebugResponse(command, data);
      return;
    }
    if (__DEV__) {
      validateOutboundResponse(command as RemoteDebugCommand, data);
    }
    const payload = this.buildDebugResponseWirePayload(command, data);
    this.send({ ...payload, id: requestId });
  }

  /**
   * Exposes the configured app for subclasses that extend remote debug behavior (e.g. MCP correlation).
   */
  protected getAppForRemoteDebug(): BaseApp | undefined {
    return this.app;
  }

  /**
   * Builds the wire payload for a debug response. Subclasses may override to add fields (e.g. request `id`).
   */
  protected buildDebugResponseWirePayload<T extends keyof RemoteDebugResponsePayloadMap>(
    command: T,
    data: RemoteDebugResponsePayloadMap[T]
  ): JsonData {
    return {
      command: command,
      message: JSON.stringify(data),
    };
  }

  sendExternalDebugResponse<T extends keyof RemoteDebugResponsePayloadMap>(
    command: T,
    data: RemoteDebugResponsePayloadMap[T]
  ) {
    this.send({
      command: command,
      message: JSON.stringify(data),
    });
  }

  /********** WebSocket Client ********** */

  /**
   * If the user encounters the error "Handshake error. expect 101 but received 400" when trying to connect a device to the socket, they need to update the WebSocketClient.brs function ws._generate_sec_ws_key as follows:
   *
   * function ws._generate_sec_ws_key() as string
   *
   *     ba = createObject("roByteArray")
   *
   *     for i = 0 to 15 ' Generate 16 random bytes
   *
   *         ba.push(rnd(256) - 1) ' Random byte (0-255)
   *
   *     end for
   *
   *     return ba.toBase64String()
   *
   * end function
   *
   * This update ensures the proper generation of a secure WebSocket key, as we require a 16-character connection instead of a 20-character one.
   */

  /**
   * Called when WebSocket is opened.
   */
  private onWsOpen(event: IROSGNodeEvent<JsonData>) {
    const protocol = event.getData()?.protocol;
    if (__REMOTE_LOGGING__) {
      console.debug('WebSocket opened');
    }
    this.isConnected = true;
    this.reconnectAttempts = 0; // Reset reconnect attempts on open
    if (protocol) {
      if (__REMOTE_LOGGING__) {
        console.debug(' Protocol:', protocol);
      }
    }

    for (const listener of this.connectionOpenListeners) {
      try {
        listener();
      } catch (e) {
        if (__REMOTE_LOGGING__) {
          console.warn('[RemoteDebugger] connectionOpen listener error', e);
        }
      }
    }

    // Notify the debugger extension that this app is connected and ready
    // Include appId and appName so the extension can identify and request the tree
    this.sendDebugResponse(RemoteDebugCommand.RokuConnected, {
      appId: this.getEffectiveAppId(),
      appName: this.getAppName(),
      testRunId: this.getTestRunId(),
      assignedPort: this.assignedPort,
      timestamp: new HsDate().toISOString(),
      sourcePath: hs_getBuildData()?.sourcePath ?? '',
    });
  }

  /**
   * Called when WebSocket is closed.
   */
  private onWsClose(event: IROSGNodeEvent<string>) {
    if (__REMOTE_LOGGING__) {
      console.debug('WebSocket closed');
    }
    this.isConnected = false;
    this.setKeyEventNotificationsEnabled(false);

    if (this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS && this.wsClient) {
      if (__REMOTE_LOGGING__) {
        console.debug(`[RemoteDebugger] Attempting to reconnect (attempt ${this.reconnectAttempts + 1}/${MAX_RECONNECT_ATTEMPTS})...`);
      }
      this.wsClient.open = this.debugUrl;
      this.reconnectAttempts++;
    } else if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      if (__REMOTE_LOGGING__) {
        console.warn('[RemoteDebugger] Maximum reconnection attempts (5) reached. Stopping reconnection attempts.');
      }
    }
  }

  /**
   * Called when a message is received on the WebSocket.
   */
  private onWsMessage(event: IROSGNodeEvent<JsonData>) {
    let eventData: unknown;
    try {
      eventData = event.getData();
    } catch (getDataErr) {
      if (__REMOTE_LOGGING__) {
        console.error('[RemoteDebug] Failed in getData:', getDataErr);
      }
      return;
    }

    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebug] onWsMessage received eventData:', JSON.stringify(eventData));
    }

    if (!isDebugRecord(eventData)) {
      if (__REMOTE_LOGGING__) {
        console.warn('[RemoteDebug] Received empty WebSocket message');
      }
      return;
    }

    // Try to extract the command data. Two formats are supported:
    // 1. MCP/direct format: { id, command, message?, appId } - command at top level
    // 2. Legacy format: { message: "<JSON string>" } - command wrapped in message field
    let data: Record<string, unknown> | undefined;

    // Check for MCP/direct format first (command at top level)
    const topLevelCommand = eventData.command;
    if (__REMOTE_LOGGING__) {
      console.debug('[RemoteDebug] topLevelCommand:', topLevelCommand);
    }

    if (topLevelCommand) {
      if (__REMOTE_LOGGING__) {
        console.debug('[RemoteDebug] Using MCP/direct format');
      }
      data = eventData;
    } else {
      // Try legacy format: message field contains JSON string
      let message: unknown;
      try {
        message = eventData.message;
        if (__REMOTE_LOGGING__) {
          console.debug('[RemoteDebug] Legacy format message field:', typeof message, typeof message === 'string' ? message.substring(0, 100) : 'null');
        }
      } catch (msgErr) {
        if (__REMOTE_LOGGING__) {
          console.error('[RemoteDebug] Failed accessing message:', msgErr);
        }
        return;
      }

      if (message && typeof message === 'string') {
        try {
          // Try to parse as JSON - works for both JS strings and Roku roString
          const parsed: unknown = JSON.parse(message);
          if (isDebugRecord(parsed)) data = parsed;
          if (__REMOTE_LOGGING__) {
            console.debug('[RemoteDebug] Parsed legacy message, command:', data?.command);
          }
        } catch (parseErr) {
          if (__REMOTE_LOGGING__) {
            console.error('[RemoteDebug] Failed to parse message JSON', parseErr);
          }
          return;
        }
      }
    }

    if (!data) {
      if (__REMOTE_LOGGING__) {
        console.warn('[RemoteDebug] Received WebSocket message without parseable command, eventData keys:', Object.keys(eventData || {}));
      }
      return;
    }

    try {
      // Handle server responses
      const dataType = data.type;
      if (dataType === 'status') {
        if (__REMOTE_LOGGING__) {
          console.debug('[RemoteDebug] Server status:', data.message);
        }
        return;
      }
      // Handle debug commands
      const dataCommand = data.command;
      if (__REMOTE_LOGGING__) {
        console.debug('[RemoteDebug] Processing command:', dataCommand, 'id:', data.id);
      }
      if (hasDebugCommand(data)) {
        this.app.processRemoteDebugCommand(data);
        if (__REMOTE_LOGGING__) {
          console.debug('[RemoteDebug] Command processed successfully');
        }
      } else {
        if (__REMOTE_LOGGING__) {
          console.warn('[RemoteDebug] Received message without command:', data);
        }
      }
    } catch (processErr) {
      if (__REMOTE_LOGGING__) {
        console.error('[RemoteDebug] Error processing message data', processErr);
      }
    }
  }

  /**
   * Called on WebSocket error.
   */
  private onWsError(event: IROSGNodeEvent<JsonData>) {
    if (__REMOTE_LOGGING__) {
      console.error('-------------------------------------------------');
      console.error('WebSocket connection error occurred');
      console.error('Error event data:', event.getData());
      console.error('Current debug URL:', this.debugUrl);
      console.error('Is connected:', this.isConnected);
      console.error('Reconnect attempts:', this.reconnectAttempts);
      if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
        console.error('Maximum reconnection attempts reached - no more attempts will be made');
      }
      console.error('-------------------------------------------------');
    }
  }
}
