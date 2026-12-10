import { IHosannaScreenInfo } from '@hs-src/hosanna-bridge-core/api';
import { RokuDevice } from '../../roku/lib/RokuDevice';
import {
  getWebDesignHeightFromGlobalAa,
  getWebDesignWidthFromGlobalAa,
  getWebDpiScaleFromGlobalAa,
} from './web-design-resolution';

export class WebDevice extends RokuDevice {
  dpiScale = 1;

  override configure(): void {
    super.configure();
    this.dpiScale = getWebDpiScaleFromGlobalAa();
  }

  override getScreenInfo(): IHosannaScreenInfo {
    return readWebHosannaScreenInfo(super.getScreenInfo());
  }
}

export function readWebHosannaScreenInfo(fallback?: IHosannaScreenInfo): IHosannaScreenInfo {
  if (typeof window === 'undefined' && fallback) {
    return fallback;
  }
  const width = getWebDesignWidthFromGlobalAa();
  const height = getWebDesignHeightFromGlobalAa();
  return {
    viewportWidth: width,
    viewportHeight: height,
    screenWidth: width,
    screenHeight: height,
    devicePixelRatio: getWebDpiScaleFromGlobalAa(),
    safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
    interactionInsets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}
