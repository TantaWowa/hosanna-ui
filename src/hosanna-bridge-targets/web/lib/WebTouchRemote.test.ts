import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import { getHosannaWebLaunchSearch } from './hosanna-web-launch-bootstrap';
import { initTouchRemoteIfEnabled, setWebTouchRemoteFramedStageActive } from './WebTouchRemote';

describe('WebTouchRemote', () => {
  const originalGetGlobalAA = (globalThis as unknown as { GetGlobalAA?: () => Record<string, unknown> }).GetGlobalAA;
  let globalAA: Record<string, unknown>;
  let onKeyEvent: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    document.documentElement.innerHTML = '<head><meta name="viewport" content="width=device-width"></head><body></body>';
    onKeyEvent = vi.fn();
    globalAA = {
      [HS_ROKU_GLOBAL_INPUT_MANAGER]: { onKeyEvent },
      __hs_dpi_scale: 400 / 160,
    };
    (globalThis as unknown as { GetGlobalAA: () => Record<string, unknown> }).GetGlobalAA = () => globalAA;
    (globalThis as Record<string, unknown>).__DEV__ = true;
  });

  afterEach(() => {
    document.documentElement.innerHTML = '<head></head><body></body>';
    if (originalGetGlobalAA) {
      (globalThis as unknown as { GetGlobalAA: () => Record<string, unknown> }).GetGlobalAA = originalGetGlobalAA;
    }
    delete (globalThis as Record<string, unknown>).__DEV__;
  });

  it('routes overlay button presses directly to Roku input when the remote overlay is enabled', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400&showRemoteOverlay=true');
    const up = document.querySelector('#touch-remote button[data-key="ArrowUp"]') as HTMLButtonElement;

    up.dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }));
    up.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }));

    expect(onKeyEvent).toHaveBeenCalledWith('ArrowUp', true);
    expect(onKeyEvent).toHaveBeenCalledWith('ArrowUp', false);
  });

  it('does not block clicks on framework-owned host controls', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400&showRemoteOverlay=true');
    const controls = document.createElement('div');
    controls.dataset.hosannaHostControl = 'true';
    const button = document.createElement('button');
    const clicked = vi.fn();
    button.addEventListener('click', clicked);
    controls.appendChild(button);
    document.documentElement.appendChild(controls);

    button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(clicked).toHaveBeenCalledOnce();
  });

  it('holds OK until pointer release for long-press testing', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400&showRemoteOverlay=true');
    const ok = document.querySelector('#touch-remote button[data-key="Enter"]') as HTMLButtonElement;

    ok.dispatchEvent(new Event('touchstart', { bubbles: true, cancelable: true }));

    expect(onKeyEvent).toHaveBeenCalledTimes(1);
    expect(onKeyEvent).toHaveBeenCalledWith('Enter', true);

    ok.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }));

    expect(onKeyEvent).toHaveBeenCalledWith('Enter', false);
  });

  it('does not show the overlay when only the touch adapter is enabled', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400');

    expect(document.querySelector('#touch-remote')).toBeNull();
  });

  it('shows the FPS overlay without requiring the remote overlay', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400&showFpsOverlay=true');

    expect(document.querySelector('#hs-fps-overlay')).not.toBeNull();
    expect(document.querySelector('#touch-remote')).toBeNull();
  });

  it('ignores the removed touch=true alias', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400&touch=true');

    expect(document.querySelector('#touch-remote')).toBeNull();
  });

  it('does not show the overlay when touch is explicitly false', () => {
    initTouchRemoteIfEnabled('?expression=web&adapters=touch&dpi=400&touch=false');

    expect(document.querySelector('#touch-remote')).toBeNull();
  });

  it('keeps the recoverable legacy TV layout until shared chrome has loaded', () => {
    const params = getHosannaWebLaunchSearch(
      'device=rokufhd&showRemoteOverlay=true',
    );

    initTouchRemoteIfEnabled(params);

    expect(document.body.style.position).toBe('static');
    expect(document.body.style.width).toBe('1920px');
    expect((document.getElementById('touch-remote-scale') as HTMLElement).style.display)
      .not.toBe('none');

    setWebTouchRemoteFramedStageActive(true, true);

    expect(document.body.style.position).toBe('fixed');
    expect(document.body.style.width).toBe('100%');
    expect(document.body.style.transform).toBe('');
    expect((document.getElementById('touch-remote-scale') as HTMLElement).style.display)
      .toBe('none');
  });

  it('retains legacy TV body scaling when device chrome is off', () => {
    const params = getHosannaWebLaunchSearch(
      'device=rokufhd&showRemoteOverlay=true&deviceChrome=off',
    );

    initTouchRemoteIfEnabled(params);

    expect(document.body.style.position).toBe('static');
    expect(document.body.style.width).toBe('1920px');
    expect((document.getElementById('touch-remote-scale') as HTMLElement).style.display)
      .not.toBe('none');
  });

  it('restores the complete legacy TV fit when framed chrome fails after activation', () => {
    const params = getHosannaWebLaunchSearch(
      'device=rokufhd&showRemoteOverlay=true',
    );
    initTouchRemoteIfEnabled(params);
    setWebTouchRemoteFramedStageActive(true, true);

    setWebTouchRemoteFramedStageActive(false, true);

    expect(document.body.style.position).toBe('static');
    expect(document.body.style.width).toBe('1920px');
    expect(document.body.style.height).toBe('1080px');
    expect(document.body.style.transform).toMatch(/^scale\(/);
    expect((document.getElementById('touch-remote-scale') as HTMLElement).style.display)
      .not.toBe('none');
  });

  it('supports a runtime switch from a non-TV preview to the legacy TV fallback', () => {
    initTouchRemoteIfEnabled('?expression=web&showRemoteOverlay=true');

    setWebTouchRemoteFramedStageActive(false, true);
    const scaleButton = document.getElementById('touch-remote-scale') as HTMLButtonElement;
    scaleButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(document.body.style.position).toBe('static');
    expect(document.body.style.transform).toBe('scale(0.25)');
    expect(scaleButton.textContent).toBe('25%');
  });

});
