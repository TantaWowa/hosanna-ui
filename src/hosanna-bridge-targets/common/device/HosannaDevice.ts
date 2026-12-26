import {
  DeviceLayoutOrientation,
  Expression,
  IHosannaDevice,
  IHosannaDeviceLayoutInfo,
  IHosannaScreenInfo,
  parseDeviceLayoutOrientation,
} from '@hs-src/hosanna-bridge-core/api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISystemDeviceInfoEventData, ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import { ISGROAppInfo, ISGRODeviceInfo, ISGROHdmiStatus } from '@hs-src/hosanna-bridge-core/brs-api';
import { DeviceRegistry } from './DeviceRegistry';
import { DeviceQuality, IDRMSupportInfo, IFourKSupportInfo, IHosannaDevicePlaybackInfo, IResolutionInfo } from '@hs-src/hosanna-bridge-core/device-api';
import {
  createDefaultHosannaScreenInfo,
  syncHosannaDeviceScreenInfo,
  syncHosannaDeviceLayoutInfo,
} from './HosannaDeviceLayoutInfo';

export class BaseHosannaDevice implements IHosannaDevice {
  appInfo: ISGROAppInfo = CreateObject('roAppInfo');
  deviceInfo: ISGRODeviceInfo = CreateObject('roDeviceInfo');
  deviceQuality: DeviceQuality = DeviceQuality.High; // Default value, will be overridden in subclasses

  @inject({ eager: true }) sharedHosannaDevicePlaybackInfo!: IHosannaDevicePlaybackInfo;

  resolutionInfo: IResolutionInfo = {
    suffix: 'fhd',
    scale: 1.0,
    width: 1920,
    height: 1080,
  };

  expression: Expression = Expression.TV;

  deviceLayoutOrientation: DeviceLayoutOrientation = DeviceLayoutOrientation.Landscape;

  deviceDpi = 1920;

  devicePreset?: string;

  screenInfo: IHosannaScreenInfo = createDefaultHosannaScreenInfo();

  @inject('deviceLayout', { eager: true }) layoutInfo!: IHosannaDeviceLayoutInfo;

  @inject({ eager: true }) deviceRegistry!: DeviceRegistry;

  constructor() {
    console.info('Created ' + this.constructor.name);
  }

  configure(): void {
    console.info('Configuring hosanna device:', this.constructor.name);
    this.resolutionInfo = this.getUIResolutionInfo();
    this.applyDesignResolutionOverridesFromGlobalAa();
    this.deviceDpi = this.getDeviceDpi();
    this.devicePreset = this.getDevicePreset();
    syncHosannaDeviceScreenInfo(this);
    syncHosannaDeviceLayoutInfo(this);
    this.deviceQuality = this.getDeviceQuality();
    this.configurePlaybackInfo();
    this.configureDRMSupportInfo();
    // Performance settings are now configured by BaseApp.runAppLaunchSequence()
    // after device quality is determined, so we don't need to call it here
  }

  getScreenInfo(): IHosannaScreenInfo {
    return this.screenInfo;
  }

  private getUIResolutionInfo(): IResolutionInfo {
    const quality = this.getDeviceQuality();
    const info = this.deviceInfo.GetUIResolution();
    const realSuffix = info.name.toLowerCase();
    const scale = realSuffix === 'fhd' ? 1.0 : realSuffix === 'hd' ? 2 / 3 : 1 / 3;
    const suffix = quality === DeviceQuality.Low ? 'hd' : realSuffix;
    return {
      suffix: suffix,
      scale: scale,
      width: info.width,
      height: info.height,
    }
  }

  /**
   * Web: {@link GetGlobalAA} may carry `__hs_design_width` / `__hs_design_height` / `__hs_device_orientation`
   * from URL bootstrap (`?designWidth=`, `?designHeight=`, `?orientation=`). Roku/native: set the same fields if needed.
   */
  protected applyDesignResolutionOverridesFromGlobalAa(): void {
    const globalAA = GetGlobalAA() as Record<string, unknown>;
    const dw = globalAA.__hs_design_width;
    const dh = globalAA.__hs_design_height;
    if (typeof dw === 'number' && dw > 0 && typeof dh === 'number' && dh > 0) {
      this.resolutionInfo = {
        suffix: this.resolutionInfo.suffix,
        scale: this.resolutionInfo.scale,
        width: dw,
        height: dh,
      };
    }
    const orientRaw = globalAA.__hs_device_orientation as string;
    if (orientRaw === DeviceLayoutOrientation.Portrait || orientRaw === DeviceLayoutOrientation.Landscape) {
      this.deviceLayoutOrientation = orientRaw;
    } else if (typeof orientRaw === 'string') {
      const parsed = parseDeviceLayoutOrientation(orientRaw);
      if (parsed !== undefined) {
        this.deviceLayoutOrientation = parsed;
      }
    }
  }

  protected getDeviceDpi(): number {
    const globalAA = GetGlobalAA() as Record<string, unknown>;
    const deviceDpi = globalAA.__hs_device_dpi;
    if (typeof deviceDpi === 'number' && Number.isFinite(deviceDpi) && deviceDpi > 0) {
      return deviceDpi;
    }
    return this.resolutionInfo.width;
  }

  protected getDevicePreset(): string | undefined {
    const globalAA = GetGlobalAA() as Record<string, unknown>;
    const devicePreset = globalAA.__hs_device_preset;
    return typeof devicePreset === 'string' && devicePreset.length > 0 ? devicePreset : undefined;
  }

  onSystemDeviceInfoEvent(event: ISystemEvent<ISystemDeviceInfoEventData>): unknown {
    console.debug('BaseHosannaDevice.onSystemDeviceInfoEvent received device-info payload:', event.data);
    return undefined;
  }

  protected getDeviceQuality(): DeviceQuality {
    const forcedDeviceQuality = AppUtils.getDebugFlag<DeviceQuality>('device.forcedDeviceQuality');
    if (forcedDeviceQuality) {
      console.info('Using forced device quality:', forcedDeviceQuality);
      return forcedDeviceQuality;
    }
    console.info('BaseHosannaDevice.getDeviceQuality called, but not implemented in subclass - returning default quality of High');
    return DeviceQuality.High; // Default quality
  }

  private configurePlaybackInfo(): void {
    this.sharedHosannaDevicePlaybackInfo.fourKSupportInfo = this.getFourKSupportInfo();
  }

  private configureDRMSupportInfo(): void {
    this.sharedHosannaDevicePlaybackInfo.drmSupportInfo = this.getDRMSupportInfo();
  }

  private getFourKSupportInfo(): IFourKSupportInfo {
    return {
      isDeviceSupported: this.getIsDevice4KSupported(),
      isCorrectOutputMode: this.getIsCorrectOutputMode(),
      isHDCPEnabled: this.getIsHDCPEnabled(),
      canDecode4KHEVC: this.canDecodeVideo({ Codec: "hevc", Profile: "main", Level: "5.1" }),
      canDecode4KVP9: this.canDecodeVideo({ Codec: "vp9", Profile: "profile 0" }),
    };
  }

  private getIsDevice4KSupported(): boolean {
    const supportedResolutions: { height: number }[] = this.deviceInfo.GetSupportedGraphicsResolutions();
    // A device is considered 4K capable if it supports any graphics resolution greater than 720p
    return supportedResolutions.some(res => res.height > 720);
  }

  private getIsCorrectOutputMode(): boolean {
    const videoMode = this.deviceInfo.GetVideoMode();
    return videoMode.startsWith("2160p") || videoMode.startsWith("4320p");
  }

  private getIsHDCPEnabled(): boolean {
    const hdmiStatus = CreateObject<ISGROHdmiStatus>("roHdmiStatus");
    if (this.deviceInfo.GetModelType() === "STB" && hdmiStatus.IsHdcpActive("2.2") !== true) {
      return false; // STBs require HDCP 2.2 for 4K playback, if not active, no 4K support
    }
    return true;
  }

  private canDecodeVideo(videoFormat: { Codec: string; Profile: string; Level?: string }): boolean {
    const support: boolean | { result?: unknown } = this.deviceInfo.CanDecodeVideo(videoFormat);
    return typeof support !== 'boolean' && support.result === true;
  }

  private getDRMSupportInfo(): IDRMSupportInfo {
    const drmInfo: IDRMSupportInfo = this.deviceInfo.GetDrmInfoEx();
    return {
      playready: drmInfo.playready,
      widevine: drmInfo.widevine,
    };
  }
}
