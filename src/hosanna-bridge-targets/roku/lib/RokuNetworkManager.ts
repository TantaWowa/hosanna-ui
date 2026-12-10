import type { ISGRODeviceInfo } from '@hs-src/hosanna-bridge-core/brs-api';
import {
  createServiceFailure,
  createServiceSuccess,
  type INetworkManager,
  type NetworkStatus,
  type NetworkStatusListener,
  type ServiceResult,
} from '@hs-src/hosanna-bridge-lib/system-services';

/** Reads Roku's network link instead of browser navigator state. */
export class RokuNetworkManager implements INetworkManager {
  private readonly deviceInfo = CreateObject<ISGRODeviceInfo>('roDeviceInfo');

  getStatus(): ServiceResult<NetworkStatus> {
    try {
      const connected = this.deviceInfo.GetLinkStatus();
      return createServiceSuccess({ connected, connectionType: connected ? 'unknown' : 'none' });
    } catch {
      return createServiceFailure('unavailable', 'Roku network link status could not be read.');
    }
  }

  addStatusListener(listener: NetworkStatusListener): ServiceResult<() => void> {
    const subscription = { previous: this.getStatus() };
    if (subscription.previous.ok && subscription.previous.value) listener(subscription.previous.value);
    const interval = setInterval(() => {
      const nextStatus = this.getStatus();
      if (!nextStatus.ok || !nextStatus.value) return;
      if (!subscription.previous.ok || !subscription.previous.value || nextStatus.value.connected !== subscription.previous.value.connected) {
        subscription.previous = nextStatus;
        listener(nextStatus.value);
      }
    }, 1000);
    return createServiceSuccess(() => clearInterval(interval));
  }
}
