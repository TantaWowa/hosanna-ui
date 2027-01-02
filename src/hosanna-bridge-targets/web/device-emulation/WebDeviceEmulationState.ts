// hs:exclude-from-platform roku
import { getDevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';
import { getCurrentWebLaunchParams } from '@hs-src/hosanna-bridge-targets/web/lib/web-launch-state';
import {
  DEVICE_CAPABILITY_IDS,
  type DeviceCapabilityId,
  type DeviceCapabilityStatus,
  type WebDeviceEmulationChange,
  type WebDeviceEmulationListener,
  type WebDeviceEmulationPatch,
  type WebDeviceEmulationProfile,
  type WebDeviceEmulationSnapshot,
  type WebDeviceEmulationTrigger,
  type WebDeviceEmulationTriggerListener,
} from './web-device-emulation-types';
import {
  getWebDeviceEmulationProfile,
  getWebDeviceEmulationProfileForPreset,
} from './web-device-emulation-profiles';

export interface IWebDeviceEmulationState {
  getProfile(): WebDeviceEmulationProfile;
  getSnapshot(): WebDeviceEmulationSnapshot;
  applyProfile(profileId: string, presetId?: string): WebDeviceEmulationSnapshot;
  patch(patch: WebDeviceEmulationPatch): WebDeviceEmulationSnapshot;
  reset(): WebDeviceEmulationSnapshot;
  addListener(listener: WebDeviceEmulationListener): () => void;
  trigger(trigger: WebDeviceEmulationTrigger): void;
  addTriggerListener(listener: WebDeviceEmulationTriggerListener): () => void;
}

/**
 * Canonical mutable state for development-only web device emulation.
 *
 * PlatformCapabilities continues to describe what the actual web build
 * implements. This state describes the selected fake device and is consumed by
 * emulated managers and Roku-compatible device getters.
 */
export class WebDeviceEmulationState implements IWebDeviceEmulationState {
  private profile: WebDeviceEmulationProfile;
  private presetId?: string;
  private snapshot: WebDeviceEmulationSnapshot;
  private readonly listeners = new Set<WebDeviceEmulationListener>();
  private readonly triggerListeners = new Set<WebDeviceEmulationTriggerListener>();

  constructor(profileId?: string, presetId: string | undefined = readCurrentPresetId()) {
    const canonicalPresetId = getDevicePreset(presetId)?.id;
    const profile = profileId
      ? requireProfile(profileId)
      : getWebDeviceEmulationProfileForPreset(canonicalPresetId);
    assertProfileMatchesPreset(profile, canonicalPresetId);
    this.profile = profile;
    this.presetId = canonicalPresetId;
    this.snapshot = createSnapshot(this.profile, this.presetId, 0);
  }

  getProfile(): WebDeviceEmulationProfile {
    return this.profile;
  }

  getSnapshot(): WebDeviceEmulationSnapshot {
    return cloneSnapshot(this.snapshot);
  }

  applyProfile(profileId: string, presetId?: string): WebDeviceEmulationSnapshot {
    const previous = this.getSnapshot();
    const profile = requireProfile(profileId);
    const canonicalPresetId = getDevicePreset(presetId)?.id;
    assertKnownPreset(presetId, canonicalPresetId);
    assertProfileMatchesPreset(profile, canonicalPresetId);
    this.profile = profile;
    this.presetId = canonicalPresetId;
    this.snapshot = createSnapshot(this.profile, this.presetId, previous.revision + 1);
    return this.publish('profile', previous);
  }

  patch(patch: WebDeviceEmulationPatch): WebDeviceEmulationSnapshot {
    const previous = this.getSnapshot();
    const next = cloneSnapshot(this.snapshot);
    next.revision += 1;
    if (patch.identity) Object.assign(next.identity, patch.identity);
    applyCapabilityPatch(next, patch.capabilities);
    applyRuntimePatch(next, patch.runtime);
    synchronizeDerivedCapabilityState(next);
    this.snapshot = next;
    const changedPaths = collectPatchPaths(patch);
    appendDerivedRuntimePaths(previous, next, changedPaths);
    return this.publish('patch', previous, changedPaths);
  }

  reset(): WebDeviceEmulationSnapshot {
    const previous = this.getSnapshot();
    this.snapshot = createSnapshot(this.profile, this.presetId, previous.revision + 1);
    return this.publish('reset', previous, ['*']);
  }

  addListener(listener: WebDeviceEmulationListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  trigger(trigger: WebDeviceEmulationTrigger): void {
    if (trigger.type === 'memoryPressure' &&
      this.snapshot.capabilities.memoryPressure.available &&
      this.snapshot.runtime.memory.level !== trigger.level) {
      // A Roku memory warning updates both the callback stream and the
      // device's current memory-level getter. Keep direct CustomEvent users on
      // that same coherent path, not only the settings-button helper.
      this.patch({ runtime: { memory: { level: trigger.level } } });
    }
    const snapshot = this.getSnapshot();
    for (const listener of [...this.triggerListeners]) {
      listener(cloneTrigger(trigger), snapshot);
    }
  }

  addTriggerListener(listener: WebDeviceEmulationTriggerListener): () => void {
    this.triggerListeners.add(listener);
    return () => this.triggerListeners.delete(listener);
  }

  private publish(
    reason: WebDeviceEmulationChange['reason'],
    previous: WebDeviceEmulationSnapshot,
    changedPaths: readonly string[] = ['*'],
  ): WebDeviceEmulationSnapshot {
    const snapshot = this.getSnapshot();
    const change: WebDeviceEmulationChange = { reason, changedPaths, previous, snapshot };
    for (const listener of [...this.listeners]) listener(change);
    return snapshot;
  }
}

function createSnapshot(
  profile: WebDeviceEmulationProfile,
  presetId: string | undefined,
  revision: number,
): WebDeviceEmulationSnapshot {
  const preset = getDevicePreset(presetId);
  const capabilities = {} as Record<DeviceCapabilityId, DeviceCapabilityStatus>;
  for (const capabilityId of DEVICE_CAPABILITY_IDS) {
    const supported = profile.supported[capabilityId] === true;
    capabilities[capabilityId] = { supported, available: supported };
  }
  const snapshot: WebDeviceEmulationSnapshot = {
    revision,
    presetId: preset?.id,
    profileId: profile.id,
    identity: {
      ...profile.identity,
      manufacturer: profile.identity.manufacturer,
      model: preset?.label ?? profile.identity.model,
      displayName: preset?.label ?? profile.identity.displayName,
    },
    capabilities,
    runtime: cloneRuntime(profile.runtime),
  };
  applyPresetInputCapabilities(snapshot, preset);
  applyLaunchInputCapabilities(snapshot, preset?.id);
  synchronizeDerivedCapabilityState(snapshot);
  return snapshot;
}

function applyPresetInputCapabilities(
  snapshot: WebDeviceEmulationSnapshot,
  preset: ReturnType<typeof getDevicePreset>,
): void {
  if (!preset) return;
  const adapters = new Set(preset.adapters.split(',').map((adapter) => adapter.trim().toLowerCase()).filter(Boolean));
  const activeCapabilities: DeviceCapabilityId[] = [];
  if (preset.touch || adapters.has('touch')) activeCapabilities.push('touch');
  if (adapters.has('mouse')) activeCapabilities.push('mouse');
  if (adapters.has('keyboard') || adapters.has('webkeyboard')) activeCapabilities.push('keyboard');
  if (adapters.has('roku')) activeCapabilities.push('remote');
  for (const capabilityId of activeCapabilities) {
    snapshot.capabilities[capabilityId] = { supported: true, available: true };
  }
}

function applyLaunchInputCapabilities(
  snapshot: WebDeviceEmulationSnapshot,
  presetId: string | undefined,
): void {
  let params: URLSearchParams;
  try {
    params = getCurrentWebLaunchParams();
  } catch {
    return;
  }
  const launchPresetId = getDevicePreset(params.get('device') ?? undefined)?.id;
  if (launchPresetId !== presetId) return;
  const adapterValue = params.get('adapters');
  if (!adapterValue) return;
  const preset = getDevicePreset(presetId);
  if (preset && normalizeAdapterList(adapterValue) === normalizeAdapterList(preset.adapters)) return;

  for (const capabilityId of ['touch', 'mouse', 'keyboard', 'remote'] as const) {
    snapshot.capabilities[capabilityId] = { supported: false, available: false };
  }
  const adapters = new Set(adapterValue.split(',').map((adapter) => adapter.trim().toLowerCase()).filter(Boolean));
  if (adapters.has('touch')) snapshot.capabilities.touch = { supported: true, available: true };
  if (adapters.has('mouse')) snapshot.capabilities.mouse = { supported: true, available: true };
  if (adapters.has('keyboard') || adapters.has('webkeyboard') || adapters.has('roku')) {
    snapshot.capabilities.keyboard = { supported: true, available: true };
  }
  if (adapters.has('roku')) snapshot.capabilities.remote = { supported: true, available: true };
}

function normalizeAdapterList(value: string): string {
  return value.split(',').map((adapter) => adapter.trim().toLowerCase()).filter(Boolean).sort().join(',');
}

function applyCapabilityPatch(
  snapshot: WebDeviceEmulationSnapshot,
  patch: WebDeviceEmulationPatch['capabilities'],
): void {
  if (!patch) return;
  for (const capabilityId of DEVICE_CAPABILITY_IDS) {
    const update = patch[capabilityId];
    if (update === undefined) continue;
    const status = snapshot.capabilities[capabilityId];
    if (typeof update === 'boolean') {
      status.available = status.supported && update;
    } else {
      if (typeof update.available === 'boolean') status.available = update.available;
      if (!status.supported) status.available = false;
    }
  }
}

function applyRuntimePatch(
  snapshot: WebDeviceEmulationSnapshot,
  patch: WebDeviceEmulationPatch['runtime'],
): void {
  if (!patch) return;
  if (patch.network) {
    const previousType = snapshot.runtime.network.connectionType;
    const { ipAddrs, ...networkPatch } = patch.network;
    Object.assign(snapshot.runtime.network, networkPatch);
    if (ipAddrs !== undefined) snapshot.runtime.network.ipAddrs = { ...ipAddrs };
    if (networkPatch.connectionType !== undefined && networkPatch.connectionType !== previousType) {
      if (ipAddrs === undefined) snapshot.runtime.network.ipAddrs = undefined;
      if (networkPatch.externalIp === undefined) snapshot.runtime.network.externalIp = undefined;
    }
  }
  if (patch.lifecycle) Object.assign(snapshot.runtime.lifecycle, patch.lifecycle);
  if (patch.accessibility) Object.assign(snapshot.runtime.accessibility, patch.accessibility);
  if (patch.memory) Object.assign(snapshot.runtime.memory, patch.memory);
  if (patch.output) Object.assign(snapshot.runtime.output, patch.output);
}

function synchronizeDerivedCapabilityState(snapshot: WebDeviceEmulationSnapshot): void {
  snapshot.runtime.accessibility.reducedMotion = snapshot.runtime.accessibility.reducedMotion && snapshot.capabilities.reducedMotion.available;
  snapshot.runtime.accessibility.screenReaderEnabled = snapshot.runtime.accessibility.screenReaderEnabled && snapshot.capabilities.screenReader.available;
  if (!snapshot.capabilities.captions.available) snapshot.runtime.accessibility.captionsMode = 'Off';
  snapshot.runtime.output.hdr = snapshot.runtime.output.hdr && snapshot.capabilities.hdr.available;
  snapshot.runtime.output.hdmiConnected = snapshot.runtime.output.hdmiConnected && snapshot.capabilities.hdmi.available;
  normalizeNetworkState(snapshot);
}

function normalizeNetworkState(snapshot: WebDeviceEmulationSnapshot): void {
  const network = snapshot.runtime.network;
  const connectionType = network.connectionType;
  const selectedTransportAvailable = connectionType === 'wifi' || connectionType === 'ethernet'
    ? snapshot.capabilities[connectionType].available
    : true;
  if (connectionType === 'none' || !selectedTransportAvailable) {
    network.connected = false;
    network.linkStatus = false;
    network.internetReachable = false;
    if (!selectedTransportAvailable) network.connectionType = 'none';
    network.ipAddrs = undefined;
    network.externalIp = undefined;
    return;
  }
  if (!network.connected) {
    network.linkStatus = false;
    network.internetReachable = false;
  } else if (!network.linkStatus) {
    network.internetReachable = false;
  }
}

function cloneSnapshot(snapshot: WebDeviceEmulationSnapshot): WebDeviceEmulationSnapshot {
  const capabilities = {} as Record<DeviceCapabilityId, DeviceCapabilityStatus>;
  for (const capabilityId of DEVICE_CAPABILITY_IDS) {
    capabilities[capabilityId] = { ...snapshot.capabilities[capabilityId] };
  }
  return {
    ...snapshot,
    identity: { ...snapshot.identity },
    capabilities,
    runtime: cloneRuntime(snapshot.runtime),
  };
}

function cloneRuntime(runtime: WebDeviceEmulationSnapshot['runtime']): WebDeviceEmulationSnapshot['runtime'] {
  return {
    network: {
      ...runtime.network,
      ipAddrs: runtime.network.ipAddrs ? { ...runtime.network.ipAddrs } : undefined,
    },
    lifecycle: { ...runtime.lifecycle },
    accessibility: { ...runtime.accessibility },
    memory: { ...runtime.memory },
    output: { ...runtime.output },
  };
}

function cloneTrigger(trigger: WebDeviceEmulationTrigger): WebDeviceEmulationTrigger {
  if (trigger.type === 'input') return { type: 'input', parameters: { ...trigger.parameters } };
  return { ...trigger };
}

function requireProfile(profileId: string): WebDeviceEmulationProfile {
  const profile = getWebDeviceEmulationProfile(profileId);
  if (!profile) throw new Error(`Unknown web device emulation profile "${profileId}".`);
  return profile;
}

function assertProfileMatchesPreset(
  profile: WebDeviceEmulationProfile,
  presetId: string | undefined,
): void {
  if (!presetId) return;
  const expected = getWebDeviceEmulationProfileForPreset(presetId);
  if (expected.id !== profile.id) {
    throw new Error(`Device preset "${presetId}" requires emulation profile "${expected.id}", not "${profile.id}".`);
  }
}

function assertKnownPreset(requestedPresetId: string | undefined, canonicalPresetId: string | undefined): void {
  if (requestedPresetId !== undefined && canonicalPresetId === undefined) {
    throw new Error(`Unknown web device preset "${requestedPresetId}".`);
  }
}

function collectPatchPaths(patch: WebDeviceEmulationPatch): string[] {
  const paths: string[] = [];
  for (const key of Object.keys(patch.identity ?? {})) paths.push(`identity.${key}`);
  for (const key of Object.keys(patch.capabilities ?? {})) paths.push(`capabilities.${key}`);
  for (const [section, sectionPatch] of Object.entries(patch.runtime ?? {})) {
    if (!sectionPatch || typeof sectionPatch !== 'object') continue;
    for (const key of Object.keys(sectionPatch)) {
      paths.push(`runtime.${section}.${key}`);
    }
  }
  return paths;
}

function appendDerivedRuntimePaths(
  previous: WebDeviceEmulationSnapshot,
  current: WebDeviceEmulationSnapshot,
  paths: string[],
): void {
  const addWhenChanged = (section: keyof WebDeviceEmulationSnapshot['runtime']): void => {
    if (JSON.stringify(previous.runtime[section]) === JSON.stringify(current.runtime[section])) return;
    const path = `runtime.${section}`;
    if (!paths.some((candidate) => candidate === path || candidate.startsWith(`${path}.`))) {
      paths.push(path);
    }
  };

  addWhenChanged('network');
  addWhenChanged('lifecycle');
  addWhenChanged('accessibility');
  addWhenChanged('output');
}

function readCurrentPresetId(): string | undefined {
  try {
    return getCurrentWebLaunchParams().get('device') ?? undefined;
  } catch {
    return undefined;
  }
}
