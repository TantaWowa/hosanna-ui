import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { WebRoDeviceInfo } from './WebRoDeviceInfo';
import { WebRoMessagePort } from './WebRoMessagePort';
import { recordWebRoAppManagerInputActivity } from './WebRoAppManager';
import { WebDeviceEmulationState } from '../device-emulation/WebDeviceEmulationState';

vi.mock('../../../hosanna-bridge-core/decorators', async () => {
  const actual = await vi.importActual<typeof import('../../../hosanna-bridge-core/decorators')>(
    '../../../hosanna-bridge-core/decorators'
  );

  return {
    ...actual,
    injectFlag: () => () => undefined,
  };
});

describe('WebRoDeviceInfo', () => {
  let deviceInfo: WebRoDeviceInfo;
  let canPlayType: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal('location', { hostname: '192.0.2.185' });
    vi.stubGlobal('navigator', {
      language: 'en-GB',
      languages: ['en-GB', 'fr-FR'],
      onLine: true,
      userAgent: 'Vitest Browser',
      platform: 'MacIntel',
      deviceMemory: 8,
      connection: {
        type: 'wifi',
        effectiveType: '4g',
      },
    });
    Object.defineProperty(window, 'screen', {
      value: { width: 2560, height: 1440 },
      configurable: true,
    });
    vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
      resolvedOptions: () => ({ locale: 'en-GB', timeZone: 'Europe/London', hourCycle: 'h23' }),
    } as unknown as Intl.DateTimeFormat);
    canPlayType = vi.fn((contentType: string) => {
      if (contentType.includes('avc1') || contentType.includes('mp4a')) return 'probably';
      return '';
    });
    prepareUITestEnv({
      __hs_design_width: 1280,
      __hs_design_height: 720,
      __hs_screen_info: {
        screenWidth: 2560,
        screenHeight: 1440,
      },
      __hs_container: {
        viewManager: {
          invalidateViewState: vi.fn(),
        } as Partial<ViewManager>,
        developerUtils: {},
      },
    });
    const originalCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'audio' || tagName === 'video') {
        return { canPlayType } as unknown as HTMLElement;
      }
      return originalCreateElement(tagName);
    });
    localStorage.clear();
    deviceInfo = new WebRoDeviceInfo();
  });

  afterEach(() => {
    deviceInfo.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  describe('network', () => {
    it('advertises the web host loaded by the emulator', () => {
      expect(deviceInfo.GetIPAddrs()).toEqual({ eth0: '192.0.2.185' });
      expect(deviceInfo.GetConnectionInfo()).toEqual({
        type: 'WiFi',
        ip: '192.0.2.185',
        isConnected: true,
      });
    });

    it('uses navigator online status for internet and link checks', () => {
      expect(deviceInfo.GetInternetStatus()).toBe(true);
      expect(deviceInfo.ForceInternetStatusCheck()).toBe(true);
      expect(deviceInfo.GetLinkStatus()).toBe(true);

      vi.stubGlobal('navigator', { ...navigator, onLine: false });

      expect(deviceInfo.GetInternetStatus()).toBe(false);
      expect(deviceInfo.ForceInternetStatusCheck()).toBe(false);
      expect(deviceInfo.GetLinkStatus()).toBe(false);
    });

    it('pushes online and offline events only for enabled event types', () => {
      const port = { pushMessage: vi.fn() } as unknown as WebRoMessagePort;
      deviceInfo.SetMessagePort(port);

      expect(deviceInfo.EnableInternetStatusEvent(true)).toBe(true);
      window.dispatchEvent(new Event('offline'));

      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { internetStatus: false },
      });
      expect(port.pushMessage).not.toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { linkStatus: false },
      });

      deviceInfo.EnableLinkStatusEvent(true);
      window.dispatchEvent(new Event('online'));

      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { internetStatus: true },
      });
      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { linkStatus: true },
      });
    });
  });

  it('does not log when the dev-only emulation service is absent', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    deviceInfo.dispose();

    deviceInfo = new WebRoDeviceInfo();

    expect(error).not.toHaveBeenCalled();
  });

  describe('display', () => {
    it('derives display size from screen info and UI resolution from Hosanna design globals', () => {
      expect(deviceInfo.GetDisplaySize()).toEqual({ width: 2560, height: 1440 });
      expect(deviceInfo.GetDisplayMode()).toBe('1080p');
      expect(deviceInfo.GetDisplayAspectRatio()).toBe('16x9');
      expect(deviceInfo.GetUIResolution()).toEqual({ width: 1280, height: 720, name: 'HD' });
      expect(deviceInfo.GetDisplayProperties()).toEqual({
        resolution: '2560x1440',
        width: 2560,
        height: 1440,
        hdr: false,
        uiResolution: { width: 1280, height: 720, name: 'HD' },
        aspectRatio: '16x9',
      });
    });

    it('separates the emulated output from both the design surface and the host screen', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state);
      expect(deviceInfo.GetDisplayMode()).toBe('720p');
      expect(deviceInfo.GetVideoMode()).toBe('1080p');
      expect(deviceInfo.GetDisplaySize()).toEqual({ width: 1920, height: 1080 });
      expect(deviceInfo.GetUIResolution()).toEqual({ width: 1920, height: 1080, name: 'FHD' });
      expect(deviceInfo.GetSupportedGraphicsResolutions()).toEqual([
        { width: 720, height: 480, name: 'SD', ui: false, preferred: false },
        { width: 1280, height: 720, name: 'HD', ui: false, preferred: false },
        { width: 1920, height: 1080, name: 'FHD', ui: true, preferred: true },
      ]);
      state.applyProfile('roku-tv', 'rokuhd');
      expect(deviceInfo.GetUIResolution().name).toBe('HD');
      expect(deviceInfo.GetVideoMode()).toBe('720p');
      expect(deviceInfo.GetSupportedGraphicsResolutions().filter((mode: { ui: boolean }) => mode.ui)).toEqual([
        { width: 1280, height: 720, name: 'HD', ui: true, preferred: true },
      ]);
    });

    it('ties supported graphics resolutions to Hosanna design resolutions', () => {
      expect(deviceInfo.GetSupportedGraphicsResolutions()).toEqual([
        { width: 1280, height: 720, name: 'HD', ui: true, preferred: true },
        { width: 1920, height: 1080, name: 'FHD', ui: false, preferred: false },
      ]);
    });
  });

  describe('codec and drm', () => {
    it('keeps offline capability fixtures separate from user overrides and host playback', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state, {});
      expect(deviceInfo.CanDecodeVideo({ Codec: 'hevc', Profile: 'main', Level: '5.1' })).toEqual({ result: true });
      expect(deviceInfo.CanDecodeVideo({ codec: 'vp9', profile: 'profile 0' })).toEqual({ result: true });
      expect(deviceInfo.CanDecodeVideo({ codec: 'vp9', profile: 'invalid' })).toEqual({ result: false });
      expect(deviceInfo.GetDrmInfoEx()).toEqual({ widevine: {} });
      const overridden = new WebRoDeviceInfo(state, { CanDecodeVideo: false, GetDrmInfoEx: {} });
      expect(overridden.CanDecodeVideo({ codec: 'hevc' })).toBe(false);
      expect(overridden.GetDrmInfoEx()).toEqual({});
      overridden.dispose();
      expect(deviceInfo.CanDecodeVideo({ codec: 'hevc' }).result).toBe(true);
      expect(canPlayType).not.toHaveBeenCalled();
    });

    it('uses HTMLMediaElement.canPlayType for decode checks', () => {
      expect(deviceInfo.CanDecodeAudio({ Codec: 'aac' })).toMatchObject({
        result: true,
        confidence: 'probably',
        contentType: 'audio/mp4; codecs="mp4a.40.2"',
      });
      expect(deviceInfo.CanDecodeVideo({ Codec: 'h264' })).toMatchObject({
        result: true,
        confidence: 'probably',
        contentType: 'video/mp4; codecs="avc1.42E01E"',
      });
      expect(deviceInfo.CanDecodeVideo({ Codec: 'unknown' })).toMatchObject({
        result: false,
        confidence: '',
      });
      expect(canPlayType).toHaveBeenCalled();
    });

    it('returns explicit unsupported DRM info instead of fake Widevine support', () => {
      expect(deviceInfo.GetDrmInfo()).toEqual({ playready: false, widevine: false, fairplay: false, known: false });
      expect(deviceInfo.GetDrmInfoEx()).toEqual({ playready: false, widevine: false, fairplay: false, known: false });
    });
  });

  describe('locale, time, and identity', () => {
    it('maps locale and time values from browser APIs', () => {
      expect(deviceInfo.GetCurrentLocale()).toBe('en_GB');
      expect(deviceInfo.GetPreferredCaptionLanguage()).toBe('eng');
      expect(deviceInfo.GetTimeZone()).toBe('Europe/London');
      expect(deviceInfo.GetClockFormat()).toBe('24hr');
      expect(deviceInfo.GetCountryCode()).toBe('');
      expect(deviceInfo.GetUserCountryCode()).toBe('');
    });

    it('does not invent advertising identifiers and persists only local web IDs', () => {
      expect(deviceInfo.GetAdvertisingId()).toBe('');
      expect(deviceInfo.GetRIDA()).toBe('');
      expect(deviceInfo.IsAdIdTrackingDisabled()).toBe(true);
      expect(deviceInfo.IsRIDADisabled()).toBe(true);

      const uniqueId = deviceInfo.GetDeviceUniqueId();
      const clientId = deviceInfo.GetClientTrackingId();
      const channelId = deviceInfo.GetChannelClientId();
      const nextDeviceInfo = new WebRoDeviceInfo();

      expect(uniqueId).toMatch(/^[0-9a-f-]{36}$/i);
      expect(nextDeviceInfo.GetDeviceUniqueId()).toBe(uniqueId);
      expect(nextDeviceInfo.GetClientTrackingId()).toBe(clientId);
      expect(nextDeviceInfo.GetChannelClientId()).toBe(channelId);
    });
  });

  describe('app focus events and unsupported values', () => {
    it('wires focus and blur events to the message port when enabled', () => {
      const port = { pushMessage: vi.fn() } as unknown as WebRoMessagePort;
      deviceInfo.SetMessagePort(port);
      deviceInfo.EnableAppFocusEvent(true);

      window.dispatchEvent(new Event('blur'));
      window.dispatchEvent(new Event('focus'));

      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { appFocused: false },
      });
      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { appFocused: true },
      });
    });

    it('returns explicit unsupported defaults where browsers do not expose Roku equivalents', () => {
      expect(deviceInfo.GetExternalIp()).toBe('');
      expect(deviceInfo.GetAudioOutputChannel()).toBe('Unknown');
      expect(deviceInfo.GetGeneralMemoryLevel()).toBe('Normal');
      expect(deviceInfo.IsHDMIConnected()).toBe(false);
      expect(deviceInfo.IsStoreDemoMode()).toBe(false);
      recordWebRoAppManagerInputActivity();
      expect(deviceInfo.TimeSinceLastKeypress()).toBeLessThan(50);
    });

    it('delivers repeatable emulated memory warnings through the opt-in roDeviceInfo port', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state);
      const port = { pushMessage: vi.fn() } as unknown as WebRoMessagePort;
      deviceInfo.SetMessagePort(port);

      state.trigger({ type: 'memoryPressure', level: 'Low' });
      expect(port.pushMessage).not.toHaveBeenCalled();

      deviceInfo.EnableLowGeneralMemoryEvent(true);
      state.trigger({ type: 'memoryPressure', level: 'Critical' });
      state.trigger({ type: 'memoryPressure', level: 'Critical' });

      expect(port.pushMessage).toHaveBeenCalledTimes(2);
      expect(port.pushMessage).toHaveBeenLastCalledWith({
        type: 'roDeviceInfoEvent',
        data: expect.objectContaining({
          eventType: 'lowGeneralMemory',
          generalMemoryLevel: 'Critical',
          memoryPressureSource: 'web-emulator',
          memoryPressureScope: 'application',
          simulated: true,
        }),
      });

      deviceInfo.EnableLowGeneralMemoryEvent(false);
      state.trigger({ type: 'memoryPressure', level: 'Low' });
      expect(port.pushMessage).toHaveBeenCalledTimes(2);

      deviceInfo.EnableLowGeneralMemoryEvent(true);
      state.patch({ capabilities: { memoryPressure: false } });
      state.trigger({ type: 'memoryPressure', level: 'Low' });
      expect(port.pushMessage).toHaveBeenCalledTimes(2);
    });
  });

  describe('forcedDeviceInfo overrides', () => {
    beforeEach(() => {
      deviceInfo.forcedDeviceInfo = {
        GetAdvertisingId: 'forced-ad-id',
        GetAudioOutputChannel: 'Mono',
        GetClientTrackingId: 'forced-client-id',
        GetDeviceUniqueId: 'forced-unique-id',
        GetConnectionType: 'Ethernet',
        GetConnectionInfo: { type: 'Ethernet', ip: '10.0.0.2' },
        GetLinkStatus: false,
        GetIPAddrs: { eth0: '10.0.0.1' },
        IsAudioGuideEnabled: true,
        TimeSinceLastKeypress: 555,
        GetCaptionsMode: 'On',
        GetCaptionsOption: 'forced-caption',
        GetRandomUUID: '00000000-0000-0000-0000-000000000000',
        CanDecodeAudio: false,
        CanDecodeVideo: false,
        EnableInternetStatusEvent: false,
        EnableLinkStatusEvent: false,
        ForceInternetStatusCheck: false,
        GetInternetStatus: false,
        GetExternalIp: '1.2.3.4',
        GetDisplayProperties: { resolution: '800x600', hdr: true },
        GetUIResolution: { width: 800, height: 600, name: 'SVGA' },
        GetVideoMode: '720p',
        GetDisplayType: 'CRT',
        GetDisplayMode: '720p',
        GetDisplayAspectRatio: '4x3',
        GetDisplaySize: { width: 800, height: 600 },
        GetDrmInfo: { drmType: 'PlayReady', supported: false },
        GetDrmInfoEx: { drmType: 'PlayReady', version: 'v2.0' },
        GetModel: 'ForcedModel',
        GetModelDisplayName: 'Forced Model',
        GetModelType: 'FORCED',
        GetFriendlyName: 'ForcedDevice',
        GetVersion: '9.9.9',
        GetOSVersion: { major: '9', minor: '9', revision: '9', build: '9999' },
        GetSoundEffectsVolume: 99,
        GetChannelClientId: 'forced-channel-client-id',
        GetRIDA: 'forced-rida',
        IsAdIdTrackingDisabled: false,
        IsRIDADisabled: true,
        IsHDMIConnected: true,
        IsStoreDemoMode: true,
        GetCountryCode: 'GB',
        GetUserCountryCode: 'GB',
        GetPreferredCaptionLanguage: 'fra',
        GetTimeZone: 'CET',
        GetCurrentLocale: 'fr-FR',
        GetClockFormat: '24hr',
        GetGraphicsPlatform: 'forced-gl',
        GetSupportedGraphicsResolutions: ['SVGA'],
        GetGeneralMemoryLevel: 'Low',
        GetModelDetails: { modelName: 'Forced', version: '9999' },
        GetAudioDecodeInfo: { codec: 'forced', supported: false },
        GetVideoDecodeInfo: { codec: 'forced', resolution: 'SVGA', hdr: true },
      };
    });

    it('returns forced values for deterministic tests and rigs', () => {
      expect(deviceInfo.GetAdvertisingId()).toBe('forced-ad-id');
      expect(deviceInfo.GetAudioOutputChannel()).toBe('Mono');
      expect(deviceInfo.GetClientTrackingId()).toBe('forced-client-id');
      expect(deviceInfo.GetDeviceUniqueId()).toBe('forced-unique-id');
      expect(deviceInfo.GetConnectionType()).toBe('Ethernet');
      expect(deviceInfo.GetConnectionInfo()).toEqual({ type: 'Ethernet', ip: '10.0.0.2' });
      expect(deviceInfo.GetLinkStatus()).toBe(false);
      expect(deviceInfo.GetIPAddrs()).toEqual({ eth0: '10.0.0.1' });
      expect(deviceInfo.IsAudioGuideEnabled()).toBe(true);
      expect(deviceInfo.TimeSinceLastKeypress()).toBe(555);
      expect(deviceInfo.GetCaptionsMode()).toBe('On');
      expect(deviceInfo.GetCaptionsOption('text/font')).toBe('forced-caption');
      expect(deviceInfo.GetRandomUUID()).toBe('00000000-0000-0000-0000-000000000000');
      expect(deviceInfo.CanDecodeAudio({})).toBe(false);
      expect(deviceInfo.CanDecodeVideo({})).toBe(false);
      expect(deviceInfo.EnableInternetStatusEvent(true)).toBe(false);
      expect(deviceInfo.EnableLinkStatusEvent(true)).toBe(false);
      expect(deviceInfo.ForceInternetStatusCheck()).toBe(false);
      expect(deviceInfo.GetInternetStatus()).toBe(false);
      expect(deviceInfo.GetExternalIp()).toBe('1.2.3.4');
      expect(deviceInfo.GetDisplayProperties()).toEqual({ resolution: '800x600', hdr: true });
      expect(deviceInfo.GetUIResolution()).toEqual({ width: 800, height: 600, name: 'SVGA' });
      expect(deviceInfo.GetVideoMode()).toBe('720p');
      expect(deviceInfo.GetDisplayType()).toBe('CRT');
      expect(deviceInfo.GetDisplayMode()).toBe('720p');
      expect(deviceInfo.GetDisplayAspectRatio()).toBe('4x3');
      expect(deviceInfo.GetDisplaySize()).toEqual({ width: 800, height: 600 });
      expect(deviceInfo.GetDrmInfo()).toEqual({ drmType: 'PlayReady', supported: false });
      expect(deviceInfo.GetDrmInfoEx()).toEqual({ drmType: 'PlayReady', version: 'v2.0' });
      expect(deviceInfo.GetModel()).toBe('ForcedModel');
      expect(deviceInfo.GetModelDisplayName()).toBe('Forced Model');
      expect(deviceInfo.GetModelType()).toBe('FORCED');
      expect(deviceInfo.GetFriendlyName()).toBe('ForcedDevice');
      expect(deviceInfo.GetVersion()).toBe('9.9.9');
      expect(deviceInfo.GetOSVersion()).toEqual({ major: '9', minor: '9', revision: '9', build: '9999' });
      expect(deviceInfo.GetSoundEffectsVolume()).toBe(99);
      expect(deviceInfo.GetChannelClientId()).toBe('forced-channel-client-id');
      expect(deviceInfo.GetRIDA()).toBe('forced-rida');
      expect(deviceInfo.IsAdIdTrackingDisabled()).toBe(false);
      expect(deviceInfo.IsRIDADisabled()).toBe(true);
      expect(deviceInfo.IsHDMIConnected()).toBe(true);
      expect(deviceInfo.IsStoreDemoMode()).toBe(true);
      expect(deviceInfo.GetCountryCode()).toBe('GB');
      expect(deviceInfo.GetUserCountryCode()).toBe('GB');
      expect(deviceInfo.GetPreferredCaptionLanguage()).toBe('fra');
      expect(deviceInfo.GetTimeZone()).toBe('CET');
      expect(deviceInfo.GetCurrentLocale()).toBe('fr-FR');
      expect(deviceInfo.GetClockFormat()).toBe('24hr');
      expect(deviceInfo.GetGraphicsPlatform()).toBe('forced-gl');
      expect(deviceInfo.GetSupportedGraphicsResolutions()).toEqual(['SVGA']);
      expect(deviceInfo.GetGeneralMemoryLevel()).toBe('Low');
      expect(deviceInfo.GetModelDetails()).toEqual({ modelName: 'Forced', version: '9999' });
      expect(deviceInfo.GetAudioDecodeInfo()).toEqual({ codec: 'forced', supported: false });
      expect(deviceInfo.GetVideoDecodeInfo()).toEqual({ codec: 'forced', resolution: 'SVGA', hdr: true });
    });
  });

  describe('message ports and captions', () => {
    it('stores the configured message port', () => {
      const port = { pushMessage: vi.fn() } as unknown as WebRoMessagePort;
      expect(deviceInfo.GetMessagePort()).toBeNull();
      deviceInfo.SetMessagePort(port);
      expect(deviceInfo.GetMessagePort()).toBe(port);
    });

    it('supports captions mode updates', () => {
      expect(deviceInfo.GetCaptionsMode()).toBe('Off');
      expect(deviceInfo.SetCaptionsMode('On')).toBe(true);
      expect(deviceInfo.GetCaptionsMode()).toBe('On');
      expect(deviceInfo.SetCaptionsMode('Invalid')).toBe(false);
      expect(deviceInfo.GetCaptionsOption('text/font')).toBe('Default');
    });

    it('rejects caption changes when the emulated device has captions disabled', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state);
      const port = { pushMessage: vi.fn() } as unknown as WebRoMessagePort;
      deviceInfo.SetMessagePort(port);
      state.patch({ capabilities: { captions: { available: false } } });

      expect(deviceInfo.SetCaptionsMode('On')).toBe(false);
      expect(deviceInfo.GetCaptionsMode()).toBe('Off');
      expect(port.pushMessage).not.toHaveBeenCalledWith(expect.objectContaining({ captionsMode: 'On' }));
    });
  });

  describe('device emulation state', () => {
    it('keeps identity, features, network, memory, accessibility, and output getters coherent', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState(undefined, 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state);

      expect(deviceInfo.GetModel()).toBe('Roku FHD');
      expect(deviceInfo.GetModelDisplayName()).toBe('Roku FHD');
      expect(deviceInfo.GetModelDetails()).toMatchObject({
        manufacturer: 'Roku',
        profileId: 'roku-tv',
        presetId: 'rokufhd',
      });
      expect(deviceInfo.GetVersion()).toBe('Vitest Browser');
      expect(deviceInfo.GetOSVersion()).toEqual({
        major: '14',
        minor: '0',
        revision: '0',
        build: 'simulated',
      });
      expect(deviceInfo.HasFeature('remote')).toBe(true);
      expect(deviceInfo.GetConnectionType()).toBe('Ethernet');
      expect(deviceInfo.GetInternetStatus()).toBe(true);

      state.patch({
        capabilities: { remote: { available: false } },
        runtime: {
          network: {
            connectionType: 'wifi',
            connected: true,
            linkStatus: true,
            internetReachable: false,
            ipAddrs: { wlan0: '10.0.0.7' },
          },
          accessibility: { screenReaderEnabled: true, captionsMode: 'On' },
          memory: { level: 'Critical' },
          output: { hdr: false, hdmiConnected: true },
        },
      });

      expect(deviceInfo.HasFeature('remote')).toBe(false);
      expect(deviceInfo.GetConnectionType()).toBe('WiFi');
      expect(deviceInfo.GetInternetStatus()).toBe(false);
      expect(deviceInfo.GetLinkStatus()).toBe(true);
      expect(deviceInfo.GetIPAddrs()).toEqual({ wlan0: '10.0.0.7' });
      expect(deviceInfo.GetConnectionInfo()).toMatchObject({
        type: 'WiFi',
        ip: '10.0.0.7',
        isConnected: true,
      });
      expect(deviceInfo.GetGeneralMemoryLevel()).toBe('Critical');
      expect(deviceInfo.IsAudioGuideEnabled()).toBe(true);
      expect(deviceInfo.GetCaptionsMode()).toBe('On');
      expect(deviceInfo.GetDisplayProperties()).toMatchObject({ hdr: false });
      expect(deviceInfo.IsHDMIConnected()).toBe(true);
    });

    it('notifies the observable captionsMode field when the popup changes captions', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state);
      const observer = vi.fn();
      deviceInfo.observeField('captionsMode', observer);

      state.patch({ runtime: { accessibility: { captionsMode: 'On' } } });

      expect(observer).toHaveBeenCalledOnce();
      const event = observer.mock.calls[0][0] as { GetField(): string; GetData(): unknown };
      expect(event.GetField()).toBe('captionsMode');
      expect(event.GetData()).toBe('On');
    });

    it('emits enabled roDeviceInfo status events from the same persistent state', () => {
      deviceInfo.dispose();
      const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
      deviceInfo = new WebRoDeviceInfo(state);
      const port = { pushMessage: vi.fn() } as unknown as WebRoMessagePort;
      deviceInfo.SetMessagePort(port);
      deviceInfo.EnableInternetStatusEvent(true);
      deviceInfo.EnableLinkStatusEvent(true);
      deviceInfo.EnableAppFocusEvent(true);
      deviceInfo.EnableAudioGuideChangedEvent(true);

      state.patch({
        runtime: {
          network: { internetReachable: false, linkStatus: false },
          lifecycle: { state: 'inactive' },
          accessibility: { screenReaderEnabled: true },
        },
      });

      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { internetStatus: false },
      });
      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { linkStatus: false },
      });
      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { appFocused: false },
      });
      expect(port.pushMessage).toHaveBeenCalledWith({
        type: 'roDeviceInfoEvent',
        data: { audioGuideEnabled: true },
      });
    });
  });
});
