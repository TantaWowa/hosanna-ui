import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebDeviceSimulationBridge } from './WebDeviceSimulationBridge';
import { setCurrentWebLaunchSearch } from '../web-launch-state';

const mocks = vi.hoisted(() => ({
  chromeInstance: undefined as {
    visible: boolean;
    listener?: (presentation: MockPresentation) => void;
    refresh: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
    setPresentationListener: ReturnType<typeof vi.fn>;
    getRuntimeVisibility: ReturnType<typeof vi.fn>;
    toggleRuntimeVisibility: ReturnType<typeof vi.fn>;
  } | undefined,
  simulationInstance: undefined as {
    listener?: () => void;
    dispose: ReturnType<typeof vi.fn>;
  } | undefined,
}));

interface MockPresentation {
  visible: boolean;
  preset?: unknown;
  orientation?: unknown;
  layout?: {
    outerLeft: number;
    outerTop: number;
    outerWidth: number;
    outerHeight: number;
    apertureLeft: number;
    apertureTop: number;
    apertureWidth: number;
    apertureHeight: number;
  };
}

vi.mock('../device-chrome/WebDeviceChromeController', () => ({
  WebDeviceChromeController: class {
    visible = true;
    listener?: (presentation: MockPresentation) => void;
    refresh = vi.fn();
    dispose = vi.fn();
    setPresentationListener = vi.fn((listener: ((presentation: MockPresentation) => void) | undefined) => {
      this.listener = listener;
    });
    getRuntimeVisibility = vi.fn(() => this.visible);
    toggleRuntimeVisibility = vi.fn(() => {
      this.visible = !this.visible;
      this.listener?.({ visible: this.visible });
      return this.visible;
    });
    constructor() {
      mocks.chromeInstance = this;
    }
  },
}));

vi.mock('./WebDeviceSimulationBridge', () => ({
  WebDeviceSimulationBridge: class {
    capabilitySettingsActions = {
      getModel: () => ({
        deviceLabel: 'Roku FHD',
        profileLabel: 'Roku',
        sections: [],
      }),
      setValue: vi.fn(),
      invokeAction: vi.fn(),
      reset: vi.fn(),
    };
    dispose = vi.fn();
    listener?: () => void;
    constructor() {
      mocks.simulationInstance = this;
    }
    getSnapshot() {
      return {
        capabilities: { battery: { available: true } },
        runtime: {
          network: { connectionType: 'wifi', linkStatus: true, internetReachable: true },
          battery: { level: 0.82, charging: false },
        },
      };
    }
    addSnapshotListener(listener: () => void) {
      this.listener = listener;
      return vi.fn();
    }
  },
}));

import {
  WebDevelopmentPreviewController,
  type WebDevelopmentPreviewNavigationAdapter,
} from './WebDevelopmentPreviewController';

describe('WebDevelopmentPreviewController', () => {
  let controller: WebDevelopmentPreviewController;
  let navigate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.documentElement.innerHTML = '<head></head><body><div id="mainScene"></div></body>';
    setCurrentWebLaunchSearch('device=rokufhd&orientation=portrait&contentId=episode-1');
    navigate = vi.fn();
    const navigation: WebDevelopmentPreviewNavigationAdapter = {
      getHref: () => 'https://preview.example/watch?device=rokufhd&adapters=touch%2Cmouse&contentId=episode-1#player',
      navigate,
    };
    controller = new WebDevelopmentPreviewController(
      document.getElementById('mainScene') as HTMLDivElement,
      vi.fn(),
      navigation,
      new WebDeviceSimulationBridge(),
    );
    controller.refresh();
  });

  afterEach(() => {
    controller.dispose();
    setCurrentWebLaunchSearch('');
    vi.clearAllMocks();
    document.documentElement.innerHTML = '<head></head><body></body>';
  });

  it('uses full navigation only for device selection and preserves raw launch values', () => {
    document.getElementById('hosanna-device-preview-device')!.click();
    document.querySelector<HTMLButtonElement>('[data-device-preset="rokuhd"]')!.click();

    expect(navigate).toHaveBeenCalledOnce();
    const destination = new URL(navigate.mock.calls[0][0]);
    expect(destination.pathname).toBe('/watch');
    expect(destination.hash).toBe('#player');
    expect(destination.searchParams.get('device')).toBe('rokuhd');
    expect(destination.searchParams.get('adapters')).toBe('touch,mouse');
    expect(destination.searchParams.get('contentId')).toBe('episode-1');
    expect(destination.searchParams.has('designWidth')).toBe(false);
  });

  it('shares the canonical reload path with the Springboard device selector', () => {
    const api = (globalThis as {
      __hosannaWebDeviceSelection?: { selectDevice(deviceId: string): void };
    }).__hosannaWebDeviceSelection;

    api?.selectDevice('rokusd');

    expect(navigate).toHaveBeenCalledOnce();
    const destination = new URL(navigate.mock.calls[0][0]);
    expect(destination.searchParams.get('device')).toBe('rokusd');
    expect(destination.searchParams.get('adapters')).toBe('touch,mouse');
    expect(destination.searchParams.get('contentId')).toBe('episode-1');
  });

  it('uses one live chrome toggle for the toolbar and Shift+C', () => {
    const frame = document.getElementById('hosanna-device-preview-chrome-mode') as HTMLButtonElement;

    frame.click();
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'C',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));

    expect(mocks.chromeInstance?.toggleRuntimeVisibility).toHaveBeenCalledTimes(2);
    expect(navigate).not.toHaveBeenCalled();
    expect(new URLSearchParams((globalThis as unknown as Record<string, string>).__HS_WEB_LAUNCH_SEARCH).has('deviceChrome'))
      .toBe(false);
  });

  it('positions the interactive picker from chrome presentation', () => {
    mocks.chromeInstance?.listener?.({
      visible: true,
      layout: {
        outerLeft: 100,
        outerTop: 80,
        outerWidth: 500,
        outerHeight: 850,
        apertureLeft: 115,
        apertureTop: 95,
        apertureWidth: 470,
        apertureHeight: 820,
      },
    });

    expect(document.getElementById('hosanna-device-preview-controls')?.style.left).toBe('608px');
  });

  it('returns keyboard input from the toolbar when touch emulation presses the scene', () => {
    const frame = document.getElementById('hosanna-device-preview-chrome-mode') as HTMLButtonElement;
    const scene = document.getElementById('mainScene')!;
    frame.focus();
    scene.addEventListener('pointerdown', event => event.preventDefault());
    scene.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(document.activeElement === frame).toBe(false);

    controller.dispose();
    document.body.appendChild(frame);
    frame.focus();
    scene.dispatchEvent(new Event('pointerdown', { bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(frame);
  });

  it('cleans up every owned controller and presentation listener', () => {
    controller.dispose();

    expect(mocks.chromeInstance?.setPresentationListener).toHaveBeenLastCalledWith(undefined);
    expect(mocks.chromeInstance?.dispose).toHaveBeenCalledOnce();
    expect(mocks.simulationInstance?.dispose).toHaveBeenCalledOnce();
    expect(document.getElementById('hosanna-device-preview-controls')).toBeNull();
    expect((globalThis as { __hosannaWebDeviceSelection?: unknown }).__hosannaWebDeviceSelection)
      .toBeUndefined();
  });
});
