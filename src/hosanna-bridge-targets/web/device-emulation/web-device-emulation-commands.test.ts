import { describe, expect, it, vi } from 'vitest';
import {
  dispatchWebDeviceEmulationCommand,
  parseWebDeviceEmulationCommand,
  readWebDeviceEmulationCommandEvent,
  WEB_DEVICE_EMULATION_COMMAND_EVENT,
} from './web-device-emulation-commands';

describe('web device emulation commands', () => {
  it('dispatches a typed in-process custom event', () => {
    const listener = vi.fn((event: Event) => readWebDeviceEmulationCommandEvent(event));
    window.addEventListener(WEB_DEVICE_EMULATION_COMMAND_EVENT, listener);

    expect(dispatchWebDeviceEmulationCommand({
      type: 'patch',
      patch: { runtime: { network: { internetReachable: false } } },
    }, window)).toBe(true);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.results[0].value).toEqual({
      type: 'patch',
      patch: { runtime: { network: { internetReachable: false } } },
    });
    window.removeEventListener(WEB_DEVICE_EMULATION_COMMAND_EVENT, listener);
  });

  it('rejects malformed command details at the event boundary', () => {
    expect(parseWebDeviceEmulationCommand({ type: 'reset', unexpected: true })).toBeUndefined();
    expect(parseWebDeviceEmulationCommand({
      type: 'patch',
      patch: { capabilities: { teleportation: true } },
    })).toBeUndefined();
    expect(parseWebDeviceEmulationCommand({
      type: 'patch',
      patch: { capabilities: { camera: { supported: false } } },
    })).toBeUndefined();
    expect(parseWebDeviceEmulationCommand({
      type: 'patch',
      patch: { runtime: { battery: { level: 4 } } },
    })).toBeUndefined();
    expect(parseWebDeviceEmulationCommand({
      type: 'trigger',
      trigger: { type: 'memoryPressure', level: 'Impossible' },
    })).toBeUndefined();
    expect(parseWebDeviceEmulationCommand({
      type: 'trigger',
      trigger: { type: 'memoryPressure', level: 'Normal' },
    })).toBeUndefined();
  });

  it('accepts deep links as repeatable triggers', () => {
    expect(parseWebDeviceEmulationCommand({
      type: 'trigger',
      trigger: { type: 'deepLink', url: 'sample-app://details/1', mediaType: 'episode', contentId: '1' },
    })).toBeDefined();
    expect(parseWebDeviceEmulationCommand({
      type: 'trigger',
      trigger: { type: 'deepLink', url: 'sample-app://details/1' },
    })).toBeUndefined();
  });

  it('limits warm inputs to string fields and snapshots them before dispatch', () => {
    const input = (parameters: unknown) => parseWebDeviceEmulationCommand({
      type: 'trigger', trigger: { type: 'input', parameters },
    });
    const fields = { contentId: 'a + b', note: '' };
    const parsed = input(fields);
    fields.contentId = 'changed';
    expect(parsed).toEqual({
      type: 'trigger', trigger: { type: 'input', parameters: { contentId: 'a + b', note: '' } },
    });
    for (const bad of [undefined, 'value', [], new Date(), new Event('input'), { nested: {} }, { count: 2 }, { '': 'empty' }]) {
      expect(input(bad)).toBeUndefined();
    }
  });
});
