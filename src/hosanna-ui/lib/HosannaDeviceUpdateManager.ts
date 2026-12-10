import {
  DeviceLayoutOrientation,
  Expression,
  IHosannaDevice,
  IHosannaScreenInfo,
  parseDeviceLayoutOrientation,
  parseExpression,
} from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { TextToSpeechManager } from '@hs-src/hosanna-bridge-lib/TextToSpeechManager';
import {
  HosannaMemoryPressureLevel,
  HosannaMemoryPressureReport,
  HosannaMemoryPressureScope,
  HosannaMemoryPressureSource,
  IHosannaMemoryPressureManager,
} from '@hs-src/hosanna-bridge-lib/memory-pressure';
import {
  copyHosannaScreenInfo,
  syncHosannaDeviceLayoutInfo,
} from '@hs-src/hosanna-bridge-targets/common/device/HosannaDeviceLayoutInfo';
import { SharedDeeplinkInfo } from '@hs-src/hosanna-ui/deeplinking/SharedDeeplinkInfo';
import {
  ISystemDeviceInfoEventData,
  ISystemEvent,
} from '@hs-src/hosanna-ui/hosanna-api';
import { HosannaDeviceMetricsChangeReason } from './device-metrics-api';
import { HosannaOrientationChangeSource } from './orientation/orientation-api';

export type HosannaDesignResolutionUpdateReason =
  'orientation'
  | 'viewport'
  | 'safe-area'
  | 'display-mode'
  | 'display-setup'
  | 'hinge'
  | 'device'
  | 'resolution'
  | 'unknown';

export interface IHosannaCurrentDesignResolution {
  width?: number;
  height?: number;
  resolution?: string;

  reason?: HosannaDesignResolutionUpdateReason;
  source?: HosannaOrientationChangeSource | 'roku-scene' | 'native';

  orientation?: DeviceLayoutOrientation | string;
  expression?: Expression | string;
  formFactor?: string;
  devicePreset?: string;

  designWidth?: number;
  designHeight?: number;
  dpi?: number;

  screenInfo?: IHosannaScreenInfo;
}

interface NormalizedHosannaCurrentDesignResolution {
  width?: number;
  height?: number;
  resolution?: string;
  reason: HosannaDesignResolutionUpdateReason;
  source?: IHosannaCurrentDesignResolution['source'];
  orientation?: DeviceLayoutOrientation;
  expression?: Expression;
  formFactor?: string;
  devicePreset?: string;
  designWidth?: number;
  designHeight?: number;
  dpi?: number;
  screenInfo?: IHosannaScreenInfo;
}

export interface IHosannaNetworkInfo {
  revision: number;
  internetStatus?: boolean;
  linkStatus?: boolean;
  connectionInfo?: unknown;
  connectionType?: string;
  ipAddrs?: unknown;
  externalIp?: string;
  applyDeviceInfo(data: Record<string, unknown>): boolean;
}

export interface IHosannaDeviceCapabilities {
  revision: number;
  rawDeviceInfo: Record<string, unknown>;
  audioGuideEnabled?: boolean;
  textToSpeechEnabled?: boolean;
  appFocused?: boolean;
  exitedScreensaver?: boolean;
  generalMemoryLevel?: string;
  audioCodecCapabilityChanged?: boolean;
  videoCodecCapabilityChanged?: boolean;
  captionMode?: string;
  validClock?: boolean;
  applyDeviceInfo(data: Record<string, unknown>): boolean;
}

export interface HosannaDeviceInfoUpdateResult {
  networkUpdated: boolean;
  capabilitiesUpdated: boolean;
}

export interface HosannaDesignResolutionUpdateResult {
  layoutChanged: boolean;
  reason: HosannaDesignResolutionUpdateReason;
  reasons: HosannaDeviceMetricsChangeReason[];
  orientationChanged: boolean;
}

export interface IHosannaDeviceUpdateManager {
  onSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): HosannaDeviceInfoUpdateResult;
  applyCurrentDesignResolution(update: IHosannaCurrentDesignResolution | undefined): HosannaDesignResolutionUpdateResult;
}

const NETWORK_KEYS: Record<string, boolean> = {
  internetStatus: true,
  linkStatus: true,
  connectionInfo: true,
  connectionType: true,
  ipAddrs: true,
  externalIp: true,
};

const DEVICE_INFO_EVENT_META_KEYS: Record<string, boolean> = {
  mediaType: true,
  contentId: true,
  memoryPressureDeliveryId: true,
};

const RECENT_MEMORY_PRESSURE_DELIVERY_LIMIT = 32;

export class HosannaNetworkInfo implements IHosannaNetworkInfo {
  revision = 0;
  internetStatus?: boolean;
  linkStatus?: boolean;
  connectionInfo?: unknown;
  connectionType?: string;
  ipAddrs?: unknown;
  externalIp?: string;

  applyDeviceInfo(data: Record<string, unknown>): boolean {
    let hasNetworkUpdate = false;

    if (typeof data.internetStatus === 'boolean') {
      this.internetStatus = data.internetStatus;
      hasNetworkUpdate = true;
    }
    if (typeof data.linkStatus === 'boolean') {
      this.linkStatus = data.linkStatus;
      hasNetworkUpdate = true;
    }
    if (data.connectionInfo !== undefined) {
      this.connectionInfo = data.connectionInfo;
      hasNetworkUpdate = true;
    }
    if (typeof data.connectionType === 'string') {
      this.connectionType = data.connectionType;
      hasNetworkUpdate = true;
    }
    if (data.ipAddrs !== undefined) {
      this.ipAddrs = data.ipAddrs;
      hasNetworkUpdate = true;
    }
    if (typeof data.externalIp === 'string') {
      this.externalIp = data.externalIp;
      hasNetworkUpdate = true;
    }

    if (hasNetworkUpdate) {
      this.revision += 1;
    }
    return hasNetworkUpdate;
  }
}

export class HosannaDeviceCapabilities implements IHosannaDeviceCapabilities {
  revision = 0;
  rawDeviceInfo: Record<string, unknown> = {};
  audioGuideEnabled?: boolean;
  textToSpeechEnabled?: boolean;
  appFocused?: boolean;
  exitedScreensaver?: boolean;
  generalMemoryLevel?: string;
  audioCodecCapabilityChanged?: boolean;
  videoCodecCapabilityChanged?: boolean;
  captionMode?: string;
  validClock?: boolean;

  applyDeviceInfo(data: Record<string, unknown>): boolean {
    let hasCapabilityUpdate = false;
    for (const key of Object.keys(data)) {
      if (NETWORK_KEYS[key] === true || DEVICE_INFO_EVENT_META_KEYS[key] === true) {
        continue;
      }
      this.rawDeviceInfo[key] = data[key];
      hasCapabilityUpdate = true;
    }

    if (typeof data.audioGuideEnabled === 'boolean') {
      this.audioGuideEnabled = data.audioGuideEnabled;
    }
    if (typeof data.textToSpeechEnabled === 'boolean') {
      this.textToSpeechEnabled = data.textToSpeechEnabled;
    }
    if (typeof data.appFocused === 'boolean') {
      this.appFocused = data.appFocused;
    }
    if (typeof data.exitedScreensaver === 'boolean') {
      this.exitedScreensaver = data.exitedScreensaver;
    }
    if (typeof data.generalMemoryLevel === 'string') {
      this.generalMemoryLevel = data.generalMemoryLevel;
    }
    if (typeof data.audioCodecCapabilityChanged === 'boolean') {
      this.audioCodecCapabilityChanged = data.audioCodecCapabilityChanged;
    }
    if (typeof data.videoCodecCapabilityChanged === 'boolean') {
      this.videoCodecCapabilityChanged = data.videoCodecCapabilityChanged;
    }
    if (typeof data.captionMode === 'string') {
      this.captionMode = data.captionMode;
    }
    if (typeof data.validClock === 'boolean') {
      this.validClock = data.validClock;
    }

    if (hasCapabilityUpdate) {
      this.revision += 1;
    }
    return hasCapabilityUpdate;
  }
}

export class HosannaDeviceUpdateManager implements IHosannaDeviceUpdateManager {
  @inject({ eager: true }) private hosannaDevice!: IHosannaDevice;
  @inject({ eager: true }) private networkInfo!: IHosannaNetworkInfo;
  @inject({ eager: true }) private deviceCapabilities!: IHosannaDeviceCapabilities;
  @inject({ eager: true }) private sharedDeeplinkInfo!: SharedDeeplinkInfo;
  @inject({ eager: true }) private textToSpeechManager!: TextToSpeechManager;
  @inject({ eager: true }) private memoryPressureManager!: IHosannaMemoryPressureManager;
  private recentMemoryPressureDeliveryIds: string[] = [];

  onSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): HosannaDeviceInfoUpdateResult {
    const data = normalizeSystemDeviceInfoEventData(event);
    const networkUpdated = this.networkInfo.applyDeviceInfo(data);
    const capabilitiesUpdated = this.deviceCapabilities.applyDeviceInfo(data);

    const memoryPressure = readMemoryPressureReport(data);
    if (memoryPressure !== undefined && this.acceptMemoryPressureDelivery(data.memoryPressureDeliveryId)) {
      this.memoryPressureManager.report(memoryPressure);
    }

    if (typeof data.mediaType === 'string' && data.mediaType.length > 0) {
      console.info('Received System event, and considering it a deeplink event, due to mediaType being set');
      this.sharedDeeplinkInfo.configure(data as ISystemDeviceInfoEventData);
    }

    const textToSpeechEnabled = readTextToSpeechEnabled(data);
    if (textToSpeechEnabled !== undefined) {
      this.textToSpeechManager.setEnabled(textToSpeechEnabled);
    }

    return { networkUpdated, capabilitiesUpdated };
  }

  private acceptMemoryPressureDelivery(value: unknown): boolean {
    if (typeof value !== 'string' || value.length === 0) {
      return true;
    }
    if (this.recentMemoryPressureDeliveryIds.indexOf(value) >= 0) {
      return false;
    }
    this.recentMemoryPressureDeliveryIds.push(value);
    if (this.recentMemoryPressureDeliveryIds.length > RECENT_MEMORY_PRESSURE_DELIVERY_LIMIT) {
      this.recentMemoryPressureDeliveryIds.shift();
    }
    return true;
  }

  applyCurrentDesignResolution(update: IHosannaCurrentDesignResolution | undefined): HosannaDesignResolutionUpdateResult {
    const device = this.hosannaDevice;
    const previousOrientation = device.deviceLayoutOrientation;
    const normalized = normalizeCurrentDesignResolution(update);

    if (normalized.expression !== undefined) {
      device.expression = normalized.expression;
    }
    if (normalized.orientation !== undefined) {
      device.deviceLayoutOrientation = normalized.orientation;
    }
    if (normalized.devicePreset !== undefined) {
      device.devicePreset = normalized.devicePreset;
    }
    if (normalized.dpi !== undefined) {
      device.deviceDpi = normalized.dpi;
    }
    if (normalized.designWidth !== undefined) {
      device.resolutionInfo.width = normalized.designWidth;
    }
    if (normalized.designHeight !== undefined) {
      device.resolutionInfo.height = normalized.designHeight;
    }
    if (normalized.resolution !== undefined) {
      device.resolutionInfo.suffix = normalized.resolution.toLowerCase();
    }
    if (normalized.screenInfo !== undefined) {
      copyHosannaScreenInfo(device.screenInfo, normalized.screenInfo);
    } else if (normalized.designWidth !== undefined && normalized.designHeight !== undefined) {
      copyHosannaScreenInfo(device.screenInfo, {
        viewportWidth: normalized.designWidth,
        viewportHeight: normalized.designHeight,
        screenWidth: normalized.designWidth,
        screenHeight: normalized.designHeight,
        devicePixelRatio: device.screenInfo.devicePixelRatio,
        safeAreaInsets: device.screenInfo.safeAreaInsets,
      });
    }

    const layoutChanged = syncHosannaDeviceLayoutInfo(device);
    return {
      layoutChanged,
      reason: normalized.reason,
      reasons: [mapDesignResolutionReason(normalized.reason)],
      orientationChanged: previousOrientation !== device.deviceLayoutOrientation,
    };
  }
}

export function publishHosannaCurrentDesignResolution(update: IHosannaCurrentDesignResolution): void {
  try {
    const scene = GetGlobalAA()?.scene as { currentDesignResolution?: IHosannaCurrentDesignResolution } | undefined;
    if (scene) {
      scene.currentDesignResolution = update;
      return;
    }
    AppUtils.resolve<IHosannaDeviceUpdateHost>('app', false)?.onCurrentDesignResolutionChanged(update);
  } catch {
    // App or scene may not be registered yet during bootstrap.
  }
}

export interface IHosannaDeviceUpdateHost {
  onCurrentDesignResolutionChanged(update: IHosannaCurrentDesignResolution | undefined): void;
}

export function normalizeSystemDeviceInfoEventData(
  event: ISystemEvent<ISystemDeviceInfoEventData>
): Record<string, unknown> {
  const eventWithInfo = event as unknown as {
    data?: unknown;
    GetInfo?: () => unknown;
    getInfo?: () => unknown;
  };
  const info = safeCallInfo(eventWithInfo.GetInfo) ?? safeCallInfo(eventWithInfo.getInfo);
  const data = isRecord(eventWithInfo.data) ? eventWithInfo.data : {};
  return isRecord(info) ? { ...info, ...data } : { ...data };
}

function normalizeCurrentDesignResolution(
  update: IHosannaCurrentDesignResolution | undefined
): NormalizedHosannaCurrentDesignResolution {
  const designWidth = readPositiveNumber(update?.designWidth) ?? readPositiveNumber(update?.width);
  const designHeight = readPositiveNumber(update?.designHeight) ?? readPositiveNumber(update?.height);
  const expression = typeof update?.expression === 'string'
    ? parseExpression(update.expression)
    : update?.expression;
  const orientation = parseDeviceLayoutOrientation(update?.orientation);
  return {
    ...update,
    reason: update?.reason ?? 'resolution',
    expression,
    orientation,
    designWidth,
    designHeight,
    dpi: readPositiveNumber(update?.dpi),
    devicePreset: typeof update?.devicePreset === 'string' ? update.devicePreset : undefined,
    resolution: typeof update?.resolution === 'string' ? update.resolution : undefined,
    screenInfo: update?.screenInfo,
  };
}

function mapDesignResolutionReason(reason: HosannaDesignResolutionUpdateReason): HosannaDeviceMetricsChangeReason {
  if (reason === 'display-mode') return 'expression';
  if (reason === 'device') return 'device-preset';
  if (reason === 'unknown') return 'unknown';
  return reason;
}

function readTextToSpeechEnabled(data: Record<string, unknown>): boolean | undefined {
  if (typeof data.textToSpeechEnabled === 'boolean') {
    return data.textToSpeechEnabled;
  }
  if (typeof data.audioGuideEnabled === 'boolean') {
    return data.audioGuideEnabled;
  }
  return undefined;
}

export function readMemoryPressureReport(
  data: Record<string, unknown>
): HosannaMemoryPressureReport | undefined {
  const eventType = typeof data.eventType === 'string' ? data.eventType : undefined;
  const rawLevel = typeof data.generalMemoryLevel === 'string'
    ? data.generalMemoryLevel
    : undefined;
  if (rawLevel === undefined && eventType !== 'lowGeneralMemory') {
    return undefined;
  }

  const level = normalizeMemoryPressureLevel(rawLevel, eventType === 'lowGeneralMemory' ? 'low' : 'unknown');
  const source = normalizeMemoryPressureSource(data.memoryPressureSource);
  const explicitNativeLevel = readNativeMemoryLevel(data.nativeMemoryLevel);
  const nativeLevel = explicitNativeLevel !== undefined ? explicitNativeLevel : rawLevel;
  return {
    level,
    source,
    scope: normalizeMemoryPressureScope(data.memoryPressureScope, source),
    usagePercent: readMemoryUsagePercent(data.memoryUsagePercent),
    nativeLevel,
    simulated: data.simulated === true,
  };
}

export function normalizeMemoryPressureLevel(
  value: unknown,
  fallback: HosannaMemoryPressureLevel = 'unknown'
): HosannaMemoryPressureLevel {
  if (typeof value !== 'string') return fallback;
  switch (value.trim().toLowerCase()) {
    case 'normal':
      return 'normal';
    case 'low':
      return 'low';
    case 'critical':
      return 'critical';
    default:
      return fallback;
  }
}

function normalizeMemoryPressureSource(value: unknown): HosannaMemoryPressureSource {
  switch (value) {
    case 'roku-app-memory':
    case 'roku-general-memory':
    case 'web-emulator':
      return value;
    default:
      return 'unknown';
  }
}

function normalizeMemoryPressureScope(
  value: unknown,
  source: HosannaMemoryPressureSource
): HosannaMemoryPressureScope {
  if (value === 'application' || value === 'system') {
    return value;
  }
  return source === 'roku-general-memory' || source === 'unknown' ? 'system' : 'application';
}

function readMemoryUsagePercent(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function readNativeMemoryLevel(value: unknown): string | number | undefined {
  return typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))
    ? value
    : undefined;
}

function safeCallInfo(fn: (() => unknown) | undefined): unknown {
  if (!fn) return undefined;
  try {
    return fn();
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object';
}

function readPositiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}
