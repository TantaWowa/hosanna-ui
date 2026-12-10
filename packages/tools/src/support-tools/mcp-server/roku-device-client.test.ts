import { afterEach, describe, expect, it, vi } from 'vitest';
import { RokuDeviceClient } from './roku-device-client.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RokuDeviceClient ECP input', () => {
  it('uses the matching ECP endpoint for presses and held keys', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', fetch);
    const client = new RokuDeviceClient();
    client.configure('192.0.2.50');

    await client.sendKey('Left');
    await client.keyDown('Select');
    await client.keyUp('Select');

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      'http://192.0.2.50:8060/keypress/Left',
      'http://192.0.2.50:8060/keydown/Select',
      'http://192.0.2.50:8060/keyup/Select',
    ]);
  });

  it('exits a channel via ECP /exit-app/<id>/true, tolerates 404, and falls back on 400', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({ ok: false, status: 400 })
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: false, status: 500 });
    vi.stubGlobal('fetch', fetch);
    const client = new RokuDeviceClient();
    client.configure('192.0.2.50');

    await client.exitChannel('dev');
    await client.exitChannel('dev');
    await client.exitChannel('dev');
    await expect(client.exitChannel('dev')).rejects.toThrow('Failed to exit channel: 500');

    expect(fetch.mock.calls.map(([url, init]) => [url, (init as RequestInit)?.method])).toEqual([
      ['http://192.0.2.50:8060/exit-app/dev/true', 'POST'],
      ['http://192.0.2.50:8060/exit-app/dev/true', 'POST'],
      ['http://192.0.2.50:8060/exit-app/dev/true', 'POST'],
      ['http://192.0.2.50:8060/exit-app/dev', 'POST'],
      ['http://192.0.2.50:8060/exit-app/dev/true', 'POST'],
    ]);
  });
});
