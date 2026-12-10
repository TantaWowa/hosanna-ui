// hs:exclude-from-platform roku
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import {
  createServiceSuccess,
  type INetworkManager,
  type NetworkStatus,
  type NetworkStatusListener,
  type ServiceResult,
} from '@hs-src/hosanna-bridge-lib/system-services';
import type { IWebDeviceEmulationState } from './WebDeviceEmulationState';

/** Web simulator network status and change events. */
export class WebEmulatedNetworkManager implements INetworkManager {
  private state?: IWebDeviceEmulationState;

  constructor(state?: IWebDeviceEmulationState) {
    this.state = state;
  }

  getStatus(): ServiceResult<NetworkStatus> {
    return createServiceSuccess(readStatus(this.getState()));
  }

  addStatusListener(listener: NetworkStatusListener): ServiceResult<() => void> {
    const state = this.getState();
    let previous = readStatus(state);
    listener(previous);
    return createServiceSuccess(state.addListener(({ snapshot }) => {
      const current = statusFromSnapshot(snapshot);
      if (current.connected === previous.connected && current.connectionType === previous.connectionType) return;
      previous = current;
      listener(current);
    }));
  }

  private getState(): IWebDeviceEmulationState {
    if (!this.state) this.state = AppUtils.resolve<IWebDeviceEmulationState>('webDeviceEmulationState');
    return this.state;
  }
}

function readStatus(state: IWebDeviceEmulationState): NetworkStatus {
  return statusFromSnapshot(state.getSnapshot());
}

function statusFromSnapshot(snapshot: ReturnType<IWebDeviceEmulationState['getSnapshot']>): NetworkStatus {
  const network = snapshot.runtime.network;
  const type = network.connectionType;
  const capabilityAvailable = type === 'none' || type === 'unknown'
    ? true
    : snapshot.capabilities[type].available;
  const connected = network.connected && network.internetReachable && capabilityAvailable;
  return {
    connected,
    // The network contract does not currently include Ethernet;
    // Roku-compatible device info retains that more precise value.
    connectionType: connected ? (type === 'ethernet' ? 'unknown' : type) : 'none',
  };
}
