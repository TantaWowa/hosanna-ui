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
import { nativeNodeRegistry } from './WebSGNativeRegistry';
import { WebSGContentNode } from './WebSGContentNode';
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
      scene: { appendChild: vi.fn(), removeChild: vi.fn() },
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

  describe('Ultra 4850X metadata and shared offline ChannelStore contracts', () => {
    function createOfflineStore(packageFiles: Record<string, string> = {}): WebSGChannelStore {
      (globalThis as any).CreateObject = (_type: string, kind: string) =>
        kind.toLowerCase() === 'contentnode' ? new WebSGContentNode() : nativeNodeRegistry({}).create(kind.toLowerCase());
      const offline = nativeNodeRegistry({}).create('channelstore') as WebSGChannelStore;
      offline.interactiveConfirm = false;
      offline.readPackageFile = (uri: string) => packageFiles[uri];
      return offline;
    }

    it('matches Ultra 4850X OS 16.0.4 subtype, parentSubtype, focusable, and shared registry ownership', () => {
      const offline = createOfflineStore();
      expect(offline).toBeInstanceOf(WebSGChannelStore);
      expect(offline.subtype()).toBe('ChannelStore');
      expect(offline.parentSubtype('ChannelStore')).toBe('SceneGraph::Node');
      expect(offline.isSubtype('ChannelStore')).toBe(true);
      expect(offline.isSubtype('SceneGraph::Node')).toBe(true);
      expect(offline.isSubtype('Node')).toBe(false);
      expect(offline.focusable).toBe(false);
      expect(offline.requestedUserData).toBe('all');
      expect(offline.fakeServer).toBe(false);
      expect(offline.appLogEvent).toBe(0);
      expect(offline.appContext).toBe('');
      expect(offline.deltaOrder).toBeUndefined();
      expect(offline.methodOfPaymentStatus).toBeUndefined();
      expect(offline.upgrade).toBeUndefined();
      expect(offline.userPaymentConsent).toBeUndefined();
      expect(offline.validatePinStatus).toBeUndefined();
    });

    it('returns labeled simulated unavailable, catalog, cancellation, error, and retry responses in event order', () => {
      const offline = createOfflineStore();
      const events: string[] = [];
      offline.observeFieldScoped('command', (e: any) => events.push(`command:${e.getData()}`));
      offline.observeFieldScoped('catalog', (e: any) => {
        const node = e.getData();
        events.push(`catalog:${node?.status}:${node?.simulated}:${node?.getChildCount?.()}`);
      });
      offline.observeFieldScoped('orderStatus', (e: any) => {
        const node = e.getData();
        events.push(`orderStatus:${node?.status}:${node?.simulated}:${node?.getChildCount?.()}`);
      });

      // Unavailable when fakeServer is false and no fixtures exist
      offline.command = SGNChannelStoreCommands.GetCatalog;
      expect(events).toEqual(['command:getCatalog']);
      vi.advanceTimersByTime(150);
      expect(events).toEqual(['command:getCatalog', 'catalog:-4:true:0']);
      expect((offline.catalog as any)?.statusMessage).toContain('Simulated offline');

      // Deterministic retry sequence: unavailable -> cancelled -> error -> success
      offline.setOfflineFixtures({
        catalog: [
          { outcome: 'unavailable' },
          { outcome: 'error', status: -5, statusMessage: 'Simulated catalog outage' },
          {
            outcome: 'success',
            items: [{ code: 'plan_monthly', name: 'Monthly Plan', cost: '$4.99' }],
          },
        ],
        order: [
          { outcome: 'cancelled' },
          { outcome: 'error', status: -9, statusMessage: 'Simulated billing error' },
          { outcome: 'success' },
        ],
      });

      offline.command = SGNChannelStoreCommands.GetCatalog;
      vi.advanceTimersByTime(150);
      expect((offline.catalog as any)?.status).toBe(-1);
      expect((offline.catalog as any)?.simulated).toBe(true);

      offline.command = SGNChannelStoreCommands.GetCatalog;
      vi.advanceTimersByTime(150);
      expect((offline.catalog as any)?.status).toBe(-5);

      offline.command = SGNChannelStoreCommands.GetCatalog;
      vi.advanceTimersByTime(150);
      expect((offline.catalog as any)?.status).toBe(1);
      expect(offline.catalog?.getChildCount()).toBe(1);
      expect((offline.catalog?.getChild(0) as any)?.code).toBe('plan_monthly');

      // Build order incrementally via deltaOrder and retry through cancelled -> error -> success
      offline.deltaOrder = { code: 'plan_monthly', qty: 2 };
      expect(offline.order?.getChildCount()).toBe(1);
      offline.deltaOrder = { code: 'plan_monthly', qty: -1 };
      expect((offline.order?.getChild(0) as any)?.qty).toBe(1);

      offline.command = SGNChannelStoreCommands.DoOrder;
      vi.advanceTimersByTime(150);
      expect((offline.orderStatus as any)?.status).toBe(2);
      expect((offline.orderStatus as any)?.statusMessage).toContain('Simulated');

      offline.command = SGNChannelStoreCommands.DoOrder;
      vi.advanceTimersByTime(150);
      expect((offline.orderStatus as any)?.status).toBe(-9);

      offline.command = SGNChannelStoreCommands.DoOrder;
      vi.advanceTimersByTime(150);
      expect((offline.orderStatus as any)?.status).toBe(1);
      expect(offline.orderStatus?.getChildCount()).toBe(1);
    });

    it('supports fakeServer csfake XML fixtures, malformed XML errors, partner orders, credentials, user data, and GetRokuCustomerId', () => {
      const offline = createOfflineStore({
        'pkg:/csfake/GetCatalog.xml':
          '<result><products><product><code>sub_hd</code><name>HD Monthly</name><cost>$5.99</cost></product></products></result>',
        'pkg:/csfake/GetPurchases.xml':
          '<result><products><product><code>sub_hd</code><qty>1</qty><purchaseId>sim-p-1</purchaseId></product></products></result>',
        'pkg:/csfake/PlaceOrder.xml':
          '<result><id>ord-100</id><order><item><code>sub_hd</code><qty>1</qty><purchaseId>sim-p-2</purchaseId></item></order></result>',
        'pkg:/csfake/CheckOrder.xml': '<result><id>ord-100</id></result>',
      });
      offline.fakeServer = true;

      offline.command = SGNChannelStoreCommands.GetCatalog;
      vi.advanceTimersByTime(150);
      expect((offline.catalog as any)?.status).toBe(1);
      expect(offline.catalog?.getChildCount()).toBe(1);

      // Empty cart error (-3)
      offline.command = SGNChannelStoreCommands.DoOrder;
      vi.advanceTimersByTime(150);
      expect((offline.orderStatus as any)?.status).toBe(-3);

      // Invalid product code error (-3)
      offline.deltaOrder = { code: 'unknown_sku', qty: 1 };
      offline.command = SGNChannelStoreCommands.DoOrder;
      vi.advanceTimersByTime(150);
      expect((offline.orderStatus as any)?.status).toBe(-3);

      // Remove invalid item and add valid item -> order succeeds
      offline.deltaOrder = { code: 'unknown_sku', qty: -1 };
      expect(offline.order?.getChildCount()).toBe(0);
      offline.deltaOrder = { code: 'sub_hd', qty: 1 };
      offline.command = SGNChannelStoreCommands.DoOrder;
      vi.advanceTimersByTime(150);
      expect((offline.orderStatus as any)?.status).toBe(1);
      expect((offline.orderStatus?.getChild(0) as any)?.purchaseId).toBe('sim-p-2');

      // Partner order handshake is single-use
      const partnerReq = new WebSGContentNode();
      partnerReq.update({ code: 'movie_rent', price: '3.99' }, true);
      offline.requestPartnerOrder = partnerReq as any;
      offline.command = SGNChannelStoreCommands.RequestPartnerOrder;
      vi.advanceTimersByTime(150);
      expect((offline.requestPartnerOrderStatus as any)?.status).toBe('Success');
      const orderId = (offline.requestPartnerOrderStatus as any)?.orderId;
      expect(orderId).toBeTruthy();

      const partnerConfirm = new WebSGContentNode();
      partnerConfirm.update({ orderId }, true);
      offline.confirmPartnerOrder = partnerConfirm as any;
      offline.command = SGNChannelStoreCommands.ConfirmPartnerOrder;
      vi.advanceTimersByTime(150);
      expect((offline.confirmPartnerOrderStatus as any)?.status).toBe('Success');

      // Replaying same partner orderId fails (-3)
      offline.command = SGNChannelStoreCommands.ConfirmPartnerOrder;
      vi.advanceTimersByTime(150);
      expect((offline.confirmPartnerOrderStatus as any)?.status).toBe('Failure');
      expect((offline.confirmPartnerOrderStatus as any)?.errorCode).toBe('-3');

      // User data signin filter + region data
      const info = new WebSGContentNode();
      info.update({ context: 'signin' }, true);
      offline.requestedUserData = 'email,firstname,phone';
      offline.requestedUserDataInfo = info as any;
      offline.command = SGNChannelStoreCommands.GetUserData;
      vi.advanceTimersByTime(150);
      expect((offline.userData as any)?.email).toBe('simulated.user@example.invalid');
      expect((offline.userData as any)?.phone).toBe('0005550100');
      expect((offline.userData as any)?.firstName).toBeUndefined();

      offline.command = SGNChannelStoreCommands.GetUserRegionData;
      vi.advanceTimersByTime(150);
      expect((offline.userRegionData as any)?.country).toBe('US');

      // Channel credentials round trip
      offline.channelCredData = '{"session":"synthetic-token"}';
      offline.command = SGNChannelStoreCommands.StoreChannelCredData;
      vi.advanceTimersByTime(150);
      expect((offline.storeChannelCredDataStatus as any)?.status).toBe(0);
      offline.command = SGNChannelStoreCommands.GetChannelCred;
      vi.advanceTimersByTime(150);
      const parsedCred = JSON.parse((offline.channelCred as any)?.json);
      expect(parsedCred.channel_data).toBe('{"session":"synthetic-token"}');
      expect(parsedCred.simulated).toBe(true);

      // Generic request: exact-case GetRokuCustomerId vs invalid command
      offline.request = { command: 'GetRokuCustomerId' as any, params: {}, context: { n: 7 } };
      vi.advanceTimersByTime(150);
      expect(offline.requestStatus?.status).toBe(1);
      expect(offline.requestStatus?.requestId).toBe(0);
      expect((offline.requestStatus?.result as any)?.rokuCustomerId).toMatch(/^[0-9a-f]{32}$/);
      expect(offline.requestStatus?.context).toEqual({ n: 7 });

      offline.request = { command: 'getrokucustomerid' as any, params: {}, context: { n: 8 } };
      vi.advanceTimersByTime(150);
      expect(offline.requestStatus?.status).toBe(-4);
      expect(offline.requestStatus?.statusMessage).toBe('Invalid request');
      expect(offline.requestStatus?.requestId).toBe(1);
      expect(offline.requestStatus?.context).toEqual({ n: 8 });

      // Missing command drops context
      offline.request = { context: { drop: true } } as any;
      vi.advanceTimersByTime(150);
      expect(offline.requestStatus?.status).toBe(-4);
      expect(offline.requestStatus?.command).toBe('');
      expect(offline.requestStatus?.context).toEqual({});

      // Malformed XML fixture returns error status
      const broken = createOfflineStore({ 'pkg:/csfake/GetCatalog.xml': '<result><unclosed></result>' });
      broken.fakeServer = true;
      broken.command = SGNChannelStoreCommands.GetCatalog;
      vi.advanceTimersByTime(150);
      expect((broken.catalog as any)?.status).toBe(-1);
      expect((broken.catalog as any)?.statusMessage).toContain('Simulated offline catalog error');
    });

    it('cancels pending responses and ignores commands after unmount or host close', () => {
      const offline = createOfflineStore({
        'pkg:/csfake/GetCatalog.xml': '<result><products><product><code>p1</code></product></products></result>',
      });
      offline.fakeServer = true;
      const observed: unknown[] = [];
      offline.observeFieldScoped('catalog', (e: any) => observed.push(e.getData()));
      offline.observeFieldScoped('requestStatus', (e: any) => observed.push(e.getData()));

      offline.command = SGNChannelStoreCommands.GetCatalog;
      offline.request = { command: 'GetRokuCustomerId' as any, params: {}, context: {} };
      offline.unmount();
      vi.advanceTimersByTime(500);
      expect(observed).toEqual([]);

      // Subsequent command after teardown is ignored
      offline.command = SGNChannelStoreCommands.GetCatalog;
      vi.advanceTimersByTime(500);
      expect(observed).toEqual([]);

      // Host close cancels detached instances owned by that global/scene
      const hostStore = createOfflineStore();
      const hostObserved: unknown[] = [];
      hostStore.observeFieldScoped('catalog', (e: any) => hostObserved.push(e.getData()));
      hostStore.command = SGNChannelStoreCommands.GetCatalog;
      WebSGChannelStore.close(hostStore.getScene() ?? (globalThis as any).GetGlobalAA());
      vi.advanceTimersByTime(500);
      expect(hostObserved).toEqual([]);
    });
  });
});
