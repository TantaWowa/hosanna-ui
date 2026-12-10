import { Expression, parseExpression } from '@hs-src/hosanna-bridge-core/api';
import { HS_ROKU_GLOBAL_INPUT_MANAGER } from '@hs-src/hosanna-bridge-targets/roku/lib/input/RokuRemoteInputAdapter';
import { getWebDpiScaleFromGlobalAa } from './web-design-resolution';
import { applyNonZoomableViewport } from './WebViewportGestureGuard';

/**
 * Touch remote control overlay for web builds.
 * Provides a d-pad + OK/Back + scale controls for testing on mobile devices.
 *
 * Activate by adding `?showRemoteOverlay=true` to the URL.
 * Use `?showRemoteOverlay=mini` or `?showRemoteOverlay=tiny` for compact modes.
 *
 * D-pad buttons support long press: holding a direction sends keydown immediately
 * and keyup only on finger release, emulating a held remote button.
 *
 * When `expression` is not TV (e.g. `expression=web`), the main stage is scaled on
 * `#mainScene` by the web scene. This module must not resize/transform
 * `document.body` or change overflow — that would fight scene scaling and cause scrollbars.
 */
export function initTouchRemoteIfEnabled(search: string | URLSearchParams = window.location.search): void {
  if (typeof window === 'undefined') return;

  const params = typeof search === 'string'
    ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
    : new URLSearchParams(search);
  const remoteEnabled = isRemoteOverlayEnabled(params);
  const fpsEnabled = isFpsOverlayEnabled(params);
  if (!remoteEnabled && !fpsEnabled) return;

  const overlayMode = params.get('showRemoteOverlay')?.toLowerCase();
  const isTinyTouchMode = overlayMode === 'tiny' || overlayMode === 'mini';
  const expression = parseExpression(params.get('expression'));
  // A TV remote starts in the recoverable legacy layout. The development-only
  // chrome controller switches it to the fixed-stage layout only after its SVG
  // has fetched, decoded, and validated successfully.
  const touchRemoteUsesBodyScaling = expression === Expression.TV;

  if (remoteEnabled) {
    if (touchRemoteUsesBodyScaling) {
      applyLegacyTvPageLayout();
    } else {
      applyFixedStagePageLayout();
    }

    // Block debugger click handler on the app canvas
    document.addEventListener('click', (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target?.closest && !target.closest('#touch-remote,[data-hosanna-host-control]')) {
        e.stopPropagation();
      }
    }, true);
  }

  if (fpsEnabled) {
    buildFpsOverlay();
  }
  if (remoteEnabled) {
    buildRemoteOverlay(touchRemoteUsesBodyScaling, isTinyTouchMode);
  }
}

/**
 * Keeps the touch remote above a framed stage without making it part of the
 * stage transform. A TV falls back to the complete legacy body-scaling path
 * whenever chrome is disabled, invalid, or unavailable.
 */
export function setWebTouchRemoteFramedStageActive(
  framedStageActive: boolean,
  isTvPreview: boolean,
): void {
  const remote = document.getElementById('touch-remote');
  if (!remote) {
    return;
  }
  const scaleBtn = document.getElementById('touch-remote-scale') as HTMLButtonElement | null;
  if (framedStageActive || !isTvPreview) {
    remote.dataset.stageLayout = 'fixed';
    applyFixedStagePageLayout();
    if (scaleBtn) {
      scaleBtn.style.display = 'none';
    }
    return;
  }

  remote.dataset.stageLayout = 'legacy-tv';
  remote.dataset.scaleIndex = '-1';
  applyLegacyTvPageLayout();
  if (scaleBtn) {
    scaleBtn.style.display = '';
    applyLegacyTvScale(-1, scaleBtn);
  }
}

function isRemoteOverlayEnabled(params: URLSearchParams): boolean {
  const showRemoteOverlay = params.get('showRemoteOverlay')?.toLowerCase();
  return showRemoteOverlay === 'true'
    || showRemoteOverlay === '1'
    || showRemoteOverlay === 'tiny'
    || showRemoteOverlay === 'mini';
}

function isFpsOverlayEnabled(params: URLSearchParams): boolean {
  const showFpsOverlay = params.get('showFpsOverlay')?.toLowerCase();
  return showFpsOverlay === 'true'
    || showFpsOverlay === '1'
    || showFpsOverlay === 'mini'
    || showFpsOverlay === 'tiny';
}

function blurActiveButton(): void {
  if (document.activeElement && (document.activeElement as HTMLElement).tagName === 'BUTTON') {
    (document.activeElement as HTMLElement).blur();
  }
}

function sendKeyDown(key: string): void {
  blurActiveButton();
  if (dispatchRokuKey(key, true)) return;
  document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

function sendKeyUp(key: string): void {
  blurActiveButton();
  if (dispatchRokuKey(key, false)) return;
  document.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
}

function dispatchRokuKey(key: string, pressed: boolean): boolean {
  const inputManager = GetGlobalAA()[HS_ROKU_GLOBAL_INPUT_MANAGER] as { onKeyEvent(key: string, pressed: boolean): boolean } | undefined;
  if (!inputManager) return false;
  inputManager.onKeyEvent(key, pressed);
  return true;
}

const SCALES = [0.25, 0.33, 0.5, 0.75, 1.0];
const REMOTE_SIZE = 280;
const BTN_HEIGHT = 72;

function buildFpsOverlay(): void {
  if (document.getElementById('hs-fps-overlay')) return;

  const label = document.createElement('div');
  label.id = 'hs-fps-overlay';
  label.textContent = 'FPS: --';
  label.style.cssText = [
    'position:fixed',
    'top:10px',
    'left:10px',
    'z-index:99999',
    'padding:6px 10px',
    'border-radius:6px',
    'background:rgba(0,0,0,0.72)',
    'color:#fff',
    'font:600 13px/1.2 system-ui,-apple-system,BlinkMacSystemFont,sans-serif',
    'pointer-events:none',
  ].join(';');
  document.documentElement.appendChild(label);

  let frames = 0;
  let windowStart = performance.now();
  const tick = (now: number): void => {
    frames += 1;
    const elapsed = now - windowStart;
    if (elapsed >= 1000) {
      label.textContent = `FPS: ${(frames * 1000 / elapsed).toFixed(1)}`;
      frames = 0;
      windowStart = now;
    }
    window.requestAnimationFrame(tick);
  };
  window.requestAnimationFrame(tick);
}

function getOverlayScale(isTinyTouchMode: boolean): number {
  const viewportScale = Math.min(1, window.innerWidth / 520, window.innerHeight / 800);
  const dpiScale = getWebDpiScaleFromGlobalAa();
  const dpiAdjustment = dpiScale > 1 ? 1 / Math.sqrt(dpiScale) : 1;
  const minScale = isTinyTouchMode ? 0.5 : 0.78;
  const baseScale = Math.max(minScale, Math.min(1, viewportScale * dpiAdjustment));
  if (isTinyTouchMode) {
    return Math.max(0.25, Math.min(0.4, baseScale * 0.5));
  }
  return baseScale;
}

function buildRemoteOverlay(useBodyScaling: boolean, isTinyTouchMode: boolean): void {
  const remote = document.createElement('div');
  remote.id = 'touch-remote';
  remote.dataset.stageLayout = useBodyScaling ? 'legacy-tv' : 'fixed';
  remote.dataset.scaleIndex = '-1';

  const style = document.createElement('style');
  style.textContent = `
    #touch-remote {
      position: fixed; bottom: 10px; right: 10px; z-index: 99999;
      opacity: 1; touch-action: manipulation;
      pointer-events: auto;
      transform-origin: bottom right;
    }
    #touch-remote .dpad {
      display: grid; grid-template-columns: 1fr 1fr 1fr; grid-template-rows: 1fr 1fr 1fr;
      gap: 6px; width: ${REMOTE_SIZE}px; height: ${REMOTE_SIZE}px;
    }
    #touch-remote button {
      border: none; background: rgba(40,40,40,0.92); color: #fff; border-radius: 14px;
      cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
      user-select: none; display: flex; align-items: center; justify-content: center;
      font-size: 38px;
    }
    #touch-remote button:active { background: rgba(100,100,255,0.95); transform: scale(0.95); }
    #touch-remote .ok {
      background: rgba(30,90,200,0.92); border-radius: 50%;
      font-size: 24px; font-weight: bold;
    }
    #touch-remote .bottom-row {
      display: flex; gap: 6px; margin-top: 6px; width: ${REMOTE_SIZE}px;
    }
    #touch-remote .back { font-size: 22px; flex: 1; height: ${BTN_HEIGHT}px; }
    #touch-remote .scale-btn { font-size: 18px; flex: 0 0 ${BTN_HEIGHT}px; height: ${BTN_HEIGHT}px; }
    #touch-remote .spacer { background: none !important; }
    #touch-remote .toggle {
      text-align: right; font-size: 14px; background: rgba(0,0,0,0.5);
      padding: 4px 10px; border-radius: 6px; color: #aaa; cursor: pointer;
      margin-bottom: 6px; display: inline-block; float: right;
    }
  `;
  remote.appendChild(style);

  const applyOverlayScale = (): void => {
    remote.style.transform = `scale(${getOverlayScale(isTinyTouchMode)})`;
  };
  applyOverlayScale();
  window.addEventListener('resize', applyOverlayScale);

  const toggle = document.createElement('div');
  toggle.className = 'toggle';
  toggle.id = 'touch-remote-toggle';
  toggle.textContent = 'hide';
  remote.appendChild(toggle);

  const buttons = document.createElement('div');
  buttons.id = 'touch-remote-buttons';
  buttons.style.cssText = 'clear:both;';
  buttons.innerHTML =
    '<div class="dpad">' +
    '<div class="spacer"></div><button data-key="ArrowUp">&#9650;</button><div class="spacer"></div>' +
    '<button data-key="ArrowLeft">&#9664;</button><button class="ok" data-key="Enter">OK</button><button data-key="ArrowRight">&#9654;</button>' +
    '<div class="spacer"></div><button data-key="ArrowDown">&#9660;</button><div class="spacer"></div>' +
    '</div>' +
    '<div class="bottom-row">' +
    '<button class="back" data-key="Backspace">&#8592; Back</button>' +
    '<button class="scale-btn" id="touch-remote-scale">Fit</button>' +
    '</div>';
  remote.appendChild(buttons);
  // Append to <html> not <body> — body may have a CSS transform in legacy TV+touch mode,
  // which creates a new containing block and breaks position:fixed.
  document.documentElement.appendChild(remote);

  const scaleBtn = document.getElementById('touch-remote-scale') as HTMLButtonElement | null;
  if (!useBodyScaling && scaleBtn) {
    scaleBtn.style.display = 'none';
  }

  // Toggle visibility
  toggle.addEventListener('click', () => {
    if (buttons.style.display === 'none') {
      buttons.style.display = '';
      toggle.textContent = 'hide';
    } else {
      buttons.style.display = 'none';
      toggle.textContent = 'show';
    }
  });

  // --- Long-press remote buttons ---
  let activeKey: string | null = null;
  function applyScale(): void {
    if (remote.dataset.stageLayout !== 'legacy-tv' || !scaleBtn) {
      return;
    }
    applyLegacyTvScale(Number(remote.dataset.scaleIndex ?? '-1'), scaleBtn);
  }

  function onPointerDown(e: Event): void {
    e.preventDefault();
    e.stopPropagation();

    // Scale button (body scaling only; non-TV expression uses WebSGScene on #mainScene)
    if ((e.target as HTMLElement).closest('#touch-remote-scale')) {
      if (remote.dataset.stageLayout === 'legacy-tv') {
        let scaleIndex = Number(remote.dataset.scaleIndex ?? '-1') + 1;
        if (scaleIndex >= SCALES.length) scaleIndex = -1;
        remote.dataset.scaleIndex = String(scaleIndex);
        applyScale();
      }
      return;
    }

    const btn = (e.target as HTMLElement).closest('button[data-key]') as HTMLButtonElement | null;
    if (!btn) return;
    const key = btn.dataset.key!;

    if (activeKey) {
      sendKeyUp(activeKey);
    }
    activeKey = key;
    sendKeyDown(key);
  }

  function onPointerUp(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
    if (activeKey) {
      sendKeyUp(activeKey);
      activeKey = null;
    }
  }

  // Touch events
  remote.addEventListener('touchstart', onPointerDown, true);
  remote.addEventListener('touchend', onPointerUp, true);
  remote.addEventListener('touchcancel', onPointerUp, true);

  // Mouse events (for desktop testing)
  remote.addEventListener('mousedown', onPointerDown, true);
  remote.addEventListener('mouseup', onPointerUp, true);
  remote.addEventListener('mouseleave', onPointerUp, true);

  // Suppress click so it doesn't double-fire
  remote.addEventListener('click', (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  });

  // Start with fit-to-screen (legacy TV+touch body mode only)
  if (useBodyScaling) {
    applyScale();
  }
}

function applyLegacyTvPageLayout(): void {
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) {
    viewport.setAttribute('content',
      'width=device-width, initial-scale=0.5, minimum-scale=0.1, maximum-scale=3.0, user-scalable=yes');
  }
  document.documentElement.style.overflow = 'auto';
  document.body.style.overflow = 'auto';
  document.body.style.position = 'static';
  document.body.style.top = '';
  document.body.style.left = '';
  document.body.style.width = '1920px';
  document.body.style.height = '1080px';
}

function applyFixedStagePageLayout(): void {
  // Match index.html: full-viewport body, no scroll — scaling is on #mainScene only.
  applyNonZoomableViewport();
  document.documentElement.style.overflow = 'hidden';
  document.documentElement.style.background = '#000';
  document.body.style.overflow = 'hidden';
  document.body.style.background = '#000';
  document.body.style.position = 'fixed';
  document.body.style.top = '0';
  document.body.style.left = '0';
  document.body.style.width = '100%';
  document.body.style.height = '100%';
  document.body.style.transform = '';
  document.body.style.transformOrigin = '';
}

function applyLegacyTvScale(scaleIndex: number, scaleBtn: HTMLButtonElement): void {
  const scale = scaleIndex === -1
    ? Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
    : SCALES[scaleIndex];
  document.body.style.transform = `scale(${scale})`;
  document.body.style.transformOrigin = 'top left';
  document.body.style.width = '1920px';
  document.body.style.height = '1080px';
  scaleBtn.textContent = scaleIndex === -1 ? 'Fit' : `${Math.round(scale * 100)}%`;
}
