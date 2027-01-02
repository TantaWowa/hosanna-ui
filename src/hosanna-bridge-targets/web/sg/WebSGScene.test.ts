/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@hs-platform/PlatformTaskAppInitializer', () => ({
  PlatformTaskAppInitializer: {},
  default: {},
}));
vi.mock('@hs-platform/PlatformAppInitializer', () => ({ default: {} }));

vi.mock('@hs-src/hosanna-ui/lib/logging', () => ({
  remote: { log: vi.fn() },
}));

vi.mock('../lib/WebDevelopmentPreviewLoader', () => ({
  createWebDevelopmentPreviewController: vi.fn(() => ({ refresh: vi.fn(), dispose: vi.fn() })),
}));

import { SystemEventType } from '@hs-src/hosanna-ui/hosanna-api';
import { _resetCachedDpiScale } from '../lib/web-design-resolution';
import { addWebGlobals, createWebTaskGlobalAA, runWithGlobalAA } from './sg-global-functions-web';
import { WebSGScene } from './WebSGScene';
import { createWebDevelopmentPreviewController } from '../lib/WebDevelopmentPreviewLoader';
import { setCurrentWebLaunchSearch } from '../lib/web-launch-state';

describe('WebSGScene task system event bridge', () => {
  beforeEach(() => {
    addWebGlobals();
  });

  it('forwards task scene callFunc system events to the render app', () => {
    let observedAA: Record<string, unknown> | undefined;
    const app = {
      onSystemEvent: vi.fn(() => {
        observedAA = GetGlobalAA();
      }),
    };
    const scene = new WebSGScene();
    const appAA = {
      scene,
      global: {},
      __hs_container: {
        rootView: app,
      },
    };
    const taskTop = { getScene: () => scene };
    const taskAA = createWebTaskGlobalAA('task-1', appAA as any, taskTop);
    const event = {
      type: SystemEventType.HsSystemMessageEvent,
      data: {
        level: 'warn',
        text: 'mocked call',
      },
    };

    runWithGlobalAA(taskAA, () => {
      taskAA.top.getScene().callFunc('hs_onSystemEvent', event);
    });

    expect(app.onSystemEvent).toHaveBeenCalledWith(event);
    expect(observedAA).toBe(appAA);
  });

  it('keeps user observers and routes keys only to the current legacy dialog', () => {
    const scene = new WebSGScene();
    const first = CreateObject('roSGNode', 'Dialog');
    const second = CreateObject('roSGNode', 'ProgressDialog');
    const closed = vi.fn();
    const changed = vi.fn();
    first.observeField('close', changed);
    first.observeField('wasClosed', closed);
    const back = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    try {
      expect(back()).toBe(true);
      scene.dialog = first;
      scene.dialog = second;
      expect(closed).toHaveBeenCalledOnce();
      first.close = true;
      expect(changed).toHaveBeenCalledOnce();
      expect(scene.dialog).toBe(second);
      expect(back()).toBe(false);
      expect(scene.dialog).toBeUndefined();
      expect(back()).toBe(true);
      scene.dialog = second;
    } finally {
      scene.unmount();
    }
    expect(back()).toBe(true);
  });

  it('unobserves close on previous dialog when scene.dialog is cleared or replaced', () => {
    const scene = new WebSGScene();
    const firstDialog = {
      observeFieldScoped: vi.fn(),
      unobserveFieldScoped: vi.fn(),
      mount: vi.fn(),
      unmount: vi.fn(),
      div: document.createElement('div'),
    } as any;

    scene.dialog = firstDialog;
    expect(firstDialog.observeFieldScoped).toHaveBeenCalledWith('close', expect.any(Function));

    scene.dialog = undefined;
    expect(firstDialog.unobserveFieldScoped).toHaveBeenCalledWith('close');
  });
});

describe('WebSGScene background ownership', () => {
  beforeEach(() => {
    addWebGlobals();
    setCurrentWebLaunchSearch('devicePreview=off');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setCurrentWebLaunchSearch('');
  });

  it('hides the default Poster only on the registered app host', () => {
    const scene = new WebSGScene();
    runWithGlobalAA({ scene } as any, () => {
      scene.backgroundColor = '#000000';
      scene.mount();
      try {
        expect(scene.getChild(0)).toMatchObject({ visible: false, loadStatus: 'ready' });
        expect(scene.div?.style.backgroundColor).toBe('rgb(0, 0, 0)');
      } finally {
        scene.unmount();
      }
      expect(scene.getChildCount()).toBe(0);
    });
  });

  it('ignores late loads after replacement, clear and unmount', () => {
    const requests: { onerror?: () => void }[] = [];
    vi.stubGlobal('Image', class {
      constructor() {
        requests.push(this);
      }
      onerror?: () => void;
    });
    const scene = new WebSGScene();
    scene.mount();
    try {
      const first = scene.getChild(0);
      scene.backgroundURI = 'pkg:/a.png';
      scene.backgroundURI = 'pkg:/b.png';
      requests[0].onerror!();
      expect(scene.getChild(0)).toBe(first);
      expect(first).toMatchObject({ loadStatus: 'loading' });
      scene.backgroundURI = '';
      requests[1].onerror!();
      expect(scene.getChildCount()).toBe(0);
      scene.backgroundURI = 'pkg:/a.png';
      expect(scene.getChild(0)).not.toBe(first);
    } finally {
      scene.unmount();
    }
    requests[2].onerror!();
    expect(scene.div).toBeUndefined();
    expect(scene.getChildCount()).toBe(0);
  });
});

describe('WebSGScene emulated viewport centering', () => {
  const mountedScenes: WebSGScene[] = [];

  function setupGlobals(props: Record<string, unknown>): void {
    addWebGlobals();
    _resetCachedDpiScale();
    const aa = GetGlobalAA() as Record<string, unknown>;
    delete aa.__hs_design_offset_x;
    delete aa.__hs_design_offset_y;
    Object.assign(aa, props);
  }

  function mountScene(): { scene: WebSGScene; div: HTMLDivElement } {
    const scene = new WebSGScene();
    scene.mount();
    mountedScenes.push(scene);
    return { scene, div: (scene as any).div as HTMLDivElement };
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    setCurrentWebLaunchSearch('');
    vi.mocked(createWebDevelopmentPreviewController).mockClear();
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true, writable: true });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true, writable: true });
  });

  afterEach(() => {
    for (const scene of mountedScenes.splice(0)) {
      scene.unmount();
    }
    delete (globalThis as Record<string, unknown>).__HS_WEB_LAUNCH_SEARCH;
  });

  it.each([
    ['expression=tv', true],
    ['expression=tv&devicePreview=off', false],
  ])('respects preview ownership for %s while retaining resize behavior', async (search, previewEnabled) => {
    setCurrentWebLaunchSearch(search);
    setupGlobals({
      __hs_expression: 'tv',
      __hs_design_width: 1000,
      __hs_design_height: 800,
      __hs_dpi_scale: 1,
    });
    const { div } = mountScene();
    await vi.dynamicImportSettled();
    expect(createWebDevelopmentPreviewController).toHaveBeenCalledTimes(previewEnabled ? 1 : 0);
    expect(div.style.transform).toBe('');
    Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true, writable: true });
    window.dispatchEvent(new Event('resize'));
    await vi.dynamicImportSettled();
    expect(createWebDevelopmentPreviewController).toHaveBeenCalledTimes(previewEnabled ? 1 : 0);
    if (!previewEnabled) expect(div.style.left).toBe('0px');
  });

  it('preserves the configured TV stage position in the browser viewport', () => {
    setupGlobals({
      __hs_expression: 'tv',
      __hs_design_width: 400,
      __hs_design_height: 800,
      __hs_dpi_scale: 1,
    });
    const { div } = mountScene();
    expect(div.style.transform).toBe('');
    expect(div.style.left).toBe('0px');
    expect(div.style.top).toBe('0px');
  });

  it('respects an explicit stage x offset', () => {
    setupGlobals({
      __hs_expression: 'tv',
      __hs_design_width: 400,
      __hs_design_height: 400,
      __hs_dpi_scale: 1,
      __hs_design_offset_x: 10,
    });
    const { div } = mountScene();
    expect(div.style.left).toBe('10px');
    expect(div.style.top).toBe('0px');
  });

  it('leaves TV expression untransformed at its configured offset', () => {
    setupGlobals({
      __hs_expression: 'tv',
      __hs_design_width: 1920,
      __hs_design_height: 1080,
      __hs_dpi_scale: 1,
    });
    const { div } = mountScene();
    expect(div.style.transform).toBe('');
    expect(div.style.left).toBe('0px');
    expect(div.style.top).toBe('0px');
  });

  it.each([
    ['rokusd', 640, 360, 1 / 3],
    ['rokuhd', 1280, 720, 2 / 3],
    ['rokufhd', 1920, 1080, 1],
  ] as const)(
    'sizes the unframed %s renderer to its exact output surface',
    (devicePreset, outputWidth, outputHeight, dpiScale) => {
      setupGlobals({
        __hs_expression: 'tv',
        __hs_design_width: outputWidth,
        __hs_design_height: outputHeight,
        __hs_device_preset: devicePreset,
        __hs_device_orientation: 'landscape',
        __hs_dpi_scale: dpiScale,
      });

      const { div } = mountScene();

      expect(div.style.width).toBe(`${outputWidth}px`);
      expect(div.style.height).toBe(`${outputHeight}px`);
      expect(div.style.transform).toBe('');
    },
  );

  it('preserves the fixed stage origin when the window resizes', () => {
    setupGlobals({
      __hs_expression: 'tv',
      __hs_design_width: 400,
      __hs_design_height: 800,
      __hs_dpi_scale: 1,
    });
    const { div } = mountScene();
    expect(div.style.left).toBe('0px');
    Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true, writable: true });
    window.dispatchEvent(new Event('resize'));
    expect(div.style.left).toBe('0px');
  });

  it('removes resize and development-preview ownership on unmount', () => {
    setupGlobals({
      __hs_expression: 'tv',
      __hs_design_width: 400,
      __hs_design_height: 800,
      __hs_dpi_scale: 1,
    });
    const { scene, div } = mountScene();
    const dispose = vi.fn();
    (scene as any)._developmentPreviewController = { refresh: vi.fn(), dispose };

    scene.unmount();
    mountedScenes.splice(mountedScenes.indexOf(scene), 1);
    Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true, writable: true });
    window.dispatchEvent(new Event('resize'));

    expect(dispose).toHaveBeenCalledOnce();
    expect(div.style.left).toBe('0px');
  });
});
