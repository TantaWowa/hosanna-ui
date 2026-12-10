import { describe, expect, it } from 'vitest';
import rawCatalog from './web-device-emulation-profiles.json';
import {
  DEVICE_CAPABILITY_IDS,
} from './web-device-emulation-types';
import {
  getWebDeviceEmulationProfileForPreset,
  validateWebDeviceEmulationProfileCatalog,
  WEB_DEVICE_CAPABILITY_DEFINITIONS,
  WEB_DEVICE_EMULATION_PROFILE_CATALOG,
} from './web-device-emulation-profiles';

describe('web device emulation profile catalog', () => {
  it('validates every checked-in device class and capability descriptor', () => {
    expect(WEB_DEVICE_EMULATION_PROFILE_CATALOG.schemaVersion).toBe(1);
    expect(WEB_DEVICE_EMULATION_PROFILE_CATALOG.defaultProfileId).toBe('roku-tv');
    expect(WEB_DEVICE_EMULATION_PROFILE_CATALOG.profiles.length).toBe(1);
    expect(new Set(WEB_DEVICE_CAPABILITY_DEFINITIONS.map(({ id }) => id))).toEqual(new Set(DEVICE_CAPABILITY_IDS));
  });

  it.each([['rokusd', 'roku-tv'], ['rokuhd', 'roku-tv'], ['rokufhd', 'roku-tv']])('maps %s to the %s device class', (presetId, profileId) => {
    expect(getWebDeviceEmulationProfileForPreset(presetId).id).toBe(profileId);
  });

  it('rejects unknown capabilities and malformed runtime values', () => {
    const invalidCapability = cloneCatalog();
    invalidCapability.profiles[0].supported.telepathy = true;
    expect(() => validateWebDeviceEmulationProfileCatalog(invalidCapability)).toThrow('unknown capability');

    const invalidMemory = cloneCatalog();
    invalidMemory.profiles[0].runtime.memory.usagePercent = 101;
    expect(() => validateWebDeviceEmulationProfileCatalog(invalidMemory)).toThrow('must not exceed 100');

  });
});

function cloneCatalog(): {
  profiles: Array<{
    supported: Record<string, boolean>;
    runtime: { memory: { usagePercent: number } };
  }>;
} {
  return JSON.parse(JSON.stringify(rawCatalog)) as {
    profiles: Array<{
      supported: Record<string, boolean>;
      runtime: { memory: { usagePercent: number } };
    }>;
  };
}
