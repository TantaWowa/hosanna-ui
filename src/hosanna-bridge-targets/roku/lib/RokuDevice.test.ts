// CRITICAL: Pre-emptively mock platform-only modules that may be imported transitively
// These do not exist in the web test environment and must be mocked BEFORE any imports execute
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {}
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { beforeEach, describe, expect, it } from 'vitest';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ViewManager } from '@hs-src/hosanna-ui/lib/ViewManager';
import { WebRoDeviceInfo } from '../../web/brs/WebRoDeviceInfo';
import { RokuDevice } from './RokuDevice';

//We only want to mock injectFlag, in this case
vi.mock('../../../hosanna-bridge-core/decorators', async () => {
  const actual = await vi.importActual<typeof import('../../../hosanna-bridge-core/decorators')>(
    '../../../hosanna-bridge-core/decorators'
  );

  return {
    ...actual,
    injectFlag: () => () => undefined,
  };
});



describe('Device', () => {

  beforeEach(() => {
    prepareUITestEnv({
      __hs_container: {
        viewManager: {
          invalidateViewState: vi.fn(),
        } as Partial<ViewManager>,
        // Debug flags are no longer injected on Roku due to timing - getFlag returns undefined
        developerUtils: { getFlag: vi.fn().mockReturnValue(undefined) },
        sharedHosannaDevicePlaybackInfo: {},
        deviceLayout: { sync: vi.fn(), configure: vi.fn() },
        deviceRegistry: { read: vi.fn(), write: vi.fn(), delete: vi.fn() },
      },
    });
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('isDeviceMatch', () => {
    it('should return true for matching device models', () => {
      const rokuDevice = new RokuDevice();
      const patterns = ['^382', '^394'];
      const model = '3820X';
      expect(rokuDevice.isDeviceMatch(patterns, model)).toBe(true);
    });

    it('should return false for non-matching device models', () => {
      const rokuDevice = new RokuDevice();
      const patterns = ['^382', '^394'];
      const model = '1234X';
      expect(rokuDevice.isDeviceMatch(patterns, model)).toBe(false);
    });
  });


  describe('getDeviceQuality', () => {
    const createRokuDevice = (model: string, graphics: string) => {
      const device = new RokuDevice();
      device.deviceInfo = {
        GetModel: () => model,
        GetGraphicsPlatform: () => graphics,
      } as unknown as WebRoDeviceInfo;

      return device;
    };

    const testCases: [string, string, 'low' | 'medium' | 'high'][] = [
      ['2000', 'directfb', 'low'],
      ['2000', 'opengl', 'low'],
      ['2720X', 'directfb', 'low'],
      ['3000X', 'directfb', 'low'],
      ['5000X', 'directfb', 'low'],
      ['8000X', 'directfb', 'low'],
      ['4210', 'opengl', 'low'],
      ['4210', 'opengl', 'low'],
      ['4230', 'opengl', 'low'],
      ['4230X', 'opengl', 'low'],
      ['D000X', 'opengl', 'low'],
      ['H000X', 'opengl', 'low'],
      ['3600', 'opengl', 'low'],
      ['3900X', 'opengl', 'high'],
      ['3930X', 'opengl', 'high'],
      ['3910X', 'opengl', 'high'],
      ['3800', 'opengl', 'high'],
      ['3900', 'opengl', 'high'],
      ['3800X', 'opengl', 'high'],
      ['3910', 'opengl', 'high'],
      ['3820', 'opengl', 'high'],
      ['3821', 'opengl', 'high'],
      ['3930', 'opengl', 'high'],
      ['3900', 'opengl', 'high'],
      ['3920X', 'opengl', 'high'],
      ['3920X', 'opengl', 'high'],
      ['4660X', 'opengl', 'high'],
      ['4660X', 'opengl', 'high'],
      ['4800X', 'opengl', 'high'],
      ['7000X', 'opengl', 'high'],
      ['9000', 'opengl', 'high'],
      ['A000X', 'opengl', 'high'],
      ['C000X', 'opengl', 'high'],
      ['E000X', 'opengl', 'high'],
      ['G000X', 'opengl', 'high'],
    ];

    for (const [model, graphics, expected] of testCases) {
      it(`returns ${expected} for model ${model} with graphics ${graphics}`, () => {
        const device = createRokuDevice(model, graphics);
        expect(device.getDeviceQuality()).toBe(expected);
      });
    }

    it('returns high for unknown new device (Z9999, opengl)', () => {
      const device = createRokuDevice('Z9999', 'opengl');
      expect(device.getDeviceQuality()).toBe('high');
    });
  });
});