import { DevicePreset, DEVICE_PRESETS, getDevicePreset, getPresetMetrics, getPresetRendererMetrics, resolveDevicePresetOrientation } from '@hs-src/hosanna-ui/lib/device-presets';

export type WebDevicePreset = DevicePreset;
export type WebDeviceChromeMode = 'auto' | 'on' | 'off';
export const WEB_DEVICE_PRESETS = DEVICE_PRESETS;
export const WEB_DEVICE_PRESET_LIST: readonly WebDevicePreset[] = Object.values(DEVICE_PRESETS);
export const getWebDevicePreset = getDevicePreset;
export { getPresetMetrics };

const warnedInvalidDeviceChromeValues = new Set<string>();

export function applyWebDevicePresetToParams(params: URLSearchParams): void {
  applyDisplayAliases(params);
  const deviceId = params.get('device');
  if (!deviceId) {
    return;
  }
  const preset = getWebDevicePreset(deviceId);
  if (!preset) {
    console.warn(`Unknown Hosanna web device preset "${deviceId}".`);
    return;
  }

  const orientation = resolvePresetOrientation(params, preset);
  const outputMetrics = getPresetMetrics(preset, orientation);
  const designMetrics = getPresetRendererMetrics(preset, orientation);
  params.set('expression', preset.expression);
  params.set('os', preset.os);
  params.set('orientation', orientation);
  setDefaultParam(params, 'designWidth', String(designMetrics.width));
  setDefaultParam(params, 'designHeight', String(designMetrics.height));
  setDefaultParam(params, 'dpi', String(outputMetrics.dpi));
  setDefaultParam(params, 'adapters', preset.adapters);
}

export function resolvePresetOrientation(params: URLSearchParams, preset: WebDevicePreset) {
  return resolveDevicePresetOrientation(params.get('orientation'), preset);
}

export function getWebDeviceChromeMode(
  params: URLSearchParams,
  isDevelopment: boolean,
): WebDeviceChromeMode {
  if (!isDevelopment) {
    return 'off';
  }
  const raw = params.get('deviceChrome');
  if (raw === null) {
    return 'auto';
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'auto' || normalized === 'on' || normalized === 'off') {
    return normalized;
  }
  if (!warnedInvalidDeviceChromeValues.has(raw)) {
    warnedInvalidDeviceChromeValues.add(raw);
    console.warn(`Invalid Hosanna web deviceChrome value "${raw}"; using "auto".`);
  }
  return 'auto';
}

/**
 * Builds the reload URL used by the development device picker. Only the raw
 * `device` value changes; explicit adapters, app arguments, path, and hash are
 * retained verbatim by the URL model. Derived preset parameters are left for
 * the next Hosanna bootstrap to resolve.
 */
export function buildWebDevicePresetSelectionUrl(
  currentHref: string,
  deviceId: string,
): string {
  const preset = getWebDevicePreset(deviceId);
  if (!preset) {
    throw new Error(`Unknown Hosanna web device preset "${deviceId}".`);
  }
  const url = new URL(currentHref);
  url.searchParams.set('device', preset.id);
  return url.href;
}

export function isWebDevicePresetGeometryMatch(
  params: URLSearchParams,
  preset: WebDevicePreset,
): boolean {
  const orientation = resolvePresetOrientation(params, preset);
  const designMetrics = getPresetRendererMetrics(preset, orientation);
  return readPositiveNumber(params.get('designWidth')) === designMetrics.width &&
    readPositiveNumber(params.get('designHeight')) === designMetrics.height;
}

export function shouldEnableWebDeviceChrome(
  params: URLSearchParams,
  isDevelopment: boolean,
): boolean {
  if (getWebDeviceChromeMode(params, isDevelopment) === 'off') {
    return false;
  }
  const preset = getWebDevicePreset(params.get('device'));
  return preset?.previewChromeId !== undefined &&
    isWebDevicePresetGeometryMatch(params, preset);
}

/** Test-only reset for warn-once behavior. */
export function _resetWebDeviceChromeWarnings(): void {
  warnedInvalidDeviceChromeValues.clear();
}

function applyDisplayAliases(params: URLSearchParams): void {
  setAliasParam(params, 'displayWidth', 'designWidth');
  setAliasParam(params, 'displayHeight', 'designHeight');
}

function setAliasParam(params: URLSearchParams, alias: string, canonical: string): void {
  if (!params.has(canonical) && params.has(alias)) {
    const value = params.get(alias);
    if (value !== null) {
      params.set(canonical, value);
    }
  }
}

function setDefaultParam(params: URLSearchParams, key: string, value: string): void {
  if (!params.has(key)) {
    params.set(key, value);
  }
}

function readPositiveNumber(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') {
    return undefined;
  }
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}
