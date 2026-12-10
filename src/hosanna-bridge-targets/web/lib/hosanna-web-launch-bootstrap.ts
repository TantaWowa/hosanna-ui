// hs:exclude-from-platform roku
/* eslint-disable no-console */
import {
  DeviceLayoutOrientation,
  Expression,
  HOSANNA_DEFAULT_DESIGN_HEIGHT,
  HOSANNA_DEFAULT_DESIGN_WIDTH,
} from '@hs-src/hosanna-bridge-core/api';
import { JsonData } from '@hs-src/hosanna-ui/async/AsyncApi';
import { applyWebDevicePresetToParams } from './web-device-presets';
import {
  _resetCachedDpiScale,
  getWebRendererDesignWidthFromGlobalAa,
} from './web-design-resolution';

const MAX_DESIGN_DIMENSION = 7680;
const MAX_STAGE_OFFSET = 16384;
export type HosannaWebFrameworkQueryDisposition = 'internal' | 'forward';

const HOSANNA_WEB_INTERNAL_QUERY_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'contentId',
  'contentID',
  'contentid',
  'mediaType',
  'MediaType',
  'mediatype',
  'm',
  'env',
  'logLevel',
  'noTrace',
  'noDebug',
  'noInfo',
  'noLog',
  'noWarn',
  'noError',
  'noDebugHover',
  'inputDebug',
  'inputAdapterDebug',
  'x',
  'y',
  'debugAppName',
  'hosannaAppName',
  'textToSpeech',
  'deviceChrome',
  'devicePreview',
]);

const HOSANNA_WEB_FORWARD_QUERY_KEYS = new Set([
  'adapters',
  'designHeight',
  'designWidth',
  'device',
  'displayHeight',
  'displayWidth',
  'dpi',
  'expression',
  'formFactor',
  'height',
  'orientation',
  'os',
  'showRemoteOverlay',
  'showFpsOverlay',
  'touch',
  'width',
]);

function parseSignedStageOffset(raw: string | null): number | undefined {
  if (raw === null || raw === '') {
    return undefined;
  }
  const t = raw.trim();
  if (t === '') {
    return undefined;
  }
  const n = Number(t);
  if (!Number.isFinite(n)) {
    return undefined;
  }
  const rounded = Math.round(n);
  if (rounded > MAX_STAGE_OFFSET) {
    return MAX_STAGE_OFFSET;
  }
  if (rounded < -MAX_STAGE_OFFSET) {
    return -MAX_STAGE_OFFSET;
  }
  return rounded;
}

function parsePositiveDesignInt(raw: string | null): number | undefined {
  if (raw === null || raw === '') {
    return undefined;
  }
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n <= 0) {
    return undefined;
  }
  if (n > MAX_DESIGN_DIMENSION) {
    return MAX_DESIGN_DIMENSION;
  }
  return n;
}

function getGlobalAaRecord(): Record<string, unknown> | undefined {
  const getAa = (globalThis as Record<string, unknown>).GetGlobalAA;
  if (typeof getAa === 'function') {
    return getAa() as Record<string, unknown>;
  }
  return undefined;
}

/**
 * Query parameters:
 * - env=dev|qa|prod (default: dev)
 */
export function applyEnvironmentFromUrl(params: URLSearchParams): void {
  const env = params.get('env')?.toLowerCase();

  if (env === 'prod') {
    (globalThis as JsonData).IS_PRODUCTION = true;
    (globalThis as JsonData).IS_QA = false;
  } else if (env === 'qa') {
    (globalThis as JsonData).IS_PRODUCTION = false;
    (globalThis as JsonData).IS_QA = true;
  } else {
    (globalThis as JsonData).IS_PRODUCTION = false;
    (globalThis as JsonData).IS_QA = false;
  }

  console.info(`Environment configured: ${env || 'dev'}`);
}

export type HosannaWebLoggingOptions = {
  /**
   * When true, `logLevel=off|none` sets `globalThis.__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD`.
   * When false/omitted (framework default), that flag is not used.
   */
  suppressRemoteConsoleForwardWhenLogLevelOff?: boolean;
};

/**
 * Configures console logging based on URL query parameters.
 *
 * Query parameters:
 * - logLevel=off|error|warn|info|all (default: all)
 * - noTrace=true (disables console.trace)
 * - noDebug=true (disables console.debug)
 * - noInfo=true (disables console.info)
 * - noLog=true (disables console.log)
 * - noWarn=true (disables console.warn)
 * - noError=true (disables console.error)
 */
export function applyLoggingFromUrl(params: URLSearchParams, options?: HosannaWebLoggingOptions): void {
  const logLevel = params.get('logLevel')?.toLowerCase();

  const noTrace = params.get('noTrace') === 'true';
  const noDebug = params.get('noDebug') === 'true';
  const noInfo = params.get('noInfo') === 'true';
  const noLog = params.get('noLog') === 'true';
  const noWarn = params.get('noWarn') === 'true';
  const noError = params.get('noError') === 'true';

  const suppressOpt = options?.suppressRemoteConsoleForwardWhenLogLevelOff === true;
  if (suppressOpt) {
    if (logLevel === 'off' || logLevel === 'none') {
      (globalThis as Record<string, unknown>).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD = true;
    } else {
      delete (globalThis as Record<string, unknown>).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD;
    }
  }

  if (logLevel) {
    switch (logLevel) {
      case 'off':
      case 'none':
        console.log = () => { };
        console.info = () => { };
        console.warn = () => { };
        console.error = () => { };
        console.trace = () => { };
        console.debug = () => { };
        break;
      case 'error':
        console.log = () => { };
        console.info = () => { };
        console.warn = () => { };
        console.trace = () => { };
        console.debug = () => { };
        break;
      case 'warn':
        console.log = () => { };
        console.info = () => { };
        console.trace = () => { };
        console.debug = () => { };
        break;
      case 'trace':
        break;
      case 'debug':
        console.trace = () => { };
        break;
      case 'all':
        break;
      case 'info':
      default:
        console.log = () => { };
        console.trace = () => { };
        console.debug = () => { };
        break;
    }
  } else {
    if (suppressOpt) {
      delete (globalThis as Record<string, unknown>).__HS_SUPPRESS_REMOTE_CONSOLE_FORWARD;
    }
    console.log = () => { };
    console.trace = () => { };
    console.debug = () => { };
  }

  if (noTrace) console.trace = () => { };
  if (noDebug) console.debug = () => { };
  if (noInfo) console.info = () => { };
  if (noLog) console.log = () => { };
  if (noWarn) console.warn = () => { };
  if (noError) console.error = () => { };
}

export type HosannaWebLaunchBeforeOptions = HosannaWebLoggingOptions & {
  /**
   * When true, runs logging before environment. When false/omitted, environment runs first (hosanna-ui default).
   */
  loggingBeforeEnvironment?: boolean;
};

/**
 * Environment + logging only (safe before `addWebGlobals()`). Order depends on {@link HosannaWebLaunchBeforeOptions.loggingBeforeEnvironment}.
 */
export function applyHosannaWebLaunchBeforeAddWebGlobals(
  search: string | URLSearchParams,
  options?: HosannaWebLaunchBeforeOptions
): void {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const loggingFirst = options?.loggingBeforeEnvironment === true;
  if (loggingFirst) {
    applyLoggingFromUrl(params, options);
    applyEnvironmentFromUrl(params);
  } else {
    applyEnvironmentFromUrl(params);
    applyLoggingFromUrl(params, options);
  }
}

export function getHosannaWebLaunchSearch(search: string | URLSearchParams): URLSearchParams {
  const params = typeof search === 'string'
    ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    : new URLSearchParams(search);
  applyMinimalLaunchShortcut(params);
  applyWebDevicePresetToParams(params);
  params.set('expression', 'tv');
  params.set('os', 'roku');
  params.set('orientation', DeviceLayoutOrientation.Landscape);
  return params;
}

/**
 * Classifies framework-owned web query keys for consumer launch-argument
 * builders. Internal keys stay in the browser host; forward keys retain their
 * raw string value in app launch args; unknown keys remain app-owned.
 */
export function getHosannaWebFrameworkQueryDisposition(
  key: string,
): HosannaWebFrameworkQueryDisposition | undefined {
  if (HOSANNA_WEB_INTERNAL_QUERY_KEYS.has(key)) {
    return 'internal';
  }
  if (HOSANNA_WEB_FORWARD_QUERY_KEYS.has(key)) {
    return 'forward';
  }
  return undefined;
}

function applyMinimalLaunchShortcut(params: URLSearchParams): void {
  const mode = params.get('m')?.toLowerCase();
  if (mode !== '1' && mode !== 'true') {
    return;
  }
  setDefaultParam(params, 'showRemoteOverlay', '1');
  setDefaultParam(params, 'logLevel', 'off');
  setDefaultParam(params, 'defaultSpringboardRig', 'f');
}

function setDefaultParam(params: URLSearchParams, key: string, value: string): void {
  if (!params.has(key)) {
    params.set(key, value);
  }
}

/**
 * Sets GetGlobalAA().__hs_expression before BaseApp mounts the web scene so
 * the Roku simulator mounts its TV SceneGraph surface.
 */
export function applyExpressionFromUrl(_params: URLSearchParams): void {
  const globalAA = getGlobalAaRecord();
  if (globalAA === undefined) {
    console.warn('Hosanna: GetGlobalAA is not available yet; expression URL override was skipped. Call after addWebGlobals().');
    return;
  }
  globalAA.__hs_expression = Expression.TV;
}

/**
 * Remote debugger display name / assign-port id (web only).
 * Sets globalThis.__VITE_HOSANNA_APP_NAME (see RemoteDebugClient.configure).
 *
 * Query parameters (first non-empty wins):
 * - debugAppName=My+Label
 * - hosannaAppName=My+Label (alias)
 */
export function applyRemoteDebugAppNameFromUrl(params: URLSearchParams): void {
  const raw = params.get('debugAppName') || params.get('hosannaAppName');
  if (raw !== null && raw.trim() !== '') {
    (globalThis as Record<string, unknown>).__VITE_HOSANNA_APP_NAME = raw.trim();
  }
}

/**
 * Design surface size + orientation for WebSGScene and BaseHosannaDevice.
 *
 * Query parameters:
 * - designWidth= / designHeight= (preferred), or width= / height= when design* omitted
 * The Roku simulator keeps landscape orientation.
 * - x= / y= — CSS viewport pixel offset of the fixed stage (`position: fixed`). These values position
 *   the stage in the browser viewport and are intentionally not multiplied by `dpiScale`.
 */
export function applyDesignResolutionFromUrl(params: URLSearchParams): void {
  const wFromDesign = parsePositiveDesignInt(params.get('designWidth'));
  const wFromLegacy = parsePositiveDesignInt(params.get('width'));
  const hFromDesign = parsePositiveDesignInt(params.get('designHeight'));
  const hFromLegacy = parsePositiveDesignInt(params.get('height'));

  const widthAxisExplicit = wFromDesign !== undefined || wFromLegacy !== undefined;
  const heightAxisExplicit = hFromDesign !== undefined || hFromLegacy !== undefined;

  let w = wFromDesign !== undefined ? wFromDesign : wFromLegacy;
  let h = hFromDesign !== undefined ? hFromDesign : hFromLegacy;
  if (w === undefined) {
    w = HOSANNA_DEFAULT_DESIGN_WIDTH;
  }
  if (h === undefined) {
    h = HOSANNA_DEFAULT_DESIGN_HEIGHT;
  }

  const orientation = DeviceLayoutOrientation.Landscape;
  if (h > w) {
    const previousWidth = w;
    w = h;
    h = previousWidth;
  }

  const globalAA = getGlobalAaRecord();
  if (globalAA === undefined) {
    console.warn(
      'Hosanna: GetGlobalAA is not available yet; design resolution URL overrides were skipped. Call after addWebGlobals().'
    );
    return;
  }
  console.info('[OrientationDebug] applyDesignResolutionFromUrl:start', {
    params: params.toString(),
    parsedWidth: w,
    parsedHeight: h,
    orientation,
    widthAxisExplicit,
    heightAxisExplicit,
  });
  globalAA.__hs_design_width = w;
  globalAA.__hs_design_height = h;
  if (orientation !== undefined) {
    globalAA.__hs_device_orientation = orientation;
  }
  const devicePreset = params.get('device');
  if (devicePreset) {
    globalAA.__hs_device_preset = devicePreset;
  } else {
    delete globalAA.__hs_device_preset;
  }

  /**
   * When both width and height come from the URL, `min(innerW/w, innerH/h)` often exceeds 1 (upscaling a
   * smaller design to fill the viewport). With only one axis set, the default FHD partner usually keeps
   * that scale ≤ 1 on typical monitors — so combined params felt like "unexpected" magnification.
   * Cap uniform scale at 1 in that case (letterbox) so the stage is not blown up.
   */
  if (widthAxisExplicit && heightAxisExplicit) {
    globalAA.__hs_web_cap_scene_scale_at_one = true;
  } else {
    delete globalAA.__hs_web_cap_scene_scale_at_one;
  }

  const ox = parseSignedStageOffset(params.get('x'));
  const oy = parseSignedStageOffset(params.get('y'));
  if (ox !== undefined) {
    globalAA.__hs_design_offset_x = ox;
  } else {
    delete globalAA.__hs_design_offset_x;
  }
  if (oy !== undefined) {
    globalAA.__hs_design_offset_y = oy;
  } else {
    delete globalAA.__hs_design_offset_y;
  }

  if (ox !== undefined || oy !== undefined) {
    console.info(
      `Hosanna stage offset: (${ox !== undefined ? ox : 0}, ${oy !== undefined ? oy : 0})`
    );
  }
  console.info(`Hosanna design surface: ${w}x${h}${orientation !== undefined ? ` (${orientation})` : ''}`);
}

/**
 * DPI scale factor from URL query parameter.
 *
 * `?dpi=<physicalWidth>` — the physical pixel width of the output surface.
 * Scale = physicalWidth / rendererDesignWidth (default 1920). At DPI=1920
 * scale is 1.0; at DPI=3840 scale is 2.0 (4K rendering of 1920-point layouts).
 * TV previews retain a 1920-point renderer surface while their physical width
 * selects the output scale (for example, 1280 -> 2/3 and 640 -> 1/3).
 */
export function applyDpiScaleFromUrl(params: URLSearchParams): void {
  const raw = params.get('dpi');
  if (raw === null || raw === '') {
    return;
  }
  const globalAA = getGlobalAaRecord();
  if (globalAA === undefined) {
    console.warn('Hosanna: GetGlobalAA is not available yet; dpi URL override was skipped. Call after addWebGlobals().');
    return;
  }
  const designW = (globalAA.__hs_design_width as number) || HOSANNA_DEFAULT_DESIGN_WIDTH;
  const rendererDesignW = getWebRendererDesignWidthFromGlobalAa();
  const n = Number(raw);
  if (n === undefined || !Number.isFinite(n) || n <= 0) {
    return;
  }
  const scale = n / rendererDesignW;
  globalAA.__hs_dpi_scale = scale;
  globalAA.__hs_device_dpi = n;
  _resetCachedDpiScale();
  console.info('[OrientationDebug] applyDpiScaleFromUrl', {
    raw,
    dpi: n,
    designW,
    rendererDesignW,
    scale,
  });
  console.info(`Hosanna DPI: ${n} → scale ${scale.toFixed(4)} (renderer ${rendererDesignW}pt, output design ${designW}pt)`);
}

/**
 * Call after `addWebGlobals()` so GetGlobalAA exists. Applies expression, debug app name, design resolution, and DPI scale.
 */
export function applyHosannaWebLaunchAfterAddWebGlobals(search: string | URLSearchParams): void {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  applyExpressionFromUrl(params);
  applyRemoteDebugAppNameFromUrl(params);
  applyDesignResolutionFromUrl(params);
  applyDpiScaleFromUrl(params);
}
