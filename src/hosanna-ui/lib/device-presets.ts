import {
  DeviceLayoutOrientation,
  Expression,
  IHosannaInsets,
} from '@hs-src/hosanna-bridge-core/api';

/** Emulated operating system for a device preset. Values intentionally match PlatformOS strings. */
export type DevicePresetOs = 'roku';

export type DevicePresetFormFactor = 'tv';

/** Presentation-only picker grouping. It does not introduce an app/runtime form-factor taxonomy. */
export type DevicePreviewGroup = 'tv';
export type DevicePreviewKind = 'physical-device';
export type DevicePreviewTier = 'core' | 'extended';
export type DevicePreviewChromeKind = 'shared-svg';

export type DevicePresetScreenShape = 'rectangular';

export interface DevicePresetOrientationInsets {
  portrait: IHosannaInsets;
  landscape: IHosannaInsets;
}

export interface DevicePresetInsets {
  safeAreaInsets?: IHosannaInsets;
  interactionInsets?: IHosannaInsets;
}

export interface DevicePreset {
  id: string;
  label: string;
  expression: Expression;
  formFactor: DevicePresetFormFactor;
  os: DevicePresetOs;
  portraitWidth: number;
  portraitHeight: number;
  /**
   * Optional canonical renderer surface for platforms that render in one
   * coordinate space and scale that surface to a different output resolution.
   * TV presets keep the shared 1920x1080 authoring space while reporting their
   * real output size through portraitWidth/portraitHeight.
   */
  rendererPortraitWidth?: number;
  rendererPortraitHeight?: number;
  devicePixelRatio: number;
  touch: boolean;
  adapters: string;
  rotatable: boolean;
  /** Authored orientation used when the URL does not explicitly select one. */
  defaultOrientation?: DeviceLayoutOrientation;
  /** Development-only catalogue metadata used by the browser preview picker. */
  previewKind?: DevicePreviewKind;
  previewGroup?: DevicePreviewGroup;
  previewSubgroup?: string;
  previewSearchTerms?: readonly string[];
  previewTier?: DevicePreviewTier;
  /** Development-only foreground overlay artwork id. */
  previewChromeId?: string;
  /** Selects exact physical art, shared TV art, or parameterized browser-window chrome. */
  previewChromeKind?: DevicePreviewChromeKind;
  screenShape?: DevicePresetScreenShape;
  /** Logical T/R/B/L visual obstruction insets for each authored orientation. */
  safeAreaInsets?: DevicePresetOrientationInsets;
  /** Logical T/R/B/L control/gesture insets for each authored orientation. */
  interactionInsets?: DevicePresetOrientationInsets;
}

const ZERO_INSETS = insets(0, 0, 0, 0);
const TV_ZERO_INSETS = orientationInsets(ZERO_INSETS, ZERO_INSETS);

export const DEVICE_PRESETS: Record<string, DevicePreset> = {
  'rokusd': tv('rokusd', 'Roku SD', 'roku', 640, 360, 1, TV_ZERO_INSETS, 'roku', {
    tier: 'extended',
    searchTerms: ['480p', 'sd', 'scaled fhd'],
  }),
  'rokuhd': tv('rokuhd', 'Roku HD', 'roku', 1280, 720, 1, TV_ZERO_INSETS),
  'rokufhd': tv('rokufhd', 'Roku FHD', 'roku', 1920, 1080, 1, TV_ZERO_INSETS),
};

export function getDevicePreset(id: string | null | undefined): DevicePreset | undefined {
  if (!id) {
    return undefined;
  }
  const normalized = id.trim().toLowerCase();
  return DEVICE_PRESETS[normalized];
}

export function getPresetMetrics(
  preset: DevicePreset,
  orientation: DeviceLayoutOrientation | string
): { width: number; height: number; dpi: number } {
  const isLandscape = orientation === DeviceLayoutOrientation.Landscape;
  const width = isLandscape ? preset.portraitHeight : preset.portraitWidth;
  const height = isLandscape ? preset.portraitWidth : preset.portraitHeight;
  return {
    width,
    height,
    dpi: Math.round(width * preset.devicePixelRatio),
  };
}

/**
 * Logical coordinate surface used by the web renderer. Most presets render
 * directly in their advertised design size. TV profiles deliberately retain
 * the canonical FHD SceneGraph authoring surface and scale it to their actual
 * output size.
 */
export function getPresetRendererMetrics(
  preset: DevicePreset,
  orientation: DeviceLayoutOrientation | string,
): { width: number; height: number } {
  const isLandscape = orientation === DeviceLayoutOrientation.Landscape;
  const portraitWidth = preset.rendererPortraitWidth ?? preset.portraitWidth;
  const portraitHeight = preset.rendererPortraitHeight ?? preset.portraitHeight;
  return {
    width: isLandscape ? portraitHeight : portraitWidth,
    height: isLandscape ? portraitWidth : portraitHeight,
  };
}

export function getDevicePresetInsets(
  preset: DevicePreset,
  orientation: DeviceLayoutOrientation | string,
): DevicePresetInsets | undefined {
  const key = orientation === DeviceLayoutOrientation.Landscape ? 'landscape' : 'portrait';
  const safeAreaInsets = preset.safeAreaInsets?.[key];
  const authoredInteractionInsets = preset.interactionInsets?.[key];
  if (!safeAreaInsets && !authoredInteractionInsets) {
    return undefined;
  }
  const interactionInsets = authoredInteractionInsets ?? safeAreaInsets;
  return {
    safeAreaInsets: safeAreaInsets ? { ...safeAreaInsets } : undefined,
    interactionInsets: interactionInsets ? { ...interactionInsets } : undefined,
  };
}

export function resolveDevicePresetOrientation(
  raw: string | null | undefined,
  preset: DevicePreset
): DeviceLayoutOrientation {
  if (!preset.rotatable) {
    return getDevicePresetDefaultOrientation(preset);
  }
  if (raw === DeviceLayoutOrientation.Portrait || raw === DeviceLayoutOrientation.Landscape) {
    return raw;
  }
  return getDevicePresetDefaultOrientation(preset);
}

/** Compatibility fallback for consumer-authored presets created before orientation metadata existed. */
export function getDevicePresetDefaultOrientation(preset: DevicePreset): DeviceLayoutOrientation {
  if (preset.defaultOrientation) {
    return preset.defaultOrientation;
  }
  return DeviceLayoutOrientation.Landscape;
}

interface DevicePreviewOptions {
  kind?: DevicePreviewKind;
  group?: DevicePreviewGroup;
  subgroup?: string;
  searchTerms?: readonly string[];
  tier?: DevicePreviewTier;
  chromeId?: string;
  chromeKind?: DevicePreviewChromeKind;
  rotatable?: boolean;
  defaultOrientation?: DeviceLayoutOrientation;
  adapters?: string;
  /** Canonical logical renderer surface in the preset's default orientation. */
  rendererWidth?: number;
  rendererHeight?: number;
}

function tv(
  id: string,
  label: string,
  os: DevicePresetOs,
  width: number,
  height: number,
  devicePixelRatio: number,
  safeAreaInsets: DevicePresetOrientationInsets,
  adapters = 'roku',
  preview: DevicePreviewOptions = {},
): DevicePreset {
  return {
    id,
    label,
    expression: Expression.TV,
    formFactor: 'tv',
    os,
    portraitWidth: height,
    portraitHeight: width,
    rendererPortraitWidth: preview.rendererHeight ?? 1080,
    rendererPortraitHeight: preview.rendererWidth ?? 1920,
    devicePixelRatio,
    touch: false,
    adapters: preview.adapters ?? adapters,
    rotatable: false,
    defaultOrientation: DeviceLayoutOrientation.Landscape,
    previewKind: preview.kind ?? 'physical-device',
    previewGroup: preview.group ?? 'tv',
    previewSubgroup: preview.subgroup ?? os,
    previewSearchTerms: preview.searchTerms,
    previewTier: preview.tier ?? 'core',
    previewChromeId: preview.chromeId ?? 'tv-16x9',
    previewChromeKind: preview.chromeKind ?? 'shared-svg',
    screenShape: 'rectangular',
    safeAreaInsets,
    interactionInsets: safeAreaInsets,
  };
}

function insets(top: number, right: number, bottom: number, left: number): IHosannaInsets {
  return { top, right, bottom, left };
}

function orientationInsets(
  portrait: IHosannaInsets,
  landscape: IHosannaInsets,
): DevicePresetOrientationInsets {
  return { portrait, landscape };
}
