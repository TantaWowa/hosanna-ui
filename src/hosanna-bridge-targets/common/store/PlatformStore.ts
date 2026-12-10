import { IPlatformProduct, IPlatformStore, IPlatformStoreConfig } from '@hs-src/hosanna-bridge-core/api';
import { HsPromise } from '@hs-src/hosanna-bridge-core/Promises';

/**
 * BaseChannelStore
 *
 * Platform-specific stores should extend this base and override behavior as needed.
 */
export abstract class BasePlatformStore<T> implements IPlatformStore<T> {
  protected config?: IPlatformStoreConfig;

  configure(config: IPlatformStoreConfig): void {
    this.config = config;
    // Intentionally minimal: platform subclasses can perform initialization here.
    const name = (this as unknown as { constructor: { name: string } }).constructor.name;
    console.info('Configuring platform store:', name, {
      disablePurchases: this.config?.disablePurchases === true,
    });
  }

  abstract getPlatformProducts(): HsPromise<IPlatformProduct<T>[]>;

  abstract getAppProducts(): HsPromise<IPlatformProduct<T>[]>;
}


