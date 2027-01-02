import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IWebDeviceEmulationState } from '../device-emulation/WebDeviceEmulationState';
import { injectFlag } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGROHdmiStatus } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from "./WebBrsComponent";
import { WebRoMessagePort } from './WebRoMessagePort';


interface IForcedHdmiStatus {
  isConnected?: boolean;
  hdcpVersion?: string;
  isHdcpActive?: Record<string, boolean>;
}

export class WebRoHdmiStatus extends WebBrsComponent implements ISGROHdmiStatus {
  @injectFlag('device.forcedHdmiStatus') forcedDeviceInfo?: IForcedHdmiStatus;

  /**
   * Optional message port for communication.
   */
  private port?: WebRoMessagePort;

  constructor(private readonly localStatus?: IForcedHdmiStatus) {
    super("roHdmiStatus");
  }

  /**
   * Checks if the HDMI connection is active. Browsers do not expose physical
   * HDMI cable state, so web only reports connected when explicitly simulated.
   * @returns True if connected, false otherwise.
   */
  IsConnected(): boolean {
    const connected = (this.localStatus ?? this.forcedDeviceInfo)?.isConnected;
    if (connected !== undefined) return connected;
    const state = AppUtils.resolveOptional?.<IWebDeviceEmulationState>('webDeviceEmulationState');
    return state?.getSnapshot().runtime.output.hdmiConnected ?? false;
  }

  /**
   * Retrieves the HDCP version. Browsers do not expose the active HDCP version;
   * use device.forcedHdmiStatus.hdcpVersion for deterministic simulation.
   * @returns The HDCP version.
   */
  GetHdcpVersion(): string {
    return (this.localStatus ?? this.forcedDeviceInfo)?.hdcpVersion ?? '';
  }

  /**
   * Checks if HDCP is active for a specific version. EME/DRM support is not
   * physical HDMI/HDCP status, so web only reports active when forced.
   * @param version - The HDCP version to check.
   * @returns True if active, false otherwise.
   */
  IsHdcpActive(version: string): boolean {
    const status = this.localStatus ?? this.forcedDeviceInfo;
    return status?.isConnected !== false && status?.isHdcpActive?.[version] === true;
  }

  /**
   * Sets the message port for communication.
   * @param port - The message port to set.
   */
  SetMessagePort(port: WebRoMessagePort) {
    this.port = port;
  }

  /**
   * Retrieves the message port.
   * @returns The message port.
   */
  GetMessagePort() {
    return this.port;
  }
}
