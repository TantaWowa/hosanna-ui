import { describe, expect, it } from 'vitest';
import { BaseAppInitializer } from './AppInitializer';
import { IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';

class TestInitializer extends BaseAppInitializer {
  constructor(private readonly overrides: IOCServiceMap) {
    super();
  }

  protected override getDefaultServices(): IOCServiceMap {
    return [
      { key: 'service', clazz: class BaseService {} },
    ];
  }

  protected override getPlatformSpecificServices(): IOCServiceMap {
    return this.overrides;
  }

  mergeForTest(source: IOCServiceMap, target: IOCServiceMap): IOCServiceMap {
    return this.mergeServices(source, target);
  }
}

class DefaultServicesInitializer extends BaseAppInitializer {
  defaultServicesForTest(): IOCServiceMap {
    return this.getDefaultServices();
  }
}

describe('BaseAppInitializer', () => {
  it('preserves function service overrides when replacing base class services', () => {
    const replacement = { type: 'replacement' };
    const initializer = new TestInitializer([]);

    const merged = initializer.mergeForTest(
      [{ key: 'service', clazz: class BaseService {} }],
      [{ key: 'service', func: () => replacement }]
    );

    expect(merged).toHaveLength(1);
    expect(merged[0].clazz).toBeUndefined();
    expect(merged[0].func?.()).toBe(replacement);
  });

  it('registers Roku services without retired native platform managers', () => {
    const services = new DefaultServicesInitializer().defaultServicesForTest();

    const keys = services.map(service => service.key);
    expect(keys).toEqual(expect.arrayContaining(['platformStore', 'fileTransferManager', 'networkManager', 'appLifecycleManager', 'keyboardInsetsService']));
    expect(keys).not.toEqual(expect.arrayContaining(['notificationManager', 'nativeSheetsManager', 'castManager', 'purchaseManager', 'nativeAuthManager', 'downloadManager']));
  });
});
