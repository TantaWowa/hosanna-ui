import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserHistorySnapshot } from '@hs-src/hosanna-bridge-lib/browser-history';
import { UnsupportedBrowserHistoryManager } from '@hs-src/hosanna-bridge-lib/browser-history';
import { WebBrowserHistoryManager } from './WebBrowserHistoryManager';

describe('app-owned browser history', () => {
  let dom: JSDOM;
  let host: Window;
  let manager: WebBrowserHistoryManager;
  let events: BrowserHistorySnapshot[];

  function current(): BrowserHistorySnapshot {
    const result = manager.getSnapshot();
    if (!result.ok || !result.value) throw new Error('Browser history unavailable');
    return result.value;
  }

  async function at(route: string): Promise<void> {
    await vi.waitFor(() => {
      expect(current().entry?.route).toBe(route);
      expect(current().pending).toBe(false);
    });
  }

  beforeEach(() => {
    dom = new JSDOM('<main id="app">mounted once</main>', {
      url: 'http://localhost/?device=browser-desktop&screen=BrowserHistoryRig#launch',
    });
    host = dom.window as unknown as Window;
    manager = new WebBrowserHistoryManager(host);
    events = [];
    manager.addListener(snapshot => events.push(snapshot));
  });

  afterEach(() => {
    manager.dispose();
    dom.window.close();
    vi.restoreAllMocks();
  });

  it('opts in without adding a duplicate root or changing launch URL and preserves other state', () => {
    host.history.replaceState({ appToken: 'keep' }, '');
    const originalUrl = host.location.href;
    const length = host.history.length;
    expect(current()).toMatchObject({ started: false, index: -1, canGoBack: false });

    manager.start({ route: 'home' });
    manager.start({ route: 'ignored' });

    expect(current()).toMatchObject({ entry: { route: 'home' }, index: 0, length: 1 });
    expect(host.history.length).toBe(length);
    expect(host.history.state.appToken).toBe('keep');
    expect(host.location.href).toBe(originalUrl);
  });

  it('restores route/state through simulated and native Back/Forward without remounting the document', async () => {
    const document = host.document;
    const mount = document.getElementById('app');
    manager.start({ route: 'home', state: { count: 3 } });
    manager.push({ route: 'details', state: { id: 'item-7' } });
    manager.push({ route: 'more' });
    manager.back();
    await at('details');
    expect(current().entry?.state).toEqual({ id: 'item-7' });
    host.history.back();
    await at('home');
    expect(current().entry?.state).toEqual({ count: 3 });
    expect(current()).toMatchObject({ canGoBack: false, canGoForward: true, action: 'back' });
    manager.forward();
    await at('details');
    host.history.forward();
    await at('more');
    expect(current()).toMatchObject({ canGoBack: true, canGoForward: false, action: 'forward' });
    expect(host.document).toBe(document);
    expect(host.document.getElementById('app')).toBe(mount);
    expect(events.filter(event => event.action === 'push')).toHaveLength(2);
  });

  it('guards app boundaries and repeated clicks while traversal is pending', async () => {
    const go = vi.spyOn(host.history, 'go');
    manager.start({ route: 'home' });
    expect(manager.back().ok).toBe(false);
    expect(manager.forward().ok).toBe(false);
    expect(go).not.toHaveBeenCalled();
    manager.push({ route: 'details' });
    expect(manager.back().ok).toBe(true);
    expect(current()).toMatchObject({ pending: true, canGoBack: false, canGoForward: false });
    expect(manager.back().ok).toBe(false);
    expect(manager.push({ route: 'racing' }).ok).toBe(false);
    expect(go).toHaveBeenCalledTimes(1);
    await at('home');
  });

  it('replaces the current route and truncates Forward when navigating after Back', async () => {
    manager.start({ route: 'home' });
    manager.push({ route: 'details' });
    manager.push({ route: 'more' });
    manager.back();
    await at('details');
    manager.replace({ route: 'updated-details' });
    expect(current()).toMatchObject({ index: 1, length: 3, canGoForward: true });
    manager.push({ route: 'new-branch' });
    expect(current()).toMatchObject({ index: 2, length: 3, canGoForward: false });
    expect(manager.forward().ok).toBe(false);
    manager.back();
    await at('updated-details');
    manager.forward();
    await at('new-branch');
  });

  it('copies entry state and reports invalid data without mutating history', () => {
    const initial = { route: 'home', state: { count: 1 } };
    manager.start(initial);
    initial.state.count = 8;
    current().entry!.state!.count = 12;
    expect(current().entry?.state).toEqual({ count: 1 });
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(manager.push({ route: 'invalid', state: cyclic }).ok).toBe(false);
    expect(manager.replace({ route: '' }).ok).toBe(false);
    expect(current()).toMatchObject({ index: 0, length: 1, entry: { route: 'home' } });
  });

  it('disables managed navigation outside its session and does not trap native Back', async () => {
    host.history.replaceState({ external: true }, '');
    host.history.pushState({}, '');
    manager.start({ route: 'home' });
    host.history.back();
    await vi.waitFor(() => expect(current().started).toBe(false));
    expect(current()).toMatchObject({ index: -1, entry: undefined, canGoBack: false, canGoForward: false });
    expect(host.history.state).toEqual({ external: true });
    host.history.forward();
    await at('home');
    expect(current().canGoBack).toBe(false);
  });

  it('does not retain unsafe forward bounds after a real document departure', async () => {
    manager.start({ route: 'home' });
    manager.push({ route: 'details' });
    manager.back();
    await at('home');
    host.dispatchEvent(new dom.window.Event('pagehide'));
    expect(current().canGoForward).toBe(false);
    expect(manager.forward().ok).toBe(false);
    host.history.forward();
    await at('details');
    expect(current()).toMatchObject({ index: 1, length: 2, canGoBack: true });
  });

  it('restores the current route after a reload with conservative new session bounds', () => {
    manager.start({ route: 'home' });
    manager.push({ route: 'details', state: { id: 7 } });
    manager.dispose();
    manager = new WebBrowserHistoryManager(host);
    manager.start({ route: 'home' });
    expect(current()).toMatchObject({
      entry: { route: 'details', state: { id: 7 } }, index: 0, length: 1, canGoBack: false,
    });
  });

  it('removes subscriptions and rejects listener errors without leaking registration', () => {
    const listener = vi.fn();
    const subscription = manager.addListener(listener);
    if (subscription.ok) subscription.value?.();
    manager.start({ route: 'home' });
    expect(listener).toHaveBeenCalledTimes(1);
    const throwing = vi.fn(() => { throw new Error('listener failed'); });
    expect(manager.addListener(throwing)).toMatchObject({ ok: false, reason: 'nativeError' });
    manager.push({ route: 'details' });
    expect(throwing).toHaveBeenCalledTimes(1);
    manager.dispose();
    expect(manager.getSnapshot()).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('reports unsupported on other platform implementations', () => {
    const unsupported = new UnsupportedBrowserHistoryManager();
    expect(unsupported.start({ route: 'home' })).toEqual({ ok: false, reason: 'unsupported' });
    expect(unsupported.back().ok).toBe(false);
  });
});
