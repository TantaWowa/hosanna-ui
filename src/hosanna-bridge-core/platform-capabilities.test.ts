import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { FormFactor, PlatformExpression, PlatformId, PlatformOS, PlatformRuntime, resolvePlatformCapabilitiesForId, resolveWebPlatformCapabilities } from './platform-capabilities';


afterEach(() => { setCurrentWebLaunchSearch(''); vi.restoreAllMocks(); });

describe('Roku and its browser simulator capabilities', () => {
  it('keeps native Roku storage and remote input without native mobile services', () => {
    const caps = resolvePlatformCapabilitiesForId(PlatformId.Roku);
    expect(caps).toMatchObject({ platformId: PlatformId.Roku, runtime: PlatformRuntime.RokuSceneGraph, os: PlatformOS.Roku, formFactor: FormFactor.TV, expression: PlatformExpression.TV });
    expect(caps.input).toEqual({ touch: false, mouse: false, keyboard: false, remote: true });
    expect(caps.storage).toEqual({ offlineAssets: true, fileSystem: true, registry: true, fileTransfer: true });
  });

  it('defaults the browser host to a TV simulator with browser input and playback', () => {
    const caps = resolveWebPlatformCapabilities({ search: '' });
    expect(caps).toMatchObject({ platformId: PlatformId.Web, runtime: PlatformRuntime.WebDom, formFactor: FormFactor.TV, expression: PlatformExpression.TV });
    expect(caps.input).toEqual({ touch: false, mouse: true, keyboard: true, remote: true });
    expect(caps.video.htmlElementPlayback).toBe(true);
    expect(caps.storage.offlineAssets).toBe(false);
    expect(caps.orientation).toEqual({ canLockPortrait: false, canAllowLandscapeVideo: false });
  });

  it('uses the current normalized launch state and explicit touch input adapter', () => {
    setCurrentWebLaunchSearch('os=roku&expression=tv&adapters=roku,touch');
    expect(resolveWebPlatformCapabilities().os).toBe(PlatformOS.Roku);
    expect(resolveWebPlatformCapabilities().input.touch).toBe(true);
  });

  it.each(['os=ios&expression=phone', 'os=android&expression=tablet', 'pwa=true&expression=web', 'runtime=native&formFactor=watch'])(
    'does not restore retired runtimes from %s', search => {
      expect(resolveWebPlatformCapabilities({ search })).toMatchObject({ platformId: PlatformId.Web, runtime: PlatformRuntime.WebDom, formFactor: FormFactor.TV, expression: PlatformExpression.TV });
    },
  );

  it('returns independent safe-area values', () => {
    const caps = resolvePlatformCapabilitiesForId(PlatformId.Roku);
    caps.layout.safeAreaInsets.top = 5;
    expect(resolvePlatformCapabilitiesForId(PlatformId.Roku).layout.safeAreaInsets.top).toBe(0);
  });
});
