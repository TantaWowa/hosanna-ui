import { WebPlatformAppInitializer } from '../../web/app/AppInitializer.web';

/** Canonical Browser target. Web remains the shared DOM implementation. */
export class BrowserPlatformAppInitializer extends WebPlatformAppInitializer { }

export { BrowserPlatformAppInitializer as PlatformAppInitializer };
