import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserPopupControlServer } from './BrowserPopupControlServer';

describe('BrowserPopupControlServer controller chrome', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('adds standard navigation and fullscreen controls to game-specific controllers', () => {
    let html = '';
    const popup = {
      document: { open: vi.fn(), write: (value: string) => { html = value; }, close: vi.fn() },
      close: vi.fn(),
    };
    const server = new BrowserPopupControlServer({
      window: { open: vi.fn(() => popup) } as unknown as Window,
      location: { protocol: 'http:', hostname: 'localhost' } as Location,
    });
    server.setControllerPresentation({ id: 'custom', renderHtml: () => '<main><div>Custom</div></main>' });

    expect(server.openControllerPopup(0)).toBe(true);
    expect(html).toContain('data-hs2d-control="back">Back');
    expect(html).toContain('data-hs2d-control="ok" class="select-button">OK');
    expect(html).toContain('data-hs2d-control="start">Menu');
    expect(html).toContain('id="fullscreen" class="fullscreen-button"');
    expect(html).toContain('if(!control) return;');
    expect(html).toContain('if(stick){ stick.addEventListener');
    expect(html).toContain('maximum-scale=1,user-scalable=no');
    expect(html).toContain("['dblclick','contextmenu','dragstart','selectstart','gesturestart']");
    expect(html).toContain('button.setPointerCapture');
    expect(html).toContain('-webkit-user-select:none');
    expect(html).toContain("window.addEventListener('deviceorientation',onOrientation)");
    expect(html).toContain("input(motionConfig.control,'release',0,0)");
    expect(html).toContain("maybeEnterLandscapeFullscreen(); var pointerId");
    expect(html).toContain("requestFullscreen({navigationUI:'hide'})");
    expect(html).toContain('apple-mobile-web-app-capable');

    server.setControllerPresentation();

    expect(html).not.toContain('<div>Custom</div>');
    expect(html).toContain('data-button="a" class="primary">A');
    expect(html).toContain('data.response.clearPresentation');
  });

  it('advertises the dev server LAN host when the game was opened on localhost', async () => {
    vi.stubGlobal('BroadcastChannel', class {
      onmessage?: (event: MessageEvent) => void;
      close(): void {}
      postMessage(): void {}
    });
    vi.stubGlobal('WebSocket', class {
      static readonly OPEN = 1;
      readonly readyState = 0;
      close(): void {}
      send(): void {}
    });
    const server = new BrowserPopupControlServer({
      window: {} as Window,
      location: { protocol: 'http:', hostname: 'localhost' } as Location,
      fetch: vi.fn(async () => ({ ok: true, json: async () => ({ host: '192.0.2.185' }) })) as unknown as typeof fetch,
    });

    server.start({ host: 'localhost', port: 5181, sessionToken: 'test' });

    await vi.waitFor(() => expect(server.getHttpOrigin()).toBe('http://192.0.2.185:5181'));
    expect(server.getWebSocketUrl('test')).toBe('ws://192.0.2.185:5181/ws?session=test');
  });
});
