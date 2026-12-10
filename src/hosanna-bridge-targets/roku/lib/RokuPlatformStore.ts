import { IPlatformProduct, IPlatformStoreConfig, IRokuChannelStoreProduct } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';
import { IRokuChannelStoreV2Product, IRokuChannelStoreRequestResult, ISGNChannelStore, ISGNChannelStoreRequest, ISGNContentNode, SGNChannelStoreCommands, SGNChannelStoreV2Commands, SGRequestForInformationContextType, IRokuChannelStoreGetCatalogV2Result, IRokuChannelStoreV2PurchaseOption } from '../../common/sg-api';
import { BasePlatformStore } from '../../common/store/PlatformStore';

export type IRokuPlatformProductItem = IPlatformProduct<IRokuPlatformProductNativeItem>;

export interface IRokuPlatformProductNativeItem {
  product: IRokuChannelStoreProduct | IRokuChannelStoreV2Product;
  purchaseOption: IRokuChannelStoreV2PurchaseOption;
}

export class RokuPlatformStore extends BasePlatformStore<IRokuPlatformProductNativeItem> {
  private channelStore: ISGNChannelStore;

  private pendingRequests: Map<string, {
    resolve: (value: unknown) => void;
    reject: (reason?: unknown) => void;
    command: SGNChannelStoreV2Commands;
  }> = new Map();


  constructor() {
    super();
    this.channelStore = CreateObject<ISGNChannelStore>('roSGNode', 'ChannelStore');
    this.channelStore.observeFieldScoped('requestStatus', () => this.onRequestStatusChange());
    console.info('RokuPlatformStore initialized with ChannelStore:', this.channelStore);
  }

  showRFIScreen<T>(context = SGRequestForInformationContextType.SignIn, requestedUserData: string = 'email'): HsPromise<T> {
    return new HsPromise<T>((resolve) => {
      const requestInfo = CreateObject<ISGNContentNode>("roSGNode", "ContentNode")
      requestInfo.addFields({ context: context })
      this.channelStore.setFields({
        requestedUserDataInfo: requestInfo,
        requestedUserData: requestedUserData,
      });

      this.channelStore.unobserveFieldScoped('userData');
      this.channelStore.observeFieldScoped('userData', () => {
        const userData = this.channelStore.userData;
        this.channelStore.unobserveFieldScoped('userData');
        console.info('User data received from ChannelStore:', userData);
        resolve(userData as T);
      });
      this.channelStore.command = SGNChannelStoreCommands.GetUserData;
    })
  }

  override configure(config: IPlatformStoreConfig): void {
    super.configure(config);
    // Roku-specific initialization can be added here
    console.info('RokuPlatformStore configured');
  }

  private onRequestStatusChange() {
    const requestStatus = this.channelStore.requestStatus;

    if (!requestStatus) {
      console.error("Invalid requestStatus");
    } else {
      // requestStatus.status:
      // 2: Interrupted
      // 1: Success
      // 0: Network error
      // -1: HTTP Error/Timeout
      // -2: Timeout
      // -3: Unknown error
      // -4: Invalid request
      // Generic request succeeded
      const isSuccess = requestStatus.status === 1;
      const context = requestStatus.context;
      const requestId = context?.requestId;

      if (requestStatus.command === SGNChannelStoreV2Commands.GetCatalogV2) {
        this.handleGetCatalogV2(requestStatus.result, isSuccess, requestId);
      } else if (requestStatus.command === SGNChannelStoreV2Commands.QueryPurchaseOptions) {
        this.handleQQueryPurchaseOptions(requestStatus.context, requestStatus.result, isSuccess);
      } else if (requestStatus.command === SGNChannelStoreV2Commands.DoOrderV2) {
        this.handleDoOrderV2(requestStatus.result, isSuccess);
      } else if (requestStatus.command === SGNChannelStoreV2Commands.GetPurchasesV2) {
        this.handleGetPurchasesV2(requestStatus.result, isSuccess);
      }
    }
  }

  override getPlatformProducts(): HsPromise<IRokuPlatformProductItem[]> {
    // Implementation for Roku platform products
    return new HsPromise(resolve => {
      // Simulate async operation
      setTimeout(() => {
        resolve([]);
      }, 1000);
    });
  }

  override getAppProducts(): HsPromise<IRokuPlatformProductItem[]> {
    return new HsPromise((resolve, reject) => {
      const requestId = hs_GetRandomUUID();
      this.pendingRequests.set(requestId, {
        resolve: (value: unknown) => resolve(value as IRokuPlatformProductItem[]),
        reject,
        command: SGNChannelStoreV2Commands.GetCatalogV2,
      });

      const request = {
        command: SGNChannelStoreV2Commands.GetCatalogV2,
        params: {
          version: 2
        },
        context: { requestId },
      } as unknown as ISGNChannelStoreRequest;

      this.channelStore.request = request;
    })
  }

  private handleGetCatalogV2(result: IRokuChannelStoreRequestResult, isSuccess: boolean, requestId?: string) {
    console.info('Handling GetCatalogV2 result:', result);
    if (isSuccess) {
      const products = this.formProductsFromCatalog(result);
      if (requestId && this.pendingRequests.has(requestId)) {
        const pending = this.pendingRequests.get(requestId)!;
        pending.resolve(products);
        this.pendingRequests.delete(requestId);
      }
    } else {
      if (requestId && this.pendingRequests.has(requestId)) {
        const pending = this.pendingRequests.get(requestId)!;
        pending.reject(new Error('Failed to retrieve catalog'));
        this.pendingRequests.delete(requestId);
      }
    }
  }

  private handleQQueryPurchaseOptions(context: Record<string, unknown>, result: IRokuChannelStoreRequestResult, isSuccess: boolean) {
    console.info('Handling QueryPurchaseOptions result:', result);
    //TODO: Implement query purchase options logic
    if (isSuccess) {
      // Process successful query purchase options
    } else {
      console.error('Failed to query purchase options');
    }
  }

  private handleDoOrderV2(result: IRokuChannelStoreRequestResult, isSuccess: boolean) {
    console.info('Handling DoOrderV2 result:', result);
    //TODO: Implement order processing logic
    if (isSuccess) {
      // Process successful order
    } else {
      console.error('Failed to process order');
    }
  }

  private handleGetPurchasesV2(result: IRokuChannelStoreRequestResult, isSuccess: boolean) {
    console.info('Handling GetPurchasesV2 result:', result);
    //TODO: Implement get purchases logic
    if (isSuccess) {
      // Process successful get purchases
    } else {
      console.error('Failed to get purchases');
    }
  }

  private formProductsFromCatalog(requestResult: IRokuChannelStoreRequestResult): IRokuPlatformProductItem[] {
    if (!requestResult) {
      console.warn('No catalog found');
      return [];
    }

    const result = requestResult.result as IRokuChannelStoreGetCatalogV2Result;
    const products = result?.productsMap ? result.productsMap : {};
    const purchaseOptions = result?.purchaseOptionsMap ? result.purchaseOptionsMap : {};
    if (Object.keys(products).length === 0 || Object.keys(purchaseOptions).length === 0) {
      console.warn('No products found in catalog');
      return [];
    }

    console.info('Products found in catalog, preparing platform products');
    const platformProducts: IRokuPlatformProductItem[] = [];
    for (const productKey in products) {
      // Map the product to the platform product format
      const product = products[productKey];
      const purchaseOptionKey = product.purchaseOptions[0];
      const purchaseOption = purchaseOptions[purchaseOptionKey];
      const parsedPrice = this.parsePrice(purchaseOption.cost);
      const platformProduct: IRokuPlatformProductItem = {
        id: product.productId,
        name: product.name,
        description: '',
        price: parsedPrice.value,
        priceWithCurrency: purchaseOption.cost,
        currency: parsedPrice.currency,
        nativeData: { product, purchaseOption },
      };
      platformProducts.push(platformProduct);
    }
    return platformProducts;
  }

  private parsePrice(input: string): { currency: string; value: number } {
    const trimmed = input.trim();
    // Match:  currency part (non-digits, non-dot)  +  number part (digits + optional decimal)
    const match = trimmed.match(/^([^\d]+)([\d.,]+)$/);
    if (!match) {
      return { currency: '', value: -1 };
    }

    const [, currency, rawValue] = match;
    // Convert string like "0.99" or "10" into number
    const value = parseFloat(rawValue.replace(/,/g, '')) || 0;
    return {
      currency,
      value
    };
  }
}


