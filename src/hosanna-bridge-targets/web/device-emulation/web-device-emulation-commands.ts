// hs:exclude-from-platform roku
import {
  DEVICE_CAPABILITY_IDS,
  type WebDeviceEmulationPatch,
  type WebDeviceEmulationTrigger,
} from './web-device-emulation-types';

// Keep this event local to the browser process. It is deliberately not a
// RemoteDebug/MCP protocol command.
export const WEB_DEVICE_EMULATION_COMMAND_EVENT = 'hosanna:device-emulation-command';

export type WebDeviceEmulationCommand =
  | { type: 'applyProfile'; profileId: string; presetId?: string }
  | { type: 'patch'; patch: WebDeviceEmulationPatch }
  | { type: 'reset' }
  | { type: 'trigger'; trigger: WebDeviceEmulationTrigger };

export function dispatchWebDeviceEmulationCommand(
  command: WebDeviceEmulationCommand,
  target: EventTarget = globalThis,
): boolean {
  const parsed = parseWebDeviceEmulationCommand(command);
  if (!parsed) throw new TypeError('Invalid Hosanna web device emulation command.');
  if (typeof CustomEvent === 'undefined') {
    throw new Error('CustomEvent is not available on this web runtime.');
  }
  return target.dispatchEvent(new CustomEvent<WebDeviceEmulationCommand>(WEB_DEVICE_EMULATION_COMMAND_EVENT, {
    detail: parsed,
  }));
}

export function parseWebDeviceEmulationCommand(value: unknown): WebDeviceEmulationCommand | undefined {
  if (!isRecord(value) || typeof value.type !== 'string') return undefined;
  switch (value.type) {
    case 'applyProfile':
      if (!hasOnlyKeys(value, ['type', 'profileId', 'presetId']) ||
        !isNonEmptyString(value.profileId) || !isOptionalNonEmptyString(value.presetId)) return undefined;
      return value.presetId === undefined
        ? { type: 'applyProfile', profileId: value.profileId }
        : { type: 'applyProfile', profileId: value.profileId, presetId: value.presetId };
    case 'patch':
      return hasOnlyKeys(value, ['type', 'patch']) && isWebDeviceEmulationPatch(value.patch)
        ? { type: 'patch', patch: value.patch }
        : undefined;
    case 'reset':
      return Object.keys(value).every((key) => key === 'type') ? { type: 'reset' } : undefined;
    case 'trigger': {
      if (!hasOnlyKeys(value, ['type', 'trigger'])) return undefined;
      const trigger = parseTrigger(value.trigger);
      return trigger ? { type: 'trigger', trigger } : undefined;
    }
    default:
      return undefined;
  }
}

export function readWebDeviceEmulationCommandEvent(event: Event): WebDeviceEmulationCommand | undefined {
  if (event.type !== WEB_DEVICE_EMULATION_COMMAND_EVENT || !(event instanceof CustomEvent)) return undefined;
  return parseWebDeviceEmulationCommand(event.detail);
}

function isWebDeviceEmulationPatch(value: unknown): value is WebDeviceEmulationPatch {
  if (!isRecord(value) || !hasOnlyKeys(value, ['identity', 'capabilities', 'runtime'])) return false;
  if (!validObjectPatch(value.identity, {
    manufacturer: 'string', model: 'string', displayName: 'string', modelType: 'string', osVersion: 'string', locale: 'string', countryCode: 'string', timeZone: 'string', clockFormat: ['12hr', '24hr'],
  })) return false;
  if (value.capabilities !== undefined) {
    if (!isRecord(value.capabilities)) return false;
    for (const [id, status] of Object.entries(value.capabilities)) {
      if (!(DEVICE_CAPABILITY_IDS as readonly string[]).includes(id)) return false;
      if (typeof status === 'boolean') continue;
      if (!isRecord(status) || !hasOnlyKeys(status, ['available'])) return false;
      if (status.available !== undefined && typeof status.available !== 'boolean') return false;
    }
  }
  if (value.runtime !== undefined && !isRuntimePatch(value.runtime)) return false;
  return true;
}

function isRuntimePatch(value: unknown): boolean {
  if (!isRecord(value) || !hasOnlyKeys(value, [
    'network', 'lifecycle', 'accessibility', 'memory', 'output',
  ])) return false;
  if (!validObjectPatch(value.network, {
    connected: 'boolean', linkStatus: 'boolean', internetReachable: 'boolean', connectionType: ['wifi', 'ethernet', 'none', 'unknown'], ipAddrs: 'stringRecord', externalIp: 'string',
  })) return false;
  if (!validObjectPatch(value.lifecycle, { state: ['active', 'background', 'inactive', 'unknown'] })) return false;
  if (!validObjectPatch(value.accessibility, { screenReaderEnabled: 'boolean', captionsMode: ['Off', 'On', 'Instant replay'], reducedMotion: 'boolean' })) return false;
  if (!validObjectPatch(value.memory, { level: ['Normal', 'Low', 'Critical', 'Unknown'], usagePercent: 'percentage' })) return false;
  if (!validObjectPatch(value.output, { hdr: 'boolean', hdmiConnected: 'boolean' })) return false;
  return true;
}

function parseTrigger(value: unknown): WebDeviceEmulationTrigger | undefined {
  if (!isRecord(value) || typeof value.type !== 'string') return undefined;
  switch (value.type) {
    case 'memoryPressure':
      return hasOnlyKeys(value, ['type', 'level']) && ['Low', 'Critical'].includes(String(value.level))
        ? { type: 'memoryPressure', level: value.level as 'Low' | 'Critical' }
        : undefined;
    case 'input': {
      // The local equivalent of a decoded ECP /input query. Do not forward
      // objects, ports or browser events into an application.
      if (!hasOnlyKeys(value, ['type', 'parameters']) || !isRecord(value.parameters)) return undefined;
      const prototype = Object.getPrototypeOf(value.parameters);
      if (prototype && prototype !== Object.prototype) return undefined;
      const parameters: Record<string, string> = Object.create(null);
      for (const [name, item] of Object.entries(value.parameters)) {
        if (!name || typeof item !== 'string') return undefined;
        parameters[name] = item;
      }
      return { type: 'input', parameters };
    }
    case 'deepLink':
      return hasOnlyKeys(value, ['type', 'url', 'mediaType', 'contentId']) &&
        isNonEmptyString(value.url) && isNonEmptyString(value.mediaType) && isNonEmptyString(value.contentId)
        ? { type: 'deepLink', url: value.url, mediaType: value.mediaType, contentId: value.contentId }
        : undefined;
    default:
      return undefined;
  }
}

type PatchRule = 'boolean' | 'string' | 'stringRecord' | 'percentage' | 'normalizedNumber' | 'nonNegativeNumber' | readonly string[];

function validObjectPatch(value: unknown, rules: Record<string, PatchRule>): boolean {
  if (value === undefined) return true;
  if (!isRecord(value) || !hasOnlyKeys(value, Object.keys(rules))) return false;
  for (const [key, entry] of Object.entries(value)) {
    const rule = rules[key];
    if (Array.isArray(rule)) {
      if (typeof entry !== 'string' || !rule.includes(entry)) return false;
    } else if (rule === 'boolean') {
      if (typeof entry !== 'boolean') return false;
    } else if (rule === 'string') {
      if (typeof entry !== 'string') return false;
    } else if (rule === 'stringRecord') {
      if (!isRecord(entry) || Object.values(entry).some((item) => typeof item !== 'string')) return false;
    } else if (rule === 'percentage') {
      if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < 0 || entry > 100) return false;
    } else if (rule === 'normalizedNumber') {
      if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < 0 || entry > 1) return false;
    } else if (rule === 'nonNegativeNumber') {
      if (typeof entry !== 'number' || !Number.isFinite(entry) || entry < 0) return false;
    }
  }
  return true;
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isOptionalNonEmptyString(value: unknown): value is string | undefined {
  return value === undefined || isNonEmptyString(value);
}
