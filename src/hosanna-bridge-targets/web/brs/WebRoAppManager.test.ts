import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import {
  getWebRoAppManagerStateSnapshot,
  recordWebRoAppManagerInputActivity,
  resetWebRoAppManagerStateForTests,
  WebRoAppManager,
} from './WebRoAppManager';
import { WebRoTimespan } from './WebRoTimespan';

describe('WebRoAppManager', () => {
  let appManager: WebRoAppManager;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
    localStorage.clear();
    resetWebRoAppManagerStateForTests(Date.now());
    prepareUITestEnv({
      __hs_ro_app_manager: {
        screensaverTimeoutMs: 120000,
        installedApps: {
          'dev-channel': true,
          'versioned-channel': ['1.0.0', '2.0.0'],
        },
        channelStoreSpringboardEnabled: true,
      },
    });
    appManager = new WebRoAppManager(Date.now() - 2500);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    resetWebRoAppManagerStateForTests();
  });

  describe('uptime and screensaver state', () => {
    it('returns a timespan for Roku-compatible uptime calls', () => {
      expect(appManager.GetUptime()).toBeInstanceOf(WebRoTimespan);
    });

    it('uses config-backed screensaver timeout and input activity state', () => {
      expect(appManager.GetScreensaverTimeout()).toBe(120000);

      vi.setSystemTime(12500);
      expect(Date.now() - getWebRoAppManagerStateSnapshot().lastInputAt).toBe(2500);

      recordWebRoAppManagerInputActivity();
      expect(getWebRoAppManagerStateSnapshot().lastInputAt).toBe(12500);
      expect(Date.now() - getWebRoAppManagerStateSnapshot().lastInputAt).toBe(0);
    });

    it('falls back to a deterministic five minute screensaver timeout', () => {
      prepareUITestEnv({});
      expect(new WebRoAppManager().GetScreensaverTimeout()).toBe(300000);
    });
  });

  describe('installed apps and channel-store springboard', () => {
    it('answers app installation from configured channel registry', () => {
      expect(appManager.IsAppInstalled('dev-channel', 'anything')).toBe(true);
      expect(appManager.IsAppInstalled('versioned-channel', '1.0.0')).toBe(true);
      expect(appManager.IsAppInstalled('versioned-channel', '3.0.0')).toBe(false);
      expect(appManager.IsAppInstalled('missing-channel', '1.0.0')).toBe(false);
    });

    it('records configured springboard requests with explicit status', () => {
      expect(appManager.ShowChannelStoreSpringboard('dev-channel')).toEqual({
        channelID: 'dev-channel',
        status: 'OK',
        statusMessage: 'Web channel-store springboard simulated',
      });
      expect(appManager.ShowChannelStoreSpringboard('versioned-channel')).toEqual({
        channelID: 'versioned-channel',
        status: 'OK',
        statusMessage: 'Web channel-store springboard simulated',
      });
      expect(appManager.ShowChannelStoreSpringboard('missing-channel')).toEqual({
        channelID: 'missing-channel',
        status: 'NotFound',
        statusMessage: 'No configured web channel-store entry for channel',
      });
      expect(getWebRoAppManagerStateSnapshot().channelStoreSpringboardRequests).toHaveLength(3);
    });

    it('returns unsupported springboard status when no store simulation is configured', () => {
      prepareUITestEnv({
        __hs_ro_app_manager: {
          installedApps: ['dev-channel'],
        },
      });

      expect(new WebRoAppManager().ShowChannelStoreSpringboard('dev-channel')).toEqual({
        channelID: 'dev-channel',
        status: 'Unsupported',
        statusMessage: 'Web channel-store springboard simulation is not configured',
      });
    });
  });

  describe('now playing metadata', () => {
    it('stores metadata and maps supported fields into Media Session', () => {
      const metadataCtor = vi.fn(function MediaMetadata(this: Record<string, unknown>, init: Record<string, unknown>) {
        Object.assign(this, init);
      });
      const mediaSession = { metadata: undefined as MediaMetadata | undefined };
      vi.stubGlobal('MediaMetadata', metadataCtor);
      vi.stubGlobal('navigator', { mediaSession });

      appManager.SetNowPlayingContentMetaData({
        title: 'Episode 1',
        artist: 'The Artist',
        album: 'Season 1',
        hdPosterUrl: 'https://example.test/poster.jpg',
      });

      expect(getWebRoAppManagerStateSnapshot().nowPlayingContentMetaData).toEqual({
        title: 'Episode 1',
        artist: 'The Artist',
        album: 'Season 1',
        hdPosterUrl: 'https://example.test/poster.jpg',
      });
      expect(metadataCtor).toHaveBeenCalledWith({
        title: 'Episode 1',
        artist: 'The Artist',
        album: 'Season 1',
        artwork: [{ src: 'https://example.test/poster.jpg' }],
      });
      expect(mediaSession.metadata).toMatchObject({ title: 'Episode 1' });
    });

    it('keeps state when Media Session is unavailable', () => {
      vi.stubGlobal('navigator', {});

      appManager.SetNowPlayingContentMetaData({ Title: 'Fallback Title' });

      expect(getWebRoAppManagerStateSnapshot().nowPlayingContentMetaData).toEqual({ Title: 'Fallback Title' });
    });
  });

  describe('user and voice state', () => {
    it('persists user signed-in state through localStorage', () => {
      expect(getWebRoAppManagerStateSnapshot().userSignedIn).toBe(false);

      appManager.SetUserSignedIn(true);

      expect(getWebRoAppManagerStateSnapshot().userSignedIn).toBe(true);
      expect(new WebRoAppManager().GetScreensaverTimeout()).toBe(120000);
      expect(localStorage.getItem('hs.web.roAppManager.userSignedIn')).toBe('true');
    });

    it('lets config force signed-in state over persisted state', () => {
      appManager.SetUserSignedIn(false);
      prepareUITestEnv({
        __hs_ro_app_manager: {
          userSignedIn: true,
        },
      });

      expect(getWebRoAppManagerStateSnapshot().userSignedIn).toBe(true);
    });

    it('stores voice action strings but reports system voice selection as unsupported', () => {
      const actions = { play: 'play episode', search: ['search movies', 'find movies'] };

      appManager.SetVoiceActionStrings(actions);

      expect(appManager.StartVoiceActionSelectionRequest()).toBe(false);
      expect(getWebRoAppManagerStateSnapshot()).toMatchObject({
        voiceActionSelectionRequestCount: 1,
        voiceActionSelectionSupported: false,
        voiceActionStrings: actions,
      });
    });

    it('stores automatic audio guide state without claiming browser OS integration', () => {
      appManager.SetAutomaticAudioGuideEnabled(true);

      expect(getWebRoAppManagerStateSnapshot().automaticAudioGuideEnabled).toBe(true);
    });
  });
});
