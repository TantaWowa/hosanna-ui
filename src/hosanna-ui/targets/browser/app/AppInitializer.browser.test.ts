import { describe, expect, it, vi } from 'vitest';
import type { IOCServiceMap } from '@hs-src/hosanna-bridge-core/IocContainer';
import { PlatformId, PlatformOS, PlatformRuntime } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { WebAppLifecycleManager } from '@hs-src/hosanna-bridge-targets/web/device/WebAppLifecycleManager';
import { WebFileSystem } from '@hs-src/hosanna-bridge-targets/web/device/WebFileSystem';
import { WebPersistentStore } from '@hs-src/hosanna-bridge-targets/web/device/WebPersistentStore';
import { BrowserPlatformAppInitializer } from './AppInitializer.browser';

vi.unmock('@hs-platform/PlatformAppInitializer');

class ExposedBrowserInitializer extends BrowserPlatformAppInitializer {
  services(): IOCServiceMap { return this.getPlatformSpecificServices(); }
}

describe('BrowserPlatformAppInitializer', () => {
  it('is a thin Web composition with compatibility runtime identity', () => {
    const services = new ExposedBrowserInitializer().services();
    const byKey = new Map(services.map((item) => [item.key, item]));
    expect(byKey.get('fileSystem')?.clazz).toBe(WebFileSystem);
    expect(byKey.get('persistentStore')?.clazz).toBe(WebPersistentStore);
    expect(byKey.get('appLifecycleManager')?.clazz).toBe(WebAppLifecycleManager);
    expect(byKey.get('platformCapabilities')?.value).toMatchObject({
      platformId: PlatformId.Web,
      os: PlatformOS.Web,
      runtime: PlatformRuntime.WebDom,
    });
  });
});
