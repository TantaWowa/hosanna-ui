/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';

// Mock the problematic dependencies
vi.mock('../../../hosanna-bridge-core/api', () => ({
  IPlatformProduct: vi.fn(),
  IPlatformStoreConfig: vi.fn(),
  IRokuChannelStoreProduct: vi.fn(),
}));

vi.mock('../../../hosanna-bridge-core/Promises', () => ({
  HsPromise: class MockHsPromise<T> {
    resolve = vi.fn<(value: T) => void>();
    reject = vi.fn<(reason?: unknown) => void>();
    value?: T;
    reason?: unknown;
    constructor(executor: (resolve: (value: T) => void, reject: (reason?: unknown) => void) => void) {
      executor(
        (value: T) => {
          this.value = value;
          this.resolve(value);
        },
        (reason?: unknown) => {
          this.reason = reason;
          this.reject(reason);
        }
      );
    }
  }
}));

vi.mock('../../common/sg-api', () => ({
  SGNChannelStoreV2Commands: {
    GetCatalogV2: 'GetCatalogV2',
    QueryPurchaseOptions: 'QueryPurchaseOptions',
    DoOrderV2: 'DoOrderV2',
    GetPurchasesV2: 'GetPurchasesV2',
  },
  SGNChannelStoreCommands: {
    GetUserData: 'GetUserData',
  },
  SGRequestForInformationContextType: {
    SignIn: 'SignIn',
    SignUp: 'SignUp',
  },
}));

vi.mock('../../common/store/PlatformStore', () => ({
  BasePlatformStore: class MockBasePlatformStore {
    configure() { }
  }
}));

// Mock Roku-specific APIs
const mockCreateObject = vi.fn();
const mockObserveField = vi.fn();
const mockObserveFieldScoped = vi.fn();
const mockUnobserveField = vi.fn();
const mockUnobserveFieldScoped = vi.fn();
const mockSetFields = vi.fn();
const mockAddFields = vi.fn();

// Mock ChannelStore (requestStatus/request mutable for tests)
const mockChannelStore: Record<string, unknown> = {
  observeField: mockObserveField,
  observeFieldScoped: mockObserveFieldScoped,
  unobserveField: mockUnobserveField,
  unobserveFieldScoped: mockUnobserveFieldScoped,
  setFields: mockSetFields,
  addFields: mockAddFields,
  requestStatus: undefined,
  request: undefined,
  command: '',
  userData: undefined,
  requestedUserDataInfo: undefined,
  requestedUserData: '',
};

// Mock ContentNode
const mockContentNode = {
  addFields: mockAddFields,
};

// Mock global functions
global.CreateObject = mockCreateObject;
global.hs_GetRandomUUID = vi.fn(() => 'test-uuid-123');

// Now import the class after mocking
import { RokuPlatformStore } from './RokuPlatformStore';
import type { IPlatformStoreConfig } from '../../../hosanna-bridge-core/api';
import { SGRequestForInformationContextType } from '../../common/sg-api';

describe('RokuPlatformStore', () => {
  let rokuStore: RokuPlatformStore;

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup mocks
    mockCreateObject.mockImplementation((type, name) => {
      if (name === 'ChannelStore') {
        return mockChannelStore;
      } else if (name === 'ContentNode') {
        return mockContentNode;
      }
      return {};
    });

    mockObserveFieldScoped.mockImplementation((field, callback) => {
      if (field === 'requestStatus') {
        // Store callback for later invocation
        (mockChannelStore as Record<string, unknown>).requestStatusCallback = callback;
      }
    });

    rokuStore = new RokuPlatformStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('constructor', () => {
    it('should initialize ChannelStore and observe requestStatus field', () => {
      expect(mockCreateObject).toHaveBeenCalledWith('roSGNode', 'ChannelStore');
      expect(mockObserveFieldScoped).toHaveBeenCalledWith('requestStatus', expect.any(Function));
    });

    it('should log initialization info', () => {
      const consoleSpy = vi.spyOn(console, 'info');
      new RokuPlatformStore();
      expect(consoleSpy).toHaveBeenCalledWith(
        'RokuPlatformStore initialized with ChannelStore:',
        mockChannelStore
      );
    });
  });

  describe('configure', () => {
    it('should call super.configure and log configuration', () => {
      const consoleSpy = vi.spyOn(console, 'info');
      const mockConfig = { apiKey: 'test', environment: 'test', region: 'US' };
      rokuStore.configure(mockConfig as IPlatformStoreConfig);
      expect(consoleSpy).toHaveBeenCalledWith('RokuPlatformStore configured');
    });
  });

  describe('showRFIScreen', () => {
    it('should return a HsPromise', () => {
      const result = rokuStore.showRFIScreen();
      expect(result).toBeDefined();
    });

    it('should create ContentNode with context', () => {
      rokuStore.showRFIScreen(SGRequestForInformationContextType.SignUp, 'firstname,lastname');

      expect(mockCreateObject).toHaveBeenCalledWith('roSGNode', 'ContentNode');
      expect(mockAddFields).toHaveBeenCalledWith({
        context: SGRequestForInformationContextType.SignUp
      });
    });

    it('should set ChannelStore fields', () => {
      rokuStore.showRFIScreen(SGRequestForInformationContextType.SignIn, 'email');

      expect(mockSetFields).toHaveBeenCalledWith({
        requestedUserDataInfo: mockContentNode,
        requestedUserData: 'email'
      });
    });

    it('should observe userData field and set command', () => {
      rokuStore.showRFIScreen();

      expect(mockObserveFieldScoped).toHaveBeenCalledWith('userData', expect.any(Function));
      expect(mockChannelStore.command).toBe('GetUserData');
    });

    it('should unobserve userData via unobserveFieldScoped when callback fires', () => {
      mockChannelStore.userData = { email: 'user@example.com' };
      let capturedCb: (() => void) | undefined;
      mockObserveFieldScoped.mockImplementation((field, cb) => {
        if (field === 'userData') capturedCb = cb;
      });

      const promise = rokuStore.showRFIScreen() as unknown as { value?: unknown };
      mockUnobserveFieldScoped.mockClear();
      capturedCb?.();

      expect(promise.value).toEqual({ email: 'user@example.com' });
      expect(mockUnobserveFieldScoped).toHaveBeenCalledWith('userData');
    });
  });

  describe('getPlatformProducts', () => {
    it('should return a HsPromise', () => {
      const result = rokuStore.getPlatformProducts();
      expect(result).toBeDefined();
    });

    it('should resolve to empty array after timeout', async () => {
      vi.useFakeTimers();
      const promise = rokuStore.getPlatformProducts() as { value?: unknown };
      expect(promise.value).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1000);
      expect(promise.value).toEqual([]);
      vi.useRealTimers();
    });
  });

  describe('getAppProducts', () => {
    it('should return a HsPromise', () => {
      const result = rokuStore.getAppProducts();
      expect(result).toBeDefined();
    });

    it('should generate requestId and store pending request', () => {
      rokuStore.getAppProducts();

      expect(global.hs_GetRandomUUID).toHaveBeenCalled();
      expect((rokuStore as RokuPlatformStore)['pendingRequests'].has('test-uuid-123')).toBe(true);
    });

    it('should set ChannelStore request with correct command and context', () => {
      rokuStore.getAppProducts();

      expect(mockChannelStore.request).toEqual({
        command: 'GetCatalogV2',
        params: { version: 2 },
        context: { requestId: 'test-uuid-123' }
      });
    });

    it('should resolve with products when requestStatus fires with GetCatalogV2 success', () => {
      const promise = rokuStore.getAppProducts() as {
        value?: unknown;
        resolve: ReturnType<typeof vi.fn>;
        reject: ReturnType<typeof vi.fn>;
      };
      const requestStatusCallback = (mockChannelStore as Record<string, unknown>).requestStatusCallback as () => void;

      const catalogResult = {
        result: {
          productsMap: {
            p1: {
              productId: 'p1',
              name: 'Product 1',
              purchaseOptions: ['opt1'],
              addon: false,
              entitlementIds: [],
              prerequisites: [],
            },
          },
          purchaseOptionsMap: {
            opt1: {
              cost: '$9.99',
              sku: 'opt1',
              name: 'Monthly',
              description: '',
              addon: false,
              promotionApplied: false,
              rokuOfferId: 'roku-1',
              type: 'MonthlySub',
              billingPlans: [],
            },
          },
        },
        status: 1,
        statusMessage: '',
      };

      mockChannelStore.requestStatus = {
        command: 'GetCatalogV2',
        status: 1,
        context: { requestId: 'test-uuid-123' },
        result: catalogResult,
      };
      requestStatusCallback();

      expect(promise.resolve).toHaveBeenCalled();
      expect(promise.value).toHaveLength(1);
      expect((promise.value as Array<{ id: string; name: string; price: number; priceWithCurrency: string }>)[0]).toMatchObject({
        id: 'p1',
        name: 'Product 1',
        price: 9.99,
        priceWithCurrency: '$9.99',
      });
    });

    it('should reject when requestStatus fires with GetCatalogV2 failure', () => {
      const promise = rokuStore.getAppProducts() as {
        reject: ReturnType<typeof vi.fn>;
        reason?: unknown;
      };
      const requestStatusCallback = (mockChannelStore as Record<string, unknown>).requestStatusCallback as () => void;

      mockChannelStore.requestStatus = {
        command: 'GetCatalogV2',
        status: 0,
        context: { requestId: 'test-uuid-123' },
        result: { result: {}, status: 0, statusMessage: 'Network error' },
      };
      requestStatusCallback();

      expect(promise.reject).toHaveBeenCalledWith(new Error('Failed to retrieve catalog'));
      expect(promise.reason).toEqual(new Error('Failed to retrieve catalog'));
    });
  });

  describe('parsePrice', () => {
    it('should parse USD price correctly', () => {
      const result = (rokuStore as RokuPlatformStore)['parsePrice']('$9.99');
      expect(result).toEqual({ currency: '$', value: 9.99 });
    });

    it('should parse EUR price correctly', () => {
      const result = (rokuStore as RokuPlatformStore)['parsePrice']('€12.50');
      expect(result).toEqual({ currency: '€', value: 12.50 });
    });

    it('should parse price without decimal', () => {
      const result = (rokuStore as RokuPlatformStore)['parsePrice']('$10');
      expect(result).toEqual({ currency: '$', value: 10 });
    });

    it('should handle comma-separated thousands', () => {
      const result = (rokuStore as RokuPlatformStore)['parsePrice']('$1,299.99');
      expect(result).toEqual({ currency: '$', value: 1299.99 });
    });

    it('should return error values for invalid format', () => {
      const result = (rokuStore as RokuPlatformStore)['parsePrice']('invalid');
      expect(result).toEqual({ currency: '', value: -1 });
    });

    it('should handle whitespace', () => {
      const result = (rokuStore as RokuPlatformStore)['parsePrice']('  $5.99  ');
      expect(result).toEqual({ currency: '$', value: 5.99 });
    });
  });

  describe('concurrent requests', () => {
    it('should handle multiple concurrent getAppProducts calls', () => {
      // Mock different UUIDs for each call
      let callCount = 0;
      (global.hs_GetRandomUUID as any).mockImplementation(() => {
        callCount++;
        return `test-uuid-${callCount}`;
      });

      rokuStore.getAppProducts();
      rokuStore.getAppProducts();

      // Both should have different requestIds
      const pendingRequests = (rokuStore as RokuPlatformStore)['pendingRequests'];
      expect(pendingRequests.size).toBe(2);
      expect(pendingRequests.has('test-uuid-1')).toBe(true);
      expect(pendingRequests.has('test-uuid-2')).toBe(true);
    });
  });
});
