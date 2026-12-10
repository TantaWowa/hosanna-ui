import { describe, expect, it } from 'vitest';
import {
  DEVICE_PRESETS,
} from '@hs-src/hosanna-ui/lib/device-presets';
import { DEVICE_VIEWPORT_PRESET_IDS } from './DeviceViewportRigBase';

describe('DeviceViewportRigBase device catalogue', () => {
  it('offers the three Roku resolutions', () => {
    expect(DEVICE_VIEWPORT_PRESET_IDS).toEqual(Object.keys(DEVICE_PRESETS));
    expect(DEVICE_VIEWPORT_PRESET_IDS).toEqual(['rokusd', 'rokuhd', 'rokufhd']);

  });
});
