// hs:exclude-from-platform roku
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import type { HosannaMemoryPressureLevel, IHosannaMemoryPressureManager } from '@hs-src/hosanna-bridge-lib/memory-pressure';
import type { IInputAdapterManager } from '@hs-src/hosanna-ui/lib/input/input-api';
import { WEB_APP_READY_EVENT } from '../WebAssetBundleRuntime';
import { getCurrentWebLaunchParams } from '../web-launch-state';
import { inputFields } from '../../brs/WebRoInput';
import {
  SystemEventType,
  type ISystemDeviceInfoEventData,
  type ISystemEvent,
} from '@hs-src/hosanna-ui/hosanna-api';
import type { IWebDeviceEmulationState } from '../../device-emulation/WebDeviceEmulationState';
import {
  dispatchWebDeviceEmulationCommand,
  readWebDeviceEmulationCommandEvent,
  WEB_DEVICE_EMULATION_COMMAND_EVENT,
  type WebDeviceEmulationCommand,
} from '../../device-emulation/web-device-emulation-commands';
import {
  WEB_DEVICE_CAPABILITY_DEFINITIONS,
} from '../../device-emulation/web-device-emulation-profiles';
import type {
  DeviceCapabilityDefinition,
  DeviceCapabilityGroup,
  DeviceCapabilityId,
  WebDeviceEmulationChange,
  WebDeviceEmulationPatch,
  WebDeviceEmulationSnapshot,
  WebDeviceEmulationTrigger,
  WebDeviceMemoryLevel,
} from '../../device-emulation/web-device-emulation-types';
import type {
  WebDeviceCapabilitySetting,
  WebDeviceCapabilitySettingValue,
  WebDeviceCapabilitySettingsActions,
  WebDeviceCapabilitySettingsModel,
  WebDeviceCapabilitySettingsSection,
} from './WebDeviceCapabilitySettingsController';

interface WebDeviceSystemEventHost {
  onSystemEvent(event: ISystemEvent): unknown;
}

interface WebDeviceSimulationGlobals {
  __hs_web_device_emulation_snapshot?: () => WebDeviceEmulationSnapshot;
  __hs_hosanna_debug_refresh?: () => unknown;
}

export interface WebDeviceSimulationBridgeOptions {
  state?: IWebDeviceEmulationState;
  commandTarget?: EventTarget;
  systemEventHost?: WebDeviceSystemEventHost;
  inputAdapterManager?: IInputAdapterManager;
  memoryPressureManager?: IHosannaMemoryPressureManager;
}

const CAPABILITY_GROUP_ORDER: readonly DeviceCapabilityGroup[] = [
  'Hardware',
  'Input',
  'Connectivity',
  'System',
  'Services',
  'Accessibility',
  'Output',
];

const GROUP_METADATA: Record<DeviceCapabilityGroup, { id: string; description: string }> = {
  Hardware: { id: 'hardware', description: 'Physical sensors, radios, and device hardware.' },
  Input: { id: 'input', description: 'Input devices and keyboard state.' },
  Connectivity: { id: 'connectivity', description: 'Network interfaces, link state, and reachability.' },
  System: { id: 'system', description: 'Lifecycle and memory-pressure behavior.' },
  Services: { id: 'services', description: 'Roku application links.' },
  Accessibility: { id: 'accessibility', description: 'System accessibility preferences and services.' },
  Output: { id: 'output', description: 'Display and external-output capabilities.' },
};

/**
 * Development-only bridge between the host settings popup and Hosanna.
 *
 * The popup emits one local CustomEvent. This class applies it to the canonical
 * web state, then forwards changes through the same typed managers and system
 * event ingress used by the Roku runtime. It intentionally owns no DOM.
 */
export class WebDeviceSimulationBridge {
  readonly capabilitySettingsActions: WebDeviceCapabilitySettingsActions;

  private readonly state: IWebDeviceEmulationState;
  private readonly commandTarget: EventTarget;
  private readonly systemEventHostOverride?: WebDeviceSystemEventHost;
  private readonly inputAdapterManagerOverride?: IInputAdapterManager;
  private readonly memoryPressureManagerOverride?: IHosannaMemoryPressureManager;
  private readonly globals = globalThis as WebDeviceSimulationGlobals;
  private readonly previousSnapshotReader?: () => WebDeviceEmulationSnapshot;
  private readonly removeStateListener: () => void;
  private readonly removeTriggerListener: () => void;
  private disposed = false;

  private readonly snapshotReader = (): WebDeviceEmulationSnapshot => this.state.getSnapshot();

  private readonly commandListener = (event: Event): void => {
    const command = readWebDeviceEmulationCommandEvent(event);
    if (!command) return;
    this.applyCommand(command);
  };

  private readonly appReadyListener = (): void => {
    const snapshot = this.state.getSnapshot();
    this.syncTypedServices(snapshot);
    this.forwardDeviceState(snapshot, ['*']);
    this.refreshDebugInfo();
  };

  constructor(options: WebDeviceSimulationBridgeOptions = {}) {
    this.state = options.state ?? requireService<IWebDeviceEmulationState>('webDeviceEmulationState');
    this.commandTarget = options.commandTarget ?? globalThis as unknown as EventTarget;
    this.systemEventHostOverride = options.systemEventHost;
    this.inputAdapterManagerOverride = options.inputAdapterManager;
    this.memoryPressureManagerOverride = options.memoryPressureManager;

    this.previousSnapshotReader = this.globals.__hs_web_device_emulation_snapshot;
    this.globals.__hs_web_device_emulation_snapshot = this.snapshotReader;
    this.removeStateListener = this.state.addListener((change) => this.applyStateChange(change));
    this.removeTriggerListener = this.state.addTriggerListener((trigger, snapshot) => {
      this.forwardTrigger(trigger, snapshot);
    });
    this.commandTarget.addEventListener(WEB_DEVICE_EMULATION_COMMAND_EVENT, this.commandListener);
    this.commandTarget.addEventListener(WEB_APP_READY_EVENT, this.appReadyListener);
    this.capabilitySettingsActions = {
      getModel: () => this.getSettingsModel(),
      setValue: (settingId, value) => this.setSettingValue(settingId, value),
      invokeAction: (settingId) => this.invokeSettingAction(settingId),
      reset: () => this.dispatch({ type: 'reset' }),
    };

    const initial = this.state.getSnapshot();
    this.syncTypedServices(initial);
    this.forwardDeviceState(initial, ['*']);
    this.refreshDebugInfo();
  }

  getSnapshot(): WebDeviceEmulationSnapshot {
    return this.state.getSnapshot();
  }

  addSnapshotListener(listener: (snapshot: WebDeviceEmulationSnapshot) => void): () => void {
    return this.state.addListener(({ snapshot }) => listener(snapshot));
  }

  getSettingsModel(): WebDeviceCapabilitySettingsModel {
    const snapshot = this.state.getSnapshot();
    const profile = this.state.getProfile();
    const runtimeSettings = this.createRuntimeSettings(snapshot);
    const sections: WebDeviceCapabilitySettingsSection[] = [];
    for (const group of CAPABILITY_GROUP_ORDER) {
      const metadata = GROUP_METADATA[group];
      const settings = [
        ...(runtimeSettings[group] ?? []),
        ...WEB_DEVICE_CAPABILITY_DEFINITIONS
          .filter((definition) => definition.group === group)
          .map((definition) => this.createCapabilitySetting(definition, snapshot)),
      ];
      if (settings.length > 0) {
        sections.push({
          id: metadata.id,
          label: group,
          description: metadata.description,
          keywords: [group.toLowerCase(), metadata.id],
          settings,
        });
      }
    }
    return {
      deviceLabel: snapshot.identity.displayName,
      profileLabel: profile.label,
      summary: `${profile.description} ${snapshot.identity.osVersion} · ${snapshot.identity.locale} · ${snapshot.runtime.network.connectionType}`,
      sections,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.commandTarget.removeEventListener(WEB_DEVICE_EMULATION_COMMAND_EVENT, this.commandListener);
    this.commandTarget.removeEventListener(WEB_APP_READY_EVENT, this.appReadyListener);
    this.removeStateListener();
    this.removeTriggerListener();
    if (this.globals.__hs_web_device_emulation_snapshot === this.snapshotReader) {
      if (this.previousSnapshotReader) {
        this.globals.__hs_web_device_emulation_snapshot = this.previousSnapshotReader;
      } else {
        delete this.globals.__hs_web_device_emulation_snapshot;
      }
    }
  }

  private applyCommand(command: WebDeviceEmulationCommand): void {
    try {
      switch (command.type) {
        case 'applyProfile':
          this.state.applyProfile(command.profileId, command.presetId);
          break;
        case 'patch':
          this.state.patch(command.patch);
          break;
        case 'reset':
          this.state.reset();
          break;
        case 'trigger':
          this.state.trigger(command.trigger);
          break;
      }
    } catch (error) {
      console.warn('[WebDeviceSimulationBridge] Rejected device-emulation command:', error);
    }
  }

  private applyStateChange(change: WebDeviceEmulationChange): void {
    this.syncTypedServices(change.snapshot);
    this.forwardDeviceState(change.snapshot, change.changedPaths);
    this.refreshDebugInfo();
  }

  private syncTypedServices(snapshot: WebDeviceEmulationSnapshot): void {
    const inputAdapterManager = this.inputAdapterManagerOverride ?? resolveService<IInputAdapterManager>('inputAdapterManager');
    const memoryPressureManager = this.memoryPressureManagerOverride ?? resolveService<IHosannaMemoryPressureManager>('memoryPressureManager');
    const touchAvailable = snapshot.capabilities.touch.available;
    const mouseAvailable = snapshot.capabilities.mouse.available;
    const remoteAvailable = snapshot.capabilities.remote.available;
    const keyboardIngressAvailable = snapshot.capabilities.keyboard.available || snapshot.capabilities.hardwareKeyboard.available;
    const useRokuKeyboardSource = remoteAvailable || (keyboardIngressAvailable && prefersRokuKeyboardSource());
    memoryPressureManager?.setCurrentLevel(snapshot.runtime.memory.level.toLowerCase() as HosannaMemoryPressureLevel);

    inputAdapterManager?.setAdapterEnabled('webTouch', touchAvailable);
    inputAdapterManager?.setAdapterEnabled('touch', touchAvailable);
    inputAdapterManager?.setAdapterEnabled('webMouse', mouseAvailable);
    inputAdapterManager?.setAdapterEnabled('webMouseTouch', touchAvailable && !mouseAvailable);

    // A remote-first profile maps browser navigation keys through the Roku
    // source/sink pair. Keyboard-first profiles use the direct web adapter, so
    // both sources never dispatch the same DOM key.
    inputAdapterManager?.setAdapterEnabled('webKeyboard', keyboardIngressAvailable && !useRokuKeyboardSource);
    inputAdapterManager?.setAdapterEnabled('webKeyboardRoku', useRokuKeyboardSource);
    inputAdapterManager?.setAdapterEnabled('rokuRemote', useRokuKeyboardSource);
  }

  private forwardDeviceState(
    snapshot: WebDeviceEmulationSnapshot,
    changedPaths: readonly string[],
  ): void {
    const systemEventHost = this.systemEventHostOverride ?? resolveService<WebDeviceSystemEventHost>('rootView');
    if (!systemEventHost) return;
    const full = changedPaths.includes('*');
    const data: Record<string, unknown> = {};
    if (full || hasChanged(changedPaths, 'runtime.network') || hasChanged(changedPaths, 'capabilities.wifi') ||
      hasChanged(changedPaths, 'capabilities.ethernet')) {
      const network = snapshot.runtime.network;
      data.internetStatus = network.internetReachable && network.connected;
      data.linkStatus = network.linkStatus && network.connected;
      data.connectionType = toRoConnectionType(network.connectionType);
      data.connectionInfo = {
        type: toRoConnectionType(network.connectionType),
        isConnected: network.connected,
      };
      data.ipAddrs = network.ipAddrs ? { ...network.ipAddrs } : {};
      data.externalIp = network.externalIp ?? '';
    }
    if (full || hasChanged(changedPaths, 'runtime.lifecycle')) {
      data.appFocused = snapshot.runtime.lifecycle.state === 'active';
      data.appLifecycleState = snapshot.runtime.lifecycle.state;
    }
    if (full || hasChanged(changedPaths, 'runtime.accessibility')) {
      data.audioGuideEnabled = snapshot.runtime.accessibility.screenReaderEnabled;
      data.textToSpeechEnabled = snapshot.runtime.accessibility.screenReaderEnabled;
      data.captionMode = snapshot.runtime.accessibility.captionsMode;
      data.reducedMotion = snapshot.runtime.accessibility.reducedMotion;
    }
    if (full || hasChanged(changedPaths, 'runtime.output')) {
      data.hdrEnabled = snapshot.runtime.output.hdr;
      data.hdmiConnected = snapshot.runtime.output.hdmiConnected;
    }
    if (full || hasChanged(changedPaths, 'capabilities')) {
      data.capabilities = cloneCapabilities(snapshot);
      data.features = Object.entries(snapshot.capabilities)
        .filter(([id]) => isCapabilityEffectivelyAvailable(snapshot, id as DeviceCapabilityId))
        .map(([id]) => id);
    }
    if (Object.keys(data).length === 0) return;
    systemEventHost.onSystemEvent({
      type: SystemEventType.RoDeviceInfoEvent,
      data,
    } as ISystemEvent<ISystemDeviceInfoEventData>);
  }

  private forwardTrigger(trigger: WebDeviceEmulationTrigger, snapshot: WebDeviceEmulationSnapshot): void {
    const systemEventHost = this.systemEventHostOverride ?? resolveService<WebDeviceSystemEventHost>('rootView');
    switch (trigger.type) {
      case 'memoryPressure':
        if (!snapshot.capabilities.memoryPressure.available) return;
        systemEventHost?.onSystemEvent({
          type: SystemEventType.RoDeviceInfoEvent,
          data: createMemoryPressureData(trigger.level, snapshot),
        } as ISystemEvent<ISystemDeviceInfoEventData>);
        break;
      case 'input': {
        const data = inputFields(trigger, snapshot);
        if (!data) return;
        systemEventHost?.onSystemEvent({ type: SystemEventType.RoInputEvent, data });
        break;
      }
      case 'deepLink':
        if (!snapshot.capabilities.deepLinks.available) return;
        systemEventHost?.onSystemEvent({
          type: SystemEventType.RoInputEvent,
          data: {
            url: trigger.url,
            mediaType: trigger.mediaType,
            contentId: trigger.contentId,
          },
        });
        break;
    }
    this.refreshDebugInfo();
  }

  private setSettingValue(settingId: string, value: WebDeviceCapabilitySettingValue): void {
    if (settingId.startsWith('capability.')) {
      this.setCapability(settingId.slice('capability.'.length) as DeviceCapabilityId, requireBoolean(value));
      return;
    }
    const snapshot = this.state.getSnapshot();
    let patch: WebDeviceEmulationPatch;
    switch (settingId) {
      case 'network.connectionType': {
        const connectionType = requireString(value) as WebDeviceEmulationSnapshot['runtime']['network']['connectionType'];
        if ((connectionType === 'wifi' || connectionType === 'ethernet') &&
          !snapshot.capabilities[connectionType].supported) return;
        const connected = connectionType !== 'none';
        const capabilities = connectionType === 'wifi' || connectionType === 'ethernet'
          ? { [connectionType]: { available: true } }
          : undefined;
        patch = {
          capabilities,
          runtime: { network: { connectionType, connected, linkStatus: connected, internetReachable: connected } },
        };
        break;
      }
      case 'network.linkStatus': {
        const connected = requireBoolean(value);
        patch = { runtime: { network: { connected, linkStatus: connected, internetReachable: connected ? snapshot.runtime.network.internetReachable : false } } };
        break;
      }
      case 'network.internetReachable':
        patch = { runtime: { network: { internetReachable: requireBoolean(value) } } };
        break;
      case 'lifecycle.state': {
        const state = requireString(value) as WebDeviceEmulationSnapshot['runtime']['lifecycle']['state'];
        patch = { runtime: { lifecycle: { state } } };
        break;
      }
      case 'accessibility.screenReaderEnabled':
        patch = { runtime: { accessibility: { screenReaderEnabled: requireBoolean(value) } } };
        break;
      case 'accessibility.captionsMode':
        patch = { runtime: { accessibility: { captionsMode: requireString(value) as WebDeviceEmulationSnapshot['runtime']['accessibility']['captionsMode'] } } };
        break;
      case 'accessibility.reducedMotion':
        patch = { runtime: { accessibility: { reducedMotion: requireBoolean(value) } } };
        break;
      case 'memory.level':
        patch = { runtime: { memory: { level: requireString(value) as WebDeviceMemoryLevel } } };
        break;
      case 'memory.usagePercent':
        patch = { runtime: { memory: { usagePercent: clamp(requireNumber(value), 0, 100) } } };
        break;
      case 'output.hdr':
        patch = { runtime: { output: { hdr: requireBoolean(value) } } };
        break;
      case 'output.hdmiConnected':
        patch = { runtime: { output: { hdmiConnected: requireBoolean(value) } } };
        break;
      default:
        throw new Error(`Unknown web device emulation setting "${settingId}".`);
    }
    this.dispatch({ type: 'patch', patch });
  }

  private setCapability(capabilityId: DeviceCapabilityId, enabled: boolean): void {
    const snapshot = this.state.getSnapshot();
    const status = snapshot.capabilities[capabilityId];
    if (!status.supported) return;
    const patch: WebDeviceEmulationPatch = {
      capabilities: { [capabilityId]: { available: enabled } },
    };
    if ((capabilityId === 'wifi' || capabilityId === 'ethernet') &&
      snapshot.runtime.network.connectionType === capabilityId && !enabled) {
      patch.runtime = { network: { connected: false, linkStatus: false, internetReachable: false, connectionType: 'none' } };
    } else if ((capabilityId === 'wifi' || capabilityId === 'ethernet') &&
      enabled && snapshot.runtime.network.connectionType === 'none') {
      patch.runtime = {
        network: {
          connectionType: capabilityId,
          connected: true,
          linkStatus: true,
          internetReachable: true,
        },
      };
    }
    this.dispatch({ type: 'patch', patch });
  }

  private invokeSettingAction(settingId: string): void {
    const snapshot = this.state.getSnapshot();
    let trigger: WebDeviceEmulationTrigger;
    switch (settingId) {
      case 'trigger.memoryPressure':
        if (snapshot.runtime.memory.level === 'Normal' || snapshot.runtime.memory.level === 'Unknown') {
          this.dispatch({ type: 'patch', patch: { runtime: { memory: { level: 'Low' } } } });
          trigger = { type: 'memoryPressure', level: 'Low' };
        } else {
          trigger = { type: 'memoryPressure', level: snapshot.runtime.memory.level };
        }
        break;
      case 'trigger.deepLink':
        trigger = {
          type: 'deepLink',
          url: 'hosanna://content/emulated-content',
          mediaType: 'episode',
          contentId: 'emulated-content',
        };
        break;
      default:
        throw new Error(`Unknown web device emulation action "${settingId}".`);
    }
    this.dispatch({ type: 'trigger', trigger });
  }

  private dispatch(command: WebDeviceEmulationCommand): void {
    dispatchWebDeviceEmulationCommand(command, this.commandTarget);
  }

  private createCapabilitySetting(
    definition: DeviceCapabilityDefinition,
    snapshot: WebDeviceEmulationSnapshot,
  ): WebDeviceCapabilitySetting {
    const status = snapshot.capabilities[definition.id];
    return {
      id: `capability.${definition.id}`,
      control: 'toggle',
      label: definition.label,
      description: definition.description,
      keywords: [...definition.keywords, definition.id, status.supported ? 'supported' : 'unsupported'],
      value: status.available,
      disabled: !status.supported,
    };
  }

  private createRuntimeSettings(
    snapshot: WebDeviceEmulationSnapshot,
  ): Partial<Record<DeviceCapabilityGroup, WebDeviceCapabilitySetting[]>> {
    const runtime = snapshot.runtime;
    const capabilities = snapshot.capabilities;
    return {
      Connectivity: [
        select('network.connectionType', 'Active connection', 'Select the current network path.', runtime.network.connectionType,
          networkConnectionOptions(snapshot)),
        toggle('network.linkStatus', 'Network link', 'Whether the selected interface has a link.', runtime.network.linkStatus),
        toggle('network.internetReachable', 'Internet reachable', 'Whether the link can reach the internet.', runtime.network.internetReachable),
      ],
      System: [
        select('lifecycle.state', 'App lifecycle', 'Deliver active, inactive, or background state.', runtime.lifecycle.state, [
          ['active', 'Active'], ['inactive', 'Inactive'], ['background', 'Background'], ['unknown', 'Unknown'],
        ]),
        select('memory.level', 'Memory level', 'Current value returned by device-info queries.', runtime.memory.level, [
          ['Normal', 'Normal'], ['Low', 'Low'], ['Critical', 'Critical'], ['Unknown', 'Unknown'],
        ], !capabilities.memoryPressure.available),
        numberSetting('memory.usagePercent', 'Memory used', 'Application memory usage reported with warnings.', runtime.memory.usagePercent ?? 0, 0, 100, 1, '%', !capabilities.memoryPressure.available),
        action('trigger.memoryPressure', 'Memory-pressure callback', 'Deliver the current level through the Roku callback flow.', 'Send warning', !snapshot.capabilities.memoryPressure.available),
      ],
      Services: [
        action('trigger.deepLink', 'Open deep link', 'Deliver a warm content deep link through the shared input-event path.', 'Open', !snapshot.capabilities.deepLinks.available),
      ],
      Accessibility: [
        toggle('accessibility.screenReaderEnabled', 'Screen reader enabled', 'Enable Roku audio guide state.', runtime.accessibility.screenReaderEnabled, !capabilities.screenReader.available),
        select('accessibility.captionsMode', 'Captions mode', 'Set the system caption preference.', runtime.accessibility.captionsMode, [
          ['Off', 'Off'], ['On', 'On'], ['Instant replay', 'Instant replay'],
        ], !capabilities.captions.available),
        toggle('accessibility.reducedMotion', 'Reduced motion enabled', 'Enable the reduced-motion preference.', runtime.accessibility.reducedMotion, !capabilities.reducedMotion.available),
      ],
      Output: [
        toggle('output.hdr', 'HDR enabled', 'Enable HDR on the current output.', runtime.output.hdr, !capabilities.hdr.available),
        toggle('output.hdmiConnected', 'HDMI connected', 'Expose an attached HDMI output.', runtime.output.hdmiConnected, !capabilities.hdmi.available),
      ],
    };
  }

  private refreshDebugInfo(): void {
    this.globals.__hs_hosanna_debug_refresh?.();
  }
}

function hasChanged(paths: readonly string[], prefix: string): boolean {
  return paths.some((path) => path === prefix || path.startsWith(`${prefix}.`) || prefix.startsWith(`${path}.`));
}

function networkConnectionOptions(
  snapshot: WebDeviceEmulationSnapshot,
): Array<readonly [WebDeviceEmulationSnapshot['runtime']['network']['connectionType'], string]> {
  const options: Array<readonly [WebDeviceEmulationSnapshot['runtime']['network']['connectionType'], string]> = [];
  if (snapshot.capabilities.wifi.supported) options.push(['wifi', 'Wi-Fi']);
  if (snapshot.capabilities.ethernet.supported) options.push(['ethernet', 'Ethernet']);
  options.push(['none', 'Offline'], ['unknown', 'Unknown']);
  return options;
}

function toRoConnectionType(value: WebDeviceEmulationSnapshot['runtime']['network']['connectionType']): string {
  if (value === 'wifi') return 'WiFi';
  if (value === 'ethernet') return 'Ethernet';
  if (value === 'none') return 'None';
  return 'Unknown';
}

function prefersRokuKeyboardSource(): boolean {
  try {
    const value = getCurrentWebLaunchParams().get('adapters');
    if (!value) return false;
    const adapters = new Set(value.split(',').map((adapter) => adapter.trim().toLowerCase()).filter(Boolean));
    return adapters.has('keyboard') || adapters.has('roku');
  } catch {
    return false;
  }
}

function cloneCapabilities(snapshot: WebDeviceEmulationSnapshot): Record<string, unknown> {
  return Object.fromEntries(Object.entries(snapshot.capabilities).map(([id, status]) => [id, {
    ...status,
    available: isCapabilityEffectivelyAvailable(snapshot, id as DeviceCapabilityId),
  }]));
}

function isCapabilityEffectivelyAvailable(
  snapshot: WebDeviceEmulationSnapshot,
  capabilityId: DeviceCapabilityId,
): boolean {
  return snapshot.capabilities[capabilityId].available;
}

function createMemoryPressureData(
  level: WebDeviceMemoryLevel,
  snapshot: WebDeviceEmulationSnapshot,
): Record<string, unknown> {
  return {
    eventType: 'lowGeneralMemory',
    generalMemoryLevel: level,
    memoryPressureSource: 'web-emulator',
    memoryPressureScope: 'application',
    memoryUsagePercent: snapshot.runtime.memory.usagePercent,
    nativeMemoryLevel: level,
    simulated: true,
  };
}

function toggle(
  id: string,
  label: string,
  description: string,
  value: boolean,
  disabled = false,
): WebDeviceCapabilitySetting {
  return { id, control: 'toggle', label, description, value, disabled };
}

function select(
  id: string,
  label: string,
  description: string,
  value: string,
  options: readonly (readonly [string, string])[],
  disabled = false,
): WebDeviceCapabilitySetting {
  return {
    id,
    control: 'select',
    label,
    description,
    value,
    disabled,
    options: options.map(([optionValue, optionLabel]) => ({ value: optionValue, label: optionLabel })),
  };
}

function numberSetting(
  id: string,
  label: string,
  description: string,
  value: number,
  min: number,
  max: number,
  step: number,
  unit: string,
  disabled = false,
): WebDeviceCapabilitySetting {
  return { id, control: 'number', label, description, value, min, max, step, unit, disabled };
}

function action(
  id: string,
  label: string,
  description: string,
  actionLabel: string,
  disabled: boolean,
): WebDeviceCapabilitySetting {
  return { id, control: 'action', label, description, actionLabel, disabled };
}

function requireBoolean(value: WebDeviceCapabilitySettingValue): boolean {
  if (typeof value !== 'boolean') throw new TypeError('Expected a boolean device-emulation value.');
  return value;
}

function requireString(value: WebDeviceCapabilitySettingValue): string {
  if (typeof value !== 'string') throw new TypeError('Expected a string device-emulation value.');
  return value;
}

function requireNumber(value: WebDeviceCapabilitySettingValue): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Expected a finite device-emulation number.');
  return value;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

function resolveService<T>(key: string): T | undefined {
  return AppUtils.resolveOptional<T>(key);
}

function requireService<T>(key: string): T {
  const service = resolveService<T>(key);
  if (!service) throw new Error(`Web device simulation requires the ${key} service.`);
  return service;
}
