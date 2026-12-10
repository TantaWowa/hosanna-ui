// hs:exclude-from-platform roku
import { getDevicePreset, type DevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';
import rawCatalog from './web-device-emulation-profiles.json';
import {
  DEVICE_CAPABILITY_IDS,
  type DeviceCapabilityDefinition,
  type DeviceCapabilityId,
  type WebDeviceCaptionsMode,
  type WebDeviceEmulationConnectionType,
  type WebDeviceEmulationProfile,
  type WebDeviceEmulationRuntime,
  type WebDeviceMemoryLevel,
} from './web-device-emulation-types';

export interface WebDeviceEmulationProfileCatalog {
  schemaVersion: 1;
  defaultProfileId: string;
  profiles: readonly WebDeviceEmulationProfile[];
}

export const WEB_DEVICE_CAPABILITY_DEFINITIONS: readonly DeviceCapabilityDefinition[] = [
  capability('touch', 'Touch', 'Input', 'Direct touch input is available.', ['pointer', 'finger']),
  capability('mouse', 'Mouse', 'Input', 'Mouse or trackpad input is available.', ['pointer', 'trackpad']),
  capability('keyboard', 'On-screen keyboard', 'Input', 'Text input and an on-screen keyboard are available.', ['ime', 'soft keyboard']),
  capability('hardwareKeyboard', 'Hardware keyboard', 'Input', 'A physical keyboard is connected.', ['physical keyboard']),
  capability('remote', 'Remote control', 'Input', 'Directional remote input is available.', ['d-pad', 'tv remote']),
  capability('gamepad', 'Gamepad', 'Input', 'Game-controller input is available.', ['controller', 'joystick']),
  capability('wifi', 'Wi-Fi', 'Connectivity', 'Wi-Fi networking is supported.', ['wlan', 'network']),
  capability('ethernet', 'Ethernet', 'Connectivity', 'Wired networking is supported.', ['wired', 'lan']),
  capability('screenReader', 'Screen reader', 'Accessibility', 'Roku audio guide is supported.', ['audio guide']),
  capability('captions', 'Captions', 'Accessibility', 'System caption preferences are supported.', ['subtitles', 'closed captions']),
  capability('reducedMotion', 'Reduced motion', 'Accessibility', 'The reduced-motion preference is supported.', ['animation']),
  capability('memoryPressure', 'Memory pressure', 'System', 'Low and critical memory callbacks are supported.', ['low memory', 'critical memory']),
  capability('deepLinks', 'Deep links', 'Services', 'Cold and warm application links are supported.', ['url', 'app link', 'universal link']),
  capability('hdr', 'HDR output', 'Output', 'High dynamic range output is available.', ['dolby vision', 'hlg']),
  capability('hdmi', 'HDMI output', 'Output', 'An HDMI output path is available.', ['hdcp', 'external display']),
];

export const WEB_DEVICE_EMULATION_PROFILE_CATALOG = /* @__PURE__ */ validateWebDeviceEmulationProfileCatalog(rawCatalog);
export const WEB_DEVICE_EMULATION_PROFILES = WEB_DEVICE_EMULATION_PROFILE_CATALOG.profiles;

let profileById: Map<string, WebDeviceEmulationProfile> | undefined;

export function getWebDeviceEmulationProfile(profileId: string | null | undefined): WebDeviceEmulationProfile | undefined {
  return profileId ? getProfileById().get(profileId) : undefined;
}

export function getDefaultWebDeviceEmulationProfile(): WebDeviceEmulationProfile {
  return getProfileById().get(WEB_DEVICE_EMULATION_PROFILE_CATALOG.defaultProfileId)!;
}

function getProfileById(): Map<string, WebDeviceEmulationProfile> {
  if (!profileById) {
    profileById = new Map(WEB_DEVICE_EMULATION_PROFILES.map((profile) => [profile.id, profile]));
  }
  return profileById;
}

export function getWebDeviceEmulationProfileForPreset(
  presetId: string | null | undefined,
): WebDeviceEmulationProfile {
  const preset = getDevicePreset(presetId);
  if (!preset) {
    return getDefaultWebDeviceEmulationProfile();
  }
  return WEB_DEVICE_EMULATION_PROFILES.find((profile) => profileMatchesPreset(profile, preset))
    ?? getDefaultWebDeviceEmulationProfile();
}

export function validateWebDeviceEmulationProfileCatalog(value: unknown): WebDeviceEmulationProfileCatalog {
  const catalog = expectRecord(value, 'device emulation profile catalog');
  if (catalog.schemaVersion !== 1) {
    throw new Error('Device emulation profile catalog schemaVersion must be 1.');
  }
  const defaultProfileId = expectNonEmptyString(catalog.defaultProfileId, 'defaultProfileId');
  if (!Array.isArray(catalog.profiles) || catalog.profiles.length === 0) {
    throw new Error('Device emulation profile catalog must contain at least one profile.');
  }

  const ids = new Set<string>();
  const profiles = catalog.profiles.map((profile, index) => validateProfile(profile, index, ids));
  if (!ids.has(defaultProfileId)) {
    throw new Error(`Device emulation default profile "${defaultProfileId}" does not exist.`);
  }
  return { schemaVersion: 1, defaultProfileId, profiles };
}

function profileMatchesPreset(profile: WebDeviceEmulationProfile, preset: DevicePreset): boolean {
  const match = profile.match;
  if (match.presetIds?.includes(preset.id)) return true;
  if (match.presetIds && match.presetIds.length > 0) return false;
  if (match.os && !match.os.includes(preset.os)) return false;
  if (match.formFactors && !match.formFactors.includes(preset.formFactor)) return false;
  if (match.previewGroups && !match.previewGroups.includes(preset.previewGroup ?? 'other')) return false;
  return Boolean(match.os?.length || match.formFactors?.length || match.previewGroups?.length);
}

function validateProfile(value: unknown, index: number, ids: Set<string>): WebDeviceEmulationProfile {
  const path = `profiles[${index}]`;
  const profile = expectRecord(value, path);
  const id = expectNonEmptyString(profile.id, `${path}.id`);
  if (ids.has(id)) throw new Error(`Duplicate device emulation profile id "${id}".`);
  ids.add(id);
  const match = validateMatch(profile.match, `${path}.match`);
  const identity = validateIdentity(profile.identity, `${path}.identity`);
  const supportedRecord = expectRecord(profile.supported, `${path}.supported`);
  const supported: Partial<Record<DeviceCapabilityId, boolean>> = {};
  for (const [capabilityId, enabled] of Object.entries(supportedRecord)) {
    if (!isDeviceCapabilityId(capabilityId)) {
      throw new Error(`${path}.supported contains unknown capability "${capabilityId}".`);
    }
    if (typeof enabled !== 'boolean') {
      throw new Error(`${path}.supported.${capabilityId} must be a boolean.`);
    }
    supported[capabilityId] = enabled;
  }

  return {
    id,
    label: expectNonEmptyString(profile.label, `${path}.label`),
    description: expectNonEmptyString(profile.description, `${path}.description`),
    match,
    identity,
    supported,
    runtime: validateRuntime(profile.runtime, `${path}.runtime`),
  };
}

function validateMatch(value: unknown, path: string): WebDeviceEmulationProfile['match'] {
  const match = expectRecord(value, path);
  const result = {
    presetIds: readOptionalStringArray(match.presetIds, `${path}.presetIds`),
    os: readOptionalStringArray(match.os, `${path}.os`),
    formFactors: readOptionalStringArray(match.formFactors, `${path}.formFactors`),
    previewGroups: readOptionalStringArray(match.previewGroups, `${path}.previewGroups`),
  };
  if (!result.presetIds?.length && !result.os?.length && !result.formFactors?.length && !result.previewGroups?.length) {
    throw new Error(`${path} must select at least one preset or device class.`);
  }
  return result;
}

function validateIdentity(value: unknown, path: string): WebDeviceEmulationProfile['identity'] {
  const identity = expectRecord(value, path);
  const clockFormat = identity.clockFormat;
  if (clockFormat !== '12hr' && clockFormat !== '24hr') {
    throw new Error(`${path}.clockFormat must be "12hr" or "24hr".`);
  }
  return {
    manufacturer: readOptionalString(identity.manufacturer, `${path}.manufacturer`),
    model: expectNonEmptyString(identity.model, `${path}.model`),
    displayName: expectNonEmptyString(identity.displayName, `${path}.displayName`),
    modelType: expectNonEmptyString(identity.modelType, `${path}.modelType`),
    osVersion: expectNonEmptyString(identity.osVersion, `${path}.osVersion`),
    locale: expectNonEmptyString(identity.locale, `${path}.locale`),
    countryCode: expectNonEmptyString(identity.countryCode, `${path}.countryCode`),
    timeZone: expectNonEmptyString(identity.timeZone, `${path}.timeZone`),
    clockFormat,
  };
}

function validateRuntime(value: unknown, path: string): WebDeviceEmulationRuntime {
  const runtime = expectRecord(value, path);
  const network = expectRecord(runtime.network, `${path}.network`);
  const lifecycle = expectRecord(runtime.lifecycle, `${path}.lifecycle`);
  const accessibility = expectRecord(runtime.accessibility, `${path}.accessibility`);
  const memory = expectRecord(runtime.memory, `${path}.memory`);
  const output = expectRecord(runtime.output, `${path}.output`);

  const connectionType = expectOneOf<WebDeviceEmulationConnectionType>(network.connectionType, ['wifi', 'ethernet', 'none', 'unknown'], `${path}.network.connectionType`);
  const lifecycleState = expectOneOf(lifecycle.state, ['active', 'background', 'inactive', 'unknown'] as const, `${path}.lifecycle.state`);
  const captionsMode = expectOneOf<WebDeviceCaptionsMode>(accessibility.captionsMode, ['Off', 'On', 'Instant replay'], `${path}.accessibility.captionsMode`);
  const memoryLevel = expectOneOf<WebDeviceMemoryLevel>(memory.level, ['Normal', 'Low', 'Critical', 'Unknown'], `${path}.memory.level`);

  return {
    network: {
      connected: expectBoolean(network.connected, `${path}.network.connected`),
      linkStatus: expectBoolean(network.linkStatus, `${path}.network.linkStatus`),
      internetReachable: expectBoolean(network.internetReachable, `${path}.network.internetReachable`),
      connectionType,
      ipAddrs: readOptionalStringRecord(network.ipAddrs, `${path}.network.ipAddrs`),
      externalIp: readOptionalString(network.externalIp, `${path}.network.externalIp`),
    },
    lifecycle: {
      state: lifecycleState,
    },
    accessibility: {
      screenReaderEnabled: expectBoolean(accessibility.screenReaderEnabled, `${path}.accessibility.screenReaderEnabled`),
      captionsMode,
      reducedMotion: expectBoolean(accessibility.reducedMotion, `${path}.accessibility.reducedMotion`),
    },
    memory: {
      level: memoryLevel,
      usagePercent: readOptionalPercentage(memory.usagePercent, `${path}.memory.usagePercent`),
    },
    output: {
      hdr: expectBoolean(output.hdr, `${path}.output.hdr`),
      hdmiConnected: expectBoolean(output.hdmiConnected, `${path}.output.hdmiConnected`),
    },
  };
}

function capability(
  id: DeviceCapabilityId,
  label: string,
  group: DeviceCapabilityDefinition['group'],
  description: string,
  keywords: readonly string[],
): DeviceCapabilityDefinition {
  return { id, label, group, description, keywords, control: 'toggle' };
}

function isDeviceCapabilityId(value: string): value is DeviceCapabilityId {
  return (DEVICE_CAPABILITY_IDS as readonly string[]).includes(value);
}

function expectRecord(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${path} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function expectNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${path} must be a non-empty string.`);
  return value;
}

function readOptionalString(value: unknown, path: string): string | undefined {
  if (value === undefined) return undefined;
  return expectNonEmptyString(value, path);
}

function readOptionalStringArray(value: unknown, path: string): readonly string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.trim() === '')) {
    throw new Error(`${path} must be an array of non-empty strings.`);
  }
  return [...value];
}

function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`${path} must be a boolean.`);
  return value;
}

function expectNonNegativeNumber(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be a non-negative finite number.`);
  }
  return value;
}

function readOptionalPercentage(value: unknown, path: string): number | undefined {
  if (value === undefined) return undefined;
  const number = expectNonNegativeNumber(value, path);
  if (number > 100) throw new Error(`${path} must not exceed 100.`);
  return number;
}

function readOptionalStringRecord(value: unknown, path: string): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  const record = expectRecord(value, path);
  for (const [key, entry] of Object.entries(record)) {
    if (key.trim() === '' || typeof entry !== 'string') throw new Error(`${path} must contain string keys and values.`);
  }
  return record as Record<string, string>;
}

function expectOneOf<T extends string>(value: unknown, options: readonly T[], path: string): T {
  if (typeof value !== 'string' || !(options as readonly string[]).includes(value)) {
    throw new Error(`${path} must be one of: ${options.join(', ')}.`);
  }
  return value as T;
}
