import { IWebVideoCastController } from './WebVideoCastTypes';

export class WebNoopCastController implements IWebVideoCastController {
  readonly kind = 'none' as const;

  isSupported(): boolean {
    return false;
  }

  isAvailable(): boolean {
    return false;
  }

  async showPicker(): Promise<void> {
    console.info('[WebVideoCast] Casting is not supported in this browser');
  }

  onAvailabilityChanged(_callback: (available: boolean) => void): () => void {
    return () => { };
  }

  onRouteChanged(_callback: (active: boolean) => void): () => void {
    return () => { };
  }
}
