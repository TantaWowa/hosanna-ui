import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCurrentWebLaunchSearch } from '../web-launch-state';
import { WEB_DEVICE_PRESET_LIST } from '../web-device-presets';
import {
  filterWebDevicePreviewPresets,
  HOSANNA_DEVICE_CHROME_TOGGLE_SHORTCUT,
  HOSANNA_DEVICE_PREVIEW_CONTROLS_ID,
  HOSANNA_DEVICE_PREVIEW_DIALOG_ID,
  WebDevicePickerController,
  type WebDevicePickerActions,
  type WebDevicePickerChromeState,
} from './WebDevicePickerController';

describe('WebDevicePickerController', () => {
  let sceneDiv: HTMLDivElement;
  let navigateToDevice: ReturnType<typeof vi.fn>;
  let toggleChromeVisibility: ReturnType<typeof vi.fn>;
  let chromeState: WebDevicePickerChromeState;
  let controller: WebDevicePickerController;

  beforeEach(() => {
    document.documentElement.innerHTML = '<head></head><body></body>';
    sceneDiv = document.createElement('div');
    sceneDiv.id = 'mainScene';
    document.body.appendChild(sceneDiv);
    setCurrentWebLaunchSearch('device=rokufhd&orientation=portrait&contentId=episode-1');
    navigateToDevice = vi.fn();
    toggleChromeVisibility = vi.fn(() => {
      chromeState = { ...chromeState, visible: !chromeState.visible };
      controller.refresh();
    });
    chromeState = { sourceMode: 'auto', visible: true };
    const actions: WebDevicePickerActions = {
      navigateToDevice,
      getChromeState: () => chromeState,
      toggleChromeVisibility,
    };
    controller = new WebDevicePickerController(sceneDiv, actions);
    controller.refresh();
  });

  afterEach(() => {
    controller.dispose();
    setCurrentWebLaunchSearch('');
    vi.restoreAllMocks();
    document.documentElement.innerHTML = '<head></head><body></body>';
  });

  it('mounts one interactive host sibling while leaving mainScene untouched', () => {
    const controls = document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)!;

    expect(controls).not.toBeNull();
    expect(controls.parentElement).toBe(document.documentElement);
    expect(controls.contains(sceneDiv)).toBe(false);
    expect(sceneDiv.contains(controls)).toBe(false);
    expect(controls.dataset.hosannaHostControl).toBe('true');
    expect(controls.dataset.previewScene).toBe('mainScene');
    expect(controls.querySelector('[role="toolbar"]')).not.toBeNull();
    expect(controls.querySelectorAll('button').length).toBeGreaterThan(3);
  });

  it('collapses to an accessible Preview pill without changing the app or launch parameters', () => {
    const controls = document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)!;
    const rail = document.getElementById('hosanna-device-preview-toolbar')!;
    const collapse = document.getElementById('hosanna-device-preview-collapse') as HTMLButtonElement;
    const expand = document.getElementById('hosanna-device-preview-expand') as HTMLButtonElement;
    const launchSearch = (globalThis as unknown as Record<string, string>).__HS_WEB_LAUNCH_SEARCH;
    const originalSceneStyle = sceneDiv.getAttribute('style');
    const appPointer = vi.fn();
    sceneDiv.addEventListener('pointerdown', appPointer);

    expect(rail.hidden).toBe(false);
    expect(expand.hidden).toBe(true);
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    collapse.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    collapse.click();

    expect(rail.hidden).toBe(true);
    expect(window.getComputedStyle(rail).display).toBe('none');
    expect(expand.hidden).toBe(false);
    expect(expand.textContent).toBe('Preview');
    expect(expand.getAttribute('aria-label')).toBe('Expand preview controls');
    expect(expand.getAttribute('aria-controls')).toBe(rail.id);
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    expect(collapse.getAttribute('aria-expanded')).toBe('false');
    expect(controls.style.left).toBe('auto');
    expect(controls.style.right).toBe('12px');
    expect(controls.style.top).toBe('12px');
    expect(document.activeElement).toBe(expand);
    expect(appPointer).not.toHaveBeenCalled();
    expect(navigateToDevice).not.toHaveBeenCalled();
    expect(toggleChromeVisibility).not.toHaveBeenCalled();
    expect(sceneDiv.getAttribute('style')).toBe(originalSceneStyle);
    expect((globalThis as unknown as Record<string, string>).__HS_WEB_LAUNCH_SEARCH).toBe(launchSearch);
  });

  it('stays collapsed during layout refresh and restores positioning and focus on reopen', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1400 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    const controls = document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)!;
    const collapse = document.getElementById('hosanna-device-preview-collapse') as HTMLButtonElement;
    const expand = document.getElementById('hosanna-device-preview-expand') as HTMLButtonElement;
    collapse.click();
    controller.setChromePresentation({
      visible: true,
      layout: {
        outerLeft: 100, outerTop: 80, outerWidth: 500, outerHeight: 850,
        apertureLeft: 115, apertureTop: 95, apertureWidth: 470, apertureHeight: 820,
      },
    });

    expect(document.getElementById('hosanna-device-preview-toolbar')!.hidden).toBe(true);
    expect(controls.style.right).toBe('12px');
    expand.click();

    expect(document.getElementById('hosanna-device-preview-toolbar')!.hidden).toBe(false);
    expect(expand.hidden).toBe(true);
    expect(expand.getAttribute('aria-expanded')).toBe('true');
    expect(collapse.getAttribute('aria-label')).toBe('Collapse preview controls');
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    expect(controls.style.right).toBe('');
    expect(controls.style.left).toBe('608px');
    expect(controls.style.top).toBe('80px');
    expect(document.activeElement).toBe(collapse);
  });

  it('returns focus to the app on pointer input and disposes a collapsed toolbar cleanly', () => {
    const collapse = document.getElementById('hosanna-device-preview-collapse') as HTMLButtonElement;
    const expand = document.getElementById('hosanna-device-preview-expand') as HTMLButtonElement;
    collapse.click();
    expect(document.activeElement).toBe(expand);

    sceneDiv.dispatchEvent(new Event('pointerdown', { bubbles: true }));

    expect(document.activeElement).not.toBe(expand);
    controller.dispose();
    expand.click();
    expect(document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)).toBeNull();
    expect(navigateToDevice).not.toHaveBeenCalled();
  });

  it('shows the complete categorized canonical catalogue', () => {
    openPicker();

    const dialog = document.getElementById(HOSANNA_DEVICE_PREVIEW_DIALOG_ID)!;
    const resultButtons = dialog.querySelectorAll('button[data-device-preset]');
    const headings = Array.from(dialog.querySelectorAll('h3')).map((heading) => heading.textContent);

    expect(resultButtons).toHaveLength(WEB_DEVICE_PRESET_LIST.length);
    expect(new Set(Array.from(resultButtons).map((button) => (button as HTMLElement).dataset.devicePreset)).size)
      .toBe(WEB_DEVICE_PRESET_LIST.length);
    expect(headings).toEqual(['Roku']);
    expect(dialog.querySelector('[data-device-preset="rokufhd"]')?.getAttribute('aria-current')).toBe('true');
  });

  it('normalizes mixed-case ids when showing the current device', () => {
    setCurrentWebLaunchSearch('device=ROKUHD&orientation=portrait');
    controller.refresh();
    openPicker();

    expect(document.getElementById('hosanna-device-preview-device')?.textContent)
      .toContain('Roku HD');
    expect(document.querySelector('[data-device-preset="rokuhd"]')?.getAttribute('aria-current'))
      .toBe('true');

  });

  it('AND-filters by device name, class, platform, dimensions, and orientation', () => {
    expect(filterWebDevicePreviewPresets('roku remote').every(preset => preset.os === 'roku')).toBe(true);
    expect(filterWebDevicePreviewPresets('1280x720').map(preset => preset.id)).toEqual(['rokuhd']);

    openPicker();
    const input = document.querySelector<HTMLInputElement>('.hosanna-device-preview-search')!;
    input.value = 'roku 1280x720';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const results = Array.from(document.querySelectorAll<HTMLElement>('button[data-device-preset]'));

    expect(results.map((button) => button.dataset.devicePreset)).toEqual(['rokuhd']);
  });

  it('selects a device through navigation without invoking live orientation', () => {
    openPicker();
    document.querySelector<HTMLButtonElement>('[data-device-preset="rokuhd"]')!.click();

    expect(navigateToDevice).toHaveBeenCalledWith('rokuhd');
  });

  it('uses the same live frame toggle for the button and Shift+C without changing launch params', () => {
    const frameButton = document.getElementById('hosanna-device-preview-chrome-mode') as HTMLButtonElement;
    expect(frameButton.textContent).toBe('Frame: On');
    expect(frameButton.title).toContain(HOSANNA_DEVICE_CHROME_TOGGLE_SHORTCUT);

    frameButton.click();
    frameButton.focus();
    frameButton.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'c',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));

    expect(toggleChromeVisibility).toHaveBeenCalledTimes(2);
    expect(frameButton.textContent).toBe('Frame: On');
    expect(new URLSearchParams((globalThis as unknown as Record<string, string>).__HS_WEB_LAUNCH_SEARCH).get('deviceChrome'))
      .toBeNull();
    expect(new URLSearchParams((globalThis as unknown as Record<string, string>).__HS_WEB_LAUNCH_SEARCH).get('contentId'))
      .toBe('episode-1');
  });

  it('does not intercept the frame shortcut while typing', () => {
    openPicker();
    const input = document.querySelector<HTMLInputElement>('.hosanna-device-preview-search')!;
    toggleChromeVisibility.mockClear();
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'C',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));

    expect(toggleChromeVisibility).not.toHaveBeenCalled();
  });

  it('does not intercept the frame shortcut from a host dialog button', () => {
    const controls = document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)!;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    const action = document.createElement('button');
    const label = document.createElement('span');
    label.textContent = 'Send warning';
    action.appendChild(label);
    dialog.appendChild(action);
    controls.appendChild(dialog);
    toggleChromeVisibility.mockClear();

    label.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'C',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));

    expect(toggleChromeVisibility).not.toHaveBeenCalled();
    dialog.remove();
  });

  it('positions next to chrome presentation geometry and remains available when frame is off', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1400 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    controller.setChromePresentation({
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
    const controls = document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)!;

    expect(controls.style.left).toBe('608px');
    expect(controls.style.top).toBe('80px');

    chromeState = { sourceMode: 'off', visible: false };
    controller.setChromePresentation({ visible: false });

    expect(controls.isConnected).toBe(true);
    expect(controls.style.left).toBe('1028px');
    expect((document.getElementById('hosanna-device-preview-chrome-mode') as HTMLButtonElement).textContent)
      .toBe('Frame: Off');
  });

  it('closes on Escape, restores focus, and removes global listeners on dispose', () => {
    openPicker();
    const dialog = document.getElementById(HOSANNA_DEVICE_PREVIEW_DIALOG_ID) as HTMLDialogElement;
    const search = document.querySelector<HTMLInputElement>('.hosanna-device-preview-search')!;
    const deviceButton = document.getElementById('hosanna-device-preview-device') as HTMLButtonElement;
    expect(document.activeElement).toBe(search);

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(deviceButton);

    controller.dispose();
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'C',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));
    expect(toggleChromeVisibility).not.toHaveBeenCalled();
    expect(document.getElementById(HOSANNA_DEVICE_PREVIEW_CONTROLS_ID)).toBeNull();
  });

  function openPicker(): void {
    document.getElementById('hosanna-device-preview-device')!.click();
  }
});
