/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { WebRoChannelStore } from './WebRoChannelStore';
import { WebRoMessagePort } from './WebRoMessagePort';
import { addWebGlobals } from '../sg/sg-global-functions-web';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { prepareUITestEnv } from '@hs-src/hosanna-ui/lib/test-utils';
import { ISystemService } from '@hs-src/hosanna-bridge-core/ISystemService';
import { TimerService } from '@hs-src/hosanna-bridge-core/TimerService';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import jest from 'jest-mock';

function createInputManagerMock() {
  return {
    getCurrentKeyEventInfo: vi.fn().mockReturnValue({
      key: Key.None,
      pressed: false,
      timestamp: 0,
      finished: false,
    }),
    onKeyEvent: vi.fn(),
  }
}

describe('WebRoChannelStore', () => {
  let store: WebRoChannelStore;
  let mockDevice: any;
  let developerUtilsMock: IDeveloperUtils;
  // let mockManager: IAsyncManager;
  let mockSystemService: ISystemService;
  let mockTimerService: TimerService;
  let inputManagerMock: ReturnType<typeof createInputManagerMock>;
  let configuredPackages: any[];
  let persistedPurchases: string | null;
  beforeEach(() => {
    store = new WebRoChannelStore();
    mockDevice = {
      registry: {},
      appInfo: {},
      deviceInfo: {
        GetChannelClientId: vi.fn(() => '1234-5678-90AB-CDEF'),
      },
    };
    store['hosannaDevice'] = mockDevice;
    addWebGlobals();

    // Mock window.confirm to prevent JSDOM errors
    global.confirm = vi.fn().mockReturnValue(true);

    developerUtilsMock = {
      getFlag: vi.fn(),
      loadFlags: vi.fn(),
      getMockResponse: vi.fn(),
      getMockResponseForHttpRequest: vi.fn(),
      notifyConfigurationChange: vi.fn()
    };

    mockSystemService = {
      _tick: jest.fn(),
    } as unknown as ISystemService;

    mockTimerService = {
      _tick: jest.fn(),
      registerTickable: jest.fn(),
      unregisterTickable: jest.fn(),
    } as unknown as TimerService;

    inputManagerMock = createInputManagerMock();
    configuredPackages = [];
    persistedPurchases = null;

    const ioc = {
      systemService: mockSystemService,
      timerService: mockTimerService,
      developerUtils: developerUtilsMock,
      focusManager: {},
      appConfig: {
        get: vi.fn((key: string) => key === 'store' ? { packages: configuredPackages } : undefined),
      },
      persistentStore: {
        read: vi.fn(() => persistedPurchases),
        write: vi.fn((_section: string, _key: string, value: string) => { persistedPurchases = value; }),
        flush: vi.fn(),
      },
    };

    prepareUITestEnv({
      __hs_container: ioc,
    });
    GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] = inputManagerMock;
    // Mock AsyncCommand to avoid TypeError
    vi.mock('../../../hosanna-ui/async/AsyncApi', () => ({
      AsyncCommand: {
        inject: vi.fn(),
      },
    }));
  });

  describe('Initialization', () => {
    it('should initialize with default values', () => {
      expect(store.GetIdentity()).toBeGreaterThan(0);
      expect(store.GetOrder()).toEqual([]);
      expect(store.GetChannelCred()).toBeUndefined();
    });
  });

  describe('Order Management', () => {
    it('should clear order', () => {
      store.SetOrder({ getElements: () => [1, 2, 3] }, {});
      store.ClearOrder();
      expect(store.GetOrder()).toEqual([]);
    });

    it('should confirm partner order with mock response', () => {
      const result = store.ConfirmPartnerOrder({}, 'productID');
      expect(result).toBeUndefined();
    });

    it('should return order length on DeltaOrder', () => {
      store.SetOrder({ getElements: () => [1, 2, 3] }, {});
      const length = store.DeltaOrder({}, 1);
      expect(length).toBe(3);
    });

    it('should return false on DoOrder', () => {
      const result = store.DoOrder();
      expect(result).toBe(false);
    });

    it('should request partner order successfully', () => {
      const result = store.RequestPartnerOrder({}, 'productID');
      expect(result.status).toBe('Success');
    });
  });

  describe('Credentials and Attestation', () => {
    it('should return channel credentials', () => {
      const cred = store.GetChannelCred();
      expect(cred).toBeUndefined();
    });

    it('should return device attestation', () => {
      const attestation = store.GetDeviceAttestation('nonce');
      expect(attestation).toBe(
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImV4YW1wbGVOb25jZSJ9.s5c8b4f5d6e7f8g9h0i1j2k3l4m5n6o7p8q9r0s1t2u3v4w5x6y7z8a9b0c1d2e3'
      );
    });

    //FIXME
    it.skip('should store channel credentials', () => {
      const result = store.StoreChannelCredData('data');
      expect(result.status).toBe(0);
    });
  });

  describe('User Data', () => {
    it('should return partial user data when no mock response available', () => {
      const data = store.GetPartialUserData('firstname,lastname');
      expect(data).toBeUndefined();
    });

    it('should return partial user data when mock response is available', () => {
      // Create a new store with mocked developerUtils that returns a mock response
      const mockDeveloperUtils = {
        ...developerUtilsMock,
        getMockResponse: vi.fn().mockReturnValue({ email: 'test@example.com', firstname: 'John', lastname: 'Doe' })
      };

      const testStore = new WebRoChannelStore();
      testStore['hosannaDevice'] = mockDevice;
      testStore['developerUtils'] = mockDeveloperUtils;

      const data = testStore.GetPartialUserData('firstname,lastname');
      expect(data).toEqual({ firstname: 'John', lastname: 'Doe' });
    });

    it('GetPartialUserData does not call onKeyEvent when no key is stuck', () => {
      vi.mocked(inputManagerMock.getCurrentKeyEventInfo).mockReturnValue({
        key: Key.None,
        pressed: false,
        timestamp: 0,
        finished: false,
      });
      store.GetPartialUserData('email');
      expect(inputManagerMock.onKeyEvent).not.toHaveBeenCalled();
    });

    it('GetPartialUserData sends key release via input manager when a key is stuck pressed', () => {
      vi.mocked(inputManagerMock.getCurrentKeyEventInfo).mockReturnValue({
        key: Key.Back,
        pressed: true,
        timestamp: 1,
        finished: false,
      });
      store.GetPartialUserData('email');
      expect(inputManagerMock.onKeyEvent).toHaveBeenCalledWith(Key.Back, false);
    });

    it('GetPartialUserData does not call onKeyEvent when key is set but not pressed', () => {
      vi.mocked(inputManagerMock.getCurrentKeyEventInfo).mockReturnValue({
        key: Key.Ok,
        pressed: false,
        timestamp: 2,
        finished: true,
      });
      store.GetPartialUserData('email');
      expect(inputManagerMock.onKeyEvent).not.toHaveBeenCalled();
    });

    it('should return user data when no mock response available', () => {
      // Create a fresh store instance to ensure clean state
      const freshStore = new WebRoChannelStore();
      freshStore['hosannaDevice'] = mockDevice;
      freshStore['developerUtils'] = developerUtilsMock;

      const data = freshStore.GetUserData();
      expect(data).toBeUndefined();
    });

    it('should return user data when mock response is available', () => {
      // Create a new store with mocked developerUtils that returns a mock response
      const mockDeveloperUtils = {
        ...developerUtilsMock,
        getMockResponse: vi.fn().mockReturnValue({ email: 'test@example.com', firstname: 'John', lastname: 'Doe' })
      };

      const testStore = new WebRoChannelStore();
      testStore['hosannaDevice'] = mockDevice;
      testStore['developerUtils'] = mockDeveloperUtils;

      const data = testStore.GetUserData();
      expect(data).toEqual({ email: 'test@example.com', firstname: 'John', lastname: 'Doe' });
    });

    it('should return user region data', () => {
      const data = store.GetUserRegionData();
      expect(data.country).toBe('US');
    });
  });

  describe('Message Port', () => {
    it('should set and get message port', () => {
      const port = new WebRoMessagePort();
      store.SetMessagePort(port);
      expect(store.GetMessagePort()).toBe(port);
    });

    it('emulates config-backed catalog, purchase, and durable restore events', () => {
      configuredPackages.push({
        productId: 'full_game', title: 'Full Game', description: 'Unlock it',
        purchaseType: 'nonConsumable', emulatorPrice: '$4.99',
      });
      const port = new WebRoMessagePort();
      store.SetMessagePort(port);

      store.GetCatalog();
      const catalogEvent = port.GetMessage() as { getResponse(): any[] };
      expect(catalogEvent.getResponse()).toEqual([expect.objectContaining({ code: 'full_game', cost: '$4.99' })]);

      store.SetOrder({ getElements: () => [{ code: 'full_game', qty: 1 }] }, {});
      expect(store.DoOrder()).toBe(true);
      const purchaseEvent = port.GetMessage() as { getResponse(): any[] };
      expect(purchaseEvent.getResponse()[0]).toEqual(expect.objectContaining({ code: 'full_game', qty: 1 }));

      store.GetPurchases();
      const restoreEvent = port.GetMessage() as { getResponse(): any[] };
      expect(restoreEvent.getResponse()).toEqual([expect.objectContaining({ code: 'full_game' })]);
    });
  });
});
