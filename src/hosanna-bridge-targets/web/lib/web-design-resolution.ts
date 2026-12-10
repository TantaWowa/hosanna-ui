// hs:exclude-from-platform roku
import {
  DeviceLayoutOrientation,
  HOSANNA_DEFAULT_DESIGN_HEIGHT,
  HOSANNA_DEFAULT_DESIGN_WIDTH,
} from '@hs-src/hosanna-bridge-core/api';
import {
  getDevicePreset,
  getPresetMetrics,
  getPresetRendererMetrics,
  resolveDevicePresetOrientation,
} from '@hs-src/hosanna-ui/lib/device-presets';

let _cachedDpiScale: number | undefined;

/**
 * Reads Hosanna web design width/height from {@link GetGlobalAA} (set by URL bootstrap), or defaults.
 */
export function getWebDesignWidthFromGlobalAa(): number {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const w = globalAA.__hs_design_width;
  if (typeof w === 'number' && w > 0) {
    return w;
  }
  return HOSANNA_DEFAULT_DESIGN_WIDTH;
}

/**
 * Reads Hosanna web design width/height from {@link GetGlobalAA} (set by URL bootstrap), or defaults.
 */
export function getWebDesignHeightFromGlobalAa(): number {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const h = globalAA.__hs_design_height;
  if (typeof h === 'number' && h > 0) {
    return h;
  }
  return HOSANNA_DEFAULT_DESIGN_HEIGHT;
}

/**
 * Returns the logical coordinate width rendered inside the web stage. This is
 * normally the advertised design width. TV previews are the exception: they
 * render the canonical FHD SceneGraph surface and scale it to the selected
 * output resolution.
 */
export function getWebRendererDesignWidthFromGlobalAa(): number {
  return getWebRendererDesignMetricsFromGlobalAa().width;
}

/** See {@link getWebRendererDesignWidthFromGlobalAa}. */
export function getWebRendererDesignHeightFromGlobalAa(): number {
  return getWebRendererDesignMetricsFromGlobalAa().height;
}

/** Returns both renderer axes while resolving the active preset only once. */
export function getWebRendererDesignMetricsFromGlobalAa(): { width: number; height: number } {
  return getMatchingPresetRendererMetrics() ?? {
    width: getWebDesignWidthFromGlobalAa(),
    height: getWebDesignHeightFromGlobalAa(),
  };
}

/**
 * When true (both width and height were set via URL), WebSGScene caps uniform CSS scale at 1 to avoid
 * upscaling a smaller design surface to fill the viewport.
 */
export function getWebCapSceneScaleAtOneFromGlobalAa(): boolean {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  return globalAA.__hs_web_cap_scene_scale_at_one === true;
}

/**
 * DPI scale factor for the web renderer. 1 point = 1 pixel at 1920 design width.
 * `?dpi=3840` on a 1920-point design yields scale 2.0 (4K output).
 * Defaults to 1.0 (no scaling). The result is cached after first read.
 */
export function getWebDpiScaleFromGlobalAa(): number {
  if (_cachedDpiScale !== undefined) {
    return _cachedDpiScale;
  }
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const v = globalAA.__hs_dpi_scale;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
    _cachedDpiScale = v;
    return v;
  }
  _cachedDpiScale = 1;
  return 1;
}

/**
 * Clears the cached DPI scale so that subsequent calls to {@link getWebDpiScaleFromGlobalAa}
 * re-read from GetGlobalAA. Used by runtime device/orientation changes and tests.
 */
export function _resetCachedDpiScale(): void {
  _cachedDpiScale = undefined;
}

/**
 * Stage offset in CSS viewport pixels (`?x=` / `?y=`). Defaults to 0.
 * This positions the fixed web stage in the browser viewport and is intentionally not DPI-scaled.
 */
export function getWebDesignOffsetXFromGlobalAa(): number {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const v = globalAA.__hs_design_offset_x;
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v;
  }
  return 0;
}

/**
 * Stage offset in CSS viewport pixels (`?x=` / `?y=`). Defaults to 0.
 * This positions the fixed web stage in the browser viewport and is intentionally not DPI-scaled.
 */
export function getWebDesignOffsetYFromGlobalAa(): number {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const v = globalAA.__hs_design_offset_y;
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v;
  }
  return 0;
}

/**
 * True when an explicit `?x=` offset was provided (the URL bootstrap deletes the global when absent).
 * Lets the scene distinguish "place at 0" from "no preference — center me".
 */
export function hasExplicitWebDesignOffsetX(): boolean {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const v = globalAA.__hs_design_offset_x;
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * True when an explicit `?y=` offset was provided (the URL bootstrap deletes the global when absent).
 */
export function hasExplicitWebDesignOffsetY(): boolean {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const v = globalAA.__hs_design_offset_y;
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Converts browser client coordinates into Hosanna design-space coordinates.
 *
 * WebSGScene can apply both DPI sizing and CSS transforms to the scene div. View bounds and
 * debugger hit testing are expressed in design points, so pointer adapters must normalize browser
 * pixels through the rendered scene rect before hit testing or dispatching pointer deltas.
 */
export function getWebSceneDesignCoordinates(
  sceneDiv: HTMLDivElement,
  clientX: number,
  clientY: number
): { x: number; y: number } {
  const { scaleX, scaleY, rect } = getWebSceneDesignScale(sceneDiv);

  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export function getWebSceneDesignScale(sceneDiv: HTMLDivElement): {
  scaleX: number;
  scaleY: number;
  rect: DOMRect;
} {
  const rect = sceneDiv.getBoundingClientRect();
  const rendererDesign = getWebRendererDesignMetricsFromGlobalAa();
  return {
    scaleX: rect.width > 0 ? rendererDesign.width / rect.width : 1,
    scaleY: rect.height > 0 ? rendererDesign.height / rect.height : 1,
    rect,
  };
}

function getMatchingPresetRendererMetrics(): { width: number; height: number } | undefined {
  const globalAA = GetGlobalAA() as Record<string, unknown>;
  const rawPreset = globalAA.__hs_device_preset;
  const preset = typeof rawPreset === 'string' ? getDevicePreset(rawPreset) : undefined;
  if (!preset || preset.rendererPortraitWidth === undefined || preset.rendererPortraitHeight === undefined) {
    return undefined;
  }
  const rawOrientation = globalAA.__hs_device_orientation;
  const orientation = resolveDevicePresetOrientation(
    typeof rawOrientation === 'string' ? rawOrientation : DeviceLayoutOrientation.Landscape,
    preset,
  );
  const output = getPresetMetrics(preset, orientation);
  if (
    output.width !== getWebDesignWidthFromGlobalAa() ||
    output.height !== getWebDesignHeightFromGlobalAa()
  ) {
    return undefined;
  }
  return getPresetRendererMetrics(preset, orientation);
}

export function getWebSceneDesignDelta(
  sceneDiv: HTMLDivElement,
  deltaX: number,
  deltaY: number
): { deltaX: number; deltaY: number } {
  const { scaleX, scaleY } = getWebSceneDesignScale(sceneDiv);
  return {
    deltaX: deltaX * scaleX,
    deltaY: deltaY * scaleY,
  };
}
