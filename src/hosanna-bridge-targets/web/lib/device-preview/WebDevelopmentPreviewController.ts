// hs:exclude-from-platform roku
import { WebDeviceChromeController } from '../device-chrome/WebDeviceChromeController';
import {
  buildWebDevicePresetSelectionUrl,
  getWebDeviceChromeMode,
} from '../web-device-presets';
import { getCurrentWebLaunchParams } from '../web-launch-state';
import {
  WebDevicePickerController,
  type WebDevicePickerPresentation,
} from './WebDevicePickerController';
import { WebDeviceSimulationBridge } from './WebDeviceSimulationBridge';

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
  private readonly simulationBridge: WebDeviceSimulationBridge;
  private readonly pickerController: WebDevicePickerController;
  private readonly removeSimulationListener: () => void;
  private readonly deviceSelectionApi: WebDevelopmentPreviewDeviceSelectionApi;
  private readonly previousDeviceSelectionApi?: WebDevelopmentPreviewDeviceSelectionApi;
  private disposed = false;

  constructor(
    sceneDiv: HTMLDivElement,
    applyUnframedLayout: () => void,
    private readonly navigation: WebDevelopmentPreviewNavigationAdapter = defaultNavigationAdapter,
  ) {
    const previewGlobals = globalThis as WebDevelopmentPreviewGlobals;
    this.previousDeviceSelectionApi = previewGlobals.__hosannaWebDeviceSelection;
    this.deviceSelectionApi = {
      selectDevice: (deviceId) => this.navigateToDevice(deviceId),
    };
    previewGlobals.__hosannaWebDeviceSelection = this.deviceSelectionApi;
    this.chromeController = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    this.simulationBridge = new WebDeviceSimulationBridge();
    this.pickerController = new WebDevicePickerController(sceneDiv, {
      navigateToDevice: (deviceId) => this.navigateToDevice(deviceId),
      getChromeState: () => ({
        sourceMode: getWebDeviceChromeMode(getCurrentWebLaunchParams(), true),
        visible: this.chromeController.getRuntimeVisibility(),
      }),
      toggleChromeVisibility: () => {
        this.chromeController.toggleRuntimeVisibility();
        this.refresh();
      },
      capabilitySettings: this.simulationBridge.capabilitySettingsActions,
    });
    this.removeSimulationListener = this.simulationBridge.addSnapshotListener(() => {
        this.pickerController.refresh();
    });
    this.chromeController.setPresentationListener((presentation) => {
      const pickerPresentation: WebDevicePickerPresentation = presentation.layout
        ? { visible: presentation.visible, layout: presentation.layout }
        : { visible: presentation.visible };
      this.pickerController.setChromePresentation(pickerPresentation);
    });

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
    this.removeSimulationListener();
    this.pickerController.dispose();
    this.simulationBridge.dispose();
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
