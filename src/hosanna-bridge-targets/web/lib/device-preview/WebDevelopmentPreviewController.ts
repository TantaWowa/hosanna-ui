// hs:exclude-from-platform roku
import { WebDeviceChromeController } from '../device-chrome/WebDeviceChromeController';
import {
  applyWebDevicePresetToParams,
  buildWebDevicePresetSelectionUrl,
  getWebDeviceChromeMode,
} from '../web-device-presets';
import { getCurrentWebLaunchParams, setCurrentWebLaunchSearch } from '../web-launch-state';
import {
  WebDevicePickerController,
  type WebDevicePickerPresentation,
} from './WebDevicePickerController';
import { simulatorFrame } from './WebExecutionPicker';
import type { WebDeviceSimulationBridge } from './WebDeviceSimulationBridge';

export interface WebDevelopmentPreviewNavigationAdapter {
  getHref(): string;
  navigate(href: string): void;
}

export interface WebDevelopmentPreviewDeviceSelectionApi {
  selectDevice(deviceId: string): void;
}

interface WebDevelopmentPreviewGlobals {
  __hosannaWebDeviceSelection?: WebDevelopmentPreviewDeviceSelectionApi;
}

/**
 * Owns the development-only browser-host preview features as peers: chrome and
 * device controls stay outside the
 * app scene. Device selection navigates; display simulation changes do not.
 */
export class WebDevelopmentPreviewController {
  private readonly chromeController: WebDeviceChromeController;
  private readonly pickerController: WebDevicePickerController;
  private readonly removeSimulationListener?: () => void;
  private readonly deviceSelectionApi: WebDevelopmentPreviewDeviceSelectionApi;
  private readonly previousDeviceSelectionApi?: WebDevelopmentPreviewDeviceSelectionApi;
  private disposed = false;

  constructor(
    sceneDiv: HTMLDivElement,
    applyUnframedLayout: () => void,
    private readonly navigation: WebDevelopmentPreviewNavigationAdapter = defaultNavigationAdapter,
    private readonly simulationBridge?: WebDeviceSimulationBridge,
  ) {
    const previewGlobals = globalThis as WebDevelopmentPreviewGlobals;
    this.previousDeviceSelectionApi = previewGlobals.__hosannaWebDeviceSelection;
    this.deviceSelectionApi = {
      selectDevice: (deviceId) => this.navigateToDevice(deviceId),
    };
    previewGlobals.__hosannaWebDeviceSelection = this.deviceSelectionApi;
    this.chromeController = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    this.pickerController = new WebDevicePickerController(sceneDiv, {
      navigateToDevice: (deviceId) => this.navigateToDevice(deviceId),
      getChromeState: () => ({
        sourceMode: getWebDeviceChromeMode(getCurrentWebLaunchParams(), true),
        visible: this.chromeController.getRuntimeVisibility(),
      }),
      toggleChromeVisibility: () => {
        simulatorFrame(getCurrentWebLaunchParams(), this.chromeController.toggleRuntimeVisibility());
        this.refresh();
      },
      capabilitySettings: this.simulationBridge?.capabilitySettingsActions,
    });
    this.removeSimulationListener = this.simulationBridge?.addSnapshotListener(() => {
      this.pickerController.refresh();
    });
    this.chromeController.setPresentationListener((presentation) => {
      const pickerPresentation: WebDevicePickerPresentation = presentation.layout
        ? { visible: presentation.visible, layout: presentation.layout }
        : { visible: presentation.visible };
      this.pickerController.setChromePresentation(pickerPresentation);
    });
    const visible = simulatorFrame(getCurrentWebLaunchParams());
    if (visible !== undefined) this.chromeController.setRuntimeVisibility(visible);
  }

  refresh(): void {
    if (this.disposed) {
      return;
    }
    this.chromeController.refresh();
    this.pickerController.refresh();
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.chromeController.setPresentationListener(undefined);
    this.removeSimulationListener?.();
    this.pickerController.dispose();
    this.simulationBridge?.dispose();
    this.chromeController.dispose();
    const previewGlobals = globalThis as WebDevelopmentPreviewGlobals;
    if (previewGlobals.__hosannaWebDeviceSelection === this.deviceSelectionApi) {
      if (this.previousDeviceSelectionApi) {
        previewGlobals.__hosannaWebDeviceSelection = this.previousDeviceSelectionApi;
      } else {
        delete previewGlobals.__hosannaWebDeviceSelection;
      }
    }
  }

  private navigateToDevice(deviceId: string): void {
    const destination = buildWebDevicePresetSelectionUrl(this.navigation.getHref(), deviceId);
    this.navigation.navigate(destination);
  }
}

const defaultNavigationAdapter: WebDevelopmentPreviewNavigationAdapter = {
  getHref(): string {
    return window.location.href;
  },
  navigate(href: string): void {
    window.location.assign(href);
  },
};

// Generated channels own their own services and SceneGraph stage. Share the
// development toolbar and frame, without creating a JavaScript app container.
export function mountSimulator(stage: HTMLDivElement, unframed: () => void): WebDevelopmentPreviewController {
  const params = new URLSearchParams(location.search);
  applyWebDevicePresetToParams(params);
  setCurrentWebLaunchSearch(params);
  return new WebDevelopmentPreviewController(stage, unframed);
}
