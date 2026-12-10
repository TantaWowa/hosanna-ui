/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { WebAirPlayCastController } from './WebAirPlayCastController';
import { WebChromecastCastController } from './WebChromecastCastController';

function makeVideo(overrides: Record<string, unknown> = {}): HTMLVideoElement {
  const listeners = new Map<string, Array<(event: Event) => void>>();
  return {
    currentTime: 25,
    paused: false,
    setAttribute: vi.fn(),
    addEventListener: vi.fn((type: string, callback: (event: Event) => void) => {
      const items = listeners.get(type) || [];
      items.push(callback);
      listeners.set(type, items);
    }),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn((event: Event) => {
      const items = listeners.get(event.type) || [];
      items.forEach((callback) => callback(event));
      return true;
    }),
    ...overrides,
  } as any;
}

describe('Web video cast controllers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as any).window = {
      navigator: { userAgent: '' },
    };
    (globalThis as any).document = {
      createElement: vi.fn().mockReturnValue({}),
      body: { appendChild: vi.fn() },
    };
  });

  describe('AirPlay', () => {
    it('is unsupported when WebKit picker APIs are absent', () => {
      const video = makeVideo();
      const controller = new WebAirPlayCastController(video as any);

      expect(controller.isSupported()).toBe(false);
      expect(controller.isAvailable()).toBe(false);
    });

    it('tracks availability from WebKit events', () => {
      const video = makeVideo({ webkitShowPlaybackTargetPicker: vi.fn() });
      const controller = new WebAirPlayCastController(video as any);
      const callback = vi.fn();

      controller.onAvailabilityChanged(callback);
      expect(callback).toHaveBeenLastCalledWith(true);
      video.dispatchEvent(new CustomEvent('webkitplaybacktargetavailabilitychanged', {
        detail: {},
      }));
      const availabilityListener = (video.addEventListener as any).mock.calls.find(
        (call: any[]) => call[0] === 'webkitplaybacktargetavailabilitychanged'
      )[1];
      availabilityListener({ availability: 'available' });

      expect(callback).toHaveBeenLastCalledWith(true);
      expect(controller.isAvailable()).toBe(true);
    });

    it('shows the WebKit playback target picker from custom UI', async () => {
      const picker = vi.fn();
      const video = makeVideo({ webkitShowPlaybackTargetPicker: picker });
      const controller = new WebAirPlayCastController(video as any);

      await controller.showPicker();

      expect(picker).toHaveBeenCalled();
    });

    it('tracks active wireless route state', () => {
      const video = makeVideo({
        webkitShowPlaybackTargetPicker: vi.fn(),
        webkitCurrentPlaybackTargetIsWireless: false,
      });
      const controller = new WebAirPlayCastController(video as any);
      const callback = vi.fn();

      controller.onRouteChanged(callback);
      (video as any).webkitCurrentPlaybackTargetIsWireless = true;
      const routeListener = (video.addEventListener as any).mock.calls.find(
        (call: any[]) => call[0] === 'webkitcurrentplaybacktargetiswirelesschanged'
      )[1];
      routeListener({});

      expect(callback).toHaveBeenLastCalledWith(true);
    });
  });

  describe('Chromecast', () => {
    it('is safe when Chrome and Cast globals are absent', async () => {
      const controller = new WebChromecastCastController({
        getCastMediaState: () => ({ url: 'https://example.com/video.mp4' }),
      });

      expect(controller.isSupported()).toBe(false);
      expect(controller.isAvailable()).toBe(false);
      await expect(controller.showPicker()).resolves.toBeUndefined();
    });

    it('loads current media URL and approximate time into a fake Cast session', async () => {
      const loadMedia = vi.fn().mockResolvedValue(undefined);
      const session = { loadMedia };
      const context = {
        setOptions: vi.fn(),
        addEventListener: vi.fn(),
        getCastState: vi.fn().mockReturnValue('CONNECTED'),
        getCurrentSession: vi.fn().mockReturnValue(session),
        requestSession: vi.fn().mockResolvedValue(session),
      };
      (globalThis as any).window = {
        navigator: { userAgent: 'Chrome/120' },
        cast: {
          framework: {
            CastContext: { getInstance: () => context },
            CastContextEventType: {
              CAST_STATE_CHANGED: 'caststatechanged',
              SESSION_STATE_CHANGED: 'sessionstatechanged',
            },
            CastState: { NO_DEVICES_AVAILABLE: 'NO_DEVICES_AVAILABLE' },
          },
        },
        chrome: {
          cast: {
            AutoJoinPolicy: { ORIGIN_SCOPED: 'origin_scoped' },
            media: {
              DEFAULT_MEDIA_RECEIVER_APP_ID: 'default',
              MediaInfo: vi.fn().mockImplementation((contentId: string, contentType: string) => ({ contentId, contentType })),
              LoadRequest: vi.fn().mockImplementation((mediaInfo: any) => ({ mediaInfo })),
            },
          },
        },
      };

      const controller = new WebChromecastCastController({
        getCastMediaState: () => ({
          url: 'https://example.com/video.mp4',
          contentType: 'video/mp4',
          currentTime: 42,
          paused: false,
          title: 'Example',
        }),
      });

      await controller.showPicker();

      expect(context.requestSession).toHaveBeenCalled();
      expect(loadMedia).toHaveBeenCalledWith(expect.objectContaining({
        currentTime: 42,
        autoplay: true,
        mediaInfo: expect.objectContaining({
          contentId: 'https://example.com/video.mp4',
          contentType: 'video/mp4',
        }),
      }));
    });
  });
});
