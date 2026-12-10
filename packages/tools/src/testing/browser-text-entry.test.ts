import { afterEach, expect, it, vi } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { HosannaTestClient, type HosannaControlLocator } from './client';

afterEach(() => vi.restoreAllMocks());

function fixture(keyboardVisible = false) {
  const keyboard = {
    isVisible: vi.fn().mockResolvedValue(keyboardVisible),
    waitFor: vi.fn().mockResolvedValue(undefined),
  };
  const input = {
    isVisible: vi.fn().mockResolvedValue(true),
    waitFor: vi.fn().mockResolvedValue(undefined),
    fill: vi.fn().mockResolvedValue(undefined),
    press: vi.fn().mockResolvedValue(undefined),
  };
  const keyboardSelector =
    '.hsd-backdrop.is-visible input.hsd-form-control:visible, .hsd-backdrop.is-visible input.hsk-tv-input:visible';
  const page = {
    url: () => 'http://localhost:6173/',
    isClosed: () => false,
    mouse: { click: vi.fn().mockResolvedValue(undefined) },
    locator: vi.fn((selector: string) => selector === keyboardSelector ? keyboard : input),
    on: vi.fn(),
  };
  vi.spyOn(chromium, 'connectOverCDP').mockResolvedValue({
    contexts: () => [{ pages: () => [page] }],
  } as unknown as Browser);
  const client = new HosannaTestClient({
    version: 1,
    testRunId: 'browser-text', appId: 'app', appName: 'app',
    platform: 'browser', target: 'web',
    managementHost: '127.0.0.1', managementPort: 59150, extensionPort: 59153,
    browserCdpEndpoint: 'http://localhost:9222', url: 'http://localhost:6173/',
    capabilities: { remote: true, touch: true, text: true, deepLink: true, screenshot: true, registry: true, logs: true },
    startedAt: Date.now(),
  }, { cwd: '/app', appName: 'app' });
  const control = {
    query: { id: 'email' },
    state: async () => ({ x: 10, y: 20, width: 100, height: 40 }),
  } as HosannaControlLocator;
  return { client, control, keyboard, input, page };
}

it('fills an already-open keyboard without clicking through its dialog', async () => {
  const { client, control, input, page, keyboard } = fixture(true);
  await client.text.enter(control, 'person@example.test');
  expect(page.mouse.click).not.toHaveBeenCalled();
  expect(input.fill).toHaveBeenCalledWith('person@example.test');
  expect(input.press).toHaveBeenCalledWith('Enter');
  expect(keyboard.waitFor).toHaveBeenCalledWith({ state: 'hidden', timeout: 5_000 });
});

it('does not finish text entry until the keyboard dialog closes', async () => {
  const { client, control, keyboard } = fixture(true);
  let close!: () => void;
  keyboard.waitFor.mockImplementation(() => new Promise<void>(resolve => { close = resolve; }));
  let finished = false;
  const pending = client.text.enter(control, 'person@example.test').then(() => { finished = true; });
  await expect.poll(() => keyboard.waitFor.mock.calls.length).toBe(1);
  expect(finished).toBe(false);
  close();
  await pending;
  expect(finished).toBe(true);
});

it('leaves native dialog decisions to the launcher and observes the cached page only once', async () => {
  const { client, control, page } = fixture();
  await client.text.enter(control, 'first');
  await client.text.enter(control, 'second');
  expect(page.on).toHaveBeenCalledExactlyOnceWith('dialog', expect.any(Function));
  const dialog = { accept: vi.fn(), dismiss: vi.fn() };
  const observer = page.on.mock.calls[0][1];
  observer(dialog);
  expect(dialog.accept).not.toHaveBeenCalled();
  expect(dialog.dismiss).not.toHaveBeenCalled();
  expect(chromium.connectOverCDP).toHaveBeenCalledOnce();
});
