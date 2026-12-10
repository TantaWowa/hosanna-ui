import { describe, expect, it } from 'vitest';
import { DeviceLayoutOrientation, Expression } from '@hs-src/hosanna-bridge-core/api';
import {
  DEVICE_PRESETS,
  getDevicePreset,
  getDevicePresetInsets,
  getPresetMetrics,
  getPresetRendererMetrics,
  resolveDevicePresetOrientation,
} from './device-presets';

describe('Roku simulator presets', () => {
  it('exposes only the existing Roku output profiles', () => {
    expect(Object.keys(DEVICE_PRESETS)).toEqual(['rokusd', 'rokuhd', 'rokufhd']);
    expect(getDevicePreset(' RokuHD ')).toBe(DEVICE_PRESETS.rokuhd);
    expect(getDevicePreset('unknown-device')).toBeUndefined();
    expect(getDevicePreset('galaxy-z-fold-open')).toBeUndefined();
    expect(getDevicePreset(undefined)).toBeUndefined();
  });

  it.each([
    ['rokusd', 640, 360],
    ['rokuhd', 1280, 720],
    ['rokufhd', 1920, 1080],
  ] as const)('keeps %s output separate from canonical FHD rendering', (id, width, height) => {
    const preset = DEVICE_PRESETS[id];
    expect(getPresetMetrics(preset, DeviceLayoutOrientation.Landscape)).toEqual({ width, height, dpi: width });
    expect(getPresetRendererMetrics(preset, DeviceLayoutOrientation.Landscape)).toEqual({ width: 1920, height: 1080 });
    expect(resolveDevicePresetOrientation('portrait', preset)).toBe(DeviceLayoutOrientation.Landscape);
    expect(preset).toMatchObject({ os: 'roku', expression: Expression.TV, adapters: 'roku', touch: false, rotatable: false, previewChromeId: 'tv-16x9' });
  });

  it('returns inset copies so callers cannot mutate the catalogue', () => {
    const preset = DEVICE_PRESETS.rokuhd;
    const insets = getDevicePresetInsets(preset, DeviceLayoutOrientation.Landscape)!;
    insets.safeAreaInsets!.top = 50;
    expect(getDevicePresetInsets(preset, DeviceLayoutOrientation.Landscape)!.safeAreaInsets!.top).toBe(0);
  });
});
