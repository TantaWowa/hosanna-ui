import { DeviceLayoutOrientation } from '@hs-src/hosanna-bridge-core/api';
import {
  getDevicePreset,
  getPresetMetrics,
  getPresetRendererMetrics,
  resolveDevicePresetOrientation,
  type DevicePreset,
} from '@hs-src/hosanna-ui/lib/device-presets';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getHosannaWebLaunchSearch } from '../hosanna-web-launch-bootstrap';
import { _resetCachedDpiScale } from '../web-design-resolution';
import { getCurrentWebLaunchSearch, setCurrentWebLaunchSearch } from '../web-launch-state';
import {
  calculateDeviceChromeLayout,
  HOSANNA_DEVICE_CHROME_ASSET_PREFIX,
  HOSANNA_DEVICE_CHROME_ELEMENT_ID,
  orientDeviceChromeGeometry,
  parseDeviceChromeSvgGeometry,
  WebDeviceChromeController,
  type DeviceChromeSvgGeometry,
  type OrientedDeviceChromeGeometry,
} from './WebDeviceChromeController';

const GEOMETRY_PRESET: DevicePreset = { ...requiredPreset('rokufhd'), portraitWidth: 852, portraitHeight: 393 };

const GEOMETRY_SVG = svgSource({
  outerWidth: 421,
  outerHeight: 880,
  aperture: { x: 14, y: 14, width: 393, height: 852 },
});
const TV_SVG = svgSource({
  outerWidth: 2000,
  outerHeight: 1190,
  aperture: { x: 40, y: 30, width: 1920, height: 1080 },
});
describe('device chrome SVG geometry', () => {
  it('parses exact rectangular aperture metadata', () => {
    expect(parseDeviceChromeSvgGeometry(GEOMETRY_SVG, GEOMETRY_PRESET)).toEqual({
      outerWidth: 421,
      outerHeight: 880,
      aperture: { x: 14, y: 14, width: 393, height: 852 },
    });
  });

  it.each(['rokusd', 'rokuhd', 'rokufhd'])(
    'accepts the shared 1920x1080 TV aperture for the 1280x720 %s preset',
    (devicePreset) => {
      expect(parseDeviceChromeSvgGeometry(TV_SVG, requiredPreset(devicePreset))).toEqual({
        outerWidth: 2000,
        outerHeight: 1190,
        aperture: { x: 40, y: 30, width: 1920, height: 1080 },
      });
    },
  );

  it('rejects malformed, incomplete, out-of-bounds, or distorted metadata', () => {
    expect(() => parseDeviceChromeSvgGeometry('<svg', GEOMETRY_PRESET)).toThrow('Invalid SVG XML');
    expect(() => parseDeviceChromeSvgGeometry(
      GEOMETRY_SVG.replace('viewBox="0 0', 'viewBox="1 0'),
      GEOMETRY_PRESET,
    )).toThrow('viewBox must start at 0,0');
    expect(() => parseDeviceChromeSvgGeometry(
      GEOMETRY_SVG.replace(' data-aperture-x="14"', ''),
      GEOMETRY_PRESET,
    )).toThrow('data-aperture-x is required');
    expect(() => parseDeviceChromeSvgGeometry(
      GEOMETRY_SVG.replace('data-aperture-x="14"', 'data-aperture-x="40"'),
      GEOMETRY_PRESET,
    )).toThrow('outside its viewBox');
    expect(() => parseDeviceChromeSvgGeometry(
      GEOMETRY_SVG.replace('data-aperture-width="393"', 'data-aperture-width="392"'),
      GEOMETRY_PRESET,
    )).toThrow("does not match the preset's aspect ratio");
    expect(() => parseDeviceChromeSvgGeometry(
      TV_SVG.replace('data-aperture-height="1080"', 'data-aperture-height="1000"'),
      requiredPreset('rokuhd'),
    )).toThrow("does not match the preset's aspect ratio");
  });

  it('rotates the entire frame and aperture clockwise without stretching', () => {
    const source = parseDeviceChromeSvgGeometry(GEOMETRY_SVG, GEOMETRY_PRESET);

    expect(orientDeviceChromeGeometry(source, false)).toEqual({
      ...source,
      aperture: { ...source.aperture },
      rotationDegrees: 0,
    });
    expect(orientDeviceChromeGeometry(source, true)).toEqual({
      outerWidth: 880,
      outerHeight: 421,
      aperture: { x: 14, y: 14, width: 852, height: 393 },
      rotationDegrees: 90,
    });
  });
});

describe('device chrome layout', () => {
  const geometry: OrientedDeviceChromeGeometry = {
    outerWidth: 421,
    outerHeight: 880,
    aperture: { x: 14, y: 14, width: 393, height: 852 },
    rotationDegrees: 0,
  };

  it('fits the whole frame using clamp(8px, 2vmin, 24px)', () => {
    const layout = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 320,
      viewportHeight: 480,
      designWidth: 393,
      designHeight: 852,
      dpiScale: 3,
      capScaleAtOne: false,
    });

    // 2vmin is 6.4px, so the lower 8px gutter wins. Height is limiting.
    expect(layout.frameScale).toBeCloseTo(464 / 880, 12);
    expect(layout.outerTop).toBeCloseTo(8, 12);
    expect(layout.outerLeft).toBeGreaterThanOrEqual(8);
    expect(layout.outerLeft + layout.outerWidth).toBeLessThanOrEqual(312);
    expect(layout.sceneScale).toBeCloseTo(layout.frameScale / 3, 12);
    expect(layout.apertureWidth).toBeCloseTo(393 * layout.frameScale, 12);
  });

  it('honors the scale-at-one cap independently of the viewport fit', () => {
    const uncapped = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1600,
      viewportHeight: 1600,
      designWidth: 393,
      designHeight: 852,
      dpiScale: 3,
      capScaleAtOne: false,
    });
    const capped = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1600,
      viewportHeight: 1600,
      designWidth: 393,
      designHeight: 852,
      dpiScale: 3,
      capScaleAtOne: true,
    });

    expect(uncapped.frameScale).toBeGreaterThan(1);
    expect(capped.frameScale).toBe(1);
    expect(capped.sceneScale).toBeCloseTo(1 / 3, 12);
  });

  it('preserves explicit aperture offsets and centers each unspecified axis', () => {
    const xOnly = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1000,
      viewportHeight: 1200,
      designWidth: 393,
      designHeight: 852,
      dpiScale: 3,
      capScaleAtOne: true,
      explicitApertureX: 50,
    });
    expect(xOnly.frameScale).toBe(1);
    expect(xOnly.apertureLeft).toBe(50);
    expect(xOnly.outerLeft).toBe(36);
    expect(xOnly.outerTop).toBe(160);
    expect(xOnly.apertureTop).toBe(174);

    const both = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1000,
      viewportHeight: 1200,
      designWidth: 393,
      designHeight: 852,
      dpiScale: 3,
      capScaleAtOne: true,
      explicitApertureX: 0,
      explicitApertureY: -12,
    });
    expect(both.apertureLeft).toBe(0);
    expect(both.apertureTop).toBe(-12);
    expect(both.outerLeft).toBe(-14);
    expect(both.outerTop).toBe(-26);
  });

  it('shrinks a compatible explicitly positioned frame to keep the full bezel in the viewport', () => {
    const layout = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 430,
      viewportHeight: 1200,
      designWidth: 393,
      designHeight: 852,
      dpiScale: 3,
      capScaleAtOne: true,
      explicitApertureX: 50,
    });

    expect(layout.apertureLeft).toBe(50);
    expect(layout.frameScale).toBeCloseTo((430 - 50) / (421 - 14), 12);
    expect(layout.outerLeft).toBeGreaterThanOrEqual(0);
    expect(layout.outerLeft + layout.outerWidth).toBeLessThanOrEqual(430);
  });

  it('maps a shared FHD aperture over the canonical TV renderer at HD output scale', () => {
    const sharedTv: OrientedDeviceChromeGeometry = {
      outerWidth: 2000,
      outerHeight: 1190,
      aperture: { x: 40, y: 30, width: 1920, height: 1080 },
      rotationDegrees: 0,
    };
    const hd = calculateDeviceChromeLayout(sharedTv, {
      viewportWidth: 2100,
      viewportHeight: 1400,
      designWidth: 1920,
      designHeight: 1080,
      dpiScale: 2 / 3,
      capScaleAtOne: true,
    });
    const fhd4k = calculateDeviceChromeLayout(sharedTv, {
      viewportWidth: 2100,
      viewportHeight: 1400,
      designWidth: 1920,
      designHeight: 1080,
      dpiScale: 2,
      capScaleAtOne: true,
    });

    expect(hd.frameScale).toBe(1);
    expect(hd.sceneScale).toBe(1.5);
    expect(1920 * (2 / 3) * hd.sceneScale).toBe(hd.apertureWidth);
    expect(fhd4k.sceneScale).toBe(0.5);
    expect(1920 * 2 * fhd4k.sceneScale).toBe(fhd4k.apertureWidth);
  });

  it('rejects geometry that would require different horizontal and vertical scene scales', () => {
    expect(() => calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1000,
      viewportHeight: 1200,
      designWidth: 393,
      designHeight: 800,
      dpiScale: 3,
      capScaleAtOne: true,
    })).toThrow('would distort design surface');
  });

  it('falls back to DPR 1 but rejects invalid design dimensions', () => {
    const layout = calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1000,
      viewportHeight: 1200,
      designWidth: 393,
      designHeight: 852,
      dpiScale: Number.NaN,
      capScaleAtOne: true,
    });
    expect(layout.sceneScale).toBe(1);

    expect(() => calculateDeviceChromeLayout(geometry, {
      viewportWidth: 1000,
      viewportHeight: 1200,
      designWidth: 0,
      designHeight: 852,
      dpiScale: 1,
      capScaleAtOne: true,
    })).toThrow('design dimensions must be positive');
  });
});

describe('WebDeviceChromeController DOM lifecycle', () => {
  let sceneDiv: HTMLDivElement;
  let applyUnframedLayout: ReturnType<typeof vi.fn>;
  let images: HTMLImageElement[];
  let restoreCreateElement: () => void;

  beforeEach(() => {
    document.getElementById('touch-remote')?.remove();
    document.body.replaceChildren();
    document.body.removeAttribute('style');
    sceneDiv = document.createElement('div');
    sceneDiv.id = 'mainScene';
    document.body.appendChild(sceneDiv);
    applyUnframedLayout = vi.fn();
    images = [];
    const nativeCreateElement = document.createElement.bind(document);
    const createElementSpy = vi.spyOn(document, 'createElement').mockImplementation((
      (tagName: string, options?: ElementCreationOptions) => {
        const element = nativeCreateElement(tagName, options);
        if (tagName.toLowerCase() === 'img') {
          const image = element as HTMLImageElement;
          Object.defineProperty(image, 'decode', {
            configurable: true,
            value: vi.fn().mockResolvedValue(undefined),
          });
          images.push(image);
        }
        return element;
      }
    ) as typeof document.createElement);
    restoreCreateElement = () => createElementSpy.mockRestore();
    setViewport(1000, 1200);
    configureLaunch('rokufhd');
  });

  afterEach(() => {
    restoreCreateElement();
    vi.restoreAllMocks();
    setCurrentWebLaunchSearch('');
    _resetCachedDpiScale();
    document.getElementById('touch-remote')?.remove();
    document.body.replaceChildren();
    document.body.removeAttribute('style');
  });

  it('waits for both fetch and image decode, then mounts an inert sibling atomically', async () => {
    const fetchResult = deferred<Response>();
    const decodeResult = deferred<void>();
    vi.stubGlobal('fetch', vi.fn(() => fetchResult.promise));

    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    controller.refresh();
    expect(images).toHaveLength(1);
    Object.defineProperty(images[0], 'decode', {
      configurable: true,
      value: vi.fn(() => decodeResult.promise),
    });

    fetchResult.resolve(svgResponse(TV_SVG));
    await flushPromises();
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();
    expect(sceneDiv.style.transform).toBe('');

    fireImageLoad(images[0]);
    await flushPromises();
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();
    decodeResult.resolve();

    const overlay = await waitForOverlay();
    expect(sceneDiv.nextElementSibling).toBe(overlay);
    expect(overlay.parentElement).toBe(sceneDiv.parentElement);
    expect(overlay.contains(sceneDiv)).toBe(false);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.style.position).toBe('fixed');
    expect(overlay.style.pointerEvents).toBe('none');
    expect(overlay.style.userSelect).toBe('none');
    expect(overlay.querySelectorAll('a,button,input,select,textarea,[tabindex]').length).toBe(0);
    expect(overlay.dataset.devicePreset).toBe('rokufhd');
    expect(overlay.dataset.previewChromeId).toBe('tv-16x9');
    expect(Number(overlay.dataset.apertureX)).toBeCloseTo(39.2);
    expect(Number(overlay.dataset.apertureY)).toBeCloseTo(328.8);
    expect(Number(overlay.dataset.apertureWidth)).toBeCloseTo(921.6);
    expect(Number(overlay.dataset.apertureHeight)).toBeCloseTo(518.4);
    expect(Number(overlay.dataset.frameScale)).toBeCloseTo(0.48);
    expect(parseFloat(sceneDiv.style.left)).toBeCloseTo(39.2);
    expect(parseFloat(sceneDiv.style.top)).toBeCloseTo(328.8);
    expect(Number(sceneDiv.style.transform.slice(6, -1))).toBeCloseTo(0.48);

    const image = overlay.firstElementChild as HTMLImageElement;
    expect(image).toBe(images[0]);
    expect(image.alt).toBe('');
    expect(image.draggable).toBe(false);
    expect(image.getAttribute('aria-hidden')).toBe('true');
    expect(image.className).toBe('hosanna-device-chrome-image');
    expect(image.style.pointerEvents).toBe('none');
    expect(image.getAttribute('src')).toContain(
      `${HOSANNA_DEVICE_CHROME_ASSET_PREFIX}tv-16x9.svg`,
    );
  });

  it('updates layout on refresh without refetching an already decoded image', async () => {
    const fetch = successfulFetch({ 'tv-16x9': TV_SVG });
    vi.stubGlobal('fetch', fetch);
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    controller.refresh();
    fireImageLoad(images[0]);
    const overlay = await waitForOverlay();
    expect(Number(overlay.dataset.apertureX)).toBeCloseTo(39.2);

    setViewport(800, 1000);
    controller.refresh();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(images).toHaveLength(1);
    expect(Number(overlay.dataset.apertureX)).toBeCloseTo(31.36);
    expect(Number(overlay.dataset.apertureY)).toBeCloseTo(283.04);
  });

  it('reuses the shared TV image while remapping Roku HD and FHD scene scales', async () => {
    setViewport(2100, 1400);
    configureLaunch('rokuhd');
    const fetch = successfulFetch({ 'tv-16x9': TV_SVG });
    vi.stubGlobal('fetch', fetch);
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);

    controller.refresh();
    fireImageLoad(images[0]);
    const overlay = await waitForOverlay();
    expect(overlay.dataset.devicePreset).toBe('rokuhd');
    expect(sceneDiv.style.transform).toBe('scale(1.5)');

    configureLaunch('rokufhd');
    controller.refresh();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(images).toHaveLength(1);
    expect(overlay.dataset.devicePreset).toBe('rokufhd');
    expect(sceneDiv.style.transform).toBe('scale(1)');
    expect(overlay.dataset.apertureWidth).toBe('1920');
  });

  it.each(['rokusd', 'rokuhd', 'rokufhd'])(
    'fills the shared FHD frame from the scaled %s output surface',
    async (devicePreset) => {
      setViewport(2100, 1400);
      configureLaunch(devicePreset);
      vi.stubGlobal('fetch', successfulFetch({ 'tv-16x9': TV_SVG }));
      const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);

      controller.refresh();
      fireImageLoad(images[0]);
      const overlay = await waitForOverlay();

      expect(overlay.dataset.devicePreset).toBe(devicePreset);
      expect(overlay.dataset.apertureWidth).toBe('1920');
      expect(overlay.dataset.apertureHeight).toBe('1080');
      expect(Number(sceneDiv.style.transform.slice(6, -1))).toBeCloseTo(1920 / requiredPreset(devicePreset).portraitHeight);
    },
  );

  it('aborts the other preload half and falls back when fetch fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      return Promise.resolve({ ok: false, status: 404, text: vi.fn() } as unknown as Response);
    }));
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);

    controller.refresh();
    await vi.waitFor(() => expect(applyUnframedLayout).toHaveBeenCalledTimes(1));

    expect(signal?.aborted).toBe(true);
    expect(images[0].onload).toBeNull();
    expect(images[0].onerror).toBeNull();
    expect(images[0].getAttribute('src')).toBeNull();
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();
    expect(controller.getRuntimeVisibility()).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('falls back for image decode and corrupt geometry failures', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', successfulFetch({ 'tv-16x9': TV_SVG }));
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);

    controller.refresh();
    fireImageError(images[0]);
    await vi.waitFor(() => expect(applyUnframedLayout).toHaveBeenCalledTimes(1));
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();

    vi.stubGlobal('fetch', successfulFetch({
      'rokufhd': TV_SVG.replace('data-aperture-width="393"', 'data-aperture-width="392"'),
    }));
    controller.refresh();
    fireImageLoad(images[1]);
    await vi.waitFor(() => expect(applyUnframedLayout).toHaveBeenCalledTimes(2));
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('removes loaded chrome immediately when chrome is disabled', async () => {
    vi.stubGlobal('fetch', successfulFetch({ 'tv-16x9': TV_SVG }));
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    controller.refresh();
    fireImageLoad(images[0]);
    await waitForOverlay();

    configureLaunch('rokufhd', DeviceLayoutOrientation.Portrait, { chrome: 'off' });
    controller.refresh();

    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();
    expect(applyUnframedLayout).toHaveBeenCalledOnce();
  });

  it('toggles chrome live without rewriting launch state and publishes its aperture layout', async () => {
    configureLaunch('rokufhd', DeviceLayoutOrientation.Portrait, { chrome: 'off' });
    const originalSearch = getCurrentWebLaunchSearch();
    vi.stubGlobal('fetch', successfulFetch({ 'tv-16x9': TV_SVG }));
    const presentations: Array<{ visible: boolean; apertureWidth?: number }> = [];
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    controller.setPresentationListener((presentation) => {
      presentations.push({
        visible: presentation.visible,
        apertureWidth: presentation.layout?.apertureWidth,
      });
    });

    expect(controller.getRuntimeVisibility()).toBe(false);
    expect(controller.toggleRuntimeVisibility()).toBe(true);
    fireImageLoad(images[0]);
    await waitForOverlay();

    expect(controller.getRuntimeVisibility()).toBe(true);
    expect(getCurrentWebLaunchSearch()).toBe(originalSearch);
    expect(presentations[presentations.length - 1].visible).toBe(true);
    expect(presentations[presentations.length - 1].apertureWidth).toBeCloseTo(921.6);

    expect(controller.toggleRuntimeVisibility()).toBe(false);
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();
    expect(getCurrentWebLaunchSearch()).toBe(originalSearch);
    expect(presentations[presentations.length - 1]).toEqual({ visible: false, apertureWidth: undefined });
  });

  it('lets an early toggle cancel pending auto chrome and a second toggle restart it', async () => {
    const requests: Deferred<Response>[] = [];
    vi.stubGlobal('fetch', vi.fn(() => {
      const request = deferred<Response>();
      requests.push(request);
      return request.promise;
    }));
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);

    controller.refresh();
    expect(images).toHaveLength(1);
    expect(controller.getRuntimeVisibility()).toBe(false);

    expect(controller.toggleRuntimeVisibility()).toBe(false);
    expect(images[0].onload).toBeNull();
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();

    // Resolving the cancelled first preload cannot resurrect the frame.
    requests[0].resolve(svgResponse(TV_SVG));
    await flushPromises();
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();

    expect(controller.toggleRuntimeVisibility()).toBe(true);
    expect(images).toHaveLength(2);
    fireImageLoad(images[1]);
    requests[1].resolve(svgResponse(TV_SVG));
    await waitForOverlay();
    expect(controller.getRuntimeVisibility()).toBe(true);
  });

  it('cleans pending handlers and loaded DOM on dispose, then ignores refresh', async () => {
    const pendingFetch = deferred<Response>();
    let signal: AbortSignal | undefined;
    const fetch = vi.fn((_url: string, init?: RequestInit) => {
      signal = init?.signal as AbortSignal;
      return pendingFetch.promise;
    });
    vi.stubGlobal('fetch', fetch);
    const controller = new WebDeviceChromeController(sceneDiv, applyUnframedLayout);
    controller.refresh();

    controller.dispose();
    expect(signal?.aborted).toBe(true);
    expect(images[0].onload).toBeNull();
    expect(images[0].onerror).toBeNull();
    expect(images[0].getAttribute('src')).toBeNull();
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).toBeNull();

    controller.refresh();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

interface LaunchOptions {
  x?: number;
  y?: number;
  chrome?: 'auto' | 'on' | 'off';
  expression?: string;
}

function configureLaunch(
  deviceId: string,
  orientation = DeviceLayoutOrientation.Landscape,
  options: LaunchOptions = {},
): void {
  const query = new URLSearchParams({ device: deviceId, orientation });
  if (options.x !== undefined) query.set('x', String(options.x));
  if (options.y !== undefined) query.set('y', String(options.y));
  if (options.chrome !== undefined) query.set('deviceChrome', options.chrome);
  if (options.expression !== undefined) query.set('expression', options.expression);
  const params = getHosannaWebLaunchSearch(query);
  setCurrentWebLaunchSearch(params);
  const preset = requiredPreset(deviceId);
  const resolvedOrientation = resolveDevicePresetOrientation(orientation, preset);
  const metrics = getPresetMetrics(preset, resolvedOrientation);
  const rendererMetrics = getPresetRendererMetrics(preset, resolvedOrientation);
  const globalAA: Record<string, unknown> = {
    __hs_container: {},
    __hs_pre_init_commands: [],
    __hs_design_width: metrics.width,
    __hs_design_height: metrics.height,
    __hs_dpi_scale: metrics.dpi / rendererMetrics.width,
    __hs_web_cap_scene_scale_at_one: true,
    __hs_expression: options.expression ?? preset.expression,
    __hs_device_preset: preset.id,
    __hs_device_orientation: resolvedOrientation,
  };
  if (options.x !== undefined) globalAA.__hs_design_offset_x = options.x;
  if (options.y !== undefined) globalAA.__hs_design_offset_y = options.y;
  SetGlobalAA(globalAA);
  _resetCachedDpiScale();
}

function requiredPreset(id: string): DevicePreset {
  const preset = getDevicePreset(id);
  if (!preset) throw new Error(`Missing test preset ${id}.`);
  return preset;
}

function svgSource(geometry: DeviceChromeSvgGeometry): string {
  const { outerWidth, outerHeight, aperture } = geometry;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${outerWidth} ${outerHeight}" data-aperture-x="${aperture.x}" data-aperture-y="${aperture.y}" data-aperture-width="${aperture.width}" data-aperture-height="${aperture.height}"><g data-layer="foreground" /></svg>`;
}

function successfulFetch(sources: Record<string, string>): ReturnType<typeof vi.fn> {
  return vi.fn(async (url: string) => {
    const entry = Object.entries(sources).find(([id]) => url.endsWith(`/${id}.svg`));
    if (!entry) return { ok: false, status: 404, text: async () => '' } as Response;
    return svgResponse(entry[1]);
  });
}

function svgResponse(source: string): Response {
  return { ok: true, status: 200, text: async () => source } as Response;
}

function fireImageLoad(image: HTMLImageElement): void {
  image.onload?.(new Event('load'));
}

function fireImageError(image: HTMLImageElement): void {
  image.onerror?.(new Event('error'));
}

async function waitForOverlay(): Promise<HTMLDivElement> {
  await vi.waitFor(() => {
    expect(document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID)).not.toBeNull();
  });
  return document.getElementById(HOSANNA_DEVICE_CHROME_ELEMENT_ID) as HTMLDivElement;
}

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function setViewport(width: number, height: number): void {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}
