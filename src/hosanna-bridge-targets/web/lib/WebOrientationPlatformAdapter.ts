import { DeviceLayoutOrientation } from '@hs-src/hosanna-bridge-core/api';
import { IOrientationController, HosannaOrientationChangeSource } from '@hs-src/hosanna-ui/lib/orientation/orientation-api';
import { readGlobalOrientationState, UnsupportedOrientationPlatformAdapter } from '@hs-src/hosanna-ui/lib/orientation/OrientationController';
import {
  applyDesignResolutionFromUrl,
  applyDpiScaleFromUrl,
  applyExpressionFromUrl,
} from './hosanna-web-launch-bootstrap';
import { applyWebDevicePresetToParams, getWebDevicePreset } from './web-device-presets';
import { getCurrentWebLaunchSearch, setCurrentWebLaunchSearch } from './web-launch-state';
import {
  HosannaDesignResolutionUpdateReason,
  publishHosannaCurrentDesignResolution,
} from '@hs-src/hosanna-ui/lib/HosannaDeviceUpdateManager';
import { readWebHosannaScreenInfo } from './WebDevice';

export interface WebOrientationLocationAdapter {
  getSearch(): string;
  replaceSearch(params: URLSearchParams): void;
}

export class WebOrientationPlatformAdapter extends UnsupportedOrientationPlatformAdapter {
  private resizeHandler?: () => void;
  private pendingResizeFrame = 0;

  constructor(private readonly locationAdapter: WebOrientationLocationAdapter = defaultWebOrientationLocationAdapter) {
    super();
  }

  start(_controller: IOrientationController): void {
    if (typeof window === 'undefined' || this.resizeHandler) {
      return;
    }
    this.resizeHandler = () => this.scheduleDeviceMetricsRefresh();
    window.addEventListener('resize', this.resizeHandler);
    (globalThis as { __hosannaOrientation?: { applyDevice: (device: string) => void } }).__hosannaOrientation = {
      applyDevice: (device) => this.applyDevicePreset(device),
    };
  }

  applyDevicePreset(device: string, _orientation?: DeviceLayoutOrientation | string): void {
    const preset = getWebDevicePreset(device);
    if (!preset) {
      console.warn(`Unknown Hosanna Roku device preset "${device}".`);
      return;
    }
    const params = new URLSearchParams(this.locationAdapter.getSearch());
    params.set('device', preset.id);
    params.set('orientation', DeviceLayoutOrientation.Landscape);
    clearDeviceDerivedParams(params);
    applyWebDevicePresetToParams(params);
    this.locationAdapter.replaceSearch(params);
    syncWebRuntimeFromSearchParams(params);
    notifyWebDeviceMetricsChanged('web-emulation', 'device');
  }

  private scheduleDeviceMetricsRefresh(): void {
    if (this.pendingResizeFrame !== 0) {
      return;
    }
    const flush = () => {
      this.pendingResizeFrame = 0;
      notifyWebDeviceMetricsChanged('system', 'viewport');
    };
    if (typeof window.requestAnimationFrame === 'function') {
      this.pendingResizeFrame = window.requestAnimationFrame(flush);
      return;
    }
    this.pendingResizeFrame = window.setTimeout(flush, 0);
  }
}

function notifyWebDeviceMetricsChanged(
  source: HosannaOrientationChangeSource,
  reason: HosannaDesignResolutionUpdateReason = 'viewport'
): void {
  try {
    const state = readGlobalOrientationState();
    publishHosannaCurrentDesignResolution({
      reason,
      source,
      orientation: state.orientation,
      expression: state.expression,
      devicePreset: state.device,
      designWidth: state.designWidth,
      designHeight: state.designHeight,
      dpi: state.dpi,
      screenInfo: readWebHosannaScreenInfo(),
    });
  } catch {
    // App may not be registered yet during early web bootstrap.
  }
}

export function applyWebPreviewDisplay(params: URLSearchParams, reason: HosannaDesignResolutionUpdateReason = 'display-setup'): void {
  applyWebDevicePresetToParams(params);
  setCurrentWebLaunchSearch(params);
  syncWebRuntimeFromSearchParams(params);
  notifyWebDeviceMetricsChanged('web-emulation', reason);
}

const defaultWebOrientationLocationAdapter: WebOrientationLocationAdapter = {
  getSearch(): string {
    return getCurrentWebLaunchSearch() ?? (typeof window === 'undefined' ? '' : window.location.search);
  },
  replaceSearch(params: URLSearchParams): void {
    setCurrentWebLaunchSearch(params);
  },
};

function clearDeviceDerivedParams(params: URLSearchParams): void {
  params.delete('designWidth');
  params.delete('designHeight');
  params.delete('displayWidth');
  params.delete('displayHeight');
  params.delete('width');
  params.delete('height');
  params.delete('dpi');
  params.delete('expression');
  params.delete('os');
  params.delete('formFactor');
  params.delete('touch');
  params.delete('adapters');
}

function syncWebRuntimeFromSearchParams(params: URLSearchParams): void {
  syncWebRuntimeGlobalsFromSearchParams(params);
  reconfigureWebDeviceAndScene(true);
}

function syncWebRuntimeGlobalsFromSearchParams(params: URLSearchParams): void {
  applyExpressionFromUrl(params);
  applyDesignResolutionFromUrl(params);
  applyDpiScaleFromUrl(params);
}

function reconfigureWebDeviceAndScene(renderSceneGraphChildren: boolean): void {
  console.info('[OrientationDebug] reconfigureWebDeviceAndScene:start', {
    global: readGlobalOrientationState(),
    renderSceneGraphChildren,
  });
  try {
    const scene = GetGlobalAA()?.scene as WebSceneGraphNode | undefined;
    const div = scene?.div;
    console.info('[OrientationDebug] reconfigureWebDeviceAndScene:sceneBefore', {
      hasScene: !!scene,
      styleWidth: div?.style.width,
      styleHeight: div?.style.height,
      transform: div?.style.transform,
    });
    scene?.refreshWebDesignSurfaceFromGlobalAa?.();
    if (renderSceneGraphChildren) {
      refreshSceneGraphChildrenForDeviceMetrics(scene);
    }
    console.info('[OrientationDebug] reconfigureWebDeviceAndScene:sceneAfter', {
      hasScene: !!scene,
      styleWidth: div?.style.width,
      styleHeight: div?.style.height,
      transform: div?.style.transform,
    });
  } catch {
    // Scene may not exist yet.
  }
}

interface WebSceneGraphNode {
  div?: HTMLDivElement;
  refreshWebDesignSurfaceFromGlobalAa?: () => void;
  render?: () => void;
  getChildCount?: () => number;
  getChild?: (index: number) => WebSceneGraphNode | undefined;
}

function refreshSceneGraphChildrenForDeviceMetrics(node: WebSceneGraphNode | undefined): void {
  const childCount = node?.getChildCount?.() ?? 0;
  for (let i = 0; i < childCount; i++) {
    const child = node?.getChild?.(i);
    child?.render?.();
    refreshSceneGraphChildrenForDeviceMetrics(child);
  }
}
