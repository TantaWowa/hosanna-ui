
/* eslint-disable @typescript-eslint/no-explicit-any */
import { ISGROAppManager } from '@hs-src/hosanna-bridge-core/brs-api';
import { WebBrsComponent } from "./WebBrsComponent";
import { WebRoTimespan } from "./WebRoTimespan";

type InstalledAppConfig = string | {
  channelID?: string;
  channelId?: string;
  id?: string;
  version?: string;
};

interface IWebRoAppManagerConfig {
  screensaverTimeoutMs?: number;
  installedApps?: InstalledAppConfig[] | Record<string, boolean | string | string[]>;
  channelStoreSpringboardEnabled?: boolean;
  userSignedIn?: boolean;
}

export interface IWebRoAppManagerStateSnapshot {
  automaticAudioGuideEnabled: boolean;
  channelStoreSpringboardRequests: IWebRoChannelStoreSpringboardStatus[];
  installedApps: Record<string, string[]>;
  lastInputAt: number;
  nowPlayingContentMetaData: any;
  userSignedIn: boolean;
  voiceActionSelectionRequestCount: number;
  voiceActionSelectionSupported: boolean;
  voiceActionStrings: any;
}

export interface IWebRoChannelStoreSpringboardStatus {
  channelID: string;
  status: 'OK' | 'NotFound' | 'Unsupported';
  statusMessage: string;
}

const USER_SIGNED_IN_STORAGE_KEY = 'hs.web.roAppManager.userSignedIn';
const DEFAULT_SCREENSAVER_TIMEOUT_MS = 300000;

const INPUT_EVENTS = ['keydown', 'keyup', 'pointerdown', 'pointermove', 'mousedown', 'mousemove', 'touchstart', 'gamepadconnected'] as const;

function readGlobalAA(): Record<string, unknown> | undefined {
  if (typeof globalThis.GetGlobalAA !== 'function') {
    return undefined;
  }
  try {
    return globalThis.GetGlobalAA() as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function readWebAppManagerConfig(): IWebRoAppManagerConfig {
  const aa = readGlobalAA();
  const fromAA = aa?.__hs_ro_app_manager ?? aa?.webRoAppManager;
  const fromGlobal = (globalThis as { __hs_ro_app_manager?: unknown }).__hs_ro_app_manager;
  return {
    ...(typeof fromAA === 'object' && fromAA ? fromAA : {}),
    ...(typeof fromGlobal === 'object' && fromGlobal ? fromGlobal : {}),
  } as IWebRoAppManagerConfig;
}

function cloneJson<T>(value: T): T {
  if (value === undefined || value === null) {
    return value;
  }
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

function readStoredBoolean(key: string): boolean | undefined {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // localStorage may be unavailable in restricted browser contexts.
  }
  return undefined;
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    globalThis.localStorage?.setItem(key, value ? 'true' : 'false');
  } catch {
    // localStorage may be unavailable in restricted browser contexts.
  }
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.length > 0) {
      return value;
    }
  }
  return undefined;
}

function normalizeInstalledApps(installedApps: IWebRoAppManagerConfig['installedApps']): Record<string, string[]> {
  const normalized: Record<string, string[]> = {};
  const addApp = (channelID: string | undefined, version: string | undefined = '*') => {
    if (!channelID) return;
    const versions = normalized[channelID] ?? [];
    if (!versions.includes(version)) {
      versions.push(version);
    }
    normalized[channelID] = versions;
  };

  if (Array.isArray(installedApps)) {
    installedApps.forEach((app) => {
      if (typeof app === 'string') {
        addApp(app);
        return;
      }
      addApp(app.channelID ?? app.channelId ?? app.id, app.version);
    });
    return normalized;
  }

  if (installedApps && typeof installedApps === 'object') {
    Object.keys(installedApps).forEach((channelID) => {
      const appConfig = installedApps[channelID];
      if (appConfig === false) return;
      if (appConfig === true) {
        addApp(channelID);
        return;
      }
      if (typeof appConfig === 'string') {
        addApp(channelID, appConfig);
        return;
      }
      if (Array.isArray(appConfig)) {
        appConfig.forEach((version) => addApp(channelID, version));
      }
    });
  }
  return normalized;
}

class WebRoAppManagerState {
  automaticAudioGuideEnabled = false;
  channelStoreSpringboardRequests: IWebRoChannelStoreSpringboardStatus[] = [];
  lastInputAt = Date.now();
  nowPlayingContentMetaData: any;
  voiceActionSelectionRequestCount = 0;
  voiceActionSelectionSupported = false;
  voiceActionStrings: any;
  private isInputTrackingInstalled = false;

  installInputTracking(): void {
    if (this.isInputTrackingInstalled || typeof window === 'undefined') {
      return;
    }
    this.isInputTrackingInstalled = true;
    INPUT_EVENTS.forEach((eventName) => {
      window.addEventListener(eventName, recordWebRoAppManagerInputActivity, { passive: true });
    });
    if (typeof document !== 'undefined') {
      document.addEventListener?.('visibilitychange', recordWebRoAppManagerInputActivity);
    }
  }

  resetForTests(now: number = Date.now()): void {
    this.automaticAudioGuideEnabled = false;
    this.channelStoreSpringboardRequests = [];
    this.lastInputAt = now;
    this.nowPlayingContentMetaData = undefined;
    this.voiceActionSelectionRequestCount = 0;
    this.voiceActionSelectionSupported = false;
    this.voiceActionStrings = undefined;
  }

  getUserSignedIn(): boolean {
    const config = readWebAppManagerConfig();
    if (typeof config.userSignedIn === 'boolean') {
      return config.userSignedIn;
    }
    return readStoredBoolean(USER_SIGNED_IN_STORAGE_KEY) ?? false;
  }

  setUserSignedIn(signedIn: boolean): void {
    writeStoredBoolean(USER_SIGNED_IN_STORAGE_KEY, signedIn);
  }

  getInstalledApps(): Record<string, string[]> {
    return normalizeInstalledApps(readWebAppManagerConfig().installedApps);
  }

  getSnapshot(): IWebRoAppManagerStateSnapshot {
    return {
      automaticAudioGuideEnabled: this.automaticAudioGuideEnabled,
      channelStoreSpringboardRequests: cloneJson(this.channelStoreSpringboardRequests),
      installedApps: this.getInstalledApps(),
      lastInputAt: this.lastInputAt,
      nowPlayingContentMetaData: cloneJson(this.nowPlayingContentMetaData),
      userSignedIn: this.getUserSignedIn(),
      voiceActionSelectionRequestCount: this.voiceActionSelectionRequestCount,
      voiceActionSelectionSupported: this.voiceActionSelectionSupported,
      voiceActionStrings: cloneJson(this.voiceActionStrings),
    };
  }
}

const webRoAppManagerState = new WebRoAppManagerState();

export function recordWebRoAppManagerInputActivity(): void {
  webRoAppManagerState.lastInputAt = Date.now();
}

export function getWebRoAppManagerStateSnapshot(): IWebRoAppManagerStateSnapshot {
  return webRoAppManagerState.getSnapshot();
}

export function resetWebRoAppManagerStateForTests(now: number = Date.now()): void {
  webRoAppManagerState.resetForTests(now);
}

export function getWebRoAppManagerTimeSinceLastInput(): number {
  return Math.max(0, Date.now() - webRoAppManagerState.lastInputAt);
}

/**
 * Manages web-based Roku applications.
 *
 * @extends WebBrsComponent
 * @implements ISGROAppManager
 */
export class WebRoAppManager extends WebBrsComponent implements ISGROAppManager {
  /**
   * Creates an instance of WebRoAppManager.
   *
   * @param startTime - The start time of the application.
   */
  constructor(private startTime: number = Date.now()) {
    super("roAppManager");
    webRoAppManagerState.installInputTracking();
  }

  /**
   * Gets the uptime of the application.
   *
   * @returns A WebRoTimespan object representing the uptime.
   */
  GetUptime(): WebRoTimespan {
    return new WebRoTimespan();
  }

  /**
   * Gets the screensaver timeout duration.
   *
   * @returns The screensaver timeout duration in milliseconds.
   */
  GetScreensaverTimeout(): number {
    const configuredTimeout = readWebAppManagerConfig().screensaverTimeoutMs;
    return typeof configuredTimeout === 'number' && configuredTimeout >= 0
      ? configuredTimeout
      : DEFAULT_SCREENSAVER_TIMEOUT_MS;
  }

  /**
   * Checks if an application is installed.
   *
   * @param channelID - The ID of the channel.
   * @param version - The version of the application.
   * @returns True if the application is installed, false otherwise.
   */
  IsAppInstalled(channelID: string, version: string): boolean {
    const versions = webRoAppManagerState.getInstalledApps()[channelID];
    if (!versions) return false;
    return versions.includes('*') || versions.includes(version);
  }

  /**
   * Enables or disables the automatic audio guide.
   *
   * @param enabled - True to enable the audio guide, false to disable it.
   */
  SetAutomaticAudioGuideEnabled(enabled: boolean): void {
    webRoAppManagerState.automaticAudioGuideEnabled = enabled;
  }

  /**
   * Sets metadata for the currently playing content.
   *
   * @param contentMetaData - The metadata of the currently playing content.
   */
  SetNowPlayingContentMetaData(contentMetaData: any): void {
    webRoAppManagerState.nowPlayingContentMetaData = cloneJson(contentMetaData);
    this.updateMediaSessionMetadata(contentMetaData);
  }

  /**
   * Sets the user sign-in status.
   *
   * @param signedIn - True if the user is signed in, false otherwise.
   */
  SetUserSignedIn(signedIn: boolean): void {
    webRoAppManagerState.setUserSignedIn(signedIn);
  }

  /**
   * Sets the voice action strings.
   *
   * @param actions - The voice action strings.
   */
  SetVoiceActionStrings(actions: any): void {
    webRoAppManagerState.voiceActionStrings = cloneJson(actions);
  }

  /**
   * Shows the channel store springboard for a specific channel.
   *
   * @param channelID - The ID of the channel.
   */
  ShowChannelStoreSpringboard(channelID: string): IWebRoChannelStoreSpringboardStatus {
    const config = readWebAppManagerConfig();
    const isInstalled = !!webRoAppManagerState.getInstalledApps()[channelID];
    const status: IWebRoChannelStoreSpringboardStatus = config.channelStoreSpringboardEnabled === true
      ? {
        channelID,
        status: isInstalled ? 'OK' : 'NotFound',
        statusMessage: isInstalled ? 'Web channel-store springboard simulated' : 'No configured web channel-store entry for channel',
      }
      : {
        channelID,
        status: 'Unsupported',
        statusMessage: 'Web channel-store springboard simulation is not configured',
      };
    webRoAppManagerState.channelStoreSpringboardRequests.push(status);
    return status;
  }

  /**
   * Starts a voice action selection request.
   */
  StartVoiceActionSelectionRequest(): boolean {
    webRoAppManagerState.voiceActionSelectionRequestCount++;
    webRoAppManagerState.voiceActionSelectionSupported = false;
    return false;
  }

  private updateMediaSessionMetadata(contentMetaData: any): void {
    const mediaSession = navigator.mediaSession;
    if (!mediaSession) {
      return;
    }
    const title = firstString(contentMetaData?.title, contentMetaData?.Title, contentMetaData?.contentTitle);
    const artist = firstString(contentMetaData?.artist, contentMetaData?.Artist, contentMetaData?.contentArtist);
    const album = firstString(contentMetaData?.album, contentMetaData?.Album, contentMetaData?.seriesTitle);
    const artwork = contentMetaData?.artwork ?? contentMetaData?.Artwork ?? contentMetaData?.hdPosterUrl ?? contentMetaData?.HDPosterUrl;
    const metadata = {
      title: title ?? '',
      artist: artist ?? '',
      album: album ?? '',
      artwork: Array.isArray(artwork) ? artwork : typeof artwork === 'string' ? [{ src: artwork }] : [],
    };
    if (typeof globalThis.MediaMetadata === 'function') {
      mediaSession.metadata = new globalThis.MediaMetadata(metadata);
      return;
    }
    mediaSession.metadata = metadata as MediaMetadata;
  }
}
