import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { IDeviceRegistry } from '@hs-src/hosanna-bridge-core/api';
import { sgField } from '@hs-src/hosanna-bridge-lib/decorators';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { IROSGNodeEvent, ISGNChannelStoreDeviceAttestationToken, ISGNChannelStore, ISGNChannelStoreChannelCred, SGNChannelStoreCommands, ISGNChannelStoreRequestedUserDataInfo, ISGNChannelStoreRequestPartnerOrder, ISGNChannelStoreStoreChannelCredDataStatus, ISGNChannelStoreUserData, ISGNContentNode, SGRequestForInformationContextType, ISGNChannelStoreRequest, IRokuChannelStoreRequestStatus, SGNChannelStoreV2Commands } from '../../common/sg-api';
import { WebRoChannelStore } from '../brs/WebRoChannelStore';
import { WebRoMessagePort } from '../brs/WebRoMessagePort';
import { WebSGNode } from './WebSGNode';

export function isChannelStoreTestOutcomeEnabled(
  configured: boolean,
  search: string,
  globalTestMode: unknown,
  isProduction?: boolean,
): boolean {
  if (isProduction === undefined) {
    isProduction = false;
    if (__PROD__) {
      isProduction = true;
    }
  }
  if (isProduction || configured !== true) return false;
  if (globalTestMode === true || globalTestMode === 'true') return true;
  return /(?:^|[?&])hsTestMode=true(?:&|$)/.test(search);
}

function readWebTestLaunchSearch(): string {
  try {
    const globals = globalThis as unknown as Record<string, unknown>;
    const stored = globals.__HS_WEB_LAUNCH_SEARCH;
    if (typeof stored === 'string') return stored;
    const location = globals.location as { search?: unknown } | undefined;
    return typeof location?.search === 'string' ? location.search : '';
  } catch {
    return '';
  }
}

export class WebSGChannelStore extends WebSGNode implements ISGNChannelStore {
  @sgField nonce = '';
  @sgField deviceAttestationToken: ISGNChannelStoreDeviceAttestationToken | undefined = undefined;
  @sgField catalog: ISGNContentNode | undefined = undefined;
  @sgField channelCred: ISGNChannelStoreChannelCred | undefined = undefined;
  @sgField channelCredData: string = '';
  @sgField command: SGNChannelStoreCommands | '' = '';
  @sgField confirmPartnerOrder: ISGNContentNode | undefined = undefined;
  @sgField confirmPartnerOrderStatus: ISGNContentNode | undefined = undefined;
  @sgField deltaOrder: object = {};
  @sgField fakeServer: boolean = false;
  @sgField order: ISGNContentNode | undefined = undefined;
  @sgField orderStatus: ISGNContentNode | undefined = undefined;
  @sgField purchases: ISGNContentNode | undefined = undefined;
  @sgField requestPartnerOrder: ISGNChannelStoreRequestPartnerOrder | undefined = undefined;
  @sgField requestPartnerOrderStatus: ISGNContentNode | undefined = undefined;
  @sgField requestedUserData: string = 'all';
  @sgField requestedUserDataInfo: ISGNChannelStoreRequestedUserDataInfo | undefined = undefined;
  @sgField storeCatalog: ISGNContentNode | undefined = undefined;
  @sgField storeChannelCredDataStatus: ISGNChannelStoreStoreChannelCredDataStatus | undefined = undefined;
  @sgField userData: ISGNChannelStoreUserData | undefined = undefined;
  @sgField request: ISGNChannelStoreRequest | undefined = undefined;
  @sgField requestStatus: IRokuChannelStoreRequestStatus | undefined = undefined;


  override get _subType(): string {
    return 'ChannelStore';
  }

  // emulations of server responses
  commandHandlers: { [K in SGNChannelStoreCommands]: () => void } = {
    [SGNChannelStoreCommands.ConfirmPartnerOrder]: this.onConfirmPartnerOrder.bind(this),
    [SGNChannelStoreCommands.DoOrder]: this.onDoOrder.bind(this),
    [SGNChannelStoreCommands.GetAllPurchases]: this.onGetAllPurchases.bind(this),
    [SGNChannelStoreCommands.GetCatalog]: this.onGetCatalog.bind(this),
    [SGNChannelStoreCommands.GetChannelCred]: this.onGetChannelCred.bind(this),
    [SGNChannelStoreCommands.GetDeviceAttestationToken]: this.onGetDeviceAttestationToken.bind(this),
    [SGNChannelStoreCommands.GetPurchases]: this.onGetPurchases.bind(this),
    [SGNChannelStoreCommands.GetStoreCatalog]: this.onGetStoreCatalog.bind(this),
    [SGNChannelStoreCommands.GetUserData]: this.onGetUserData.bind(this),
    [SGNChannelStoreCommands.GetUserRegionData]: this.onGetUserRegionData.bind(this),
    [SGNChannelStoreCommands.RequestPartnerOrder]: this.onRequestPartnerOrder.bind(this),
    [SGNChannelStoreCommands.StoreChannelCredData]: this.onStoreChannelCredData.bind(this),
  };

  private roChannelStore = new WebRoChannelStore();
  private chanelStorePort = new WebRoMessagePort();

  // protected device!: IHosannaDevice;
  @inject() developerUtils!: IDeveloperUtils;
  @inject() deviceRegistry!: IDeviceRegistry;

  constructor() {
    super();
    this.roChannelStore.SetMessagePort(this.chanelStorePort);
    this.observeFieldScoped('command', this.onCommand.bind(this));
    this.observeFieldScoped('request', this.onRequest.bind(this));
  }

  onCommand(event: IROSGNodeEvent<SGNChannelStoreCommands>) {
    const command = event.getData();
    const commandHandler = this.commandHandlers[command];
    if (commandHandler) {
      commandHandler();
    }
  }

  onRequest(event: IROSGNodeEvent<ISGNChannelStoreRequest>) {
    const request = event.getData();
    const command = request.command;
    switch (command) {
      case SGNChannelStoreV2Commands.DoOrderV2:
        this.onDoOrderV2(request);
        break;
      case SGNChannelStoreV2Commands.GetCatalogV2:
        this.onGetCatalogV2(request);
        break;
      case SGNChannelStoreV2Commands.QueryPurchaseOptions:
        this.onQueryPurchaseOptions(request);
        break;
      case SGNChannelStoreV2Commands.GetPurchasesV2:
        this.onGetPurchasesV2(request);
        break;
    }
  }

  private onConfirmPartnerOrder() {
    const result = this.roChannelStore.ConfirmPartnerOrder(this.requestPartnerOrder, this.requestPartnerOrder?.code ?? '');
    const confirmPartnerOrderStatus = this.getContentNodeWithFields(result);

    setTimeout(() => {
      this.confirmPartnerOrderStatus = confirmPartnerOrderStatus
    }, 100);
  };

  private onDoOrder() {
    const mock = this.developerUtils.getMockResponse<{
      success: { item_1: object };
      cancelled?: object;
      failed?: object;
    }>('channelStore.mockResponses.DoOrder');
    const outcome = this.resolveMockPurchaseOutcome();
    if (outcome !== 'success') {
      const payload = outcome === 'cancelled'
        ? mock?.cancelled ?? mock?.failed ?? { flag: false, status: 2, statusMessage: 'Interrupted' }
        : mock?.failed ?? { flag: false, status: -1, statusMessage: 'Failed' };
      const orderStatus = this.getContentNodeWithFields(payload as { [key: string]: unknown });
      setTimeout(() => {
        this.orderStatus = orderStatus;
      }, 100);
      return;
    }

    const mockResponse = mock?.success;
    const orderStatus = this.getContentNodeWithFields(mockResponse as { [key: string]: unknown });
    this.addChildToContentNode(orderStatus, [mockResponse?.item_1])

    setTimeout(() => {
      this.orderStatus = orderStatus
    }, 100);
  };

  private onDoOrderV2(request: ISGNChannelStoreRequest) {
    const outcome = this.resolveMockPurchaseOutcome();
    if (outcome === 'cancelled') {
      const interrupted = this.createInterruptedDoOrderV2Status(request);
      setTimeout(() => {
        this.requestStatus = interrupted;
      }, 100);
      return;
    }

    const mock = this.developerUtils.getMockResponse<{
      success?: { requestStatus: object };
      failed?: { requestStatus: object };
    }>('channelStore.mockResponses.DoOrderV2');
    const mockResponse = (outcome === 'failed'
      ? mock?.failed?.requestStatus
      : mock?.success?.requestStatus) as IRokuChannelStoreRequestStatus | undefined ??
      (outcome === 'failed'
        ? this.createFailedDoOrderV2Status(request)
        : this.createEmptyRequestStatus(SGNChannelStoreV2Commands.DoOrderV2));

    setTimeout(() => {
      if (request.context && mockResponse) {
        mockResponse.context = request.context;
      }
      this.requestStatus = mockResponse;
    }, 100);
  };

  private onGetCatalogV2(request: ISGNChannelStoreRequest) {
    const mockResponse = this.developerUtils.getMockResponse<{ success: { requestStatus: object }, failed: object }>('channelStore.mockResponses.GetCatalogV2')?.success?.requestStatus as IRokuChannelStoreRequestStatus | undefined ?? this.createEmptyRequestStatus(SGNChannelStoreV2Commands.GetCatalogV2);

    setTimeout(() => {
      if (request.context && mockResponse) {
        mockResponse.context = request.context;
      }
      this.requestStatus = mockResponse;
    }, 100);
  };

  private onQueryPurchaseOptions(request: ISGNChannelStoreRequest) {
    const mockResponse = this.developerUtils.getMockResponse<{ success: { requestStatus: object }, failed: object }>('channelStore.mockResponses.QueryPurchaseOptions')?.success?.requestStatus as IRokuChannelStoreRequestStatus | undefined ?? this.createEmptyRequestStatus(SGNChannelStoreV2Commands.QueryPurchaseOptions);

    setTimeout(() => {
      if (request.context && mockResponse) {
        mockResponse.context = request.context;
      }
      this.requestStatus = mockResponse;
    }, 100);
  };

  private onGetPurchasesV2(request: ISGNChannelStoreRequest) {
    const mockResponse = this.developerUtils.getMockResponse<{ success: { requestStatus: object }, failed: object }>('channelStore.mockResponses.GetPurchasesV2')?.success?.requestStatus as IRokuChannelStoreRequestStatus | undefined ?? this.createEmptyRequestStatus(SGNChannelStoreV2Commands.GetPurchasesV2);

    setTimeout(() => {
      if (request.context && mockResponse) {
        mockResponse.context = request.context;
      }
      this.requestStatus = mockResponse;
    }, 100);
  };

  private onGetAllPurchases() {
    this.roChannelStore.GetAllPurchases();
    const mockResponse = this.chanelStorePort.GetMessage().getResponse();
    const purchases = this.getContentNodeWithFields(mockResponse as { [key: string]: unknown });
    this.addChildToContentNode(purchases, [mockResponse?.item_1]);

    setTimeout(() => {
      this.purchases = purchases
    }, 100);
  };

  private async onGetCatalog() {
    this.roChannelStore.GetCatalog();
    const mockResponse = this.chanelStorePort.GetMessage().getResponse();
    const catalog = this.getContentNodeWithFields(mockResponse as { [key: string]: unknown });
    this.addChildToContentNode(catalog, [mockResponse?.item_1])

    setTimeout(() => {
      this.catalog = catalog
    }, 100);
  };

  private onGetDeviceAttestationToken() {
    const deviceAttestationToken = this.developerUtils.getMockResponse<ISGNChannelStoreDeviceAttestationToken>('channelStore.mockResponses.GetDeviceAttestationToken') ?? { status: -1, token: '' };
    setTimeout(() => {
      this.deviceAttestationToken = deviceAttestationToken;
    }, 100);
  };

  private onGetPurchases() {
    this.onGetAllPurchases();
  };

  private onGetStoreCatalog() {
    this.roChannelStore.GetStoreCatalog();
    const mockResponse = this.chanelStorePort.GetMessage().getResponse();
    const storeCatalog = this.getContentNodeWithFields(mockResponse);
    this.addChildToContentNode(storeCatalog, mockResponse?.items)

    setTimeout(() => {
      this.storeCatalog = storeCatalog
    }, 100);

  };

  private onGetUserData() {
    let context = this.requestedUserDataInfo?.context as SGRequestForInformationContextType;
    if (!context || context !== SGRequestForInformationContextType.SignIn) {
      context = SGRequestForInformationContextType.SignUp;
    }
    const forceShowData = !!this.requestedUserDataInfo?.forceShowData;

    const userData = this.roChannelStore.GetPartialUserData(this.requestedUserData, { context, forceShowData });

    setTimeout(() => {
      this.userData = userData
    }, 100);
  };

  private onGetUserRegionData() { };

  private onRequestPartnerOrder() { };


  private async onGetChannelCred() {
    const mockResponse = this.developerUtils.getMockResponse<{ success: ISGNChannelStoreChannelCred }>('channelStore.mockResponses.GetChannelCred')?.success;
    if (mockResponse) {
      const json = JSON.parse(mockResponse.json);
      const json_data = JSON.stringify(json.channel_data);
      json.channel_Data = json_data;
      mockResponse.json = JSON.stringify(json);

    }
    setTimeout(() => {
      this.channelCred = this.getContentNodeWithFields<ISGNChannelStoreChannelCred>({
        ...mockResponse,
      });
    }, 100);
  };

  private async onStoreChannelCredData() {
    const mockResponse = this.developerUtils.getMockResponse<{ email: string }>('channelStore.mockResponses.StoreChannelCredData');
    const storeChannelCredDataStatus: ISGNChannelStoreStoreChannelCredDataStatus = {
      ...this.getContentNodeWithFields(mockResponse),
    };

    setTimeout(() => {
      this.storeChannelCredDataStatus = storeChannelCredDataStatus;
    }, 100);
  }

  private getContentNodeWithFields<T extends ISGNContentNode = ISGNContentNode>(fields: { [key: string]: unknown } | undefined) {
    const contentNode = CreateObject<T>('roSGNode', 'ContentNode');
    if (fields) {
      contentNode.update(fields, true)
    };
    return contentNode;
  }

  private addChildToContentNode(orderStatus: ISGNContentNode | undefined, children: (object | undefined)[] | undefined) {
    if (!orderStatus || !children) {
      return
    }
    for (const child of children) {
      if (!child) {
        continue
      }
      const orderStatusChild = orderStatus.createChild('ContentNode');
      orderStatusChild.update(child, true);
    }
  }

  override render(): void { }
  override mount(): void { }
  override unmount(): void { }

  private createEmptyRequestStatus(command: SGNChannelStoreV2Commands): IRokuChannelStoreRequestStatus {
    return {
      command: command,
      status: 1,
      statusMessage: 'Ok',
      context: {},
      result: { result: {}, status: 1, statusMessage: 'Mocked response is undefined, returning empty response' },
      requestId: 0,
    };
  }

  /**
   * Web-only stand-in for the Roku system purchase UI. OK continues with mocked success; Cancel
   * matches device behavior (status 2 Interrupted).
   */
  private showMockPurchaseConfirmation(): boolean {
    const g = globalThis as { confirm?: (message?: string) => boolean };
    if (typeof g.confirm === 'function') {
      return g.confirm(
        'Confirm this purchase? (web mock of Roku ChannelStore)\n\nOK = continue, Cancel = user cancelled (Interrupted)'
      );
    }
    return true;
  }

  private resolveMockPurchaseOutcome(): 'success' | 'cancelled' | 'failed' {
    const developerUtils = this.developerUtils as IDeveloperUtils & {
      getFlag?: <T>(path: string, defaultValue?: unknown) => T;
    };
    let globalTestMode: unknown;
    try {
      const globals = globalThis as unknown as Record<string, unknown>;
      globalTestMode = globals.__VITE_HOSANNA_TEST_MODE;
    } catch {
      // Ordinary non-browser execution cannot enable this browser-only test control.
    }
    const testModeEnabled = isChannelStoreTestOutcomeEnabled(
      developerUtils.getFlag?.<boolean>('channelStore.testMode.enabled', false) === true,
      readWebTestLaunchSearch(),
      globalTestMode,
    );
    if (testModeEnabled) {
      const configuredOutcome = this.deviceRegistry?.read<string>('hosannaTest', 'purchaseOutcome');
      if (configuredOutcome === 'success' || configuredOutcome === 'cancelled' || configuredOutcome === 'failed') {
        return configuredOutcome;
      }
    }
    return this.showMockPurchaseConfirmation() ? 'success' : 'cancelled';
  }

  /**
   * Same status as Roku when the user backs out of the purchase flow (status 2 Interrupted).
   */
  private createInterruptedDoOrderV2Status(request: ISGNChannelStoreRequest): IRokuChannelStoreRequestStatus {
    const ctx = this.cloneRequestContext(request.context);
    return {
      command: SGNChannelStoreV2Commands.DoOrderV2,
      status: 2,
      statusMessage: 'Interrupted',
      context: ctx,
      result: {
        result: {},
        status: 2,
        statusMessage: 'Interrupted',
      },
      requestId: 0,
    };
  }

  private createFailedDoOrderV2Status(request: ISGNChannelStoreRequest): IRokuChannelStoreRequestStatus {
    return {
      command: SGNChannelStoreV2Commands.DoOrderV2,
      status: -1,
      statusMessage: 'Failed',
      context: this.cloneRequestContext(request.context),
      result: {
        result: {},
        status: -1,
        statusMessage: 'Failed',
      },
      requestId: 0,
    };
  }

  private cloneRequestContext(context: Record<string, unknown> | undefined): Record<string, unknown> {
    if (!context) {
      return {};
    }
    const out: Record<string, unknown> = {};
    const keys = Object.keys(context);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out[k] = context[k];
    }
    return out;
  }
}
