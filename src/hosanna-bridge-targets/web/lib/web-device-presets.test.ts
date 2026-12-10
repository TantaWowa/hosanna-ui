import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getHosannaWebLaunchSearch } from './hosanna-web-launch-bootstrap';
import {
  _resetWebDeviceChromeWarnings,
  buildWebDevicePresetSelectionUrl,
  getWebDeviceChromeMode,
  isWebDevicePresetGeometryMatch,
  shouldEnableWebDeviceChrome,
  getWebDevicePreset,
} from './web-device-presets';

describe('web device preview chrome policy', () => {
  beforeEach(() => {
    _resetWebDeviceChromeWarnings();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['auto', 'on'] as const)('enables recognized exact presets in %s mode', (mode) => {
    const params = getHosannaWebLaunchSearch(`device=rokufhd&deviceChrome=${mode}`);

    expect(shouldEnableWebDeviceChrome(params, true)).toBe(true);
    expect(isWebDevicePresetGeometryMatch(params, getWebDevicePreset('rokufhd')!)).toBe(true);
  });

  it('treats an absent mode as auto and production as off', () => {
    const params = getHosannaWebLaunchSearch('device=rokuhd');

    expect(getWebDeviceChromeMode(params, true)).toBe('auto');
    expect(shouldEnableWebDeviceChrome(params, true)).toBe(true);
    expect(getWebDeviceChromeMode(params, false)).toBe('off');
    expect(shouldEnableWebDeviceChrome(params, false)).toBe(false);
  });

  it('keeps explicit off, unknown devices, and custom dimensions unframed', () => {
    expect(shouldEnableWebDeviceChrome(
      getHosannaWebLaunchSearch('device=rokufhd&deviceChrome=off'),
      true,
    )).toBe(false);
    expect(shouldEnableWebDeviceChrome(
      getHosannaWebLaunchSearch('device=not-real'),
      true,
    )).toBe(false);
    expect(shouldEnableWebDeviceChrome(
      getHosannaWebLaunchSearch('device=rokufhd&designWidth=390&designHeight=844'),
      true,
    )).toBe(false);
  });

  it.each(['rokusd', 'rokuhd', 'rokufhd'])(
    'keeps scaled TV output active while %s chrome is explicitly off',
    (devicePreset) => {
      const params = getHosannaWebLaunchSearch(`device=${devicePreset}&deviceChrome=off`);
      const preset = getWebDevicePreset(devicePreset)!;

      expect(isWebDevicePresetGeometryMatch(params, preset)).toBe(true);
      expect(shouldEnableWebDeviceChrome(params, true)).toBe(false);
    },
  );

  it.each([
    ['rokusd', '640'],
    ['rokuhd', '1280'],
    ['rokufhd', '1920'],
  ] as const)(
    'keeps the Roku FHD app coordinate space while %s targets a %spx-wide output',
    (devicePreset, outputWidth) => {
      const params = getHosannaWebLaunchSearch(`device=${devicePreset}`);

      expect(params.get('designWidth')).toBe('1920');
      expect(params.get('designHeight')).toBe('1080');
      expect(params.get('dpi')).toBe(outputWidth);
    },
  );

  it('warns once per invalid value and falls back to auto', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => { });
    const params = getHosannaWebLaunchSearch('device=rokufhd&deviceChrome=maybe');

    expect(getWebDeviceChromeMode(params, true)).toBe('auto');
    expect(getWebDeviceChromeMode(params, true)).toBe('auto');
    expect(shouldEnableWebDeviceChrome(params, true)).toBe(true);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('changes only the raw device value in picker navigation URLs', () => {
    const result = new URL(buildWebDevicePresetSelectionUrl(
      'https://preview.example/app?device=rokufhd&adapters=touch%2Cmouse&contentId=episode-1&tag=a&tag=b#details',
      'rokuhd',
    ));

    expect(result.pathname).toBe('/app');
    expect(result.hash).toBe('#details');
    expect(result.searchParams.get('device')).toBe('rokuhd');
    expect(result.searchParams.get('adapters')).toBe('touch,mouse');
    expect(result.searchParams.get('contentId')).toBe('episode-1');
    expect(result.searchParams.getAll('tag')).toEqual(['a', 'b']);
    expect(result.searchParams.has('designWidth')).toBe(false);
    expect(result.searchParams.has('orientation')).toBe(false);
  });
});
