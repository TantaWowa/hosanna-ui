import { HsObservable } from '@hs-src/hosanna-ui/hosanna-api';
import { observableField } from '@hs-src/hosanna-ui/lib/decorators';
import { IDRMSupportInfo, IFourKSupportInfo, IHosannaDevicePlaybackInfo } from '@hs-src/hosanna-bridge-core/device-api';

export class HosannaDevicePlaybackInfo extends HsObservable implements IHosannaDevicePlaybackInfo {
  @observableField fourKSupportInfo: IFourKSupportInfo = {
    isDeviceSupported: false,
    isCorrectOutputMode: false,
    isHDCPEnabled: false,
    canDecode4KHEVC: false,
    canDecode4KVP9: false,
  };

  @observableField drmSupportInfo: IDRMSupportInfo = {
    playready: {
      multikey: false,
      securestop: false,
      tee: false,
      version: '',
      securityLevel: '',
    },
    widevine: {
      multikey: false,
      securestop: false,
      tee: false,
      version: '',
      securityLevel: '',
    },
  }
};