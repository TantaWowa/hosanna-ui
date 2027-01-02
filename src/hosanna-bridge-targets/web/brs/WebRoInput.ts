import type { ISGROInput } from '@hs-src/hosanna-bridge-core/brs-api';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { getDevicePreset, getDevicePresetDefaultOrientation, getPresetMetrics } from '@hs-src/hosanna-ui/lib/device-presets';
import type { IWebDeviceEmulationState } from '../device-emulation/WebDeviceEmulationState';
import type { WebDeviceEmulationSnapshot, WebDeviceEmulationTrigger } from '../device-emulation/web-device-emulation-types';
import { WebBrsComponent } from './WebBrsComponent';
import { videoModeForHeight } from './WebRoDeviceInfo';
import { WebRoInputEvent } from './WebRoInputEvent';
import { WebRoMessagePort } from './WebRoMessagePort';

// Each receiver owns a separate payload. Use the simulated display, even
// for HD content on an FHD device, and never inspect the host network.
export function inputFields(trigger: WebDeviceEmulationTrigger, snapshot: WebDeviceEmulationSnapshot) {
  if (trigger.type === 'memoryPressure' || !snapshot.capabilities.deepLinks.available) return;
  const fields = trigger.type === 'input'
    ? trigger.parameters
    : { url: trigger.url, mediaType: trigger.mediaType, contentId: trigger.contentId };
  const preset = getDevicePreset(snapshot.presetId);
  const height = preset ? getPresetMetrics(preset, getDevicePresetDefaultOrientation(preset)).height : 1080;
  return {
    displayMode: videoModeForHeight(height),
    source_ip_addr: '127.0.0.1',
    ...fields,
  };
}

export class WebRoInput extends WebBrsComponent implements ISGROInput {
  private port?: WebRoMessagePort;
  private unsubscribe?: () => void;

  constructor(
    private readonly state = AppUtils.resolveOptional?.<IWebDeviceEmulationState>('webDeviceEmulationState'),
    private readonly toRecord: (fields: Record<string, string>) => Record<string, string> = fields => fields,
  ) {
    super('roInput');
  }

  // Existing JS transport acknowledgements. Voice commands remain unsimulated.
  EnableTransportEvents(): boolean {
    return true;
  }

  EventResponse(_response: unknown): boolean {
    return true;
  }

  GetMessagePort() {
    return this.port;
  }

  SetMessagePort(port?: WebRoMessagePort) {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.port = undefined;
    if (!(port instanceof WebRoMessagePort)) return;
    this.port = port;
    this.unsubscribe = this.state?.addTriggerListener((trigger, snapshot) => {
      const fields = inputFields(trigger, snapshot);
      if (fields && this.port === port) port.pushMessage(new WebRoInputEvent(this.toRecord(fields)));
    });
  }
}
