// hs:exclude-from-platform roku
import { WebDeviceSimulationBridge } from './device-preview/WebDeviceSimulationBridge';
import { WebDevelopmentPreviewController } from './device-preview/WebDevelopmentPreviewController';

export interface WebDevelopmentPreviewOwner {
  refresh(): void;
  dispose(): void;
}

/**
 * Development-only indirection kept out of production source maps. The host
 * scene lazily imports this neutral loader behind a compile-time __DEV__ guard;
 * only this discarded module knows the concrete overlay implementation path.
 */
export function createWebDevelopmentPreviewController(
  sceneDiv: HTMLDivElement,
  applyUnframedLayout: () => void,
): WebDevelopmentPreviewOwner {
  return new WebDevelopmentPreviewController(sceneDiv, applyUnframedLayout, undefined, new WebDeviceSimulationBridge());
}
