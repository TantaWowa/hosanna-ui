import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  filterWebDeviceCapabilitySections,
  HOSANNA_DEVICE_CAPABILITY_BUTTON_ID,
  HOSANNA_DEVICE_CAPABILITY_DIALOG_ID,
  HOSANNA_DEVICE_CAPABILITY_SEARCH_ID,
  HOSANNA_DEVICE_CAPABILITY_SUMMARY_ID,
  WebDeviceCapabilitySettingsController,
  type WebDeviceCapabilitySettingValue,
  type WebDeviceCapabilitySettingsActions,
  type WebDeviceCapabilitySettingsModel,
} from './WebDeviceCapabilitySettingsController';

describe('WebDeviceCapabilitySettingsController', () => {
  let hostRoot: HTMLDivElement;
  let toolbar: HTMLDivElement;
  let controller: WebDeviceCapabilitySettingsController;
  let values: Record<string, WebDeviceCapabilitySettingValue>;
  let setValue: ReturnType<typeof vi.fn>;
  let invokeAction: ReturnType<typeof vi.fn>;
  let reset: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.documentElement.innerHTML = '<head></head><body></body>';
    hostRoot = document.createElement('div');
    hostRoot.id = 'hosanna-device-preview-controls';
    hostRoot.dataset.hosannaHostControl = 'true';
    toolbar = document.createElement('div');
    toolbar.setAttribute('role', 'toolbar');
    hostRoot.appendChild(toolbar);
    document.documentElement.appendChild(hostRoot);
    values = {
      wifi: true,
      networkType: 'wifi',
      memoryLevel: 75,
    };
    setValue = vi.fn((id: string, value: WebDeviceCapabilitySettingValue) => {
      values[id] = value;
    });
    invokeAction = vi.fn();
    reset = vi.fn(() => {
      values = { wifi: true, networkType: 'wifi', memoryLevel: 75 };
    });
    const actions: WebDeviceCapabilitySettingsActions = {
      getModel: () => createModel(values),
      setValue,
      invokeAction,
      reset,
    };
    controller = new WebDeviceCapabilitySettingsController(hostRoot, toolbar, actions);
  });

  afterEach(() => {
    controller.dispose();
    vi.restoreAllMocks();
    document.documentElement.innerHTML = '<head></head><body></body>';
  });

  it('mounts into the existing host controls and renders the ordered model and current profile summary', () => {
    openSettings();

    const button = document.getElementById(HOSANNA_DEVICE_CAPABILITY_BUTTON_ID)!;
    const dialog = document.getElementById(HOSANNA_DEVICE_CAPABILITY_DIALOG_ID)!;
    const summary = document.getElementById(HOSANNA_DEVICE_CAPABILITY_SUMMARY_ID)!;
    const sections = Array.from(dialog.querySelectorAll<HTMLElement>('[data-capability-section]'));

    expect(button.parentElement).toBe(toolbar);
    expect(dialog.parentElement).toBe(hostRoot);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(summary.textContent).toContain('Roku FHD');
    expect(summary.textContent).toContain('Roku');
    expect(summary.textContent).toContain('393×852');
    expect(sections.map((section) => section.dataset.capabilitySection)).toEqual([
      'connectivity',
      'system-events',
    ]);
    expect(dialog.querySelector('[data-capability-setting="wifi"] input[type="checkbox"]')).not.toBeNull();
    expect(dialog.querySelector('[data-capability-setting="networkType"] select')).not.toBeNull();
    expect(dialog.querySelector('[data-capability-setting="memoryLevel"] input[type="number"]')).not.toBeNull();
    expect(dialog.querySelector('[data-capability-setting="memoryWarning"] button')).not.toBeNull();
  });

  it('AND-filters settings across labels, section groups, descriptions, keywords, and select options', () => {
    const model = createModel(values);

    expect(settingIds(filterWebDeviceCapabilitySections('connectivity wireless', model.sections))).toEqual(['wifi']);
    expect(settingIds(filterWebDeviceCapabilitySections('network mobile data', model.sections))).toEqual(['networkType']);
    expect(settingIds(filterWebDeviceCapabilitySections('system low ram', model.sections))).toEqual(['memoryLevel']);
    expect(settingIds(filterWebDeviceCapabilitySections('network denied', model.sections))).toEqual(['networkType']);

    openSettings();
    const search = document.getElementById(HOSANNA_DEVICE_CAPABILITY_SEARCH_ID) as HTMLInputElement;
    search.value = 'system memory pressure';
    search.dispatchEvent(new Event('input', { bubbles: true }));

    expect(Array.from(document.querySelectorAll<HTMLElement>('[data-capability-setting]')).map(
      (setting) => setting.dataset.capabilitySetting,
    )).toEqual(['memoryWarning']);
  });

  it('routes toggle, select, number, action, and reset controls through injected actions', () => {
    openSettings();

    const wifi = control<HTMLInputElement>('wifi', 'input');
    wifi.click();
    expect(setValue).toHaveBeenCalledWith('wifi', false);
    expect(control<HTMLInputElement>('wifi', 'input').checked).toBe(false);
    expect(document.activeElement).toBe(control<HTMLInputElement>('wifi', 'input'));

    const networkType = control<HTMLSelectElement>('networkType', 'select');
    networkType.value = 'cellular';
    networkType.dispatchEvent(new Event('change', { bubbles: true }));
    expect(setValue).toHaveBeenCalledWith('networkType', 'cellular');
    expect(control<HTMLSelectElement>('networkType', 'select').value).toBe('cellular');

    const memoryLevel = control<HTMLInputElement>('memoryLevel', 'input');
    memoryLevel.value = '33';
    memoryLevel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(setValue).toHaveBeenCalledWith('memoryLevel', 33);
    expect(control<HTMLInputElement>('memoryLevel', 'input').value).toBe('33');

    control<HTMLButtonElement>('memoryWarning', 'button').click();
    expect(invokeAction).toHaveBeenCalledWith('memoryWarning');

    document.getElementById('hosanna-device-capability-reset')!.click();
    expect(reset).toHaveBeenCalledOnce();
    expect(control<HTMLInputElement>('wifi', 'input').checked).toBe(true);
    expect(control<HTMLSelectElement>('networkType', 'select').value).toBe('wifi');
    expect(control<HTMLInputElement>('memoryLevel', 'input').value).toBe('75');
  });

  it('traps Tab, isolates host input, closes on Escape, and restores toolbar focus', () => {
    const leakedKeydown = vi.fn();
    const leakedKeyup = vi.fn();
    document.addEventListener('keydown', leakedKeydown);
    document.addEventListener('keyup', leakedKeyup);
    openSettings();

    const resetButton = document.getElementById('hosanna-device-capability-reset') as HTMLButtonElement;
    const lastControl = control<HTMLButtonElement>('memoryWarning', 'button');
    resetButton.focus();
    resetButton.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));
    expect(document.activeElement).toBe(lastControl);

    lastControl.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      cancelable: true,
    }));
    expect(document.activeElement).toBe(resetButton);

    const search = document.getElementById(HOSANNA_DEVICE_CAPABILITY_SEARCH_ID) as HTMLInputElement;
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    search.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true }));
    expect(leakedKeydown).not.toHaveBeenCalled();
    expect(leakedKeyup).not.toHaveBeenCalled();

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect((document.getElementById(HOSANNA_DEVICE_CAPABILITY_DIALOG_ID) as HTMLDialogElement).open).toBe(false);
    expect(document.activeElement).toBe(document.getElementById(HOSANNA_DEVICE_CAPABILITY_BUTTON_ID));

    document.removeEventListener('keydown', leakedKeydown);
    document.removeEventListener('keyup', leakedKeyup);
  });

  it('matches the device picker search keyboard navigation', () => {
    openSettings();
    const search = document.getElementById(HOSANNA_DEVICE_CAPABILITY_SEARCH_ID) as HTMLInputElement;
    search.focus();

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(control<HTMLInputElement>('wifi', 'input'));
    search.focus();
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(control<HTMLButtonElement>('memoryWarning', 'button'));

    const select = control<HTMLSelectElement>('networkType', 'select');
    select.focus();
    const selectArrow = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    select.dispatchEvent(selectArrow);
    expect(document.activeElement).toBe(select);
    expect(selectArrow.defaultPrevented).toBe(false);

    search.focus();
    search.value = 'network mobile data';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(control<HTMLSelectElement>('networkType', 'select'));

    search.focus();
    search.value = 'system low ram';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(control<HTMLInputElement>('memoryLevel', 'input'));

    search.focus();
    search.value = 'memory pressure';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(invokeAction).toHaveBeenCalledWith('memoryWarning');
  });

  it('removes only its owned controls and remains safely disposable twice', () => {
    controller.dispose();
    controller.dispose();

    expect(document.getElementById(HOSANNA_DEVICE_CAPABILITY_BUTTON_ID)).toBeNull();
    expect(document.getElementById(HOSANNA_DEVICE_CAPABILITY_DIALOG_ID)).toBeNull();
    expect(hostRoot.querySelector('[data-device-capability-styles]')).toBeNull();
    expect(toolbar.isConnected).toBe(true);
  });

  function openSettings(): void {
    document.getElementById(HOSANNA_DEVICE_CAPABILITY_BUTTON_ID)!.click();
  }

  function control<T extends HTMLElement>(settingId: string, selector: string): T {
    return document.querySelector<T>(`[data-capability-setting="${settingId}"] ${selector}`)!;
  }
});

function createModel(values: Record<string, WebDeviceCapabilitySettingValue>): WebDeviceCapabilitySettingsModel {
  return {
    deviceLabel: 'Roku FHD',
    profileLabel: 'Roku',
    summary: '393×852 · DPR 3 · portrait',
    sections: [
      {
        id: 'connectivity',
        label: 'Connectivity',
        description: 'Network interfaces and reachability.',
        keywords: ['network', 'radio'],
        settings: [
          {
            id: 'wifi',
            control: 'toggle',
            label: 'Wi-Fi',
            description: 'Wireless network adapter.',
            keywords: ['wireless', 'wlan'],
            value: values.wifi as boolean,
          },
          {
            id: 'networkType',
            control: 'select',
            label: 'Connection type',
            keywords: ['mobile', 'data'],
            value: values.networkType as string,
            options: [
              { value: 'wifi', label: 'Wi-Fi' },
              { value: 'cellular', label: 'Cellular', keywords: ['5g'] },
              { value: 'denied', label: 'Permission denied' },
            ],
          },
        ],
      },
      {
        id: 'system-events',
        label: 'System events',
        keywords: ['operating system', 'memory'],
        settings: [
          {
            id: 'memoryLevel',
            control: 'number',
            label: 'Available memory',
            description: 'Simulated free RAM.',
            keywords: ['low', 'ram'],
            value: values.memoryLevel as number,
            min: 0,
            max: 100,
            step: 1,
            unit: '%',
          },
          {
            id: 'memoryWarning',
            control: 'action',
            label: 'Memory pressure warning',
            description: 'Deliver a one-shot callback.',
            keywords: ['pressure', 'low memory'],
            actionLabel: 'Send warning',
          },
        ],
      },
    ],
  };
}

function settingIds(sections: ReturnType<typeof filterWebDeviceCapabilitySections>): string[] {
  return sections.flatMap((section) => section.settings.map((setting) => setting.id));
}
