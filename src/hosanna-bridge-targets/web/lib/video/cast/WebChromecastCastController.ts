/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  IWebVideoCastController,
  WebVideoCastSourceProvider,
} from './WebVideoCastTypes';

const CAST_SENDER_URL = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
let castSdkLoadPromise: Promise<boolean> | undefined;

export class WebChromecastCastController implements IWebVideoCastController {
  readonly kind = 'chromecast' as const;

  private initialized = false;
  private available = false;
  private active = false;
  private availabilityCallbacks: Array<(available: boolean) => void> = [];
  private routeCallbacks: Array<(active: boolean) => void> = [];

  constructor(private readonly sourceProvider: WebVideoCastSourceProvider) {
    this.available = this.hasCastFramework();
  }

  isSupported(): boolean {
    return this.hasCastFramework() || this.isLikelyChromeBrowser();
  }

  isAvailable(): boolean {
    return this.isSupported() && this.available;
  }

  async showPicker(): Promise<void> {
    const ready = await this.ensureInitialized();
    if (!ready) {
      console.info('[WebVideoCast] Chromecast picker unavailable: Cast Sender SDK is not available');
      return;
    }

    try {
      const context = window.cast.framework.CastContext.getInstance();
      const session = await context.requestSession();
      this.setActive(!!session);
      await this.loadMedia();
    } catch (error) {
      console.info('[WebVideoCast] Chromecast session request did not complete', error);
    }
  }

  async loadMedia(): Promise<void> {
    const session = this.getCurrentSession();
    const mediaState = this.sourceProvider.getCastMediaState();
    if (!session || !mediaState.url) return;

    try {
      const chromeCast = window.chrome?.cast;
      const mediaInfo = chromeCast?.media?.MediaInfo
        ? new chromeCast.media.MediaInfo(mediaState.url, mediaState.contentType || 'video/mp4')
        : { contentId: mediaState.url, contentType: mediaState.contentType || 'video/mp4' };
      if (mediaState.title && mediaInfo) {
        mediaInfo.metadata = { title: mediaState.title };
      }

      const request = chromeCast?.media?.LoadRequest
        ? new chromeCast.media.LoadRequest(mediaInfo)
        : { mediaInfo };
      request.currentTime = Math.max(0, mediaState.currentTime || 0);
      request.autoplay = !mediaState.paused;

      await Promise.resolve(session.loadMedia(request));
      this.setActive(true);
    } catch (error) {
      console.warn('[WebVideoCast] Chromecast loadMedia failed', error);
    }
  }

  async play(): Promise<void> {
    await this.callRemoteMediaMethod('play');
  }

  async pause(): Promise<void> {
    await this.callRemoteMediaMethod('pause');
  }

  async seek(seconds: number): Promise<void> {
    const media = this.getRemoteMedia();
    const chromeCast = window.chrome?.cast;
    if (!media) return;
    try {
      const request = chromeCast?.media?.SeekRequest ? new chromeCast.media.SeekRequest() : {};
      request.currentTime = Math.max(0, seconds);
      await Promise.resolve(media.seek(request));
    } catch (error) {
      console.warn('[WebVideoCast] Chromecast seek failed', error);
    }
  }

  async stop(): Promise<void> {
    const session = this.getCurrentSession();
    if (!session) return;
    try {
      await Promise.resolve(session.endSession(true));
      this.setActive(false);
    } catch (error) {
      console.warn('[WebVideoCast] Chromecast stop failed', error);
    }
  }

  onAvailabilityChanged(callback: (available: boolean) => void): () => void {
    this.availabilityCallbacks.push(callback);
    callback(this.isAvailable());
    void this.ensureInitialized();
    return () => {
      this.availabilityCallbacks = this.availabilityCallbacks.filter((item) => item !== callback);
    };
  }

  onRouteChanged(callback: (active: boolean) => void): () => void {
    this.routeCallbacks.push(callback);
    callback(this.active);
    void this.ensureInitialized();
    return () => {
      this.routeCallbacks = this.routeCallbacks.filter((item) => item !== callback);
    };
  }

  destroy(): void {
    this.availabilityCallbacks = [];
    this.routeCallbacks = [];
  }

  private async ensureInitialized(): Promise<boolean> {
    if (!this.isSupported()) return false;
    if (!this.hasCastFramework()) {
      const loaded = await loadCastSenderSdk();
      if (!loaded || !this.hasCastFramework()) {
        this.setAvailable(false);
        return false;
      }
    }
    if (!this.initialized) {
      this.initialized = true;
      try {
        const context = window.cast.framework.CastContext.getInstance();
        context.setOptions({
          receiverApplicationId: window.chrome?.cast?.media?.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: window.chrome?.cast?.AutoJoinPolicy?.ORIGIN_SCOPED,
        });
        this.attachCastListeners(context);
        this.updateAvailabilityFromCastState(context.getCastState?.());
        this.setActive(!!context.getCurrentSession?.());
      } catch (error) {
        console.warn('[WebVideoCast] Chromecast initialization failed', error);
        this.setAvailable(false);
        return false;
      }
    }
    return true;
  }

  private attachCastListeners(context: any): void {
    const eventType = window.cast?.framework?.CastContextEventType;
    if (eventType?.CAST_STATE_CHANGED && typeof context.addEventListener === 'function') {
      context.addEventListener(eventType.CAST_STATE_CHANGED, (event: any) => {
        this.updateAvailabilityFromCastState(event?.castState);
      });
    }
    if (eventType?.SESSION_STATE_CHANGED && typeof context.addEventListener === 'function') {
      context.addEventListener(eventType.SESSION_STATE_CHANGED, () => {
        this.setActive(!!context.getCurrentSession?.());
      });
    }
  }

  private updateAvailabilityFromCastState(castState: string | undefined): void {
    const castStateEnum = window.cast?.framework?.CastState;
    if (!castState) {
      this.setAvailable(this.hasCastFramework());
      return;
    }
    this.setAvailable(castState !== castStateEnum?.NO_DEVICES_AVAILABLE);
  }

  private hasCastFramework(): boolean {
    return !!window.cast?.framework && !!window.chrome?.cast;
  }

  private isLikelyChromeBrowser(): boolean {
    if (typeof window === 'undefined' || typeof document === 'undefined') return false;
    const ua = window.navigator?.userAgent || '';
    return /Chrome|Chromium|CriOS/.test(ua) && !/Edg\//.test(ua);
  }

  private getCurrentSession(): any {
    try {
      return window.cast?.framework?.CastContext?.getInstance?.().getCurrentSession?.();
    } catch {
      return undefined;
    }
  }

  private getRemoteMedia(): any {
    const session = this.getCurrentSession();
    return session?.getMediaSession?.() || session?.media?.[0];
  }

  private async callRemoteMediaMethod(method: 'play' | 'pause'): Promise<void> {
    const media = this.getRemoteMedia();
    if (!media || typeof media[method] !== 'function') return;
    try {
      await Promise.resolve(media[method]());
    } catch (error) {
      console.warn(`[WebVideoCast] Chromecast ${method} failed`, error);
    }
  }

  private setAvailable(available: boolean): void {
    if (this.available === available) return;
    this.available = available;
    const next = this.isAvailable();
    this.availabilityCallbacks.forEach((callback) => callback(next));
  }

  private setActive(active: boolean): void {
    if (this.active === active) return;
    this.active = active;
    this.routeCallbacks.forEach((callback) => callback(active));
  }
}

function loadCastSenderSdk(): Promise<boolean> {
  if (window.cast?.framework && window.chrome?.cast) return Promise.resolve(true);
  if (castSdkLoadPromise) return castSdkLoadPromise;
  if (typeof document === 'undefined') return Promise.resolve(false);

  castSdkLoadPromise = new Promise<boolean>((resolve) => {
    const previousCallback = window.__onGCastApiAvailable;
    window.__onGCastApiAvailable = (isAvailable: boolean) => {
      previousCallback?.(isAvailable);
      resolve(!!isAvailable);
    };

    const script = document.createElement('script');
    script.src = CAST_SENDER_URL;
    script.async = true;
    script.onerror = () => {
      console.info('[WebVideoCast] Chromecast Sender SDK failed to load');
      resolve(false);
    };
    (document.head || document.body)?.appendChild(script);
  });

  return castSdkLoadPromise;
}
