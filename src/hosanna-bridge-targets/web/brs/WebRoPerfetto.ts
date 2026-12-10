import { IROPerfetto } from '@hs-src/hosanna-bridge-core/brs-api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { WebBrsComponent } from './WebBrsComponent';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { PlatformType } from '@hs-src/hosanna-bridge-core/api';

/**
 * Web implementation of roPerfetto.
 * Perfetto is only supported on Roku OS 15.1+, so this is a no-op implementation for web.
 */
export class WebRoPerfetto extends WebBrsComponent implements IROPerfetto {
  constructor() {
    super('roPerfetto');
  }

  instantEvent(name: string, params?: JsonData): void {
    if (AppUtils.getPlatform() === PlatformType.Web) {
      console.debug('[WebRoPerfetto] Perfetto is not supported on web platform. instantEvent ignored:', name);
    }
  }

  beginEvent(name: string, params?: JsonData): void {
    if (AppUtils.getPlatform() === PlatformType.Web) {
      console.debug('[WebRoPerfetto] Perfetto is not supported on web platform. beginEvent ignored:', name);
    }
  }

  endEvent(): void {
    if (AppUtils.getPlatform() === PlatformType.Web) {
      console.debug('[WebRoPerfetto] Perfetto is not supported on web platform. endEvent ignored');
    }
  }

  createScopedEvent(name: string, params?: JsonData): { end: () => void } | null {
    if (AppUtils.getPlatform() === PlatformType.Web) {
      console.debug('[WebRoPerfetto] Perfetto is not supported on web platform. createScopedEvent ignored:', name);
      return null;
    }
    return null;
  }

  flowEvent(flowId: number, name: string): void {
    if (AppUtils.getPlatform() === PlatformType.Web) {
      console.debug('[WebRoPerfetto] Perfetto is not supported on web platform. flowEvent ignored:', name);
    }
  }

  terminateFlow(flowId: number, name: string): void {
    if (AppUtils.getPlatform() === PlatformType.Web) {
      console.debug('[WebRoPerfetto] Perfetto is not supported on web platform. terminateFlow ignored:', name);
    }
  }
}
