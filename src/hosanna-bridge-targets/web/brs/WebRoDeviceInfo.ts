/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGRODeviceInfo } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { injectFlag } from '@hs-src/hosanna-bridge-core/decorators';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoMessagePort } from './WebRoMessagePort';
import { getWebRoAppManagerTimeSinceLastInput } from './WebRoAppManager';
import type { IWebDeviceEmulationState } from '../device-emulation/WebDeviceEmulationState';
import type {
  DeviceCapabilityId,
  WebDeviceEmulationChange,
  WebDeviceEmulationSnapshot,
  WebDeviceEmulationTrigger,
} from '../device-emulation/web-device-emulation-types';

interface IForcedDeviceInfo {
  CanDecodeAudio?: any;
  CanDecodeVideo?: any;
  EnableAppFocusEvent?: boolean;
  EnableAudioGuideChangedEvent?: boolean;
  EnableCodecCapChangedEvent?: boolean;
  EnableInternetStatusEvent?: boolean;
  EnableLinkStatusEvent?: boolean;
  EnableLowGeneralMemoryEvent?: boolean;
  EnableScreensaverExitedEvent?: boolean;
  ForceInternetStatusCheck?: boolean;
  GetAdvertisingId?: string;
  GetAudioDecodeInfo?: JsonData;
  GetAudioOutputChannel?: string;
  GetCaptionsMode?: string;
  GetCaptionsOption?: string | null;
  GetChannelClientId?: string;
  GetClientTrackingId?: string;
  GetClockFormat?: string;
  GetConnectionInfo?: JsonData;
  GetConnectionType?: string;
  GetCountryCode?: string;
  GetCurrentLocale?: string;
  GetDeviceUniqueId?: string;
  GetDisplayAspectRatio?: string;
  GetDisplayMode?: string;
  GetDisplayProperties?: JsonData;
  GetDisplaySize?: JsonData;
  GetDisplayType?: string;
  GetDrmInfo?: JsonData;
  GetDrmInfoEx?: JsonData;
  GetExternalIp?: string;
  GetFriendlyName?: string;
  GetGeneralMemoryLevel?: string;
  GetGraphicsPlatform?: string;
  GetInternetStatus?: boolean;
  GetIPAddrs?: JsonData;
  GetLinkStatus?: boolean;
  GetModel?: string;
  GetModelDetails?: JsonData;
  GetModelDisplayName?: string;
  GetModelType?: string;
  GetOSVersion?: JsonData;
  GetPreferredCaptionLanguage?: string;
  GetRandomUUID?: string;
  GetRIDA?: string;
  GetSoundEffectsVolume?: number;
  GetSupportedGraphicsResolutions?: JsonData;
  GetTimeZone?: string;
  GetUIResolution?: JsonData;
  GetUserCountryCode?: string;
  GetVersion?: string;
  GetVideoDecodeInfo?: JsonData;
  GetVideoMode?: string;
  IsAdIdTrackingDisabled?: boolean;
  IsAudioGuideEnabled?: boolean;
  IsHDMIConnected?: boolean;
  IsRIDADisabled?: boolean;
  IsStoreDemoMode?: boolean;
  TimeSinceLastKeypress?: number;
}

interface IWebDeviceInfoSnapshot {
  hostname: string;
  online: boolean;
  connectionType: string;
  displayWidth: number;
  displayHeight: number;
  uiWidth: number;
  uiHeight: number;
  locale: string;
  language: string;
  timeZone: string;
  clockFormat: string;
  memoryLevel: string;
}

type DeviceInfoEventKind = 'appFocus' | 'audioGuideChanged' | 'internetStatus' | 'linkStatus';
type WebDeviceInfoFieldCallback = (event: unknown) => void;
type WebDeviceInfoFieldObserver = {
  port?: WebRoMessagePort;
  targetFunction?: WebDeviceInfoFieldCallback;
  infoFields?: string[];
};

const DEFAULT_DESIGN_WIDTH = 1920;
const DEFAULT_DESIGN_HEIGHT = 1080;

function readGlobalAA(): Record<string, unknown> | undefined {
  if (typeof globalThis.GetGlobalAA !== 'function') {
    return undefined;
  }
  try {
    return globalThis.GetGlobalAA() as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function readPositiveNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function sanitizeLocale(locale: string): string {
  return locale.replace('-', '_');
}

function localeToCaptionLanguage(locale: string): string {
  const language = locale.split(/[-_]/)[0]?.toLowerCase();
  const iso6392: Record<string, string> = {
    en: 'eng',
    es: 'spa',
    fr: 'fra',
    de: 'deu',
    it: 'ita',
    ja: 'jpn',
    ko: 'kor',
    pt: 'por',
    zh: 'zho',
  };
  return iso6392[language] ?? language ?? '';
}

function resolutionName(width: number, height: number): string {
  if (width >= 3840 || height >= 2160) return 'UHD';
  if (width >= 1920 || height >= 1080) return 'FHD';
  if (width >= 1280 || height >= 720) return 'HD';
  return 'SD';
}

// Roku graphics modes describe the device, independently of the manifest's
// Scene dimensions and the CSS scale of the browser window.
const graphicsModes = [
  { width: 720, height: 480, name: 'SD' },
  { width: 1280, height: 720, name: 'HD' },
  { width: 1920, height: 1080, name: 'FHD' },
];

function presetResolution(presetId?: string) {
  return graphicsModes.find(mode => 'roku' + mode.name.toLowerCase() === presetId);
}

export function videoModeForHeight(height: number): string {
  if (height >= 2160) return '2160p';
  if (height >= 1080) return '1080p';
  if (height >= 720) return '720p';
  return '480p';
}

function contentTypeForFormat(format: any, mediaType: 'audio' | 'video'): string {
  const rawCodec = String(format?.Codec ?? format?.codec ?? format?.MimeType ?? format?.mimeType ?? '').toLowerCase();
  const container = String(format?.Container ?? format?.container ?? '').toLowerCase();
  const mimeType = rawCodec.includes('/') ? rawCodec : undefined;
  const codecMap: Record<string, string> = {
    aac: 'mp4a.40.2',
    mp4a: 'mp4a.40.2',
    h264: 'avc1.42E01E',
    avc: 'avc1.42E01E',
    avc1: 'avc1.42E01E',
    hevc: 'hvc1.1.6.L93.B0',
    h265: 'hvc1.1.6.L93.B0',
    vp9: 'vp09.00.10.08',
  };
  const codec = codecMap[rawCodec] ?? rawCodec;
  if (mimeType) {
    return mimeType;
  }
  if (mediaType === 'audio') {
    const audioContainer = container === 'mp3' || rawCodec === 'mp3' ? 'mpeg' : 'mp4';
    return codec ? `audio/${audioContainer}; codecs="${codec}"` : `audio/${audioContainer}`;
  }
  const videoContainer = container === 'webm' || rawCodec === 'vp9' ? 'webm' : 'mp4';
  return codec ? `video/${videoContainer}; codecs="${codec}"` : `video/${videoContainer}`;
}

function canPlay(mediaType: 'audio' | 'video', format: any): { result: boolean; confidence: string; contentType: string } {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return { result: false, confidence: '', contentType: '' };
  }
  const element = document.createElement(mediaType);
  if (typeof element.canPlayType !== 'function') {
    return { result: false, confidence: '', contentType: '' };
  }
  const contentType = contentTypeForFormat(format, mediaType);
  const confidence = element.canPlayType(contentType);
  return {
    result: confidence === 'probably' || confidence === 'maybe',
    confidence,
    contentType,
  };
}

function readStableStorageId(key: string): string {
  try {
    const storage = globalThis.localStorage;
    const existing = storage?.getItem(key);
    if (existing) return existing;
    const id = getRandomUuid();
    storage?.setItem(key, id);
    return id;
  } catch {
    return '';
  }
}

function getRandomUuid(): string {
  if (typeof (globalThis as any).hs_GetRandomUUID === 'function') {
    return (globalThis as any).hs_GetRandomUUID();
  }
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export class WebRoDeviceInfo extends WebBrsComponent implements ISGRODeviceInfo {
  private captionsMode: string = 'Off';
  private port?: WebRoMessagePort;
  private appFocusEventsEnabled = false;
  private audioGuideEventsEnabled = false;
  private internetStatusEventsEnabled = false;
  private linkStatusEventsEnabled = false;
  private lowGeneralMemoryEventsEnabled = false;
  private fieldState: Record<string, unknown> = {};
  private readonly fieldObservers: Record<string, WebDeviceInfoFieldObserver[]> = {};
  private emulationState?: IWebDeviceEmulationState;
  private removeEmulationStateListener?: () => void;
  private removeEmulationTriggerListener?: () => void;
  private readonly onWindowFocus = () => this.pushDeviceInfoEvent('appFocus', { appFocused: true });
  private readonly onWindowBlur = () => this.pushDeviceInfoEvent('appFocus', { appFocused: false });
  private readonly onVisibilityChange = () => this.pushDeviceInfoEvent('appFocus', { appFocused: !document.hidden });
  private readonly onOnline = () => {
    this.pushDeviceInfoEvent('internetStatus', { internetStatus: true });
    this.pushDeviceInfoEvent('linkStatus', { linkStatus: true });
  };
  private readonly onOffline = () => {
    this.pushDeviceInfoEvent('internetStatus', { internetStatus: false });
    this.pushDeviceInfoEvent('linkStatus', { linkStatus: false });
  };

  @injectFlag('device.forcedDeviceInfo') private configuredDeviceInfo?: IForcedDeviceInfo;

  // Standalone channels have no Hosanna IoC container. Their overrides are
  // local to this instance, never stored in the shared flag decorator.
  get forcedDeviceInfo(): IForcedDeviceInfo | undefined {
    return this.overrides ?? this.configuredDeviceInfo;
  }

  set forcedDeviceInfo(value: IForcedDeviceInfo | undefined) {
    this.overrides = value;
  }

  _isAudioGuideEnabled = false;

  constructor(emulationState?: IWebDeviceEmulationState, private overrides?: IForcedDeviceInfo) {
    super('roDeviceInfo');
    this.emulationState = emulationState ?? this.resolveEmulationState();
    this.removeEmulationStateListener = this.emulationState?.addListener((change) => {
      this.onEmulationStateChanged(change);
    });
    this.removeEmulationTriggerListener = this.emulationState?.addTriggerListener((trigger, snapshot) => {
      this.onEmulationTrigger(trigger, snapshot);
    });
  }

  private getSnapshot(): IWebDeviceInfoSnapshot {
    const emulated = this.emulationState?.getSnapshot();
    const aa = readGlobalAA();
    const screenInfo = aa?.__hs_screen_info as { screenWidth?: number; screenHeight?: number; viewportWidth?: number; viewportHeight?: number } | undefined;
    const screenObject = typeof window !== 'undefined' ? window.screen : undefined;
    const uiWidth = readPositiveNumber(aa?.__hs_design_width) ?? DEFAULT_DESIGN_WIDTH;
    const uiHeight = readPositiveNumber(aa?.__hs_design_height) ?? DEFAULT_DESIGN_HEIGHT;
    const display = presetResolution(emulated?.presetId);
    const displayWidth = display?.width ?? readPositiveNumber(screenInfo?.screenWidth) ?? readPositiveNumber(screenInfo?.viewportWidth) ?? readPositiveNumber(screenObject?.width) ?? uiWidth;
    const displayHeight = display?.height ?? readPositiveNumber(screenInfo?.screenHeight) ?? readPositiveNumber(screenInfo?.viewportHeight) ?? readPositiveNumber(screenObject?.height) ?? uiHeight;
    const language = emulated?.identity.locale.replace('_', '-') ?? navigator.languages?.[0] ?? navigator.language ?? 'en-US';
    const resolvedIntl = Intl.DateTimeFormat().resolvedOptions();
    const hourCycle = (resolvedIntl as any).hourCycle;
    const connection = (navigator as any).connection ?? (navigator as any).mozConnection ?? (navigator as any).webkitConnection;
    return {
      hostname: emulated
        ? firstIpAddress(emulated.runtime.network.ipAddrs) ?? ''
        : (globalThis.location?.hostname || '127.0.0.1'),
      online: emulated?.runtime.network.internetReachable ?? navigator.onLine !== false,
      connectionType: emulated
        ? this.normalizeConnectionType(emulated.runtime.network.connectionType)
        : this.normalizeConnectionType(connection?.type ?? connection?.effectiveType),
      displayWidth,
      displayHeight,
      uiWidth,
      uiHeight,
      locale: emulated?.identity.locale ?? sanitizeLocale(resolvedIntl.locale || language),
      language,
      timeZone: emulated?.identity.timeZone ?? (resolvedIntl.timeZone || 'UTC'),
      clockFormat: emulated?.identity.clockFormat ?? (hourCycle === 'h23' || hourCycle === 'h24' ? '24hr' : '12hr'),
      memoryLevel: emulated?.runtime.memory.level ?? this.getBrowserMemoryLevel(),
    };
  }

  private resolveEmulationState(): IWebDeviceEmulationState | undefined {
    return AppUtils.resolveOptional?.<IWebDeviceEmulationState>('webDeviceEmulationState');
  }

  private onEmulationStateChanged(change: WebDeviceEmulationChange): void {
    const previous = change.previous;
    const current = change.snapshot;
    if (!sameNetworkState(previous, current)) {
      this.pushDeviceInfoEvent('internetStatus', { internetStatus: current.runtime.network.internetReachable });
      this.pushDeviceInfoEvent('linkStatus', { linkStatus: current.runtime.network.linkStatus });
    }
    const previousFocused = previous.runtime.lifecycle.state === 'active';
    const currentFocused = current.runtime.lifecycle.state === 'active';
    if (previousFocused !== currentFocused) {
      this.pushDeviceInfoEvent('appFocus', { appFocused: currentFocused });
    }
    if (previous.runtime.accessibility.screenReaderEnabled !== current.runtime.accessibility.screenReaderEnabled) {
      this.pushDeviceInfoEvent('audioGuideChanged', {
        audioGuideEnabled: current.runtime.accessibility.screenReaderEnabled,
      });
    }
    if (previous.runtime.memory.level !== current.runtime.memory.level) {
      // A persistent getter update is not itself a low-memory callback. The
      // bridge sends repeatable pressure triggers through BaseApp.onSystemEvent.
      this.notifyFieldChanges({ generalMemoryLevel: current.runtime.memory.level });
    }
    if (previous.runtime.accessibility.captionsMode !== current.runtime.accessibility.captionsMode) {
      this.notifyFieldChanges({ captionsMode: current.runtime.accessibility.captionsMode });
    }
  }

  private onEmulationTrigger(
    trigger: WebDeviceEmulationTrigger,
    snapshot: WebDeviceEmulationSnapshot,
  ): void {
    if (trigger.type !== 'memoryPressure' || !this.lowGeneralMemoryEventsEnabled ||
      !snapshot.capabilities.memoryPressure.available) return;
    this.port?.pushMessage({
      type: 'roDeviceInfoEvent',
      data: {
        eventType: 'lowGeneralMemory',
        generalMemoryLevel: trigger.level,
        memoryPressureSource: 'web-emulator',
        memoryPressureScope: 'application',
        memoryUsagePercent: snapshot.runtime.memory.usagePercent,
        nativeMemoryLevel: trigger.level,
        simulated: true,
      },
    });
  }

  private normalizeConnectionType(type: unknown): string {
    const normalized = String(type ?? '').toLowerCase();
    if (normalized === 'none') return 'None';
    if (normalized === 'ethernet') return 'Ethernet';
    if (normalized === 'wifi' || normalized === 'wlan') return 'WiFi';
    return 'Unknown';
  }

  private getBrowserMemoryLevel(): string {
    const performanceMemory = (globalThis.performance as any)?.memory;
    if (typeof performanceMemory?.jsHeapSizeLimit === 'number' && typeof performanceMemory?.usedJSHeapSize === 'number') {
      const usedRatio = performanceMemory.usedJSHeapSize / performanceMemory.jsHeapSizeLimit;
      if (usedRatio >= 0.9) return 'Critical';
      if (usedRatio >= 0.75) return 'Low';
      return 'Normal';
    }
    const deviceMemory = (navigator as any).deviceMemory;
    if (typeof deviceMemory === 'number') {
      if (deviceMemory <= 1) return 'Low';
      return 'Normal';
    }
    return 'Unknown';
  }

  private getDisplayAspectRatioFromSnapshot(snapshot: IWebDeviceInfoSnapshot): string {
    const ratio = snapshot.displayWidth / snapshot.displayHeight;
    return Math.abs(ratio - (4 / 3)) < Math.abs(ratio - (16 / 9)) ? '4x3' : '16x9';
  }

  private pushDeviceInfoEvent(kind: DeviceInfoEventKind, data: Record<string, unknown>): void {
    this.notifyFieldChanges(this.expandDeviceInfoEventFields(kind, data));
    if (kind === 'appFocus' && !this.appFocusEventsEnabled) return;
    if (kind === 'audioGuideChanged' && !this.audioGuideEventsEnabled) return;
    if (kind === 'internetStatus' && !this.internetStatusEventsEnabled) return;
    if (kind === 'linkStatus' && !this.linkStatusEventsEnabled) return;
    this.port?.pushMessage({
      type: 'roDeviceInfoEvent',
      data,
    });
  }

  private expandDeviceInfoEventFields(kind: DeviceInfoEventKind, data: Record<string, unknown>): Record<string, unknown> {
    if (kind === 'internetStatus' || kind === 'linkStatus') {
      return {
        ...data,
        connectionType: this.GetConnectionType(),
        connectionInfo: this.GetConnectionInfo(),
        ipAddrs: this.GetIPAddrs(),
      };
    }
    return data;
  }

  private notifyFieldChanges(data: Record<string, unknown>): void {
    for (const [fieldName, value] of Object.entries(data)) {
      if (fieldName === 'eventType' || value === undefined) continue;
      if (this.fieldEquals(this.fieldState[fieldName], value)) continue;
      this.fieldState[fieldName] = value;
      this.notifyFieldObservers(fieldName, value);
    }
  }

  private fieldEquals(left: unknown, right: unknown): boolean {
    if (Object.is(left, right)) return true;
    if ((typeof left !== 'object' || left === null) && !Array.isArray(left)) return false;
    if ((typeof right !== 'object' || right === null) && !Array.isArray(right)) return false;
    try {
      return JSON.stringify(left) === JSON.stringify(right);
    } catch {
      return false;
    }
  }

  private createFieldEvent(fieldName: string, value: unknown, infoFields?: string[]): unknown {
    const info: Record<string, unknown> = {};
    for (const field of infoFields ?? []) {
      info[field] = this.fieldState[field];
    }
    return {
      getData: () => value,
      GetData: () => value,
      getField: () => fieldName,
      GetField: () => fieldName,
      getInfo: () => info,
      GetInfo: () => info,
      getRoSGNode: () => this,
      GetRoSGNode: () => this,
      getNode: () => 'roDeviceInfo',
      GetNode: () => 'roDeviceInfo',
    };
  }

  private notifyFieldObservers(fieldName: string, value: unknown): boolean {
    const observers = this.fieldObservers[fieldName];
    if (!observers || observers.length === 0) return false;
    for (const observer of observers) {
      const event = this.createFieldEvent(fieldName, value, observer.infoFields);
      if (observer.port) {
        observer.port.pushMessage(event);
      } else {
        observer.targetFunction?.(event);
      }
    }
    return true;
  }

  CanDecodeAudio(audio_format: any): any {
    if (this.forcedDeviceInfo?.CanDecodeAudio !== undefined) {
      return this.forcedDeviceInfo.CanDecodeAudio;
    }
    return canPlay('audio', audio_format);
  }

  CanDecodeVideo(video_format: any): any {
    if (this.forcedDeviceInfo?.CanDecodeVideo !== undefined) {
      return this.forcedDeviceInfo.CanDecodeVideo;
    }
    if (this.emulationState?.getSnapshot().presetId) {
      // Offline Roku capability answers, never host playback or EME probes.
      const codec = String(video_format?.Codec ?? video_format?.codec ?? '').toLowerCase();
      const profile = String(video_format?.Profile ?? video_format?.profile ?? '').toLowerCase();
      const level = String(video_format?.Level ?? video_format?.level ?? '');
      const result = (codec === 'h264' && !profile && !level) ||
        (codec === 'hevc' && (!profile || profile === 'main') && (!level || level === '5.1')) ||
        (codec === 'vp9' && (!profile || profile === 'profile 0') && !level);
      return { result };
    }
    return canPlay('video', video_format);
  }

  EnableAppFocusEvent(enable: boolean): void {
    if (this.forcedDeviceInfo?.EnableAppFocusEvent !== undefined) {
      enable = this.forcedDeviceInfo.EnableAppFocusEvent;
    }
    if (this.appFocusEventsEnabled === enable) return;
    this.appFocusEventsEnabled = enable;
    if (this.emulationState) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (enable) {
      window.addEventListener('focus', this.onWindowFocus);
      window.addEventListener('blur', this.onWindowBlur);
      document.addEventListener?.('visibilitychange', this.onVisibilityChange);
      return;
    }
    window.removeEventListener('focus', this.onWindowFocus);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener?.('visibilitychange', this.onVisibilityChange);
  }

  EnableAudioGuideChangedEvent(enable: boolean): void {
    if (this.forcedDeviceInfo?.EnableAudioGuideChangedEvent !== undefined) {
      enable = this.forcedDeviceInfo.EnableAudioGuideChangedEvent;
    }
    this.audioGuideEventsEnabled = enable;
  }

  EnableCodecCapChangedEvent(enable: boolean): void {
    if (this.forcedDeviceInfo?.EnableCodecCapChangedEvent !== undefined) {
      enable = this.forcedDeviceInfo.EnableCodecCapChangedEvent;
    }
    // Browser codec capability changes are not exposed synchronously.
  }

  EnableInternetStatusEvent(enable: boolean): boolean {
    if (this.forcedDeviceInfo?.EnableInternetStatusEvent !== undefined) {
      enable = this.forcedDeviceInfo.EnableInternetStatusEvent;
    }
    if (this.internetStatusEventsEnabled !== enable) {
      this.internetStatusEventsEnabled = enable;
      this.updateNetworkListeners();
    }
    return enable;
  }

  EnableLinkStatusEvent(enable: boolean): boolean {
    if (this.forcedDeviceInfo?.EnableLinkStatusEvent !== undefined) {
      enable = this.forcedDeviceInfo.EnableLinkStatusEvent;
    }
    if (this.linkStatusEventsEnabled !== enable) {
      this.linkStatusEventsEnabled = enable;
      this.updateNetworkListeners();
    }
    return enable;
  }

  private updateNetworkListeners(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('online', this.onOnline);
    window.removeEventListener('offline', this.onOffline);
    if (!this.emulationState && (this.internetStatusEventsEnabled || this.linkStatusEventsEnabled || this.hasNetworkFieldObservers())) {
      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
    }
  }

  private hasNetworkFieldObservers(): boolean {
    return ['internetStatus', 'linkStatus', 'connectionType', 'connectionInfo', 'ipAddrs']
      .some((fieldName) => (this.fieldObservers[fieldName]?.length ?? 0) > 0);
  }

  EnableLowGeneralMemoryEvent(enabled: boolean): void {
    if (this.forcedDeviceInfo?.EnableLowGeneralMemoryEvent !== undefined) {
      enabled = this.forcedDeviceInfo.EnableLowGeneralMemoryEvent;
    }
    this.lowGeneralMemoryEventsEnabled = enabled;
  }

  EnableScreensaverExitedEvent(enable: boolean): void {
    if (this.forcedDeviceInfo?.EnableScreensaverExitedEvent !== undefined) {
      enable = this.forcedDeviceInfo.EnableScreensaverExitedEvent;
    }
    // Browser screensaver state is not exposed to web apps.
  }

  ForceInternetStatusCheck(): boolean {
    if (this.forcedDeviceInfo?.ForceInternetStatusCheck !== undefined) {
      return this.forcedDeviceInfo.ForceInternetStatusCheck;
    }
    return this.GetInternetStatus();
  }

  GetAdvertisingId(): string {
    if (this.forcedDeviceInfo?.GetAdvertisingId !== undefined) {
      return this.forcedDeviceInfo.GetAdvertisingId;
    }
    return '';
  }

  /**
   * @deprecated Use CanDecodeAudio() with an explicit codec format.
   */
  GetAudioDecodeInfo(): any {
    if (this.forcedDeviceInfo?.GetAudioDecodeInfo !== undefined) {
      return this.forcedDeviceInfo.GetAudioDecodeInfo;
    }
    return this.CanDecodeAudio({ Codec: 'aac' });
  }

  GetAudioOutputChannel(): string {
    if (this.forcedDeviceInfo?.GetAudioOutputChannel !== undefined) {
      return this.forcedDeviceInfo.GetAudioOutputChannel;
    }
    return 'Unknown';
  }

  GetClientTrackingId(): string {
    if (this.forcedDeviceInfo?.GetClientTrackingId !== undefined) {
      return this.forcedDeviceInfo.GetClientTrackingId;
    }
    return readStableStorageId('hs.web.deviceInfo.clientTrackingId');
  }

  GetConnectionInfo(): any {
    if (this.forcedDeviceInfo?.GetConnectionInfo !== undefined) {
      return this.forcedDeviceInfo.GetConnectionInfo;
    }
    const snapshot = this.getSnapshot();
    const emulated = this.emulationState?.getSnapshot();
    const ip = emulated ? firstIpAddress(emulated.runtime.network.ipAddrs) : snapshot.hostname;
    return {
      type: snapshot.connectionType,
      ...(ip ? { ip } : {}),
      isConnected: emulated?.runtime.network.linkStatus ?? snapshot.online,
    };
  }

  GetDeviceUniqueId(): string {
    if (this.forcedDeviceInfo?.GetDeviceUniqueId !== undefined) {
      return this.forcedDeviceInfo.GetDeviceUniqueId;
    }
    return readStableStorageId('hs.web.deviceInfo.deviceUniqueId');
  }

  GetDisplayProperties(): any {
    if (this.forcedDeviceInfo?.GetDisplayProperties !== undefined) {
      return this.forcedDeviceInfo.GetDisplayProperties;
    }
    const snapshot = this.getSnapshot();
    return {
      resolution: `${snapshot.displayWidth}x${snapshot.displayHeight}`,
      width: snapshot.displayWidth,
      height: snapshot.displayHeight,
      hdr: this.emulationState?.getSnapshot().runtime.output.hdr ?? false,
      uiResolution: this.GetUIResolution(),
      aspectRatio: this.getDisplayAspectRatioFromSnapshot(snapshot),
    };
  }

  GetDrmInfo(): any {
    if (this.forcedDeviceInfo?.GetDrmInfo !== undefined) {
      return this.forcedDeviceInfo.GetDrmInfo;
    }
    return { playready: false, widevine: false, fairplay: false, known: false };
  }

  GetDrmInfoEx(): any {
    if (this.forcedDeviceInfo?.GetDrmInfoEx !== undefined) {
      return this.forcedDeviceInfo.GetDrmInfoEx;
    }
    // Only reproduce the Ultra's descriptor shape. No key system, licence
    // server, or secure playback capability is available in this simulation.
    if (this.emulationState?.getSnapshot().presetId) return { widevine: {} };
    return { playready: false, widevine: false, fairplay: false, known: false };
  }

  GetExternalIp(): string {
    if (this.forcedDeviceInfo?.GetExternalIp !== undefined) {
      return this.forcedDeviceInfo.GetExternalIp;
    }
    return this.emulationState?.getSnapshot().runtime.network.externalIp ?? '';
  }

  GetGeneralMemoryLevel(): string {
    if (this.forcedDeviceInfo?.GetGeneralMemoryLevel !== undefined) {
      return this.forcedDeviceInfo.GetGeneralMemoryLevel;
    }
    return this.getSnapshot().memoryLevel;
  }

  GetInternetStatus(): boolean {
    if (this.forcedDeviceInfo?.GetInternetStatus !== undefined) {
      return this.forcedDeviceInfo.GetInternetStatus;
    }
    return this.getSnapshot().online;
  }

  GetModelDetails(): any {
    if (this.forcedDeviceInfo?.GetModelDetails !== undefined) {
      return this.forcedDeviceInfo.GetModelDetails;
    }
    return {
      modelName: this.GetModel(),
      modelDisplayName: this.GetModelDisplayName(),
      modelType: this.GetModelType(),
      manufacturer: this.emulationState?.getSnapshot().identity.manufacturer,
      profileId: this.emulationState?.getSnapshot().profileId,
      presetId: this.emulationState?.getSnapshot().presetId,
      browserUserAgent: navigator.userAgent ?? '',
      simulated: true,
    };
  }

  GetSupportedGraphicsResolutions(): any {
    if (this.forcedDeviceInfo?.GetSupportedGraphicsResolutions !== undefined) {
      return this.forcedDeviceInfo.GetSupportedGraphicsResolutions;
    }
    const current = this.GetUIResolution();
    const modes = this.emulationState?.getSnapshot().presetId ? graphicsModes : graphicsModes.slice(1);
    const active = (mode: (typeof graphicsModes)[number]) => mode.width === current.width && mode.height === current.height;
    const supported = modes.some(active) ? modes : [...modes, current];
    return supported.map(mode => ({ ...mode, ui: active(mode), preferred: active(mode) }));
  }

  GetUIResolution(): any {
    if (this.forcedDeviceInfo?.GetUIResolution !== undefined) {
      return this.forcedDeviceInfo.GetUIResolution;
    }
    const display = presetResolution(this.emulationState?.getSnapshot().presetId);
    if (display) return { ...display };
    const snapshot = this.getSnapshot();
    return {
      width: snapshot.uiWidth,
      height: snapshot.uiHeight,
      name: resolutionName(snapshot.uiWidth, snapshot.uiHeight),
    };
  }

  /**
   * @deprecated Use CanDecodeVideo() with an explicit codec format.
   */
  GetVideoDecodeInfo(): any {
    if (this.forcedDeviceInfo?.GetVideoDecodeInfo !== undefined) {
      return this.forcedDeviceInfo.GetVideoDecodeInfo;
    }
    return this.CanDecodeVideo({ Codec: 'h264' });
  }

  GetVideoMode(): string {
    if (this.forcedDeviceInfo?.GetVideoMode !== undefined) {
      return this.forcedDeviceInfo.GetVideoMode;
    }
    const display = presetResolution(this.emulationState?.getSnapshot().presetId);
    return videoModeForHeight(display?.height ?? this.getSnapshot().displayHeight);
  }

  IsAdIdTrackingDisabled(): boolean {
    if (this.forcedDeviceInfo?.IsAdIdTrackingDisabled !== undefined) {
      return this.forcedDeviceInfo.IsAdIdTrackingDisabled;
    }
    return true;
  }

  IsHDMIConnected(): boolean {
    if (this.forcedDeviceInfo?.IsHDMIConnected !== undefined) {
      return this.forcedDeviceInfo.IsHDMIConnected;
    }
    return this.emulationState?.getSnapshot().runtime.output.hdmiConnected ?? false;
  }

  IsStoreDemoMode(): boolean {
    if (this.forcedDeviceInfo?.IsStoreDemoMode !== undefined) {
      return this.forcedDeviceInfo.IsStoreDemoMode;
    }
    return false;
  }

  toString(): string {
    return '<Component: roDeviceInfo>';
  }

  dispose() {
    this.EnableAppFocusEvent(false);
    this.EnableInternetStatusEvent(false);
    this.EnableLinkStatusEvent(false);
    this.port = undefined;
    this.removeEmulationStateListener?.();
    this.removeEmulationStateListener = undefined;
    this.removeEmulationTriggerListener?.();
    this.removeEmulationTriggerListener = undefined;
  }

  GetModel(): string {
    if (this.forcedDeviceInfo?.GetModel !== undefined) {
      return this.forcedDeviceInfo.GetModel;
    }
    return this.emulationState?.getSnapshot().identity.model ?? 'Hosanna Web';
  }

  GetModelDisplayName(): string {
    if (this.forcedDeviceInfo?.GetModelDisplayName !== undefined) {
      return this.forcedDeviceInfo.GetModelDisplayName;
    }
    return this.emulationState?.getSnapshot().identity.displayName ?? 'Hosanna Web Emulator';
  }

  GetModelType(): string {
    if (this.forcedDeviceInfo?.GetModelType !== undefined) {
      return this.forcedDeviceInfo.GetModelType;
    }
    return this.emulationState?.getSnapshot().identity.modelType ?? 'WEB';
  }

  GetFriendlyName(): string {
    if (this.forcedDeviceInfo?.GetFriendlyName !== undefined) {
      return this.forcedDeviceInfo.GetFriendlyName;
    }
    return this.GetModelDisplayName();
  }

  GetVersion(): string {
    if (this.forcedDeviceInfo?.GetVersion !== undefined) {
      return this.forcedDeviceInfo.GetVersion;
    }
    return navigator.userAgent ?? '';
  }

  GetOSVersion(): any {
    if (this.forcedDeviceInfo?.GetOSVersion !== undefined) {
      return this.forcedDeviceInfo.GetOSVersion;
    }
    const emulated = this.emulationState?.getSnapshot();
    if (emulated) {
      return parseCanonicalOsVersion(emulated.identity.osVersion);
    }
    return { userAgent: navigator.userAgent ?? '', platform: navigator.platform ?? '', simulated: true };
  }

  GetSoundEffectsVolume(): number {
    if (this.forcedDeviceInfo?.GetSoundEffectsVolume !== undefined) {
      return this.forcedDeviceInfo.GetSoundEffectsVolume;
    }
    return 0;
  }

  GetChannelClientId(): string {
    if (this.forcedDeviceInfo?.GetChannelClientId !== undefined) {
      return this.forcedDeviceInfo.GetChannelClientId;
    }
    return readStableStorageId('hs.web.deviceInfo.channelClientId');
  }

  GetRIDA(): string {
    if (this.forcedDeviceInfo?.GetRIDA !== undefined) {
      return this.forcedDeviceInfo.GetRIDA;
    }
    return '';
  }

  IsRIDADisabled(): boolean {
    if (this.forcedDeviceInfo?.IsRIDADisabled !== undefined) {
      return this.forcedDeviceInfo.IsRIDADisabled;
    }
    return true;
  }

  GetCountryCode(): string {
    if (this.forcedDeviceInfo?.GetCountryCode !== undefined) {
      return this.forcedDeviceInfo.GetCountryCode;
    }
    return this.emulationState?.getSnapshot().identity.countryCode ?? '';
  }

  GetUserCountryCode(): string {
    if (this.forcedDeviceInfo?.GetUserCountryCode !== undefined) {
      return this.forcedDeviceInfo.GetUserCountryCode;
    }
    return this.GetCountryCode();
  }

  GetPreferredCaptionLanguage(): string {
    if (this.forcedDeviceInfo?.GetPreferredCaptionLanguage !== undefined) {
      return this.forcedDeviceInfo.GetPreferredCaptionLanguage;
    }
    return localeToCaptionLanguage(this.getSnapshot().language);
  }

  GetTimeZone(): string {
    if (this.forcedDeviceInfo?.GetTimeZone !== undefined) {
      return this.forcedDeviceInfo.GetTimeZone;
    }
    return this.getSnapshot().timeZone;
  }

  GetCurrentLocale(): string {
    if (this.forcedDeviceInfo?.GetCurrentLocale !== undefined) {
      return this.forcedDeviceInfo.GetCurrentLocale;
    }
    return this.getSnapshot().locale;
  }

  GetClockFormat(): string {
    if (this.forcedDeviceInfo?.GetClockFormat !== undefined) {
      return this.forcedDeviceInfo.GetClockFormat;
    }
    return this.getSnapshot().clockFormat;
  }

  GetDisplayType(): string {
    if (this.forcedDeviceInfo?.GetDisplayType !== undefined) {
      return this.forcedDeviceInfo.GetDisplayType;
    }
    return this.getSnapshot().displayHeight >= 720 ? 'HDTV' : 'SDTV';
  }

  GetDisplayMode(): string {
    if (this.forcedDeviceInfo?.GetDisplayMode !== undefined) {
      return this.forcedDeviceInfo.GetDisplayMode;
    }
    if (this.emulationState?.getSnapshot().presetId) return videoModeForHeight(this.getSnapshot().uiHeight);
    return this.GetVideoMode();
  }

  GetDisplayAspectRatio(): string {
    if (this.forcedDeviceInfo?.GetDisplayAspectRatio !== undefined) {
      return this.forcedDeviceInfo.GetDisplayAspectRatio;
    }
    return this.getDisplayAspectRatioFromSnapshot(this.getSnapshot());
  }

  GetDisplaySize(): any {
    if (this.forcedDeviceInfo?.GetDisplaySize !== undefined) {
      return this.forcedDeviceInfo.GetDisplaySize;
    }
    const snapshot = this.getSnapshot();
    return { width: snapshot.displayWidth, height: snapshot.displayHeight };
  }

  GetGraphicsPlatform(): string {
    if (this.forcedDeviceInfo?.GetGraphicsPlatform !== undefined) {
      return this.forcedDeviceInfo.GetGraphicsPlatform;
    }
    return 'web';
  }

  HasFeature(feature: string): boolean {
    const normalized = feature.toLowerCase();
    const capabilityId = getCapabilityIdForFeature(normalized);
    if (capabilityId) {
      const capabilities = this.emulationState?.getSnapshot().capabilities;
      if (!capabilities) return false;
      return capabilities[capabilityId].available;
    }
    return ['web', 'web_simulation', 'html5', 'ecmascript'].includes(normalized);
  }

  GetCaptionsMode(): string {
    if (this.forcedDeviceInfo?.GetCaptionsMode !== undefined) {
      return this.forcedDeviceInfo.GetCaptionsMode;
    }
    return this.emulationState?.getSnapshot().runtime.accessibility.captionsMode ?? this.captionsMode;
  }

  SetCaptionsMode(mode: string): boolean {
    if (this.forcedDeviceInfo?.GetCaptionsMode !== undefined) {
      this.captionsMode = this.forcedDeviceInfo.GetCaptionsMode;
      return true;
    }
    const emulationSnapshot = this.emulationState?.getSnapshot();
    if (emulationSnapshot && !emulationSnapshot.capabilities.captions.available) {
      return false;
    }
    if (['Off', 'On', 'Instant replay'].includes(mode)) {
      this.captionsMode = mode;
      this.emulationState?.patch({
        runtime: { accessibility: { captionsMode: mode as 'Off' | 'On' | 'Instant replay' } },
      });
      this.notifyFieldChanges({ captionsMode: this.GetCaptionsMode() });
      return true;
    }
    return false;
  }

  GetCaptionsOption(option: string | null): string | undefined {
    if (this.forcedDeviceInfo?.GetCaptionsOption !== undefined) {
      return this.forcedDeviceInfo.GetCaptionsOption as string;
    }
    if (!option) return undefined;
    const options: any = {
      mode: this.GetCaptionsMode(),
      'text/font': 'Default',
      'text/effect': 'Default',
      'text/size': 'Default',
      'text/color': 'Default',
      'text/opacity': 'Default',
      'background/color': 'Default',
      'background/opacity': 'Default',
      'window/color': 'Default',
      'window/opacity': 'Default',
      track: 'Default',
      track_composite: 'Default',
      track_analog: 'Default',
      muted: 'Unmuted',
    };
    return options[option] || '';
  }

  GetRandomUUID(): string {
    if (this.forcedDeviceInfo?.GetRandomUUID !== undefined) {
      return this.forcedDeviceInfo.GetRandomUUID;
    }
    return getRandomUuid();
  }

  GetConnectionType(): string {
    if (this.forcedDeviceInfo?.GetConnectionType !== undefined) {
      return this.forcedDeviceInfo.GetConnectionType;
    }
    return this.getSnapshot().connectionType;
  }

  GetLinkStatus(): boolean {
    if (this.forcedDeviceInfo?.GetLinkStatus !== undefined) {
      return this.forcedDeviceInfo.GetLinkStatus;
    }
    return this.emulationState?.getSnapshot().runtime.network.linkStatus ?? this.getSnapshot().online;
  }

  GetIPAddrs(): any {
    if (this.forcedDeviceInfo?.GetIPAddrs !== undefined) {
      return this.forcedDeviceInfo.GetIPAddrs;
    }
    const emulated = this.emulationState?.getSnapshot();
    if (emulated) return emulated.runtime.network.ipAddrs ? { ...emulated.runtime.network.ipAddrs } : {};
    return { eth0: this.getSnapshot().hostname };
  }

  IsAudioGuideEnabled(): boolean {
    if (this.forcedDeviceInfo?.IsAudioGuideEnabled !== undefined) {
      return this.forcedDeviceInfo.IsAudioGuideEnabled;
    }
    return this.emulationState?.getSnapshot().runtime.accessibility.screenReaderEnabled ?? this._isAudioGuideEnabled;
  }

  TimeSinceLastKeypress(): number {
    if (this.forcedDeviceInfo?.TimeSinceLastKeypress !== undefined) {
      return this.forcedDeviceInfo.TimeSinceLastKeypress;
    }
    return getWebRoAppManagerTimeSinceLastInput();
  }

  GetMessagePort(): WebRoMessagePort | null {
    return this.port ?? null;
  }

  SetMessagePort(port: WebRoMessagePort): void {
    this.port = port;
  }

  observeField(
    fieldName: string,
    portOrString: WebDeviceInfoFieldCallback | string | unknown,
    infoFields?: string[],
  ): boolean {
    return this.observeFieldScoped(fieldName, portOrString, infoFields);
  }

  observeFieldScoped(
    fieldName: string,
    portOrString: WebDeviceInfoFieldCallback | string | unknown,
    infoFields?: string[],
  ): boolean {
    if (typeof portOrString === 'string') {
      throw new Error('String-based roDeviceInfo observers are not supported; use a function or message port.');
    }
    const observer: WebDeviceInfoFieldObserver = typeof portOrString === 'function'
      ? { targetFunction: portOrString as WebDeviceInfoFieldCallback, infoFields }
      : { port: portOrString as WebRoMessagePort, infoFields };
    if (!this.fieldObservers[fieldName]) {
      this.fieldObservers[fieldName] = [];
    }
    this.fieldObservers[fieldName].push(observer);
    if (['internetStatus', 'linkStatus', 'connectionType', 'connectionInfo', 'ipAddrs'].includes(fieldName)) {
      this.updateNetworkListeners();
    }
    return true;
  }

  unobserveField(fieldName: string): boolean {
    return this.unobserveFieldScoped(fieldName);
  }

  unobserveFieldScoped(fieldName: string): boolean {
    if (!this.fieldObservers[fieldName]) return false;
    delete this.fieldObservers[fieldName];
    if (['internetStatus', 'linkStatus', 'connectionType', 'connectionInfo', 'ipAddrs'].includes(fieldName)) {
      this.updateNetworkListeners();
    }
    return true;
  }
}

export { WebRoDeviceInfo as PlatformRoDeviceInfo };

function firstIpAddress(ipAddrs: Record<string, string> | undefined): string | undefined {
  return ipAddrs ? Object.values(ipAddrs)[0] : undefined;
}

function parseCanonicalOsVersion(displayVersion: string): {
  major: string;
  minor: string;
  revision: string;
  build: string;
} {
  const match = displayVersion.match(/(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
  return {
    major: match?.[1] ?? '0',
    minor: match?.[2] ?? '0',
    revision: match?.[3] ?? '0',
    build: 'simulated',
  };
}

function sameNetworkState(
  previous: WebDeviceEmulationSnapshot,
  current: WebDeviceEmulationSnapshot,
): boolean {
  const left = previous.runtime.network;
  const right = current.runtime.network;
  return left.connected === right.connected &&
    left.linkStatus === right.linkStatus &&
    left.internetReachable === right.internetReachable &&
    left.connectionType === right.connectionType &&
    left.externalIp === right.externalIp &&
    JSON.stringify(left.ipAddrs) === JSON.stringify(right.ipAddrs);
}

function getCapabilityIdForFeature(feature: string): DeviceCapabilityId | undefined {
  const normalized = feature.replace(/[^a-z0-9]/g, '');
  const aliases: Record<string, DeviceCapabilityId> = {
    touch: 'touch',
    mouse: 'mouse',
    keyboard: 'keyboard',
    hardwarekeyboard: 'hardwareKeyboard',
    remote: 'remote',
    gamepad: 'gamepad',
    wifi: 'wifi',
    ethernet: 'ethernet',
    screenreader: 'screenReader',
    audioguide: 'screenReader',
    captions: 'captions',
    reducedmotion: 'reducedMotion',
    memorypressure: 'memoryPressure',
    deeplinks: 'deepLinks',
    hdr: 'hdr',
    hdmi: 'hdmi',
  };
  return aliases[normalized];
}
