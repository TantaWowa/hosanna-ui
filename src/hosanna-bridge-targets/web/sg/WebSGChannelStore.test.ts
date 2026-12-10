/* eslint-disable @typescript-eslint/no-explicit-any */
// CRITICAL: Mock platform-only modules before any other imports
import { vi } from 'vitest';
vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

import { describe, it, expect, beforeEach, beforeAll, afterEach } from 'vitest';
import { isChannelStoreTestOutcomeEnabled, WebSGChannelStore } from './WebSGChannelStore';
import { addWebGlobals } from './sg-global-functions-web';
import { SGNChannelStoreCommands, SGNChannelStoreV2Commands, type ISGNChannelStoreRequest, type IRokuChannelStoreRequestStatus } from '../../common/sg-api';

describe('WebSGChannelStore', () => {
  let store: WebSGChannelStore;
  let getMockResponseMock: ReturnType<typeof vi.fn>;
  let createObjectMock: ReturnType<typeof vi.fn>;
  let getFlagMock: ReturnType<typeof vi.fn>;
  let registryReadMock: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    addWebGlobals();
    (globalThis as any).SetGlobalAA({
      scene: { appendChild: vi.fn() },
      __hs_pre_init_commands: [],
    });
  });

  beforeEach(() => {
    vi.useFakeTimers();
    getMockResponseMock = vi.fn().mockReturnValue(undefined);
    getFlagMock = vi.fn().mockReturnValue(false);
    registryReadMock = vi.fn().mockReturnValue(undefined);
    createObjectMock = vi.fn().mockImplementation((_type: string, _kind: string) => ({
      update: vi.fn(),
      createChild: vi.fn().mockReturnValue({ update: vi.fn() }),
    }));
    (globalThis as any).CreateObject = createObjectMock;

    store = new WebSGChannelStore();
    (store as any).developerUtils = { getMockResponse: getMockResponseMock, getFlag: getFlagMock };
    (store as any).deviceRegistry = { read: registryReadMock };
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    delete (globalThis as { confirm?: unknown }).confirm;
    delete (globalThis as unknown as Record<string, unknown>).__VITE_HOSANNA_TEST_MODE;
    delete (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
  });

  it('requires both a non-production test launch and the explicit build flag for deterministic outcomes', () => {
    expect(isChannelStoreTestOutcomeEnabled(true, '?hsTestMode=true', undefined, false)).toBe(true);
    expect(isChannelStoreTestOutcomeEnabled(true, '', 'true', false)).toBe(true);
    expect(isChannelStoreTestOutcomeEnabled(false, '?hsTestMode=true', 'true', false)).toBe(false);
    expect(isChannelStoreTestOutcomeEnabled(true, '?hsTestMode=true', 'true', true)).toBe(false);
  });

  describe('device attestation', () => {
    it.each([
      { status: 0, token: 'mock-signed-device-token' },
      { status: -1 },
    ])('notifies observers with the complete configured response %j', (response) => {
      const observed: unknown[] = [];
      getMockResponseMock.mockReturnValue(response);
      store.observeFieldScoped('deviceAttestationToken', (event: any) => observed.push(event.getData()));
      store.nonce = 'backend-challenge';

      store.command = SGNChannelStoreCommands.GetDeviceAttestationToken;
      expect(observed).toEqual([]);
      vi.runAllTimers();

      expect(observed).toEqual([response]);
      expect(store.deviceAttestationToken).toEqual(response);
      expect(store.nonce).toBe('backend-challenge');
      expect(getMockResponseMock).toHaveBeenCalledWith('channelStore.mockResponses.GetDeviceAttestationToken');
    });

    it('reports failure without a configured mock instead of manufacturing a credential', () => {
      const observed: unknown[] = [];
      store.observeFieldScoped('deviceAttestationToken', (event: any) => observed.push(event.getData()));

      store.command = SGNChannelStoreCommands.GetDeviceAttestationToken;
      vi.runAllTimers();

      expect(observed).toEqual([{ status: -1, token: '' }]);
    });
  });

  describe('_subType', () => {
    it('should return ChannelStore', () => {
      expect(store._subType).toBe('ChannelStore');
    });
  });

  describe('defaults', () => {
    it('should have request and requestStatus undefined initially', () => {
      expect(store.request).toBeUndefined();
      expect(store.requestStatus).toBeUndefined();
    });
  });

  function createRequest(command: SGNChannelStoreV2Commands, context?: Record<string, unknown>): ISGNChannelStoreRequest {
    return {
      command,
      params: {},
      context: context ?? {},
    };
  }

  function triggerRequest(storeInstance: WebSGChannelStore, request: ISGNChannelStoreRequest): void {
    const event = { getData: () => request };
    (storeInstance as any).onRequest(event);
  }

  describe('V2 request handler (onRequest)', () => {

    it('should set requestStatus to empty status when getMockResponse returns undefined for GetCatalogV2', () => {
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.GetCatalogV2));
      expect(store.requestStatus).toBeUndefined();
      vi.advanceTimersByTime(150);
      expect(store.requestStatus).toBeDefined();
      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.GetCatalogV2);
      expect(store.requestStatus?.status).toBe(1);
      expect(store.requestStatus?.statusMessage).toBe('Ok');
      expect(store.requestStatus?.requestId).toBe(0);
      expect(store.requestStatus?.result).toBeDefined();
      expect(getMockResponseMock).toHaveBeenCalledWith('channelStore.mockResponses.GetCatalogV2');
    });

    it('should set requestStatus to empty status when getMockResponse returns undefined for DoOrderV2', () => {
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.DoOrderV2));
      vi.advanceTimersByTime(150);
      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.DoOrderV2);
      expect(getMockResponseMock).toHaveBeenCalledWith('channelStore.mockResponses.DoOrderV2');
    });

    it('should set requestStatus to empty status when getMockResponse returns undefined for QueryPurchaseOptions', () => {
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.QueryPurchaseOptions));
      vi.advanceTimersByTime(150);
      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.QueryPurchaseOptions);
      expect(getMockResponseMock).toHaveBeenCalledWith('channelStore.mockResponses.QueryPurchaseOptions');
    });

    it('should set requestStatus to empty status when getMockResponse returns undefined for GetPurchasesV2', () => {
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.GetPurchasesV2));
      vi.advanceTimersByTime(150);
      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.GetPurchasesV2);
      expect(getMockResponseMock).toHaveBeenCalledWith('channelStore.mockResponses.GetPurchasesV2');
    });

    it('should set requestStatus to mock and copy request.context when getMockResponse returns mock for GetCatalogV2', () => {
      const mockStatus: IRokuChannelStoreRequestStatus = {
        command: SGNChannelStoreV2Commands.GetCatalogV2,
        status: 0,
        statusMessage: 'Success',
        context: {},
        result: { result: {}, status: 0, statusMessage: 'Ok' },
        requestId: 42,
      };
      getMockResponseMock.mockReturnValue({
        success: { requestStatus: mockStatus },
      });

      const requestContext = { requestId: 'abc', source: 'test' };
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.GetCatalogV2, requestContext));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus).toBeDefined();
      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.GetCatalogV2);
      expect(store.requestStatus?.requestId).toBe(42);
      expect(store.requestStatus?.context).toEqual(requestContext);
    });

    it('should set requestStatus to mock for DoOrderV2 when getMockResponse returns mock', () => {
      const mockStatus: IRokuChannelStoreRequestStatus = {
        command: SGNChannelStoreV2Commands.DoOrderV2,
        status: 0,
        statusMessage: 'Order complete',
        context: {},
        result: { result: {}, status: 0, statusMessage: 'Ok' },
        requestId: 1,
      };
      getMockResponseMock.mockReturnValue({
        success: { requestStatus: mockStatus },
      });

      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.DoOrderV2));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.DoOrderV2);
      expect(store.requestStatus?.requestId).toBe(1);
      expect(store.requestStatus?.statusMessage).toBe('Order complete');
    });

    it('should copy request.context onto mock requestStatus for DoOrderV2 when confirmation succeeds', () => {
      const mockStatus: IRokuChannelStoreRequestStatus = {
        command: SGNChannelStoreV2Commands.DoOrderV2,
        status: 0,
        statusMessage: 'Order complete',
        context: {},
        result: { result: {}, status: 0, statusMessage: 'Ok' },
        requestId: 7,
      };
      getMockResponseMock.mockReturnValue({
        success: { requestStatus: mockStatus },
      });
      (globalThis as { confirm: (m?: string) => boolean }).confirm = vi.fn().mockReturnValue(true);

      const requestContext = { orderRef: 'ord-99' };
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.DoOrderV2, requestContext));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus?.context).toEqual(requestContext);
    });

    it('should set Interrupted requestStatus when purchase confirmation is declined (DoOrderV2)', () => {
      (globalThis as { confirm: (m?: string) => boolean }).confirm = vi.fn().mockReturnValue(false);

      const requestContext = { traceId: 't1' };
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.DoOrderV2, requestContext));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.DoOrderV2);
      expect(store.requestStatus?.status).toBe(2);
      expect(store.requestStatus?.statusMessage).toBe('Interrupted');
      expect(store.requestStatus?.context).toEqual(requestContext);
      expect(store.requestStatus?.result).toMatchObject({
        status: 2,
        statusMessage: 'Interrupted',
      });
    });

    it.each([
      ['success', 0, 'Order complete'],
      ['cancelled', 2, 'Interrupted'],
      ['failed', -9, 'Processor unavailable'],
    ] as const)('selects the deterministic %s outcome from the test registry', (outcome, status, statusMessage) => {
      getFlagMock.mockReturnValue(true);
      registryReadMock.mockReturnValue(outcome);
      (globalThis as unknown as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH = '?hsTestMode=true';
      getMockResponseMock.mockReturnValue({
        success: {
          requestStatus: {
            command: SGNChannelStoreV2Commands.DoOrderV2,
            status: 0,
            statusMessage: 'Order complete',
            context: {},
            result: { result: {}, status: 0, statusMessage: 'Order complete' },
            requestId: 1,
          },
        },
        failed: {
          requestStatus: {
            command: SGNChannelStoreV2Commands.DoOrderV2,
            status: -9,
            statusMessage: 'Processor unavailable',
            context: {},
            result: { result: {}, status: -9, statusMessage: 'Processor unavailable' },
            requestId: 2,
          },
        },
      });
      const confirm = vi.fn().mockReturnValue(true);
      (globalThis as { confirm: (message?: string) => boolean }).confirm = confirm;

      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.DoOrderV2, { scenario: outcome }));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus).toMatchObject({ status, statusMessage, context: { scenario: outcome } });
      expect(registryReadMock).toHaveBeenCalledWith('hosannaTest', 'purchaseOutcome');
      expect(confirm).not.toHaveBeenCalled();
    });

    it('should use empty context on Interrupted DoOrderV2 when request context is undefined', () => {
      (globalThis as { confirm: (m?: string) => boolean }).confirm = vi.fn().mockReturnValue(false);

      const request: ISGNChannelStoreRequest = {
        command: SGNChannelStoreV2Commands.DoOrderV2,
        params: {},
        context: undefined as unknown as Record<string, unknown>,
      };
      triggerRequest(store, request);
      vi.advanceTimersByTime(150);

      expect(store.requestStatus?.status).toBe(2);
      expect(store.requestStatus?.context).toEqual({});
    });

    it('should set requestStatus to mock and copy request.context for QueryPurchaseOptions', () => {
      const mockStatus: IRokuChannelStoreRequestStatus = {
        command: SGNChannelStoreV2Commands.QueryPurchaseOptions,
        status: 0,
        statusMessage: 'Ok',
        context: {},
        result: { result: {}, status: 0, statusMessage: 'Ok' },
        requestId: 3,
      };
      getMockResponseMock.mockReturnValue({
        success: { requestStatus: mockStatus },
      });

      const requestContext = { sku: 'premium' };
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.QueryPurchaseOptions, requestContext));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.QueryPurchaseOptions);
      expect(store.requestStatus?.requestId).toBe(3);
      expect(store.requestStatus?.context).toEqual(requestContext);
      expect(getMockResponseMock).toHaveBeenCalledWith('channelStore.mockResponses.QueryPurchaseOptions');
    });

    it('should set requestStatus to mock and copy request.context for GetPurchasesV2', () => {
      const mockStatus: IRokuChannelStoreRequestStatus = {
        command: SGNChannelStoreV2Commands.GetPurchasesV2,
        status: 0,
        statusMessage: 'Ok',
        context: {},
        result: { result: {}, status: 0, statusMessage: 'Ok' },
        requestId: 9,
      };
      getMockResponseMock.mockReturnValue({
        success: { requestStatus: mockStatus },
      });

      const requestContext = { filter: 'active' };
      triggerRequest(store, createRequest(SGNChannelStoreV2Commands.GetPurchasesV2, requestContext));
      vi.advanceTimersByTime(150);

      expect(store.requestStatus?.command).toBe(SGNChannelStoreV2Commands.GetPurchasesV2);
      expect(store.requestStatus?.context).toEqual(requestContext);
    });
  });

  describe('createEmptyRequestStatus (via no-mock path)', () => {
    it('should produce result with expected statusMessage when mock is undefined', () => {
      triggerRequest(store, {
        command: SGNChannelStoreV2Commands.GetPurchasesV2,
        params: {},
        context: {},
      });
      vi.advanceTimersByTime(150);
      const result = store.requestStatus?.result as { statusMessage?: string };
      expect(result?.statusMessage).toBe('Mocked response is undefined, returning empty response');
    });
  });
});
