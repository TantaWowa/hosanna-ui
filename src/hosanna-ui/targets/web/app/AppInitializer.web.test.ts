import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BaseApp } from '../../../lib/BaseApp';
import type { HsAnyInputEvent, IInputAdapterManager, IUIInputAdapter } from '../../../lib/input/input-api';
import { PlatformAppInitializer } from './AppInitializer.web';
import { setCurrentWebLaunchSearch } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import { registerFont } from '@hs-src/hosanna-bridge-targets/web/lib/WebFontService';
import { WEB_APP_READY_EVENT } from '@hs-src/hosanna-bridge-targets/web/lib/WebAssetBundleRuntime';
import { WebAppLifecycleManager } from '@hs-src/hosanna-bridge-targets/web/device/WebAppLifecycleManager';
import { prepareUITestEnv } from '../../../lib/test-utils';
import { WebDeviceEmulationState } from '@hs-src/hosanna-bridge-targets/web/device-emulation/WebDeviceEmulationState';
import { WebEmulatedNetworkManager } from '@hs-src/hosanna-bridge-targets/web/device-emulation/WebEmulatedNetworkManager';

vi.unmock('@hs-platform/PlatformAppInitializer');
vi.mock('@hs-src/hosanna-bridge-targets/web/lib/WebFontService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hs-src/hosanna-bridge-targets/web/lib/WebFontService')>();
  return {
    ...actual,
    registerFont: vi.fn(),
  };
});

function createRecordingInputAdapterManager(): IInputAdapterManager & {
  registeredAdapterNames: string[];
  activeAdapterNames: string[];
  unregisteredAdapterNames: string[];
} {
  const registeredAdapterNames: string[] = [];
  const activeAdapterNames: string[] = [];
  const unregisteredAdapterNames: string[] = [];
  return {
    registeredAdapterNames,
    activeAdapterNames,
    unregisteredAdapterNames,
    registerAdapter: vi.fn((adapter: IUIInputAdapter) => {
      registeredAdapterNames.push(adapter.name);
      if (adapter.enabled) activeAdapterNames.push(adapter.name);
    }),
    unregisterAdapter: vi.fn((name: string) => {
      unregisteredAdapterNames.push(name);
    }),
    getAdapter: vi.fn(),
    setAdapterEnabled: vi.fn(),
    dispatchInputEvent: vi.fn((_event: HsAnyInputEvent) => undefined),
    _tick: vi.fn(),
  };
}

function registerAdaptersForSearch(search: string): string[] {
  return configureAdaptersForSearch(search).activeAdapterNames;
}

function configureAdaptersForSearch(search: string): ReturnType<typeof createRecordingInputAdapterManager> {
  setCurrentWebLaunchSearch(search);
  const manager = createRecordingInputAdapterManager();
  const app = {
    rootView: undefined,
    remoteDebugClient: undefined,
  } as unknown as BaseApp;

  new PlatformAppInitializer().registerInputAdapters(manager, app);

  return manager;
}

describe('PlatformAppInitializer web input adapter registration', () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
    delete (globalThis as Record<string, unknown>).GetGlobalAA;
    vi.restoreAllMocks();
  });

  it('registers the default web Roku emulation profile when no adapter filter is set', () => {
    expect(registerAdaptersForSearch('')).toEqual([
      'rokuRemote',
      'webKeyboardRoku',
    ]);
  });

  it('registers the debug adapter only when explicitly requested', () => {
    expect(registerAdaptersForSearch('adapters=debug')).toEqual([
      'webDebug',
    ]);
  });

  it('registers Roku remote and keyboard-Roku for explicit Roku mode', () => {
    expect(registerAdaptersForSearch('adapters=roku')).toEqual([
      'rokuRemote',
      'webKeyboardRoku',
    ]);
  });

  it('registers Roku remote and keyboard-Roku for explicit keyboard mode', () => {
    expect(registerAdaptersForSearch('adapters=keyboard')).toEqual([
      'rokuRemote',
      'webKeyboardRoku',
    ]);
  });

  it('registers the dedicated web keyboard without Roku remote for webkeyboard mode', () => {
    expect(registerAdaptersForSearch('adapters=webkeyboard')).toEqual([
      'webKeyboard',
    ]);
  });

  it('registers only the mouse adapter for mouse mode', () => {
    expect(registerAdaptersForSearch('adapters=mouse')).toEqual([
      'webMouse',
    ]);
  });

  it('registers semantic touch and mouse-touch emulation for browser touch simulation', () => {
    expect(registerAdaptersForSearch('adapters=touch')).toEqual([
      'touch',
      'webMouseTouch',
    ]);
  });

  it('keeps keyboard-Roku with browser touch simulation when keyboard is explicitly requested', () => {
    expect(registerAdaptersForSearch('adapters=touch,keyboard')).toEqual([
      'rokuRemote',
      'webKeyboardRoku',
      'touch',
      'webMouseTouch',
    ]);
  });

  it('attaches the finite development adapter set while leaving URL fallbacks disabled', () => {
    const manager = configureAdaptersForSearch('adapters=mouse');

    expect(manager.registeredAdapterNames).toEqual([
      'webMouse',
      'rokuRemote',
      'webKeyboardRoku',
      'webKeyboard',
      'touch',
      'webMouseTouch',
    ]);
    expect(manager.activeAdapterNames).toEqual(['webMouse']);
  });

  it('does not register legacy demo fonts when the host app does not ship them', () => {
    new PlatformAppInitializer().beforePlatformLaunch({} as BaseApp);

    expect(registerFont).not.toHaveBeenCalled();
  });

  it('registers the concrete web lifecycle manager', () => {
    prepareUITestEnv({ __hs_container: {} });
    const container = new PlatformAppInitializer().createIOCContainer();

    expect(container.resolve('appLifecycleManager')).toBeInstanceOf(WebAppLifecycleManager);
  });

  it('registers one development emulation state behind the normal system-service contracts', () => {
    setCurrentWebLaunchSearch('device=rokufhd');
    prepareUITestEnv({ __hs_container: {} });
    const container = new PlatformAppInitializer().createIOCContainer();

    expect(container.resolve('webDeviceEmulationState')).toBeInstanceOf(WebDeviceEmulationState);
    expect(container.resolve('networkManager')).toBeInstanceOf(WebEmulatedNetworkManager);
  });

  it('notifies the web host when application launch is complete', () => {
    const listener = vi.fn();
    window.addEventListener(WEB_APP_READY_EVENT, listener);

    new PlatformAppInitializer().afterPlatformLaunch({} as BaseApp);

    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(WEB_APP_READY_EVENT, listener);
  });
});
