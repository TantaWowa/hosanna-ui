/* eslint-disable @typescript-eslint/no-explicit-any */
import { platformGlobal } from './decorators';

/**
 * Represents an item in the IoC (Inversion of Control) service map.
 * Each item defines how a service is registered and resolved.
 */
export interface IOCServiceMapItem {
  /**
   * The unique key identifying the service.
   */
  key: string;

  /**
   * The class constructor for the service, if applicable.
   */
  clazz?: new (...args: any[]) => any;

  /**
   * The SGNode type for the service, if applicable.
   */
  sgNode?: string;

  /**
   * The RONode type for the service, if applicable.
   */
  roNode?: string;

  /**
   * A static value to register as the service.
   */
  value?: unknown;

  /**
   * A function that returns the service instance.
   */
  func?: () => unknown;
}

/**
 * A strongly typed alias for the IoC service map.
 */
export type IOCServiceMap = IOCServiceMapItem[];

export interface IoCGlobals {
  __hs_container?: Record<string, unknown>;
  __hs_ioc?: IoCContainer;
}

/**
 * `IoCContainer` is responsible for managing service registration and resolution.
 * It supports dependency injection and lazy initialization of services.
 */
export class IoCContainer {
  /**
   * A record of registered services, keyed by their unique identifiers.
   */
  private services: Record<string, any> = {};

  /**
   * A global platform-specific object, decorated with `@platformGlobal`.
   */
  @platformGlobal
  private __hs_global!: IoCGlobals;

  /**
   * A record of service map items, keyed by their unique identifiers.
   */
  private serviceMap: Record<string, IOCServiceMapItem> = {};

  /**
   * Initializes a new instance of the `IoCContainer` class.
   * Loads the provided service map and registers it globally.
   *
   * @param serviceMap - The service map defining how services are registered and resolved.
   */
  constructor(serviceMap: IOCServiceMap) {
    this.loadServiceMap(serviceMap);
    console.info('created Container');
    this.__hs_global.__hs_container = this.services;
    this.__hs_global.__hs_ioc = this;
  }

  /**
   * Registers a service with the specified key.
   *
   * @param key - The unique key identifying the service.
   * @param service - The service instance to register.
   */
  register(key: string, service: any) {
    this.services[key] = service;
  }

  /**
   * Resolves a service by its key.
   * If the service is not found, it attempts to create it from the service map.
   *
   * @param key - The unique key identifying the service.
   * @returns The resolved service instance.
   * @throws Error if the service cannot be found or created.
   */
  resolve<T>(key: string): T {
    const service = this.services[key];

    if (!service) {
      // console.info('Service not found: ', key, ' Checking if it is in the service map');
      const service = this.createFromServiceMap(key);
      if (service) {
        return service;
      }
      throw new Error(`Service not found: ${key}`);
    }
    return service;
  }

  /**
   * Resolves a registered service without logging or throwing when the key is
   * absent. This keeps optional extension seams lazy without requiring every
   * platform initializer to register a no-op implementation.
   */
  resolveOptional<T>(key: string): T | undefined {
    const service = this.services[key] as T | undefined;
    if (service) {
      return service;
    }
    if (!this.serviceMap[key]) {
      return undefined;
    }
    return this.createFromServiceMap(key) as T | undefined;
  }

  /**
   * Creates a service instance from the service map.
   *
   * @param key - The unique key identifying the service.
   * @returns The created service instance.
   * @throws Error if the service cannot be created.
   */
  private createFromServiceMap(key: string) {
    console.info(`Lazy-instantiating service from service map for key: ${key}`);
    const item = this.serviceMap[key];

    if (!item) {
      console.error(`Service not found in service map: ${key}`);
      throw new Error(`Service not found in service map: ${key}`);
    }

    if (item.clazz) {
      const value = new item.clazz();
      this.register(item.key, value);
      return value;
    } else if (item.sgNode) {
      const value = CreateObject('roSGNode', item.sgNode);
      this.register(item.key, value);
      return value;
    } else if (item.roNode) {
      const value = CreateObject(item.roNode);
      this.register(item.key, value);
      return value;
    } else if (item.value) {
      this.register(item.key, item.value);
      return item.value;
    } else if (item.func) {
      const value = item.func();
      this.register(item.key, value);
      return value;
    } else {
      console.error(`Invalid service registration for key: ${item.key}`);
      throw new Error(`Invalid service registration for key: ${item.key}`);
    }
  }

  /**
   * Loads the service map and registers its items.
   *
   * @param serviceMap - The service map to load.
   */
  loadServiceMap(serviceMap: IOCServiceMap) {
    console.info('Final service map:', serviceMap);
    for (const item of serviceMap) {
      console.info(`service: "${item.key}" is mapped to ${typeof item}`);
      this.serviceMap[item.key] = item as IOCServiceMapItem;
    }
  }
}
