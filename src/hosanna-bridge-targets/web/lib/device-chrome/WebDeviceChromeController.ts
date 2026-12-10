// hs:exclude-from-platform roku
import { DeviceLayoutOrientation } from '@hs-src/hosanna-bridge-core/api';
import type { I2DRectangle } from '@hs-src/hosanna-bridge-core/brs-api';
import type { DevicePreset } from '@hs-src/hosanna-ui/lib/device-presets';
import {
  getWebCapSceneScaleAtOneFromGlobalAa,
  getWebRendererDesignHeightFromGlobalAa,
  getWebDesignOffsetXFromGlobalAa,
  getWebDesignOffsetYFromGlobalAa,
  getWebRendererDesignWidthFromGlobalAa,
  getWebDpiScaleFromGlobalAa,
  hasExplicitWebDesignOffsetX,
  hasExplicitWebDesignOffsetY,
} from '../web-design-resolution';
import {
  getWebDevicePreset,
  isWebDevicePresetGeometryMatch,
  resolvePresetOrientation,
  shouldEnableWebDeviceChrome,
} from '../web-device-presets';
import { getCurrentWebLaunchParams } from '../web-launch-state';
import { setWebTouchRemoteFramedStageActive } from '../WebTouchRemote';

export const HOSANNA_DEVICE_CHROME_ELEMENT_ID = 'hosanna-device-chrome';
export const HOSANNA_DEVICE_CHROME_ASSET_PREFIX = '/hosanna-ui/public/device-chrome/v1/';

export interface DeviceChromeSvgGeometry {
  outerWidth: number;
  outerHeight: number;
  aperture: I2DRectangle;
}

export interface OrientedDeviceChromeGeometry extends DeviceChromeSvgGeometry {
  rotationDegrees: 0 | 90;
}

export interface DeviceChromeLayout {
  frameScale: number;
  sceneScale: number;
  outerLeft: number;
  outerTop: number;
  outerWidth: number;
  outerHeight: number;
  apertureLeft: number;
  apertureTop: number;
  apertureWidth: number;
  apertureHeight: number;
}

export interface WebDeviceChromePresentation {
  visible: boolean;
  preset?: DevicePreset;
  orientation?: DeviceLayoutOrientation;
  layout?: DeviceChromeLayout;
}

export type WebDeviceChromePresentationListener = (
  presentation: WebDeviceChromePresentation,
) => void;

export interface DeviceChromeLayoutOptions {
  viewportWidth: number;
  viewportHeight: number;
  designWidth: number;
  designHeight: number;
  dpiScale: number;
  capScaleAtOne: boolean;
  explicitApertureX?: number;
  explicitApertureY?: number;
}

interface LoadedDeviceChrome {
  id: string;
  geometry: DeviceChromeSvgGeometry;
  image: HTMLImageElement;
}

/**
 * Development-only browser host controller. WebSGScene loads this module
 * lazily behind __DEV__, so packaged browser/TV builds never retain it.
 */
export class WebDeviceChromeController {
  private generation = 0;
  private pendingAbort?: AbortController;
  private pendingImage?: HTMLImageElement;
  private loaded?: LoadedDeviceChrome;
  private overlay?: HTMLDivElement;
  private disposed = false;
  private runtimeVisibilityOverride?: boolean;
  private presentationListener?: WebDeviceChromePresentationListener;

  constructor(
    private readonly sceneDiv: HTMLDivElement,
    private readonly applyUnframedLayout: () => void,
  ) {}

  setPresentationListener(listener: WebDeviceChromePresentationListener | undefined): void {
    this.presentationListener = listener;
  }

  setRuntimeVisibility(visible: boolean | undefined): void {
    if (this.runtimeVisibilityOverride === visible) {
      return;
    }
    this.runtimeVisibilityOverride = visible;
    this.refresh();
  }

  toggleRuntimeVisibility(): boolean {
    // A frame that is still preloading is an On request even though no DOM has
    // been committed yet. Treat it as such so one early toggle reliably turns
    // Auto/On off, while settled load failures still report Off and can be
    // retried with the next toggle.
    const next = !(this.isLoadPending() || this.getRuntimeVisibility());
    this.runtimeVisibilityOverride = next;
    this.refresh();
    return next;
  }

  getRuntimeVisibility(): boolean {
    return this.overlay?.isConnected === true;
  }

  refresh(): void {
    if (this.disposed) {
      return;
    }
    const params = getCurrentWebLaunchParams();
    if (!this.shouldPresentChrome(params)) {
      this.cancelPendingLoad();
      this.removeOverlay();
      this.revertToUnframedLayout();
      return;
    }
    const preset = getWebDevicePreset(params.get('device'));
    const chromeId = preset?.previewChromeId;
    if (!preset || !chromeId) {
      this.removeOverlay();
      this.revertToUnframedLayout();
      return;
    }
    if (this.loaded?.id === chromeId) {
      this.cancelPendingLoad();
      this.applyLoadedChrome(this.loaded, preset, params);
      return;
    }
    this.loadAndApply(chromeId, preset, params);
  }

  dispose(): void {
    this.disposed = true;
    this.generation += 1;
    this.cancelPendingLoad();
    this.removeOverlay();
    this.revertToUnframedLayout();
    this.loaded = undefined;
    this.presentationListener = undefined;
  }

  private loadAndApply(
    chromeId: string,
    preset: DevicePreset,
    params: URLSearchParams,
  ): void {
    this.cancelPendingLoad();
    if (this.overlay) {
      // Runtime device changes resize the design surface before a different
      // asset has finished loading. Do not leave the prior device's bezel over
      // that new surface; use the complete unframed fallback until the next
      // frame can be committed atomically.
      this.removeOverlay();
      this.revertToUnframedLayout();
    }
    const generation = ++this.generation;
    const abort = new AbortController();
    this.pendingAbort = abort;
    const url = `${HOSANNA_DEVICE_CHROME_ASSET_PREFIX}${chromeId}.svg`;
    const image = document.createElement('img');
    this.pendingImage = image;

    Promise.all([
      fetchSvgText(url, abort.signal),
      decodeImage(image, url),
    ]).then(([source]) => {
      if (this.disposed || generation !== this.generation) {
        return;
      }
      this.pendingAbort = undefined;
      this.pendingImage = undefined;
      const geometry = parseDeviceChromeSvgGeometry(source, preset);
      const loaded = { id: chromeId, geometry, image };
      this.loaded = loaded;
      this.applyLoadedChrome(loaded, preset, params);
    }).catch((error: unknown) => {
      if (this.disposed || generation !== this.generation || abort.signal.aborted) {
        return;
      }
      // Promise.all can reject while the other half of the preload is still
      // active. Abort the fetch and detach the image callbacks so a failed
      // request cannot leave work running after the unframed fallback wins.
      abort.abort();
      this.pendingAbort = undefined;
      this.clearPendingImage(image);
      console.warn(`Hosanna device preview chrome "${chromeId}" could not be loaded; using the unframed stage.`, error);
      this.loaded = undefined;
      this.removeOverlay();
      this.revertToUnframedLayout();
    });
  }

  private applyLoadedChrome(
    loaded: LoadedDeviceChrome,
    preset: DevicePreset,
    params: URLSearchParams,
  ): void {
    if (!this.shouldPresentChrome(params)) {
      this.removeOverlay();
      this.revertToUnframedLayout();
      return;
    }
    let sourceGeometry: DeviceChromeSvgGeometry;
    let geometry: OrientedDeviceChromeGeometry;
    let layout: DeviceChromeLayout;
    let orientation: DeviceLayoutOrientation;
    try {
      // TV presets deliberately share one 16:9 asset. Revalidate the source
      // geometry for the active preset when switching between TV profiles.
      sourceGeometry = fitDeviceChromeGeometryToPreset(loaded.geometry, preset);
      orientation = resolvePresetOrientation(params, preset);
      const rotatePortraitArtwork = preset.formFactor !== 'tv' &&
        orientation === DeviceLayoutOrientation.Landscape;
      geometry = orientDeviceChromeGeometry(sourceGeometry, rotatePortraitArtwork);
      layout = calculateDeviceChromeLayout(geometry, {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        designWidth: getWebRendererDesignWidthFromGlobalAa(),
        designHeight: getWebRendererDesignHeightFromGlobalAa(),
        dpiScale: getWebDpiScaleFromGlobalAa(),
        capScaleAtOne: getWebCapSceneScaleAtOneFromGlobalAa(),
        explicitApertureX: hasExplicitWebDesignOffsetX()
          ? getWebDesignOffsetXFromGlobalAa()
          : undefined,
        explicitApertureY: hasExplicitWebDesignOffsetY()
          ? getWebDesignOffsetYFromGlobalAa()
          : undefined,
      });
    } catch (error: unknown) {
      console.warn(`Hosanna device preview chrome "${loaded.id}" has invalid geometry; using the unframed stage.`, error);
      this.removeOverlay();
      this.revertToUnframedLayout();
      return;
    }
    this.applyLayoutAtomically(loaded, preset, orientation, sourceGeometry, geometry, layout);
  }

  private shouldPresentChrome(params: URLSearchParams): boolean {
    if (this.runtimeVisibilityOverride === false) {
      return false;
    }
    if (this.runtimeVisibilityOverride === true) {
      const preset = getWebDevicePreset(params.get('device'));
      return !!preset?.previewChromeId && isWebDevicePresetGeometryMatch(params, preset);
    }
    return shouldEnableWebDeviceChrome(params, true);
  }

  private applyLayoutAtomically(
    loaded: LoadedDeviceChrome,
    preset: DevicePreset,
    orientation: DeviceLayoutOrientation,
    sourceGeometry: DeviceChromeSvgGeometry,
    geometry: OrientedDeviceChromeGeometry,
    layout: DeviceChromeLayout,
  ): void {
    const image = loaded.image;
    configureImage(image, sourceGeometry, geometry.rotationDegrees, layout.frameScale);
    this.commitLayout(image, preset, orientation, loaded.id, layout);
  }

  private commitLayout(
    foreground: HTMLElement,
    preset: DevicePreset,
    orientation: DeviceLayoutOrientation,
    chromeId: string,
    layout: DeviceChromeLayout,
  ): void {
    const overlay = this.overlay ?? createOverlay();
    setWebTouchRemoteFramedStageActive(true, true);

    this.sceneDiv.style.transformOrigin = 'top left';
    this.sceneDiv.style.transform = `scale(${layout.sceneScale})`;
    this.sceneDiv.style.left = `${layout.apertureLeft}px`;
    this.sceneDiv.style.top = `${layout.apertureTop}px`;

    overlay.style.left = `${layout.outerLeft}px`;
    overlay.style.top = `${layout.outerTop}px`;
    overlay.style.width = `${layout.outerWidth}px`;
    overlay.style.height = `${layout.outerHeight}px`;
    overlay.dataset.devicePreset = preset.id;
    overlay.dataset.previewChromeId = chromeId;
    overlay.dataset.apertureX = formatGeometryValue(layout.apertureLeft);
    overlay.dataset.apertureY = formatGeometryValue(layout.apertureTop);
    overlay.dataset.apertureWidth = formatGeometryValue(layout.apertureWidth);
    overlay.dataset.apertureHeight = formatGeometryValue(layout.apertureHeight);
    overlay.dataset.frameScale = formatGeometryValue(layout.frameScale);
    if (overlay.firstElementChild !== foreground) {
      overlay.replaceChildren(foreground);
    }
    if (!overlay.isConnected) {
      // Keep the chrome as a host-level sibling immediately after the stage.
      // The stage remains the sole input target and is never wrapped or moved.
      this.sceneDiv.after(overlay);
    }
    this.overlay = overlay;
    this.presentationListener?.({
      visible: true,
      preset,
      orientation,
      layout: { ...layout },
    });
  }

  private cancelPendingLoad(): void {
    this.generation += 1;
    this.pendingAbort?.abort();
    this.pendingAbort = undefined;
    this.clearPendingImage();
  }

  private isLoadPending(): boolean {
    return this.pendingAbort !== undefined || this.pendingImage !== undefined;
  }

  private clearPendingImage(expectedImage?: HTMLImageElement): void {
    if (this.pendingImage && (!expectedImage || this.pendingImage === expectedImage)) {
      this.pendingImage.onload = null;
      this.pendingImage.onerror = null;
      this.pendingImage.removeAttribute('src');
      this.pendingImage = undefined;
    }
  }

  private removeOverlay(): void {
    this.overlay?.remove();
    this.overlay = undefined;
    this.presentationListener?.({ visible: false });
  }

  private revertToUnframedLayout(): void {
    setWebTouchRemoteFramedStageActive(false, true);
    this.applyUnframedLayout();
  }

}

export function parseDeviceChromeSvgGeometry(
  source: string,
  preset: DevicePreset,
): DeviceChromeSvgGeometry {
  const document = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (document.querySelector('parsererror')) {
    throw new Error('Invalid SVG XML.');
  }
  const svg = document.documentElement;
  if (svg.localName !== 'svg') {
    throw new Error('Device chrome asset has no SVG root.');
  }
  const viewBox = readNumberList(svg.getAttribute('viewBox'));
  if (viewBox.length !== 4 || viewBox[0] !== 0 || viewBox[1] !== 0) {
    throw new Error('Device chrome viewBox must start at 0,0.');
  }
  const geometry: DeviceChromeSvgGeometry = {
    outerWidth: viewBox[2],
    outerHeight: viewBox[3],
    aperture: {
      x: readPositiveOrZeroAttribute(svg, 'data-aperture-x'),
      y: readPositiveOrZeroAttribute(svg, 'data-aperture-y'),
      width: readPositiveAttribute(svg, 'data-aperture-width'),
      height: readPositiveAttribute(svg, 'data-aperture-height'),
    },
  };
  return fitDeviceChromeGeometryToPreset(geometry, preset);
}

export function orientDeviceChromeGeometry(
  source: DeviceChromeSvgGeometry,
  rotateClockwise: boolean,
): OrientedDeviceChromeGeometry {
  if (!rotateClockwise) {
    return {
      ...source,
      aperture: { ...source.aperture },
      rotationDegrees: 0,
    };
  }
  return {
    outerWidth: source.outerHeight,
    outerHeight: source.outerWidth,
    aperture: {
      x: source.outerHeight - source.aperture.y - source.aperture.height,
      y: source.aperture.x,
      width: source.aperture.height,
      height: source.aperture.width,
    },
    rotationDegrees: 90,
  };
}

export function calculateDeviceChromeLayout(
  geometry: OrientedDeviceChromeGeometry,
  options: DeviceChromeLayoutOptions,
): DeviceChromeLayout {
  const viewportWidth = Math.max(1, options.viewportWidth);
  const viewportHeight = Math.max(1, options.viewportHeight);
  const gutter = Math.min(24, Math.max(8, Math.min(viewportWidth, viewportHeight) * 0.02));
  let fitScale = Math.min(
    Math.max(1, viewportWidth - gutter * 2) / geometry.outerWidth,
    Math.max(1, viewportHeight - gutter * 2) / geometry.outerHeight,
  );
  fitScale = constrainFrameScaleForExplicitAperture(
    fitScale,
    options.explicitApertureX,
    viewportWidth,
    geometry.aperture.x,
    geometry.outerWidth - geometry.aperture.x,
  );
  fitScale = constrainFrameScaleForExplicitAperture(
    fitScale,
    options.explicitApertureY,
    viewportHeight,
    geometry.aperture.y,
    geometry.outerHeight - geometry.aperture.y,
  );
  const frameScale = options.capScaleAtOne ? Math.min(1, fitScale) : fitScale;
  const dpiScale = Number.isFinite(options.dpiScale) && options.dpiScale > 0
    ? options.dpiScale
    : 1;
  if (
    !Number.isFinite(options.designWidth) || options.designWidth <= 0 ||
    !Number.isFinite(options.designHeight) || options.designHeight <= 0
  ) {
    throw new Error('Device chrome design dimensions must be positive finite numbers.');
  }
  const outerWidth = geometry.outerWidth * frameScale;
  const outerHeight = geometry.outerHeight * frameScale;
  const centeredOuterLeft = (viewportWidth - outerWidth) / 2;
  const centeredOuterTop = (viewportHeight - outerHeight) / 2;
  const outerLeft = options.explicitApertureX === undefined
    ? centeredOuterLeft
    : options.explicitApertureX - geometry.aperture.x * frameScale;
  const outerTop = options.explicitApertureY === undefined
    ? centeredOuterTop
    : options.explicitApertureY - geometry.aperture.y * frameScale;
  const apertureLeft = outerLeft + geometry.aperture.x * frameScale;
  const apertureTop = outerTop + geometry.aperture.y * frameScale;
  const sceneScaleX = geometry.aperture.width * frameScale / (options.designWidth * dpiScale);
  const sceneScaleY = geometry.aperture.height * frameScale / (options.designHeight * dpiScale);
  if (Math.abs(sceneScaleX - sceneScaleY) > 1e-9) {
    throw new Error(
      `Device chrome aperture ${geometry.aperture.width}x${geometry.aperture.height} would distort design surface ${options.designWidth}x${options.designHeight}.`,
    );
  }

  return {
    frameScale,
    sceneScale: sceneScaleX,
    outerLeft,
    outerTop,
    outerWidth,
    outerHeight,
    apertureLeft,
    apertureTop,
    apertureWidth: geometry.aperture.width * frameScale,
    apertureHeight: geometry.aperture.height * frameScale,
  };
}

function constrainFrameScaleForExplicitAperture(
  currentScale: number,
  aperturePosition: number | undefined,
  viewportExtent: number,
  outerExtentBeforeAperture: number,
  outerExtentFromAperture: number,
): number {
  if (
    aperturePosition === undefined || !Number.isFinite(aperturePosition) ||
    aperturePosition < 0 || aperturePosition > viewportExtent
  ) {
    return currentScale;
  }
  const beforeScale = outerExtentBeforeAperture > 0
    ? aperturePosition / outerExtentBeforeAperture
    : Number.POSITIVE_INFINITY;
  const afterScale = outerExtentFromAperture > 0
    ? (viewportExtent - aperturePosition) / outerExtentFromAperture
    : Number.POSITIVE_INFINITY;
  // An aperture placed directly on an edge while the authored frame extends
  // beyond that edge is intentionally impossible. Preserve the exact offset
  // and legacy overflow behavior instead of collapsing the frame to zero.
  if (beforeScale <= 0 || afterScale <= 0) {
    return currentScale;
  }
  return Math.min(currentScale, beforeScale, afterScale);
}

function createOverlay(): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.id = HOSANNA_DEVICE_CHROME_ELEMENT_ID;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.style.position = 'fixed';
  overlay.style.pointerEvents = 'none';
  overlay.style.userSelect = 'none';
  overlay.style.zIndex = '10000';
  overlay.style.overflow = 'visible';
  return overlay;
}

function configureImage(
  image: HTMLImageElement,
  source: DeviceChromeSvgGeometry,
  rotationDegrees: 0 | 90,
  frameScale: number,
): void {
  image.alt = '';
  image.draggable = false;
  image.className = 'hosanna-device-chrome-image';
  image.setAttribute('aria-hidden', 'true');
  image.style.position = 'absolute';
  image.style.left = '0';
  image.style.top = '0';
  image.style.width = `${source.outerWidth * frameScale}px`;
  image.style.height = `${source.outerHeight * frameScale}px`;
  image.style.maxWidth = 'none';
  image.style.pointerEvents = 'none';
  image.style.userSelect = 'none';
  image.style.transformOrigin = 'top left';
  image.style.transform = rotationDegrees === 90
    ? `translate(${source.outerHeight * frameScale}px, 0px) rotate(90deg)`
    : '';
}

function fitDeviceChromeGeometryToPreset(
  geometry: DeviceChromeSvgGeometry,
  preset: DevicePreset,
): DeviceChromeSvgGeometry {
  const expectedWidth = preset.portraitHeight;
  const expectedHeight = preset.portraitWidth;
  if (
    geometry.outerWidth <= 0 ||
    geometry.outerHeight <= 0 ||
    geometry.aperture.x + geometry.aperture.width > geometry.outerWidth ||
    geometry.aperture.y + geometry.aperture.height > geometry.outerHeight
  ) {
    throw new Error('Device chrome aperture is outside its viewBox.');
  }
  if (geometry.aperture.width === expectedWidth && geometry.aperture.height === expectedHeight) {
    return {
      outerWidth: geometry.outerWidth,
      outerHeight: geometry.outerHeight,
      aperture: { ...geometry.aperture },
    };
  }
  const sourceAspect = geometry.aperture.width / geometry.aperture.height;
  const expectedAspect = expectedWidth / expectedHeight;
  if (Math.abs(sourceAspect - expectedAspect) > 1e-9) {
    throw new Error(
      `Shared TV chrome aperture ${geometry.aperture.width}x${geometry.aperture.height} does not match the preset's aspect ratio ${expectedWidth}x${expectedHeight}.`,
    );
  }
  return {
    outerWidth: geometry.outerWidth,
    outerHeight: geometry.outerHeight,
    aperture: { ...geometry.aperture },
  };
}

async function fetchSvgText(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.text();
}

function decodeImage(image: HTMLImageElement, url: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const cleanUp = (): void => {
      image.onload = null;
      image.onerror = null;
    };
    image.onload = () => {
      const decoded = typeof image.decode === 'function'
        ? image.decode()
        : Promise.resolve();
      decoded.then(() => {
        cleanUp();
        resolve();
      }).catch((error: unknown) => {
        cleanUp();
        reject(error);
      });
    };
    image.onerror = () => {
      cleanUp();
      reject(new Error(`Image decode failed for ${url}.`));
    };
    image.src = url;
  });
}

function readNumberList(value: string | null): number[] {
  if (!value) {
    return [];
  }
  const values = value.trim().split(/[ ,]+/).map(Number);
  return values.every(Number.isFinite) ? values : [];
}

function readPositiveOrZeroAttribute(element: Element, name: string): number {
  const raw = element.getAttribute(name);
  if (raw === null || raw.trim() === '') {
    throw new Error(`${name} is required.`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${name} must be a non-negative number.`);
  }
  return value;
}

function readPositiveAttribute(element: Element, name: string): number {
  const raw = element.getAttribute(name);
  if (raw === null || raw.trim() === '') {
    throw new Error(`${name} is required.`);
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number.`);
  }
  return value;
}

function formatGeometryValue(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}
