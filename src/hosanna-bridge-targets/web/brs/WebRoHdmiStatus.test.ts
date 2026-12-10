import { describe, it, expect, beforeEach, vi } from 'vitest';


vi.mock('../../../hosanna-bridge-core/decorators', async () => {
  const actual = await vi.importActual<typeof import('../../../hosanna-bridge-core/decorators')>(
    '../../../hosanna-bridge-core/decorators'
  );

  return {
    ...actual,
    injectFlag: () => () => undefined,
  };
});

import { WebRoHdmiStatus } from './WebRoHdmiStatus';
import { WebRoMessagePort } from './WebRoMessagePort';

describe('WebRoHdmiStatus', () => {
  let hdmiStatus: WebRoHdmiStatus;

  beforeEach(() => {
    SetGlobalAA({
      __hs_container: {
        developerUtils: { getFlag: vi.fn().mockReturnValue(undefined) },
      },
      __hs_pre_init_commands: [],
    });
    hdmiStatus = new WebRoHdmiStatus();
    hdmiStatus.forcedDeviceInfo = undefined;
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('constructor', () => {
    it('should create an instance', () => {
      expect(hdmiStatus).toBeInstanceOf(WebRoHdmiStatus);
    });
  });

  describe('IsConnected', () => {
    it('should return false by default because browsers cannot expose HDMI cable state', () => {
      expect(hdmiStatus.IsConnected()).toBe(false);
    });

    it('should return forced disconnected value if set', () => {
      hdmiStatus.forcedDeviceInfo = { isConnected: false };
      expect(hdmiStatus.IsConnected()).toBe(false);
    });

    it('should return forced connected value if set', () => {
      hdmiStatus.forcedDeviceInfo = { isConnected: true };
      expect(hdmiStatus.IsConnected()).toBe(true);
    });
  });

  describe('GetHdcpVersion', () => {
    it('should return an empty version by default because browsers cannot expose HDCP state', () => {
      expect(hdmiStatus.GetHdcpVersion()).toBe('');
    });

    it('should return forced version if set', () => {
      hdmiStatus.forcedDeviceInfo = { isConnected: true, hdcpVersion: '1.4' };
      expect(hdmiStatus.GetHdcpVersion()).toBe('1.4');
    });

    it('should support version-specific simulation values', () => {
      hdmiStatus.forcedDeviceInfo = { hdcpVersion: '2.3' };
      expect(hdmiStatus.GetHdcpVersion()).toBe('2.3');
    });
  });

  describe('IsHdcpActive', () => {
    it('should return false by default because DRM/EME support is not physical HDCP status', () => {
      expect(hdmiStatus.IsHdcpActive('2.2')).toBe(false);
      expect(hdmiStatus.IsHdcpActive('1.4')).toBe(false);
    });

    it('should return forced inactive value if set', () => {
      hdmiStatus.forcedDeviceInfo = { isConnected: true, hdcpVersion: '2.2', isHdcpActive: { '2.2': false } };
      expect(hdmiStatus.IsHdcpActive('2.2')).toBe(false);
    });

    it('should return forced active value for a matching version', () => {
      hdmiStatus.forcedDeviceInfo = { isConnected: true, hdcpVersion: '2.2', isHdcpActive: { '2.2': true } };
      expect(hdmiStatus.IsHdcpActive('2.2')).toBe(true);
    });

    it('should return false if forced value is missing for version', () => {
      hdmiStatus.forcedDeviceInfo = { isConnected: true, hdcpVersion: '2.2', isHdcpActive: {} };
      expect(hdmiStatus.IsHdcpActive('1.4')).toBe(false);
    });

    it('should return false for all versions when forced disconnected', () => {
      hdmiStatus.forcedDeviceInfo = {
        isConnected: false,
        hdcpVersion: '2.2',
        isHdcpActive: { '1.4': true, '2.2': true },
      };

      expect(hdmiStatus.IsHdcpActive('1.4')).toBe(false);
      expect(hdmiStatus.IsHdcpActive('2.2')).toBe(false);
    });

    it('should handle multiple forced HDCP versions independently', () => {
      hdmiStatus.forcedDeviceInfo = {
        isConnected: true,
        hdcpVersion: '2.3',
        isHdcpActive: { '1.4': true, '2.2': false, '2.3': true },
      };

      expect(hdmiStatus.IsHdcpActive('1.4')).toBe(true);
      expect(hdmiStatus.IsHdcpActive('2.2')).toBe(false);
      expect(hdmiStatus.IsHdcpActive('2.3')).toBe(true);
    });
  });

  describe('SetMessagePort & GetMessagePort', () => {
    it('should set and get the message port', () => {
      const port = {} as WebRoMessagePort;
      hdmiStatus.SetMessagePort(port);
      expect(hdmiStatus.GetMessagePort()).toBe(port);
    });

    it('should return undefined if not set', () => {
      expect(hdmiStatus.GetMessagePort()).toBeUndefined();
    });
  });
});
