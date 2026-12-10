/* eslint-disable @typescript-eslint/no-explicit-any */

import { inject } from '@hs-src/hosanna-bridge-core/decorators';
import { ISGROChannelStore } from '@hs-src/hosanna-bridge-core/brs-api';
import { SGRequestForInformationContextType } from '../../common/sg-api';
import { WebBrsComponent } from './WebBrsComponent';
import { WebRoChannelStoreEvent } from './WebRoChannelStoreEvent';
import { WebRoMessagePort } from './WebRoMessagePort';
import { IDeveloperUtils } from '@hs-src/hosanna-ui/views/lib/DeveloperUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HS_ROKU_GLOBAL_INPUT_MANAGER, IKeyEventInfo } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import type { IAppConfig } from '@hs-src/hosanna-ui/views/lib/AppConfig';
import { WebPersistentStore } from '../device/WebPersistentStore';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';

type WebStorePackage = {
  productId?: string;
  title?: string;
  description?: string;
  purchaseType?: string;
  emulatorPrice?: string;
};

const PURCHASES_SECTION = 'hsWebChannelStore';
const PURCHASES_KEY = 'purchases';

/**
 * The `WebRoChannelStore` class extends `WebBrsComponent` and implements `ISGROChannelStore`.
 * It provides various methods to manage and interact with a channel store in a web environment.
 */
export class WebRoChannelStore extends WebBrsComponent implements ISGROChannelStore {
  /**
   * Unique identifier for the channel store.
   */
  private id: number;

  /**
   * Array representing the order.
   */
  private order: Array<{ code?: string; qty?: number }>;

  /**
   * Credential data for the channel.
   */
  private credData: string;

  /**
   * Optional message port for communication.
   */
  private port?: WebRoMessagePort;

  @inject() developerUtils!: IDeveloperUtils;

  /**
   * Constructs a new `WebRoChannelStore` instance.
   */
  constructor() {
    super("roChannelStore");
    this.id = Math.floor(Math.random() * 100) + 1;
    this.order = [];
    this.credData = "";
  }

  /**
   * Clears the current order.
   */
  ClearOrder() {
    this.order = [];
  }

  /**
   * Confirms a partner order.
   * @param confirmOrderInfo - Information about the order to confirm.
   * @param productID - The ID of the product.
   * @returns An object containing the error code, error message, and status.
   */
  ConfirmPartnerOrder(confirmOrderInfo: any, productID: string): any {
    const mockResponse = this.developerUtils.getMockResponse<object>('channelStore.mockResponses.ConfirmPartnerOrder');
    if (mockResponse) {
      return mockResponse;
    }
    return undefined;
  }

  /**
   * Modifies the order quantity.
   * @param code - The code of the item.
   * @param qty - The quantity to set.
   * @returns The length of the order array.
   */
  DeltaOrder(code: any, qty: number): number {
    // TODO: Change order quantities
    return this.order.length;
  }

  /**
   * Processes the order.
   * @returns `true` if the order is valid and added to the purchased list, otherwise `false`.
   */
  DoOrder(): boolean {
    const mock = this.developerUtils.getMockResponse<{ success?: { flag?: boolean } }>('channelStore.mockResponses.DoOrder');
    if (mock && mock.success?.flag === false) return false;
    const order = this.order[0];
    const product = this.getPackages().find((item) => item.productId === order?.code);
    if (!order?.code || !product) return false;
    this.clearFocusManagerStuckKeyState();
    const price = product.emulatorPrice ?? 'Test purchase';
    if (!confirm(`Purchase ${product.title ?? order.code} for ${price}?`)) return false;
    const transaction = {
      code: order.code,
      qty: Math.max(1, Math.floor(order.qty ?? 1)),
      purchaseId: 'web-' + Date.now() + '-' + Math.floor(Math.random() * 100000),
    };
    if (product.purchaseType !== 'consumable') {
      const purchases = this.readPurchases();
      const existing = purchases.findIndex((item) => item.code === transaction.code);
      if (existing >= 0) purchases[existing] = transaction;
      else purchases.push(transaction);
      this.writePurchases(purchases);
    }
    this.port?.pushMessage(new WebRoChannelStoreEvent(this.id, [transaction]));
    return true;
  }

  /**
   * Enables or disables the fake server response.
   * @param enable - `true` to enable, `false` to disable.
   */
  FakeServer(enable: boolean) {
    //TODO: Fake server response
  }

  /**
   * Retrieves the catalog.
   */
  GetCatalog() {
    const mockResponse = this.developerUtils.getMockResponse('channelStore.mockResponses.GetCatalog');
    const response = mockResponse ?? this.getPackages().map((item) => ({
      code: item.productId,
      name: item.title,
      description: item.description,
      cost: item.emulatorPrice,
      productType: item.purchaseType,
    }));

    if (this.port) {
      this.port.pushMessage(new WebRoChannelStoreEvent(this.id, response));
    }
  }

  /**
   * Retrieves the channel credentials.
   * @returns An object containing the channel ID, JSON data, publisher device ID, and status.
   */
  GetChannelCred(): any {
    const mockResponse = this.developerUtils.getMockResponse<{ success: object }>('channelStore.mockResponses.GetChannelCred')?.success;
    return mockResponse
  }

  /**
   * Retrieves the device attestation.
   * @param nonce - The nonce value.
   * @returns A JWT string.
   */
  GetDeviceAttestation(nonce: string): string {
    return 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImV4YW1wbGVOb25jZSJ9.s5c8b4f5d6e7f8g9h0i1j2k3l4m5n6o7p8q9r0s1t2u3v4w5x6y7z8a9b0c1d2e3'
  }

  /**
   * Retrieves the unique identifier of the channel store.
   * @returns The unique identifier.
   */
  GetIdentity(): number {
    return this.id;
  }

  /**
   * Retrieves the current order.
   * @returns The current order.
   */
  GetOrder(): any {
    return this.order;
  }

  /**
   * Retrieves partial user data based on the requested properties.
   * @param properties - Comma-separated string of requested properties.
   * @param requestInfo - Additional request information.
   * @returns An object containing the requested user data.
   */
  GetPartialUserData(properties: string, requestInfo: { context: SGRequestForInformationContextType, forceShowData: boolean } = { context: SGRequestForInformationContextType.SignUp, forceShowData: false }): any {
    const mockResponse = this.developerUtils.getMockResponse<{ email: string }>('channelStore.mockResponses.GetUserData');
    const title = requestInfo.context === 'signin' ? 'Sign In' : 'Let\'s create your account';
    const message = requestInfo.context === 'signin' ? 'Use your Roku account email to sign in to ...' : 'Share your email address with ... to start streaming';;

    this.clearFocusManagerStuckKeyState();
    const result = this.getConfirmDialogResult(title, message, mockResponse?.email ?? '');
    if (result && mockResponse) {
      const requestedData = properties.split(',').map((property) => property.trim());
      const userData: { [key: string]: string } = {};
      requestedData.forEach((key) => {
        if (key in mockResponse) {
          userData[key] = (mockResponse as any)[key];
        }
      });
      return userData;
    } else {
      return undefined;
    }
  }

  /**
   * Retrieves the list of purchases.
   */
  GetAllPurchases() {
    const mockResponse = this.developerUtils.getMockResponse('channelStore.mockResponses.GetAllPurchases');
    const response = mockResponse ?? this.readPurchases();

    if (this.port) {
      this.port.pushMessage(new WebRoChannelStoreEvent(this.id, response));
    }
  }

  /**
   * Retrieves the list of purchases.
   */
  GetPurchases() {
    const mockResponse = this.developerUtils.getMockResponse('channelStore.mockResponses.GetAllPurchases');
    const response = mockResponse ?? this.readPurchases();

    if (this.port) {
      this.port.pushMessage(new WebRoChannelStoreEvent(this.id, response));
    }
  }

  /**
   * Retrieves the store catalog.
   */
  GetStoreCatalog() {
    const mockResponse = this.developerUtils.getMockResponse<{ items: object[] }>('channelStore.mockResponses.GetStoreCatalog');

    if (this.port) {
      this.port.pushMessage(new WebRoChannelStoreEvent(this.id, mockResponse));
    }
  }

  /**
   * Retrieves the user data.
   * @returns An object containing the user data.
   */
  GetUserData(): any {
    const mockResponse = this.developerUtils.getMockResponse<{ email: string }>('channelStore.mockResponses.GetUserData');
    const result = this.getConfirmDialogResult('Share your data with app, ', 'Do you want to share your data?', mockResponse?.email ?? '');
    if (result) {
      return mockResponse;
    } else {
      return undefined;
    }
  }

  /**
   * Retrieves the user region data.
   * @returns An object containing the user region data.
   */
  GetUserRegionData(): any {
    // Mock user region data
    return {
      "country": "US",
      "state": "IL",
      "zip": "62701"
    }
  }

  /**
   * Requests a partner order.
   * @param orderInfo - Information about the order.
   * @param productID - The ID of the product.
   * @returns An object containing the order ID, status, tax, and total.
   */
  RequestPartnerOrder(orderInfo: any, productID: string): any {
    //Successful request order
    return {
      "id": "123456",
      "status": "Success",
      "tax": 0.1,
      "total": 1.0
    }
    //Failed to request order
    // return {
    //   "errorCode": "-1",
    //   "errorMessage": "",
    //   "status": "Failure"
    // }
  }

  /**
   * Sets the order.
   * @param order - The order to set.
   * @param orderInfo - Additional information about the order.
   */
  SetOrder(order: any, _orderInfo: any) {
    this.order = order.getElements();
  }

  /**
   * Stores the channel credential data.
   * @param data - The credential data to store.
   * @returns An object containing the response and status.
   */
  StoreChannelCredData(data: string): any {
    this.credData = data;
    const mockResponse = this.developerUtils.getMockResponse<{ email: string }>('channelStore.mockResponses.StoreChannelCredData');

    return mockResponse;
  }

  /**
   * Sets the message port for communication.
   * @param port - The message port to set.
   */
  SetMessagePort(port: WebRoMessagePort) {
    this.port = port;
  }

  /**
   * Retrieves the message port.
   * @returns The message port.
   */
  GetMessagePort() {
    return this.port;
  }

  // ------------------------------------------------------------
  private getConfirmDialogResult(title: string, message: string, email: string): boolean {
    return confirm(`${title}\n${message}\nEmail: ${email}`);
  }

  private clearFocusManagerStuckKeyState() {
    const inputManager = GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] as { getCurrentKeyEventInfo(): IKeyEventInfo; onKeyEvent(key: string, pressed: boolean): boolean } | undefined;
    if (!inputManager) return;
    const currentKeyEventInfo = inputManager.getCurrentKeyEventInfo();
    if (currentKeyEventInfo.key !== Key.None && currentKeyEventInfo.pressed) {
      inputManager.onKeyEvent(currentKeyEventInfo.key, false);
    }
  }

  private getPackages(): WebStorePackage[] {
    const appConfig = AppUtils.resolve<IAppConfig>('appConfig', false);
    const store = appConfig?.get<{ packages?: WebStorePackage[] }>('store');
    const packages = store?.packages;
    return Array.isArray(packages) ? packages : [];
  }

  private readPurchases(): Array<{ code: string; qty: number; purchaseId: string }> {
    try {
      const value = AppUtils.resolve<WebPersistentStore>('persistentStore', false)?.read(PURCHASES_SECTION, PURCHASES_KEY);
      const parsed = value ? JSON.parse(value) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private writePurchases(purchases: Array<{ code: string; qty: number; purchaseId: string }>): void {
    const persistentStore = AppUtils.resolve<WebPersistentStore>('persistentStore', false);
    persistentStore?.write(PURCHASES_SECTION, PURCHASES_KEY, JSON.stringify(purchases));
    persistentStore?.flush();
  }
}
