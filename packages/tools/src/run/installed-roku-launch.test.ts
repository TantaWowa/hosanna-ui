import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_ROKU_COMMAND_TIMEOUT_MS,
  type RokuCommandRequest,
  type RokuCommandResponse,
} from '../support-tools/roku-command';
import { createInstalledRokuLaunchUrls, runInstalledRokuLaunch } from './installed-roku-launch';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('createInstalledRokuLaunchUrls', () => {
  it('plans Home and the explicit installed channel without sending requests', () => {
    const request = vi.fn();
    vi.stubGlobal('fetch', request);

    expect(createInstalledRokuLaunchUrls({ deviceIp: ' 192.0.2.215 ', appId: ' 8518 ' })).toEqual({
      homeUrl: 'http://192.0.2.215:8060/keypress/Home',
      launchUrl: 'http://192.0.2.215:8060/launch/8518',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('encodes arbitrary launch arguments without changing their values or the launch target', () => {
    const launchArgs = {
      contentId: 'new episode/?&=+#☀',
      mediaType: 'episode',
      empty: '',
      expression: 'x=y=z',
      whitespace: '  value  ',
      'custom/key': '東京',
    };
    const urls = createInstalledRokuLaunchUrls({ deviceIp: '192.0.2.215', appId: 'dev', launchArgs });

    expect(urls.launchUrl).toBe('http://192.0.2.215:8060/launch/dev?contentId=new+episode%2F%3F%26%3D%2B%23%E2%98%80&mediaType=episode&empty=&expression=x%3Dy%3Dz&whitespace=++value++&custom%2Fkey=%E6%9D%B1%E4%BA%AC');
    expect([...new URL(urls.launchUrl).searchParams]).toEqual(Object.entries(launchArgs));
    expect(urls.homeUrl).toBe('http://192.0.2.215:8060/keypress/Home');
  });

  it('brackets IPv6 addresses and retains configured hostnames', () => {
    expect(createInstalledRokuLaunchUrls({ deviceIp: '2001:db8::12', appId: 'dev' })).toEqual({
      homeUrl: 'http://[2001:db8::12]:8060/keypress/Home',
      launchUrl: 'http://[2001:db8::12]:8060/launch/dev',
    });
    expect(createInstalledRokuLaunchUrls({ deviceIp: 'office-roku.local', appId: 'dev' }).launchUrl)
      .toBe('http://office-roku.local:8060/launch/dev');
  });

  it.each(['../dev', '.', '..', 'dev/other', 'dev?contentId=other', 'dev#other'])(
    'rejects a channel ID that could change the ECP path: %s',
    appId => expect(() => createInstalledRokuLaunchUrls({ deviceIp: '192.0.2.215', appId }))
      .toThrow('Invalid Roku app ID'),
  );

  it('requires a nonempty device and explicit channel', () => {
    expect(() => createInstalledRokuLaunchUrls({ deviceIp: '', appId: 'dev' })).toThrow('Roku device IP is required');
    expect(() => createInstalledRokuLaunchUrls({ deviceIp: '192.0.2.215', appId: ' ' })).toThrow('Roku app ID is required');
  });
});

describe('runInstalledRokuLaunch', () => {
  const urls = createInstalledRokuLaunchUrls({
    deviceIp: '192.0.2.215', appId: '8518', launchArgs: { contentId: 'episode-123', mediaType: 'episode' },
  });

  it('waits for Home before sending launch, using POST and separate timeout signals', async () => {
    let completeHome!: (response: RokuCommandResponse) => void;
    const homeResponse = new Promise<RokuCommandResponse>(resolve => { completeHome = resolve; });
    const request = vi.fn<RokuCommandRequest>()
      .mockReturnValueOnce(homeResponse)
      .mockResolvedValueOnce({ ok: true, status: 200 });

    const pending = runInstalledRokuLaunch(urls, request);
    expect(request).toHaveBeenCalledExactlyOnceWith(urls.homeUrl, {
      method: 'POST', signal: expect.any(AbortSignal),
    });
    completeHome({ ok: true, status: 200 });
    await pending;

    expect(request).toHaveBeenNthCalledWith(2, urls.launchUrl, {
      method: 'POST', signal: expect.any(AbortSignal),
    });
    expect(request.mock.calls[0][1].signal).not.toBe(request.mock.calls[1][1].signal);
  });

  it('uses native fetch when no request implementation is supplied', async () => {
    const request = vi.fn<RokuCommandRequest>().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', request);

    await runInstalledRokuLaunch(urls);

    expect(request.mock.calls.map(([url]) => url)).toEqual([urls.homeUrl, urls.launchUrl]);
  });

  it('does not launch when Home returns an HTTP failure', async () => {
    const request = vi.fn<RokuCommandRequest>().mockResolvedValue({ ok: false, status: 403, statusText: 'Forbidden' });

    await expect(runInstalledRokuLaunch(urls, request)).rejects.toThrow('Roku Home request returned HTTP 403 Forbidden');

    expect(request).toHaveBeenCalledOnce();
  });

  it('does not launch when the Home request fails on the network', async () => {
    const request = vi.fn<RokuCommandRequest>().mockRejectedValue(new Error('connection refused'));

    await expect(runInstalledRokuLaunch(urls, request)).rejects.toThrow('Failed to send Roku Home request: connection refused');

    expect(request).toHaveBeenCalledOnce();
  });

  it('reports an HTTP launch failure after a successful Home request', async () => {
    const request = vi.fn<RokuCommandRequest>()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found' });

    await expect(runInstalledRokuLaunch(urls, request)).rejects.toThrow('Roku launch request returned HTTP 404 Not Found');

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('reports a network launch failure after a successful Home request', async () => {
    const request = vi.fn<RokuCommandRequest>()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockRejectedValueOnce(new Error('connection reset'));

    await expect(runInstalledRokuLaunch(urls, request)).rejects.toThrow('Failed to send Roku launch request: connection reset');

    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each(['Home', 'launch'])('aborts a timed-out %s request and clears its timer', async stage => {
    vi.useFakeTimers();
    const request = vi.fn<RokuCommandRequest>((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    }));
    if (stage === 'launch') request.mockResolvedValueOnce({ ok: true, status: 200 });

    const assertion = expect(runInstalledRokuLaunch(urls, request))
      .rejects.toThrow(`Roku ${stage} request timed out after ${DEFAULT_ROKU_COMMAND_TIMEOUT_MS}ms`);
    await vi.advanceTimersByTimeAsync(DEFAULT_ROKU_COMMAND_TIMEOUT_MS);
    await assertion;

    expect(request).toHaveBeenCalledTimes(stage === 'Home' ? 1 : 2);
    expect(request.mock.calls.at(-1)?.[1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears timers after success and failure', async () => {
    vi.useFakeTimers();
    const request = vi.fn<RokuCommandRequest>().mockResolvedValue({ ok: true, status: 200 });
    await runInstalledRokuLaunch(urls, request);
    expect(vi.getTimerCount()).toBe(0);

    request.mockRejectedValueOnce(new Error('offline'));
    await expect(runInstalledRokuLaunch(urls, request)).rejects.toThrow('offline');
    expect(vi.getTimerCount()).toBe(0);
  });
});
