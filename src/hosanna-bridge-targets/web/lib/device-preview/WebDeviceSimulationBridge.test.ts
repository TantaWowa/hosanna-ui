import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Key } from '@hs-src/hosanna-bridge-core/api';
import { HosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';
import { SystemEventType, type ISystemEvent } from '@hs-src/hosanna-ui/hosanna-api';
import { InputAdapterManager } from '@hs-src/hosanna-ui/lib/input/InputAdapterManager';
import { KeyState, type HsInputEvent } from '@hs-src/hosanna-ui/lib/input/input-api';
import { RokuRemoteInputAdapter } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import { WebDeviceEmulationState } from '../../device-emulation/WebDeviceEmulationState';
import { WebRoInput } from '../../brs/WebRoInput';
import { WebRoMessagePort } from '../../brs/WebRoMessagePort';
import { dispatchWebDeviceEmulationCommand, WEB_DEVICE_EMULATION_COMMAND_EVENT } from '../../device-emulation/web-device-emulation-commands';
import { WebKeyboardRokuInputAdapter } from '../input/WebKeyboardRokuInputAdapter';
import { WebKeyboardInputAdapter } from '../input/WebKeyboardInputAdapter';
import { setCurrentWebLaunchSearch } from '../web-launch-state';
import { WEB_APP_READY_EVENT } from '../WebAssetBundleRuntime';
import {
  WebDeviceSimulationBridge,
  type WebDeviceSimulationBridgeOptions,
} from './WebDeviceSimulationBridge';

describe('WebDeviceSimulationBridge', () => {
  let state: WebDeviceEmulationState;
  let target: EventTarget;
  let events: ISystemEvent[];
  let adapterState: ReturnType<typeof vi.fn>;
  let memoryPressureManager: HosannaMemoryPressureManager;
  let bridge: WebDeviceSimulationBridge;

  beforeEach(() => {
    state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    target = new EventTarget();
    events = [];
    adapterState = vi.fn();
    memoryPressureManager = new HosannaMemoryPressureManager();
    bridge = new WebDeviceSimulationBridge(createOptions());
    events.length = 0;
    adapterState.mockClear();
  });

  afterEach(() => {
    bridge.dispose();
    const container = GetGlobalAA().__hs_container as Record<string, unknown> | undefined;
    if (container) delete container.rootView;
    delete (globalThis as Record<string, unknown>).__hs_web_device_emulation_snapshot;
    delete (globalThis as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
    vi.restoreAllMocks();
  });

  it('presents the selected preset identity and the complete searchable settings model', () => {
    const snapshot = bridge.getSnapshot();
    const model = bridge.getSettingsModel();

    expect(snapshot).toMatchObject({
      presetId: 'rokufhd',
      profileId: 'roku-tv',
      identity: {
        manufacturer: 'Roku',
        model: 'Roku FHD',
        displayName: 'Roku FHD',
      },
    });
    expect(model).toMatchObject({
      deviceLabel: 'Roku FHD',
      profileLabel: 'Roku TV',
    });
    expect(model.sections.map((section) => section.id)).toEqual([
      'input',
      'connectivity',
      'system',
      'services',
      'accessibility',
      'output',
    ]);
    expect(model.sections.flatMap((section) => section.settings.map((setting) => setting.id)))
      .toEqual(expect.arrayContaining([
        'capability.remote',
        'capability.hardwareKeyboard',
        'network.connectionType',
        'lifecycle.state',
        'trigger.deepLink',
        'trigger.memoryPressure',
      ]));
    expect((globalThis as {
      __hs_web_device_emulation_snapshot?: () => { identity: { displayName: string } };
    }).__hs_web_device_emulation_snapshot?.().identity.displayName).toBe('Roku FHD');
  });

  it('uses the local custom-event command seam and forwards network state through Hosanna device info', () => {
    bridge.capabilitySettingsActions.setValue('network.connectionType', 'ethernet');

    expect(state.getSnapshot().runtime.network).toMatchObject({
      connected: true,
      linkStatus: true,
      internetReachable: true,
      connectionType: 'ethernet',
      ipAddrs: { eth0: '192.0.2.130' },
      externalIp: undefined,
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: SystemEventType.RoDeviceInfoEvent,
      data: {
        internetStatus: true,
        linkStatus: true,
        connectionType: 'Ethernet',
      },
    });
    expect(events[0].data).not.toHaveProperty('generalMemoryLevel');
  });

  it('keeps the browser-key source and Roku sink active for the no-device default', () => {
    bridge.dispose();
    state = new WebDeviceEmulationState();
    target = new EventTarget();
    expect(state.getSnapshot()).toMatchObject({
      presetId: undefined,
      profileId: 'roku-tv',
      capabilities: { remote: { available: true } },
    });
    const manager = new InputAdapterManager();
    const dispatched: Array<{ key: Key; keyState: KeyState }> = [];
    vi.spyOn(manager, 'dispatchInputEvent').mockImplementation((event) => {
      const keyEvent = event as HsInputEvent;
      dispatched.push({ key: keyEvent.key, keyState: keyEvent.keyState });
    });
    manager.registerAdapter(new RokuRemoteInputAdapter());
    manager.registerAdapter(new WebKeyboardRokuInputAdapter());
    bridge = new WebDeviceSimulationBridge({ ...createOptions(), inputAdapterManager: manager });

    expect(manager.getAdapter('rokuRemote')?.enabled).toBe(true);
    expect(manager.getAdapter('webKeyboardRoku')?.enabled).toBe(true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true }));
    manager._tick(0);

    expect(dispatched).toEqual([
      { key: Key.Right, keyState: KeyState.None },
      { key: Key.Right, keyState: KeyState.Press },
      { key: Key.Right, keyState: KeyState.Release },
    ]);
    manager.unregisterAdapter('webKeyboardRoku');
    manager.unregisterAdapter('rokuRemote');
  });

  it.each([
    ['adapters=keyboard', undefined],
    ['device=rokufhd&adapters=touch,keyboard', 'rokufhd'],
  ])('preserves the Roku keyboard topology for launch filter %s', (search, presetId) => {
    bridge.dispose();
    setCurrentWebLaunchSearch(search);
    state = new WebDeviceEmulationState(undefined, presetId);
    target = new EventTarget();
    const manager = new InputAdapterManager();
    manager.registerAdapter(new RokuRemoteInputAdapter());
    manager.registerAdapter(new WebKeyboardRokuInputAdapter());
    manager.registerAdapter(new WebKeyboardInputAdapter());
    bridge = new WebDeviceSimulationBridge({ ...createOptions(), inputAdapterManager: manager });

    expect(manager.getAdapter('rokuRemote')?.enabled).toBe(true);
    expect(manager.getAdapter('webKeyboardRoku')?.enabled).toBe(true);
    expect(manager.getAdapter('webKeyboard')?.enabled).toBe(false);

    manager.unregisterAdapter('webKeyboard');
    manager.unregisterAdapter('webKeyboardRoku');
    manager.unregisterAdapter('rokuRemote');
  });

  it('publishes audio guide and caption changes through Roku device events', () => {
    bridge.capabilitySettingsActions.setValue('accessibility.screenReaderEnabled', true);
    bridge.capabilitySettingsActions.setValue('accessibility.captionsMode', 'On');
    expect(events).toEqual(expect.arrayContaining([
      expect.objectContaining({ data: expect.objectContaining({ audioGuideEnabled: true, textToSpeechEnabled: true }) }),
      expect.objectContaining({ data: expect.objectContaining({ captionMode: 'On' }) }),
    ]));
  });

  it('delivers deep links through Roku input events', () => {
    bridge.capabilitySettingsActions.invokeAction('trigger.deepLink');
    expect(events).toContainEqual(expect.objectContaining({
      type: SystemEventType.RoInputEvent,
      data: { url: 'hosanna://content/emulated-content', mediaType: 'episode', contentId: 'emulated-content' },
    }));
  });

  it('delivers one independent input per bound handle and per system event', () => {
    const first = new WebRoMessagePort();
    const second = new WebRoMessagePort();
    const input = new WebRoInput(state);
    const other = new WebRoInput(state);
    const send = (contentId: string) => dispatchWebDeviceEmulationCommand({
      type: 'trigger', trigger: { type: 'input', parameters: { contentId, note: 'Two words' } },
    }, target);
    input.SetMessagePort(first);
    input.SetMessagePort(first);
    other.SetMessagePort(second);
    send('one');
    const received = first.GetMessage();
    expect(received.type).toBe('roInputEvent');
    expect(received.IsInput()).toBe(true);
    const data = received.GetInfo();
    expect(data).toEqual({ contentId: 'one', note: 'Two words', displayMode: '1080p', source_ip_addr: '127.0.0.1' });
    const otherData = second.GetMessage().GetInfo();
    expect(otherData).toEqual(data);
    data.contentId = 'edited';
    expect(received.GetInfo()).toBe(data);
    expect(otherData.contentId).toBe('one');
    expect(events).toEqual([{ type: SystemEventType.RoInputEvent, data: expect.objectContaining({ contentId: 'one' }) }]);
    other.SetMessagePort(undefined);
    input.SetMessagePort(second);
    send('two');
    input.SetMessagePort(undefined);
    send('dropped');
    input.SetMessagePort(first);
    state.patch({ capabilities: { deepLinks: false } });
    send('disabled');
    state.patch({ capabilities: { deepLinks: true } });
    bridge.capabilitySettingsActions.invokeAction('trigger.deepLink');
    expect(second.GetMessage().GetInfo().contentId).toBe('two');
    expect(second.PeekMessage()).toBeNull();
    expect(first.GetMessage().GetInfo().mediaType).toBe('episode');
    expect(first.PeekMessage()).toBeNull();
    expect(events.filter(event => event.type === SystemEventType.RoInputEvent)).toHaveLength(4);
    state.applyProfile('roku-tv', 'rokuhd');
    send('low resolution');
    expect(first.GetMessage().GetInfo().displayMode).toBe('720p');
    input.SetMessagePort(undefined);
  });

  it('resolves the app event host lazily and replays the full snapshot when launch completes', () => {
    bridge.dispose();
    state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    target = new EventTarget();
    events = [];
    bridge = new WebDeviceSimulationBridge({ ...createOptions(), systemEventHost: undefined });
    expect(events).toEqual([]);

    AppUtils.register('rootView', { onSystemEvent: (event: ISystemEvent) => events.push(event) });
    target.dispatchEvent(new Event(WEB_APP_READY_EVENT));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: SystemEventType.RoDeviceInfoEvent,
      data: { appFocused: true, connectionType: 'Ethernet' },
    });

    bridge.capabilitySettingsActions.setValue('lifecycle.state', 'background');
    expect(events[events.length - 1]).toMatchObject({ data: { appFocused: false, appLifecycleState: 'background' } });
  });

  it('keeps memory callbacks one-shot and repeatable without firing them for unrelated toggles', () => {
    bridge.capabilitySettingsActions.setValue('capability.wifi', false);
    bridge.capabilitySettingsActions.setValue('accessibility.screenReaderEnabled', true);
    expect(events.some((event) => Object.prototype.hasOwnProperty.call(event.data, 'generalMemoryLevel'))).toBe(false);

    bridge.capabilitySettingsActions.setValue('memory.level', 'Low');
    bridge.capabilitySettingsActions.invokeAction('trigger.memoryPressure');
    bridge.capabilitySettingsActions.invokeAction('trigger.memoryPressure');

    const pressureEvents = events.filter((event) => event.data.eventType === 'lowGeneralMemory');
    expect(pressureEvents).toHaveLength(2);
    expect(pressureEvents.every((event) => event.data.generalMemoryLevel === 'Low')).toBe(true);
    expect(pressureEvents.every((event) => event.data.memoryPressureSource === 'web-emulator')).toBe(true);
    expect(pressureEvents.every((event) => event.data.simulated === true)).toBe(true);
  });

  it('promotes the default normal state to a low warning before sending memory pressure', () => {
    bridge.capabilitySettingsActions.invokeAction('trigger.memoryPressure');

    expect(state.getSnapshot().runtime.memory.level).toBe('Low');
    expect(events.filter((event) => event.data.eventType === 'lowGeneralMemory')).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          generalMemoryLevel: 'Low',
          memoryPressureSource: 'web-emulator',
        }),
      }),
    ]);
  });

  it('keeps a direct memory-trigger command coherent with device getters and callbacks', () => {
    target.dispatchEvent(new CustomEvent(WEB_DEVICE_EMULATION_COMMAND_EVENT, {
      detail: { type: 'trigger', trigger: { type: 'memoryPressure', level: 'Critical' } },
    }));

    expect(state.getSnapshot().runtime.memory.level).toBe('Critical');
    expect(memoryPressureManager.currentLevel).toBe('critical');
    expect(events.filter((event) => event.data.eventType === 'lowGeneralMemory')).toEqual([
      expect.objectContaining({ data: expect.objectContaining({ generalMemoryLevel: 'Critical' }) }),
    ]);
  });

  it('resets shared memory state without emitting a normal-pressure callback', () => {
    const listener = vi.fn();
    memoryPressureManager.addListener(listener);
    bridge.capabilitySettingsActions.invokeAction('trigger.memoryPressure');
    expect(memoryPressureManager.currentLevel).toBe('low');

    bridge.capabilitySettingsActions.reset();

    expect(memoryPressureManager.currentLevel).toBe('normal');
    expect(memoryPressureManager.revision).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it('ignores malformed event details, resets overrides, and removes owned listeners/globals', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    bridge.capabilitySettingsActions.setValue('capability.wifi', false);
    const changedRevision = state.getSnapshot().revision;
    target.dispatchEvent(new CustomEvent(WEB_DEVICE_EMULATION_COMMAND_EVENT, {
      detail: { type: 'patch', patch: { runtime: { network: { connectionType: 'telepathy' } } } },
    }));
    expect(state.getSnapshot().revision).toBe(changedRevision);
    target.dispatchEvent(new CustomEvent(WEB_DEVICE_EMULATION_COMMAND_EVENT, {
      detail: { type: 'applyProfile', profileId: 'roku-tv', presetId: 'not-a-device' },
    }));
    expect(state.getSnapshot().revision).toBe(changedRevision);
    expect(warning).toHaveBeenCalledWith(
      '[WebDeviceSimulationBridge] Rejected device-emulation command:',
      expect.objectContaining({ message: expect.stringContaining('Unknown web device preset') }),
    );

    bridge.capabilitySettingsActions.reset();
    expect(state.getSnapshot().capabilities.wifi.available).toBe(true);

    bridge.dispose();
    const revisionAfterDispose = state.getSnapshot().revision;
    target.dispatchEvent(new CustomEvent(WEB_DEVICE_EMULATION_COMMAND_EVENT, { detail: { type: 'reset' } }));
    expect(state.getSnapshot().revision).toBe(revisionAfterDispose);
    expect((globalThis as Record<string, unknown>).__hs_web_device_emulation_snapshot).toBeUndefined();
  });

  function createOptions(): WebDeviceSimulationBridgeOptions {
    return {
      state,
      commandTarget: target,
      systemEventHost: { onSystemEvent: (event) => events.push(event) },
      inputAdapterManager: {
        registerAdapter: vi.fn(),
        unregisterAdapter: vi.fn(),
        getAdapter: vi.fn(),
        setAdapterEnabled: adapterState,
        dispatchInputEvent: vi.fn(),
        _tick: vi.fn(),
      },
      memoryPressureManager,
    };
  }
});
