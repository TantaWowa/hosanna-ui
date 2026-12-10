import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { IoCContainer } from '@hs-src/hosanna-bridge-core/IocContainer';
import { PlatformCapabilities } from '@hs-src/hosanna-bridge-core/platform-capabilities';

/**
 * Resolves the IOC-registered PlatformCapabilities. Uses the dual-path lookup:
 * bare AppUtils.resolve does not reach func-registered services, so fall back
 * to the IoC container (same pattern as the system rigs). Returns undefined
 * when the container is not available yet (early boot, bare unit tests).
 */
export function resolvePlatformCapabilitiesService(): PlatformCapabilities | undefined {
  const resolved = AppUtils.resolve<PlatformCapabilities>('platformCapabilities', false);
  if (resolved) {
    return resolved;
  }
  try {
    const ioc = (GetGlobalAA() as Record<string, unknown>).__hs_ioc as IoCContainer | undefined;
    return ioc?.resolve<PlatformCapabilities>('platformCapabilities');
  } catch {
    return undefined;
  }
}
