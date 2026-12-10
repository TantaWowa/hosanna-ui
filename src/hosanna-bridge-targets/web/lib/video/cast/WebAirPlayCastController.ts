import {
  IWebVideoCastController,
  WebKitHTMLVideoElement,
  WebKitPlaybackTargetAvailabilityEvent,
} from './WebVideoCastTypes';

export class WebAirPlayCastController implements IWebVideoCastController {
  readonly kind = 'airplay' as const;

  private available = false;
  private active = false;
  private availabilityCallbacks: Array<(available: boolean) => void> = [];
  private routeCallbacks: Array<(active: boolean) => void> = [];
  private readonly onAvailabilityEvent = (event: Event) => {
    const availability = (event as WebKitPlaybackTargetAvailabilityEvent).availability;
    this.setAvailable(availability === 'available');
  };
  private readonly onRouteEvent = () => {
    this.setActive(!!this.video.webkitCurrentPlaybackTargetIsWireless);
  };

  constructor(private readonly video: WebKitHTMLVideoElement) {
    this.video.setAttribute('x-webkit-airplay', 'allow');
    this.available = this.isSupported();
    this.active = !!this.video.webkitCurrentPlaybackTargetIsWireless;
    this.attachListeners();
  }

  isSupported(): boolean {
    return typeof this.video.webkitShowPlaybackTargetPicker === 'function';
  }

  isAvailable(): boolean {
    return this.isSupported();
  }

  async showPicker(): Promise<void> {
    if (!this.isSupported()) {
      console.info('[WebVideoCast] AirPlay picker unavailable: WebKit media API is not supported');
      return;
    }
    this.video.webkitShowPlaybackTargetPicker?.();
  }

  onAvailabilityChanged(callback: (available: boolean) => void): () => void {
    this.availabilityCallbacks.push(callback);
    callback(this.isAvailable());
    return () => {
      this.availabilityCallbacks = this.availabilityCallbacks.filter((item) => item !== callback);
    };
  }

  onRouteChanged(callback: (active: boolean) => void): () => void {
    this.routeCallbacks.push(callback);
    callback(this.active);
    return () => {
      this.routeCallbacks = this.routeCallbacks.filter((item) => item !== callback);
    };
  }

  destroy(): void {
    this.detachListeners();
    this.availabilityCallbacks = [];
    this.routeCallbacks = [];
  }

  private attachListeners(): void {
    this.video.addEventListener('webkitplaybacktargetavailabilitychanged', this.onAvailabilityEvent);
    this.video.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', this.onRouteEvent);
  }

  private detachListeners(): void {
    this.video.removeEventListener('webkitplaybacktargetavailabilitychanged', this.onAvailabilityEvent);
    this.video.removeEventListener('webkitcurrentplaybacktargetiswirelesschanged', this.onRouteEvent);
  }

  private setAvailable(available: boolean): void {
    if (this.available === available) return;
    this.available = available;
    this.availabilityCallbacks.forEach((callback) => callback(this.isAvailable()));
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.routeCallbacks.forEach((callback) => callback(active));
  }
}
