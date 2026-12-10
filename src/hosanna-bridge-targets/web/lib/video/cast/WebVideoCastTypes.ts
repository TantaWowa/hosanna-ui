/* eslint-disable @typescript-eslint/no-explicit-any */
export type WebVideoCastKind = 'airplay' | 'chromecast' | 'none';

export interface IWebVideoCastMediaState {
  url?: string;
  contentType?: string;
  title?: string;
  currentTime?: number;
  paused?: boolean;
}

export interface IWebVideoCastController {
  readonly kind: WebVideoCastKind;
  isSupported(): boolean;
  isAvailable(): boolean;
  showPicker(): Promise<void>;
  loadMedia?(): Promise<void>;
  play?(): Promise<void>;
  pause?(): Promise<void>;
  seek?(seconds: number): Promise<void>;
  stop?(): Promise<void>;
  onAvailabilityChanged?(callback: (available: boolean) => void): () => void;
  onRouteChanged?(callback: (active: boolean) => void): () => void;
  destroy?(): void;
}

export interface WebKitPlaybackTargetAvailabilityEvent extends Event {
  availability?: 'available' | 'not-available' | string;
}

export interface WebKitHTMLVideoElement extends HTMLVideoElement {
  webkitShowPlaybackTargetPicker?: () => void;
  webkitCurrentPlaybackTargetIsWireless?: boolean;
}

export interface WebVideoCastSourceProvider {
  getCastMediaState(): IWebVideoCastMediaState;
}

declare global {
  interface HTMLVideoElement {
    webkitShowPlaybackTargetPicker?: () => void;
    webkitCurrentPlaybackTargetIsWireless?: boolean;
  }

  interface Window {
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
    cast?: any;
    chrome?: any;
  }
}
