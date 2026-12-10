export interface IResolutionInfo {
  suffix: string;
  scale: number;
  width: number;
  height: number;
}

export interface IFourKSupportInfo {
  isDeviceSupported: boolean; // Whether the device hardware supports 4K resolution
  isCorrectOutputMode: boolean; // Whether the current output mode is suitable for 4K playback
  isHDCPEnabled: boolean; // Whether HDCP is enabled for 4K content
  canDecode4KHEVC: boolean; // Whether the device can decode 4K HEVC video
  canDecode4KVP9: boolean; // Whether the device can decode 4K VP9 video
}

export interface IDRMInfo {
  multikey: boolean;
  securestop: boolean;
  tee: boolean;
  version: string;
  securityLevel: string;
}

export interface IDRMSupportInfo {
  playready: IDRMInfo;
  widevine: IDRMInfo;
}

export enum DeviceQuality {
  Low = 'low',
  Medium = 'medium',
  High = 'high',
}

export interface IHosannaDevicePlaybackInfo {
  fourKSupportInfo: IFourKSupportInfo;
  drmSupportInfo: IDRMSupportInfo;
}