import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppUtils } from '@hs-src/hosanna-bridge-core/AppUtils';
import { Direction, Key, PlatformType } from '@hs-src/hosanna-bridge-core/api';
import { PlatformId } from '@hs-src/hosanna-bridge-core/platform-capabilities';
import { WebDeviceEmulationState } from '@hs-src/hosanna-bridge-targets/web/device-emulation/WebDeviceEmulationState';
import { HsInputEventType, KeyState } from '../input/input-api';
import type { HsInputEvent } from '../input/input-api';
import { InputAdapterManager } from '../input/InputAdapterManager';
import {
  collectHosannaDebugOverlaySnapshot,
  handleHosannaDebugOverlayInputEvent,
  handleHosannaDebugOverlayTouch,
  isHosannaDebugOverlayEnabled,
  mountHosannaDebugOverlay,
} from './HosannaDebugOverlay';

describe('HosannaDebugOverlay', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('CreateObject', (_objectType: string, nodeType: string) => {
      const node = createFakeGroup();
      configureFakeNodeType(node, nodeType);
      return node;
    });
    delete (globalThis as Record<string, unknown>).__HS_HOSANNA_DEBUG_OVERLAY;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_snapshot;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_dump;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_refresh;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_show;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_hide;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_select_tab;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_enable_hot_reload;
    delete (globalThis as Record<string, unknown>).__hs_web_device_emulation_snapshot;
    delete (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS;
    delete (globalThis as Record<string, unknown>).__hs_reload_bundle;
    delete (globalThis as Record<string, unknown>).__hs_reload_code;
    delete (globalThis as Record<string, unknown>).__hs_hosanna_debug_reload;
    delete (globalThis as Record<string, unknown>).GetGlobalAA;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('defaults off', () => {
    expect(isHosannaDebugOverlayEnabled({})).toBe(false);
    expect(isHosannaDebugOverlayEnabled({ hosannaDebugOverlay: '0' })).toBe(false);
  });

  it('enables from launch args', () => {
    expect(isHosannaDebugOverlayEnabled({ hosannaDebugOverlay: '1' })).toBe(true);
    expect(isHosannaDebugOverlayEnabled({ debugOverlay: '1' })).toBe(true);
    expect(isHosannaDebugOverlayEnabled({ hosannaDebugOverlay: true })).toBe(true);
  });

  it('enables from build config', () => {
    vi.spyOn(AppUtils, 'resolve').mockReturnValue({
      getConfig: (path: string) => path === 'hosannaDebugOverlay.isEnabled',
    } as never);

    expect(isHosannaDebugOverlayEnabled({})).toBe(true);
  });

  it('falls back to the runtime platform when launch metadata has no platform id', () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Roku);

    const snapshot = collectHosannaDebugOverlaySnapshot({});

    expect(snapshot.launch.expanded.platformId).toBe(PlatformType.Roku);
  });

  it('uses browser capability metadata before the generic runtime fallback', () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'platformCapabilities') {
        return { platformId: PlatformId.Web } as never;
      }
      return undefined as never;
    });

    const snapshot = collectHosannaDebugOverlaySnapshot({});

    expect(snapshot.launch.expanded.platformId).toBe(PlatformId.Web);
  });

  it('keeps explicit launch platform metadata ahead of capability metadata', () => {
    vi.spyOn(AppUtils, 'getPlatform').mockReturnValue(PlatformType.Web);
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'platformCapabilities') {
        return { platformId: PlatformId.Web } as never;
      }
      return undefined as never;
    });

    const snapshot = collectHosannaDebugOverlaySnapshot({ platformId: PlatformId.Roku });

    expect(snapshot.launch.expanded.platformId).toBe(PlatformId.Roku);
  });

  it('mounts a collapsed bubble only when enabled', () => {
    const parent = createFakeGroup();

    expect(mountHosannaDebugOverlay(parent, { launchArgs: {} })).toBeUndefined();
    expect(parent.children).toHaveLength(0);

    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(overlay?.id).toBe('hs_hosannaDebugOverlay');
    expect(overlay?.width).toBe(44);
    expect(overlay?.height).toBe(44);
    expect(overlay?.translation).toEqual([-22, 24]);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);
    expect(parent.children.map((child) => child.id)).toContain('hs_hosannaDebugOverlay');
  });

  it('styles the docked launcher as a white H handle with black text', () => {
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const bubbleLabel = findChild(overlay, 'hs_hosannaDebugBubbleLabel');
    const handleFont = bubbleLabel?.font as FakeDebugNode | undefined;

    expect(bubble?.color).toBe('#ffffff');
    expect(bubbleLabel?.text).toBe('H');
    expect(handleFont?.id).toBe('hs_hosannaDebugHandleFont');
    expect(handleFont?.uri).toBe('font:SmallestSystemFont');
    expect(handleFont?.size).toBe(18);
    expect(bubbleLabel?.color).toBe('#000000');
  });

  it('keeps the Label-based system-font resolvers owned by the overlay lifecycle', () => {
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    const resolverIds = [
      'hs_hosannaDebugHandleFontResolver',
      'hs_hosannaDebugTitleFontResolver',
      'hs_hosannaDebugBodyFontResolver',
    ];
    const resolvers = resolverIds.map(id => findChild(overlay, id));

    expect(resolvers.every(Boolean)).toBe(true);
    expect(resolvers.every(resolver => resolver?.visible === false)).toBe(true);
    expect(resolvers.every(resolver => resolver?.__hsDebugParent === overlay)).toBe(true);
    expect(parent.children).toEqual([overlay]);
  });

  it('uses readable typography and renders basic debug tabs with a scrollable body', () => {
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(readLabelFont(overlay, 'hs_hosannaDebugPanelTitle')?.size).toBe(9);
    expect(readLabelFont(overlay, 'hs_hosannaDebugPanelBody')?.size).toBe(12);
    expect(findChild(overlay, 'hs_hosannaDebugBodyScrollContainer')).toBeDefined();
    expect(findChild(overlay, 'hs_hosannaDebugBodyContent')).toBeDefined();
    expect(findChild(overlay, 'hs_hosannaDebugTabLabel_device')?.text).toBe('Device');
    expect(findChild(overlay, 'hs_hosannaDebugTabLabel_display')?.text).toBe('Display');
    expect(findChild(overlay, 'hs_hosannaDebugTabLabel_capabilities')?.text).toBe('Capabilities');
    expect(findChild(overlay, 'hs_hosannaDebugTabLabel_code')?.text).toBe('Code');
  });

  it('uses one retained 2x SceneGraph presentation for a 1920x1080 TV surface', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_expression: 'tv',
      __hs_form_factor: 'tv',
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
    const overlay = mountHosannaDebugOverlay(createFakeNativeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(overlay?.scale).toEqual([2, 2]);
    expect(overlay?.translation).toEqual([-22, 24]);
    expect(findChild(overlay, 'hs_hosannaDebugBubble')?.width).toBe(44);
    expect((overlay?.translation?.[0] ?? 0) + 44).toBeGreaterThan(0);
    expect((readLabelFont(overlay, 'hs_hosannaDebugBubbleLabel')?.size ?? 0) * 2).toBe(36);
    expect((readLabelFont(overlay, 'hs_hosannaDebugPanelTitle')?.size ?? 0) * 2).toBe(18);
    expect((readLabelFont(overlay, 'hs_hosannaDebugPanelBody')?.size ?? 0) * 2).toBe(24);

    activateDebugOverlayRemote(1_000);

    const panel = findChild(overlay, 'hs_hosannaDebugPanel');
    expect(panel?.visible).toBe(true);
    expect(panel?.width).toBe(496);
    expect((panel?.width ?? 0) * 2).toBe(992);
    expect((panel?.height ?? 0) * 2).toBe(584);
    expect((overlay?.translation?.[1] ?? 0) + (56 + (panel?.height ?? 0)) * 2)
      .toBeLessThanOrEqual(1080);
  });

  it('keeps a 1920x1080 desktop/web overlay at its compact 1x geometry', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_expression: 'web',
      __hs_form_factor: 'desktop',
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(overlay?.scale).toBeUndefined();
    expect(overlay?.translation).toEqual([-22, 24]);
    expect(readLabelFont(overlay, 'hs_hosannaDebugPanelBody')?.size).toBe(12);

    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();

    expect(overlay?.width).toBe(496);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.width).toBe(496);
  });

  it('clamps the TV presentation scale to fit a smaller design surface', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_expression: 'tv',
      __hs_form_factor: 'tv',
      __hs_design_width: 960,
      __hs_design_height: 540,
    });
    const overlay = mountHosannaDebugOverlay(createFakeNativeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const scale = overlay?.scale?.[0] ?? 1;

    expect(scale).toBeGreaterThan(1);
    expect(scale).toBeLessThan(2);

    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();

    const panel = findChild(overlay, 'hs_hosannaDebugPanel');
    expect((panel?.width ?? 0) * scale).toBeLessThanOrEqual(960);
    expect((overlay?.translation?.[1] ?? 0) + (56 + (panel?.height ?? 0)) * scale)
      .toBeLessThanOrEqual(540);
  });

  it('uses registered TV capabilities when expression globals are unavailable', () => {
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'platformCapabilities') {
        return { expression: 'tv', formFactor: 'tv' } as never;
      }
      return undefined as never;
    });
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });

    const overlay = mountHosannaDebugOverlay(createFakeNativeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(overlay?.scale).toEqual([2, 2]);
    expect(overlay?.translation).toEqual([-22, 24]);
  });

  it('reveals the docked handle on first click and opens the panel on the next click', () => {
    vi.useFakeTimers();
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const panel = findChild(overlay, 'hs_hosannaDebugPanel');

    dispatchDebugEvent(bubble, 'click', { clientX: 0, clientY: 44 });

    expect(overlay?.translation).toEqual([0, 24]);
    expect(panel?.visible).toBe(false);

    dispatchDebugEvent(bubble, 'click', { clientX: 22, clientY: 44 });

    expect(overlay?.width).toBe(496);
    expect(panel?.visible).toBe(true);
  });

  it('returns an untouched revealed handle half off-screen after three seconds', () => {
    vi.useFakeTimers();
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');

    dispatchDebugEvent(bubble, 'click', { clientX: 0, clientY: 44 });
    vi.advanceTimersByTime(2999);

    expect(overlay?.translation).toEqual([0, 24]);

    vi.advanceTimersByTime(1);

    expect(overlay?.translation).toEqual([-22, 24]);
  });

  it('allows a later click to open after a pointer-only reveal from the hidden edge', () => {
    vi.useFakeTimers();
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const panel = findChild(overlay, 'hs_hosannaDebugPanel');

    dispatchDebugEvent(bubble, 'pointerdown', { clientX: 0, clientY: 44, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointerup', { clientX: 0, clientY: 44, pointerId: 7 });
    vi.advanceTimersByTime(0);
    dispatchDebugEvent(bubble, 'click', { clientX: 22, clientY: 44 });

    expect(panel?.visible).toBe(true);
  });

  it('drags vertically and snaps to the nearest left or right border at the drop position', () => {
    vi.useFakeTimers();
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');

    dispatchDebugEvent(bubble, 'click', { clientX: 0, clientY: 44 });
    dispatchDebugEvent(bubble, 'pointerdown', { clientX: 22, clientY: 46, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointermove', { clientX: 1800, clientY: 500, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointerup', { clientX: 1800, clientY: 500, pointerId: 7 });

    expect(overlay?.translation).toEqual([1876, 478]);

    vi.advanceTimersByTime(3000);

    expect(overlay?.translation).toEqual([1898, 478]);
  });

  it('uses external web scale for TV dragging and scaled visual extents for docking', () => {
    vi.useFakeTimers();
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_expression: 'tv',
      __hs_form_factor: 'tv',
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const panel = findChild(overlay, 'hs_hosannaDebugPanel');

    // A 44px rendered handle for an 88du visual handle represents a 0.5x web stage.
    dispatchDebugEvent(bubble, 'click', { clientX: 0, clientY: 22 });
    dispatchDebugEvent(bubble, 'pointerdown', { clientX: 22, clientY: 23, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointermove', { clientX: 922, clientY: 523, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointerup', { clientX: 922, clientY: 523, pointerId: 7 });

    expect(overlay?.translation).toEqual([1832, 992]);

    vi.advanceTimersByTime(3000);

    expect(overlay?.translation).toEqual([1854, 992]);

    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();

    expect(overlay?.translation).toEqual([1832, 384]);
    expect(panel?.translation).toEqual([-452, 56]);
    expect(1832 + (-452 + 496) * 2).toBe(1920);
  });

  it('opens the right-docked panel back into the screen', () => {
    const parent = createFakeGroup();
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const panel = findChild(overlay, 'hs_hosannaDebugPanel');

    dispatchDebugEvent(bubble, 'click', { clientX: 0, clientY: 44 });
    dispatchDebugEvent(bubble, 'pointerdown', { clientX: 22, clientY: 46, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointermove', { clientX: 1800, clientY: 500, pointerId: 7 });
    dispatchDebugEvent(bubble, 'pointerup', { clientX: 1800, clientY: 500, pointerId: 7 });
    dispatchDebugEvent(bubble, 'click', { clientX: 1898, clientY: 500 });
    dispatchDebugEvent(bubble, 'click', { clientX: 1898, clientY: 500 });

    expect(panel?.visible).toBe(true);
    expect(panel?.translation).toEqual([-452, 56]);
  });

  it('exposes debug helpers that can expand and refresh the panel', () => {
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    const dump = (globalThis as { __hs_hosanna_debug_dump?: () => string }).__hs_hosanna_debug_dump;
    const show = (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show;

    expect(dump?.()).toContain('Expression');
    expect(show?.()).toContain('Detected device');
    expect(overlay?.width).toBe(496);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(true);
  });

  it('switches tabs from web clicks and formats display/capability details', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_expression: 'tv',
      __hs_form_factor: 'tv',
      __hs_device_orientation: 'landscape',
      __hs_design_width: 1920,
      __hs_design_height: 1080,
      __hs_device_dpi: 220,
      __hs_screen_info: {
        viewportWidth: 1280,
        viewportHeight: 720,
        screenWidth: 3840,
        screenHeight: 2160,
        devicePixelRatio: 2,
        safeAreaInsets: { top: 10, right: 20, bottom: 30, left: 40 },
      },
    });
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'platformCapabilities') {
        return {
          platformId: 'roku',
          runtime: 'roku',
          os: 'roku',
          input: { touch: false, mouse: false, keyboard: true, remote: true },
          video: { htmlElementPlayback: false },
          storage: { registry: false, fileSystem: true },
        } as never;
      }
      return undefined as never;
    });
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    const displayTab = findChild(overlay, 'hs_hosannaDebugTab_display');
    const capabilitiesTab = findChild(overlay, 'hs_hosannaDebugTab_capabilities');
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');

    dispatchDebugEvent(displayTab, 'click');

    expect(body?.text).toContain('Design: 1920x1080');
    expect(body?.text).toContain('Resolution: 1280x720');
    expect(body?.text).toContain('DPR/DPI: 2 / 220');

    dispatchDebugEvent(capabilitiesTab, 'click');

    expect(body?.text).toContain('Platform: roku');
    expect(body?.text).toContain('Input: touch=no mouse=no keyboard=yes remote=yes');
  });

  it('reports the same effective identity, state, and capabilities supplied by web emulation', () => {
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    state.patch({
      capabilities: {
        hdr: { available: false },
      },
      runtime: {
        network: { connectionType: 'wifi' },
        memory: { level: 'Low' },
      },
    });
    (globalThis as Record<string, unknown>).__hs_web_device_emulation_snapshot = () => state.getSnapshot();
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');

    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();

    expect(body?.text).toContain('Emulated: Roku FHD (roku-tv)');
    expect(body?.text).toContain('network=wifi/yes');
    expect(body?.text).toContain('memory=Low');
    expect(body?.text).toContain('Identity: Roku FHD os=Roku OS 14');

    (globalThis as { __hs_hosanna_debug_select_tab?: (tab: string) => string })
      .__hs_hosanna_debug_select_tab?.('capabilities');

    expect(body?.text).toContain('Emulated profile: roku-tv preset=rokufhd rev=1');
    expect(body?.text).toContain('Input:\n  touch=no');
    expect(body?.text).toContain('Connectivity:\n  wifi=yes ethernet=yes');
    expect(body?.text).toContain('Output:\n  hdr=no hdmi=yes');

    state.patch({ capabilities: { captions: false } });
    (globalThis as { __hs_hosanna_debug_refresh?: () => string }).__hs_hosanna_debug_refresh?.();
    expect(body?.text).toContain('captions=no');
    expect((body?.height ?? 0)).toBeGreaterThan(findChild(overlay, 'hs_hosannaDebugBodyScrollContainer')?.height ?? 0);
  });

  it('formats code hot-reload status and enables it from the Code tab button', () => {
    let status: {
      available: boolean;
      enabled: boolean;
      url: string;
      version: number;
      reloadCount: number;
      lastLoadTimeMs: number;
      lastReloadTimeMs?: number;
      message: string;
    } = {
      available: true,
      enabled: false,
      url: 'http://127.0.0.1:5179/src/index.ts',
      version: 2,
      reloadCount: 0,
      lastLoadTimeMs: 1700000000000,
      message: 'idle',
    };
    const reloadBundle = vi.fn(() => {
      status = { ...status, enabled: true, version: 3, reloadCount: 1, lastReloadTimeMs: 1700000005000, message: 'enabled' };
      (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS = status;
    });
    (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS = status;
    (globalThis as Record<string, unknown>).__hs_reload_bundle = reloadBundle;
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    (globalThis as { __hs_hosanna_debug_select_tab?: (tab: string) => string }).__hs_hosanna_debug_select_tab?.('code');

    expect(body?.text).toContain('Hot reload: available/off');
    expect(body?.text).toContain('Last load: 2023-11-14');

    dispatchDebugEvent(findChild(overlay, 'hs_hosannaDebugEnableHotReloadButton'), 'click');

    expect(reloadBundle).toHaveBeenCalledOnce();
    expect(body?.text).toContain('Hot reload: available/on');
    expect(body?.text).toContain('Reloads: 1');
    expect(body?.text).toContain('Last reload: 2023-11-14');
  });

  it('activates overlay buttons from web pointer up without waiting for a synthesized click', () => {
    (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS = { available: true, enabled: false };
    (globalThis as Record<string, unknown>).__hs_reload_bundle = vi.fn(() => {
      (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS = { available: true, enabled: true };
    });
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    (globalThis as { __hs_hosanna_debug_select_tab?: (tab: string) => string }).__hs_hosanna_debug_select_tab?.('code');

    const button = findChild(overlay, 'hs_hosannaDebugEnableHotReloadButton');
    const down = dispatchDebugEvent(button, 'pointerdown', { pointerId: 17 });
    const up = dispatchDebugEvent(button, 'pointerup', { pointerId: 17 });

    expect(down.preventDefault).toHaveBeenCalled();
    expect(up.preventDefault).toHaveBeenCalled();
    expect(body?.text).toContain('Hot reload: available/on');
  });

  it('switches tabs and consumes events from the native overlay touch handler', () => {
    const parent = createFakeNativeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    }) as unknown as FakeDebugNode;
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();

    const displayTab = findChild(overlay, 'hs_hosannaDebugTab_display');
    const point = centerPointForNode(overlay, displayTab);

    expect(handleHosannaDebugOverlayTouch({
      phase: 'start',
      sceneX: point.x,
      sceneY: point.y,
      pointerId: 9,
    })).toBe(true);
    expect(handleHosannaDebugOverlayTouch({
      phase: 'end',
      sceneX: point.x,
      sceneY: point.y,
      pointerId: 9,
    })).toBe(true);

    expect(findChild(overlay, 'hs_hosannaDebugPanelBody')?.text).toContain('Resolution');
  });

  it('uses scaled overlay hit zones for native touch coordinates', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 393,
      __hs_design_height: 852,
    });
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    }) as unknown as FakeDebugNode;
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    overlay!.div.getBoundingClientRect = () => ({
      width: (overlay?.width ?? 0) * 0.5,
      height: (overlay?.height ?? 0) * 0.5,
    });

    const displayTab = findChild(overlay, 'hs_hosannaDebugTab_display');
    const point = centerPointForNode(overlay, displayTab);
    const scaledPoint = { x: point.x * 0.5, y: point.y * 0.5 };

    expect(handleHosannaDebugOverlayTouch({
      phase: 'start',
      sceneX: scaledPoint.x,
      sceneY: scaledPoint.y,
      pointerId: 9,
    })).toBe(true);
    expect(handleHosannaDebugOverlayTouch({
      phase: 'end',
      sceneX: scaledPoint.x,
      sceneY: scaledPoint.y,
      pointerId: 9,
    })).toBe(true);

    expect(findChild(overlay, 'hs_hosannaDebugPanelBody')?.text).toContain('Resolution');
  });

  it('keeps native touch hit zones aligned with the TV presentation scale', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_expression: 'tv',
      __hs_form_factor: 'tv',
      __hs_design_width: 1920,
      __hs_design_height: 1080,
    });
    const overlay = mountHosannaDebugOverlay(createFakeNativeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    }) as unknown as FakeDebugNode;
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();

    const displayTab = findChild(overlay, 'hs_hosannaDebugTab_display');
    const logicalPoint = centerPointForNode(overlay, displayTab);
    const translation = overlay.translation ?? [0, 0];
    const presentationScale = overlay.scale?.[0] ?? 1;
    const scenePoint = {
      x: translation[0] + (logicalPoint.x - translation[0]) * presentationScale,
      y: translation[1] + (logicalPoint.y - translation[1]) * presentationScale,
    };

    expect(handleHosannaDebugOverlayTouch({
      phase: 'start',
      sceneX: scenePoint.x,
      sceneY: scenePoint.y,
      pointerId: 9,
    })).toBe(true);
    expect(handleHosannaDebugOverlayTouch({
      phase: 'end',
      sceneX: scenePoint.x,
      sceneY: scenePoint.y,
      pointerId: 9,
    })).toBe(true);

    expect(findChild(overlay, 'hs_hosannaDebugPanelBody')?.text).toContain('Resolution');
  });

  it('fits the expanded panel inside a compact design surface', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 393,
      __hs_design_height: 852,
    });
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const show = (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show;

    show?.();

    const panel = findChild(overlay, 'hs_hosannaDebugPanel');
    const title = findChild(overlay, 'hs_hosannaDebugPanelTitle');
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');

    expect(overlay?.width).toBe(377);
    expect(panel?.width).toBe(377);
    expect(title?.width).toBe(353);
    expect(body?.width).toBe(353);
    expect(panel?.visible).toBe(true);
  });

  it('allocates scrolling height for wrapped capability rows on compact surfaces', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 320,
      __hs_design_height: 568,
    });
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    (globalThis as Record<string, unknown>).__hs_web_device_emulation_snapshot = () => state.getSnapshot();
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    (globalThis as { __hs_hosanna_debug_select_tab?: (tab: string) => string })
      .__hs_hosanna_debug_select_tab?.('capabilities');
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');
    const viewport = findChild(overlay, 'hs_hosannaDebugBodyScrollContainer');
    const explicitLineCount = body?.text?.split('\n').length ?? 0;

    expect(body?.width).toBe(280);
    expect(body?.maxLines).toBeGreaterThan(explicitLineCount + 2);
    expect(body?.height ?? 0).toBeGreaterThan(viewport?.height ?? 0);
  });

  it('keeps every debug tab reachable on a compact preview surface', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 184,
      __hs_design_height: 224,
    });
    const state = new WebDeviceEmulationState('roku-tv', 'rokufhd');
    (globalThis as Record<string, unknown>).__hs_web_device_emulation_snapshot = () => state.getSnapshot();
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    const panel = findChild(overlay, 'hs_hosannaDebugPanel');
    const body = findChild(overlay, 'hs_hosannaDebugPanelBody');
    const panelContentRight = (panel?.width ?? 0) - 12;

    for (const id of ['device', 'display', 'capabilities', 'code']) {
      const tab = findChild(overlay, `hs_hosannaDebugTab_${id}`);
      expect((tab?.translation?.[0] ?? 0) + (tab?.width ?? 0)).toBeLessThanOrEqual(panelContentRight);
    }
    expect(findChild(overlay, 'hs_hosannaDebugTabLabel_capabilities')?.text).toBe('Caps');

    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    dispatchDebugEvent(findChild(overlay, 'hs_hosannaDebugTab_capabilities'), 'click');

    expect(body?.text).toContain('Emulated profile: roku-tv preset=rokufhd');
  });

  it('reflows an open debug panel when device metrics become compact', () => {
    let designWidth = 1920;
    let designHeight = 1080;
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: designWidth,
      __hs_design_height: designHeight,
    });
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    (globalThis as { __hs_hosanna_debug_show?: () => string }).__hs_hosanna_debug_show?.();
    expect(findChild(overlay, 'hs_hosannaDebugTab_capabilities')?.width).toBe(122);

    designWidth = 184;
    designHeight = 224;
    (globalThis as { __hs_hosanna_debug_refresh?: () => string }).__hs_hosanna_debug_refresh?.();

    const panel = findChild(overlay, 'hs_hosannaDebugPanel');
    expect(overlay?.width).toBe(168);
    expect(panel?.width).toBe(168);
    expect(findChild(overlay, 'hs_hosannaDebugTabLabel_capabilities')?.text).toBe('Caps');
    for (const id of ['device', 'display', 'capabilities', 'code']) {
      const tab = findChild(overlay, `hs_hosannaDebugTab_${id}`);
      expect((tab?.translation?.[0] ?? 0) + (tab?.width ?? 0)).toBeLessThanOrEqual(156);
    }
  });

  it('captures input at exactly five seconds of Play and releases it on the next five-second hold', () => {
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Play, KeyState.None, 1_000))).toBe(true);
    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Play, KeyState.LongPressUpdate, 5_999, 4_999))).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);

    const activationEvent = debugKeyEvent(Key.Play, KeyState.LongPressUpdate, 6_000, 5_000);
    expect(handleHosannaDebugOverlayInputEvent(activationEvent)).toBe(true);
    expect(activationEvent.isInputCancelled).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanelTitle')?.text).toBe('Hosanna Debug [REMOTE]');
    expect(findChild(overlay, 'hs_hosannaDebugBubble')?.color).toBe('#00d8ffff');
    expect(collectHosannaDebugOverlaySnapshot().runtime).toMatchObject({
      overlayExpanded: true,
      overlayInputCaptured: true,
      overlayActiveTab: 'device',
      overlayRemoteTarget: 'tabs',
    });

    expect(handleHosannaDebugOverlayInputEvent(
      debugKeyEvent(Key.Play, KeyState.LongPressEnd, 6_000, 5_000, true),
    )).toBe(true);
    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Play, KeyState.None, 10_000))).toBe(true);
    const releaseEvent = debugKeyEvent(Key.Play, KeyState.LongPressUpdate, 15_000, 5_000);
    expect(handleHosannaDebugOverlayInputEvent(releaseEvent)).toBe(true);
    expect(releaseEvent.isInputCancelled).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);
    expect(findChild(overlay, 'hs_hosannaDebugPanelTitle')?.text).toBe('Hosanna Debug');
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayInputCaptured).toBe(false);
  });

  it('synchronizes host capture and exits on browser Back Press before swallowing its release', () => {
    const setSystemKeyCaptureActive = vi.fn();
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'inputAdapterManager') {
        return { setSystemKeyCaptureActive } as never;
      }
      return undefined as never;
    });
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    activateDebugOverlayRemote(1_000);

    const backDown = debugKeyEvent(Key.Back, KeyState.Press, 7_000);
    backDown.sourceAdapter = 'keyboard';
    expect(handleHosannaDebugOverlayInputEvent(backDown)).toBe(true);
    expect(backDown.isInputCancelled).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayInputCaptured).toBe(false);

    const backUp = debugKeyEvent(Key.Back, KeyState.Release, 7_010);
    backUp.sourceAdapter = 'keyboard';
    expect(handleHosannaDebugOverlayInputEvent(backUp)).toBe(true);
    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Back, KeyState.Press, 7_020))).toBe(false);
    expect(setSystemKeyCaptureActive.mock.calls).toEqual([[false], [true], [false]]);

  });

  it('replays a sub-five-second Play hold and activates when key-up reaches the threshold', () => {
    const focusManager = { handleInputEvent: vi.fn() };
    const inputAdapterManager = new InputAdapterManager();
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'inputAdapterManager') {
        return inputAdapterManager as never;
      }
      if (key === 'focusManager') {
        return focusManager as never;
      }
      return undefined as never;
    });
    const overlay = mountHosannaDebugOverlay(createFakeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    inputAdapterManager.setSystemKeyHandler(handleHosannaDebugOverlayInputEvent);

    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.None, 1_000));
    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.Press, 1_120));
    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.Release, 1_120));
    expect(focusManager.handleInputEvent.mock.calls.map(call => call[0].keyState))
      .toEqual([KeyState.Press, KeyState.Release]);
    focusManager.handleInputEvent.mockClear();

    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.None, 2_000));
    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.LongPress, 2_500, 500));
    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.LongPressEnd, 6_999, 4_999));

    const replayedEvents = focusManager.handleInputEvent.mock.calls.map(call => call[0] as HsInputEvent);
    expect(replayedEvents.map(event => event.keyState)).toEqual([KeyState.Press, KeyState.Release]);
    expect(replayedEvents.map(event => event.longPress)).toEqual([undefined, undefined]);
    expect(replayedEvents.map(event => event.phase)).toEqual([undefined, 'finish']);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayInputCaptured).toBe(false);

    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.None, 10_000));
    inputAdapterManager.dispatchInputEvent(debugKeyEvent(Key.Play, KeyState.LongPress, 10_500, 500));
    const thresholdRelease = debugKeyEvent(Key.Play, KeyState.LongPressEnd, 15_000, 0);
    inputAdapterManager.dispatchInputEvent(thresholdRelease);

    expect(focusManager.handleInputEvent).toHaveBeenCalledTimes(2);
    expect(thresholdRelease.isInputCancelled).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(true);
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayInputCaptured).toBe(true);
  });

  it('marshals captured remote input across tabs, body scrolling, and the Code action', () => {
    (globalThis as Record<string, unknown>).GetGlobalAA = () => ({
      __hs_design_width: 184,
      __hs_design_height: 224,
    });
    (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS = { available: true, enabled: false };
    const reloadBundle = vi.fn(() => {
      (globalThis as Record<string, unknown>).__HS_HOT_RELOAD_STATUS = { available: true, enabled: true };
    });
    (globalThis as Record<string, unknown>).__hs_reload_bundle = reloadBundle;
    const overlay = mountHosannaDebugOverlay(createFakeNativeGroup(), {
      launchArgs: { hosannaDebugOverlay: '1' },
    });
    activateDebugOverlayRemote(1_000);

    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Right, KeyState.None, 7_000))).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugTab_display')?.color).toBe('#00d8ffff');
    expect(findChild(overlay, 'hs_hosannaDebugPanelBody')?.text).toContain('Resolution');

    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Right, KeyState.None, 7_100));
    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Down, KeyState.None, 7_200));
    expect(findChild(overlay, 'hs_hosannaDebugBodyFocus')?.visible).toBe(true);
    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Down, KeyState.None, 7_300));
    expect(findChild(overlay, 'hs_hosannaDebugBodyContent')?.translation?.[1]).toBeLessThan(0);

    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Up, KeyState.None, 7_400));
    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Up, KeyState.None, 7_500));
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayRemoteTarget).toBe('tabs');

    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Right, KeyState.None, 7_600));
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayActiveTab).toBe('code');
    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Down, KeyState.None, 7_700));
    for (let index = 0; index < 4; index++) {
      handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Down, KeyState.None, 7_800 + index * 100));
    }
    expect(collectHosannaDebugOverlaySnapshot().runtime.overlayRemoteTarget).toBe('action');
    expect(findChild(overlay, 'hs_hosannaDebugEnableHotReloadButton')?.color).toBe('#00d8ffff');

    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Ok, KeyState.None, 8_300));
    expect(reloadBundle).toHaveBeenCalledOnce();
    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Ok, KeyState.LongPress, 8_800, 500));
    handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Ok, KeyState.LongPressUpdate, 9_000, 700));
    expect(reloadBundle).toHaveBeenCalledOnce();

    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Back, KeyState.None, 9_100))).toBe(true);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);
    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Back, KeyState.Press, 9_150))).toBe(true);
    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Back, KeyState.Release, 9_150))).toBe(true);
    expect(handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Back, KeyState.Press, 9_200))).toBe(false);
  });

  it('reuses one runtime and one set of web listeners when remounted, while restoring topmost order', () => {
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'first' },
    });
    activateDebugOverlayRemote(1_000);
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const clickListenerCount = bubble?.div.listeners.click?.length;
    parent.createChild('LaterSibling').id = 'laterSibling';

    const remounted = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'second' },
    });

    expect(remounted).toBe(overlay);
    expect(parent.children.filter((child) => child.id === 'hs_hosannaDebugOverlay')).toHaveLength(1);
    expect(parent.children[parent.children.length - 1]).toBe(overlay);
    expect(bubble?.div.listeners.click).toHaveLength(clickListenerCount ?? 0);
    expect(findChild(overlay, 'hs_hosannaDebugPanelTitle')?.text).toBe('Hosanna Debug [REMOTE]');
    expect(collectHosannaDebugOverlaySnapshot().launch.raw.app).toBe('second');
  });

  it('tears down an old scene runtime and rebinds an existing overlay by node identity', () => {
    vi.useFakeTimers();
    const firstParent = createFakeGroup();
    const firstOverlay = mountHosannaDebugOverlay(firstParent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'first' },
    });
    const firstBubble = findChild(firstOverlay, 'hs_hosannaDebugBubble');
    const firstPanel = findChild(firstOverlay, 'hs_hosannaDebugPanel');

    dispatchDebugEvent(firstBubble, 'click');
    expect(firstOverlay?.translation).toEqual([0, 24]);

    const secondParent = createFakeGroup();
    const secondOverlay = mountHosannaDebugOverlay(secondParent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'second' },
    });
    const secondBubble = findChild(secondOverlay, 'hs_hosannaDebugBubble');
    const secondPanel = findChild(secondOverlay, 'hs_hosannaDebugPanel');

    vi.advanceTimersByTime(3000);
    expect(firstOverlay?.translation).toEqual([0, 24]);

    const rebound = mountHosannaDebugOverlay(firstParent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'rebound' },
    });

    expect(rebound).toBe(firstOverlay);
    dispatchDebugEvent(secondBubble, 'click');
    expect(secondPanel?.visible).toBe(false);
    dispatchDebugEvent(firstBubble, 'click');
    expect(firstPanel?.visible).toBe(true);
    expect(collectHosannaDebugOverlaySnapshot().launch.raw.app).toBe('rebound');
  });

  it('uses the retained runtime disposer to clear timers and rebind listeners after module reload', async () => {
    vi.useFakeTimers();
    const parent = createFakeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'before-reload' },
    });
    const bubble = findChild(overlay, 'hs_hosannaDebugBubble');
    const panel = findChild(overlay, 'hs_hosannaDebugPanel');

    dispatchDebugEvent(bubble, 'click');
    expect(overlay?.translation).toEqual([0, 24]);
    expect(bubble?.div.listeners.click).toHaveLength(1);

    vi.advanceTimersByTime(1000);

    vi.resetModules();
    const reloadedOverlayModule = await import('./HosannaDebugOverlay');
    const remounted = reloadedOverlayModule.mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1', app: 'after-reload' },
    });

    // The old timer would dock now; the rebound controller owns a fresh delay.
    vi.advanceTimersByTime(2000);
    expect(remounted).toBe(overlay);
    expect(overlay?.translation).toEqual([0, 24]);
    expect(bubble?.div.listeners.click).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    expect(overlay?.translation).toEqual([-22, 24]);

    dispatchDebugEvent(bubble, 'click');
    dispatchDebugEvent(bubble, 'click');
    expect(panel?.visible).toBe(true);
    expect(reloadedOverlayModule.collectHosannaDebugOverlaySnapshot().launch.raw.app).toBe('after-reload');

    reloadedOverlayModule.mountHosannaDebugOverlay(parent, { launchArgs: {} });
  });

  it('falls back to the registered Hosanna device when platform globals are unavailable', () => {
    vi.spyOn(AppUtils, 'resolve').mockImplementation((key: string) => {
      if (key === 'hosannaDevice') {
        return {
          expression: 'tv',
          deviceLayoutOrientation: 'landscape',
          deviceDpi: 320,
          layoutInfo: {
            mode: 'tv',
            designWidth: 1280,
            designHeight: 720,
          },
          resolutionInfo: { width: 3840, height: 2160 },
          screenInfo: { viewportWidth: 1280, viewportHeight: 720 },
        } as never;
      }
      return undefined as never;
    });

    expect(collectHosannaDebugOverlaySnapshot().device).toMatchObject({
      expression: 'tv',
      formFactor: 'tv',
      orientation: 'landscape',
      designWidth: 1280,
      designHeight: 720,
      deviceDpi: 320,
      screenInfo: { viewportWidth: 1280, viewportHeight: 720 },
    });
  });

  it('does not auto-expand on native nodes without DOM pointer interactions', () => {
    const parent = createFakeNativeGroup();
    const overlay = mountHosannaDebugOverlay(parent, {
      launchArgs: { hosannaDebugOverlay: '1' },
    });

    expect(overlay?.translation).toEqual([-22, 24]);
    expect(overlay?.width).toBe(44);
    expect(overlay?.height).toBe(44);
    expect(findChild(overlay, 'hs_hosannaDebugPanel')?.visible).toBe(false);
  });
});

function activateDebugOverlayRemote(startedAt: number): void {
  handleHosannaDebugOverlayInputEvent(debugKeyEvent(Key.Play, KeyState.None, startedAt));
  handleHosannaDebugOverlayInputEvent(
    debugKeyEvent(Key.Play, KeyState.LongPressUpdate, startedAt + 5_000, 5_000),
  );
  handleHosannaDebugOverlayInputEvent(
    debugKeyEvent(Key.Play, KeyState.LongPressEnd, startedAt + 5_000, 5_000, true),
  );
}

function debugKeyEvent(
  key: Key,
  keyState: KeyState,
  timestamp: number,
  elapsedMs?: number,
  isCancelled = false,
): HsInputEvent {
  const direction = key === Key.Up
    ? Direction.Up
    : key === Key.Down
      ? Direction.Down
      : key === Key.Left
        ? Direction.Left
        : key === Key.Right
          ? Direction.Right
          : Direction.None;
  const hasLongPress = keyState === KeyState.LongPress
    || keyState === KeyState.LongPressUpdate
    || keyState === KeyState.LongPressEnd;
  return {
    type: HsInputEventType.Key,
    key,
    keyState,
    direction,
    timestamp,
    sourceAdapter: 'testRemote',
    isKeyPress: keyState === KeyState.Press || keyState === KeyState.LongPress,
    isKeyRelease: keyState === KeyState.Release || keyState === KeyState.LongPressEnd,
    preventDefault: false,
    consumed: false,
    isInputCancelled: isCancelled,
    longPress: hasLongPress ? {
      id: `${key}:gesture`,
      thresholdMs: 500,
      elapsedMs: elapsedMs ?? 0,
      progress: Math.min(1, (elapsedMs ?? 0) / 500),
      completed: keyState === KeyState.LongPressEnd && !isCancelled,
      isCancelled,
      cancelReason: isCancelled ? 'manual' : undefined,
    } : undefined,
    view: undefined as never,
  };
}

interface FakeDebugNode {
  id?: string;
  width?: number;
  height?: number;
  translation?: [number, number];
  scale?: [number, number];
  color?: string;
  text?: string;
  maxLines?: number;
  font?: string | FakeDebugNode;
  visible?: boolean;
  size?: number;
  uri?: string;
  fallbackGlyph?: string;
  children: FakeDebugNode[];
  div: FakeDebugDiv;
  render: ReturnType<typeof vi.fn>;
  createChild(nodeType: string): FakeDebugNode;
  appendChild(child: FakeDebugNode): boolean;
  removeChild(child: FakeDebugNode): boolean;
  getChildCount(): number;
  getChild(index: number): FakeDebugNode | undefined;
  isSameNode(node: FakeDebugNode): boolean;
  __hsDebugIdentity: number;
  __hsDebugParent?: FakeDebugNode;
}

let nextFakeDebugNodeIdentity = 1;

function createFakeGroup(): FakeDebugNode {
  const group: FakeDebugNode = {
    id: 'parent',
    width: 0,
    height: 0,
    children: [] as FakeDebugNode[],
    div: createFakeDiv(),
    render: vi.fn(),
    __hsDebugIdentity: nextFakeDebugNodeIdentity++,
    createChild(nodeType: string) {
      const child = createFakeGroup();
      configureFakeNodeType(child, nodeType);
      child.__hsDebugParent = this;
      this.children.push(child);
      return child;
    },
    appendChild(child: FakeDebugNode) {
      child.__hsDebugParent = this;
      this.children.push(child);
      return true;
    },
    removeChild(child: FakeDebugNode) {
      const index = this.children.indexOf(child);
      if (index < 0) {
        return false;
      }
      this.children.splice(index, 1);
      child.__hsDebugParent = undefined;
      return true;
    },
    getChildCount() {
      return this.children.length;
    },
    getChild(index: number) {
      return this.children[index];
    },
    isSameNode(node: FakeDebugNode) {
      return this.__hsDebugIdentity === node.__hsDebugIdentity;
    },
  };
  return group;
}

function configureFakeNodeType(node: FakeDebugNode, nodeType: string): void {
  node.id = nodeType;
  if (nodeType !== 'Label') return;

  let resolvedFont: FakeDebugNode | undefined;
  Object.defineProperty(node, 'font', {
    configurable: true,
    get: () => resolvedFont,
    set: (value: string | FakeDebugNode | undefined) => {
      if (typeof value === 'string') {
        resolvedFont = createFakeGroup();
        resolvedFont.id = 'Font';
        resolvedFont.uri = value;
      } else {
        resolvedFont = value;
      }
    },
  });
}

function centerPointForNode(root: FakeDebugNode | undefined, node: FakeDebugNode | undefined): { x: number; y: number } {
  if (!root || !node) {
    return { x: 0, y: 0 };
  }
  let x = (node.width ?? 0) / 2;
  let y = (node.height ?? 0) / 2;
  let current: FakeDebugNode | undefined = node;
  while (current) {
    x += current.translation?.[0] ?? 0;
    y += current.translation?.[1] ?? 0;
    if (current === root) {
      break;
    }
    current = current.__hsDebugParent;
  }
  return { x, y };
}

function createFakeNativeGroup(): FakeDebugNode {
  const group = createFakeGroup();
  delete (group as Partial<FakeDebugNode>).div;
  group.createChild = function createChild(nodeType: string): FakeDebugNode {
    const child = createFakeNativeGroup();
    configureFakeNodeType(child, nodeType);
    child.__hsDebugParent = this;
    this.children.push(child);
    return child;
  };
  return group;
}

interface FakeDebugDiv {
  style: Record<string, string>;
  listeners: Record<string, Array<(event: Event) => void>>;
  __hsDebugToggleInstalled?: boolean;
  __hsDebugDragInstalled?: boolean;
  addEventListener(eventName: string, listener: (event: Event) => void): void;
  removeEventListener(eventName: string, listener: (event: Event) => void): void;
  setAttribute(name: string, value: string): void;
  setPointerCapture(pointerId: number): void;
  releasePointerCapture(pointerId: number): void;
  getBoundingClientRect(): { width: number; height: number };
}

function createFakeDiv(): FakeDebugDiv {
  return {
    style: {},
    listeners: {},
    addEventListener(eventName: string, listener: (event: Event) => void): void {
      this.listeners[eventName] ??= [];
      this.listeners[eventName].push(listener);
    },
    removeEventListener(eventName: string, listener: (event: Event) => void): void {
      const listeners = this.listeners[eventName];
      if (!listeners) return;
      const index = listeners.indexOf(listener);
      if (index >= 0) listeners.splice(index, 1);
    },
    setAttribute: vi.fn(),
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    getBoundingClientRect: () => ({ width: 44, height: 44 }),
  };
}

function dispatchDebugEvent(
  node: FakeDebugNode | undefined,
  eventName: string,
  eventInit: Partial<PointerEvent & MouseEvent> = {}
): Event {
  const event = {
    type: eventName,
    button: 0,
    pointerId: 1,
    pointerType: 'mouse',
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    ...eventInit,
  } as unknown as Event;

  for (const listener of node?.div.listeners[eventName] ?? []) {
    listener(event);
  }

  return event;
}

function findChild(node: unknown, id: string): FakeDebugNode | undefined {
  const current = node as Partial<FakeDebugNode> | undefined;
  if (!current) {
    return undefined;
  }
  if (current.id === id) {
    return current as FakeDebugNode;
  }
  for (const child of current.children ?? []) {
    const found = findChild(child, id);
    if (found) {
      return found;
    }
  }
  return undefined;
}

function readLabelFont(node: unknown, id: string): FakeDebugNode | undefined {
  return findChild(node, id)?.font as FakeDebugNode | undefined;
}
