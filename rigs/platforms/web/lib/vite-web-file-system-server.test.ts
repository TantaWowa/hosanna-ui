import { describe, expect, it, vi } from 'vitest';
import { attachWebFileSystemMiddleware, toWebFileSystemHttpPath } from './vite-web-file-system-server';

function makeServer() {
  let handler: ((req: unknown, res: unknown, next: () => void) => void) | undefined;
  return {
    server: {
      middlewares: {
        use: vi.fn((fn) => {
          handler = fn;
        }),
      },
    },
    async request(req: { method: string; url: string; body?: Buffer }) {
      const chunks: Buffer[] = [];
      const headers: Record<string, string> = {};
      let didEnd = false;
      const response = {
        statusCode: 200,
        setHeader: (name: string, value: string) => {
          headers[name.toLowerCase()] = value;
        },
        end: (body?: string | Buffer) => {
          if (typeof body === 'string') chunks.push(Buffer.from(body));
          if (Buffer.isBuffer(body)) chunks.push(body);
          didEnd = true;
        },
      };
      const next = vi.fn();
      const request = {
        method: req.method,
        url: req.url,
        on: (event: string, callback: (chunk?: Buffer) => void) => {
          if (event === 'data' && req.body) callback(req.body);
          if (event === 'end') callback();
          return request;
        },
      };
      handler?.(request, response, next);
      await vi.waitFor(() => {
        expect(didEnd || next.mock.calls.length > 0).toBe(true);
      });
      return {
        body: Buffer.concat(chunks).toString('utf8'),
        headers,
        next,
        statusCode: response.statusCode,
      };
    },
  };
}

describe('vite web filesystem server', () => {
  it('maps tmp volume paths to HTTP paths', () => {
    expect(toWebFileSystemHttpPath('tmp:/live-playlist/session.m3u8')).toBe('/__hosanna-files/tmp/live-playlist/session.m3u8');
    expect(toWebFileSystemHttpPath('/tmp/live-playlist/session.m3u8')).toBe('/__hosanna-files/tmp/live-playlist/session.m3u8');
    expect(toWebFileSystemHttpPath('pkg:/assets/app.png')).toBeUndefined();
  });

  it('stores mirrored writes and serves them with the original content type', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);

    const put = await request({
      method: 'PUT',
      url: '/__hosanna-files/tmp/live-playlist/session.m3u8?contentType=application%2Fvnd.apple.mpegurl',
      body: Buffer.from('#EXTM3U\n'),
    });
    expect(put.statusCode).toBe(204);

    const get = await request({
      method: 'GET',
      url: '/__hosanna-files/tmp/live-playlist/session.m3u8',
    });
    expect(get.statusCode).toBe(200);
    expect(get.headers['content-type']).toBe('application/vnd.apple.mpegurl');
    expect(get.headers['access-control-allow-origin']).toBe('*');
    expect(get.body).toBe('#EXTM3U\n');
  });

  it('serves tmp files through the short path without an explicit volume segment', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);

    await request({
      method: 'PUT',
      url: '/__hosanna-files/tmp/live-playlist/session.m3u8?contentType=application%2Fvnd.apple.mpegurl',
      body: Buffer.from('#EXTM3U\n'),
    });

    const get = await request({
      method: 'GET',
      url: '/__hosanna-files/live-playlist/session.m3u8',
    });
    expect(get.statusCode).toBe(200);
    expect(get.body).toBe('#EXTM3U\n');
  });

  it('deletes mirrored directory descendants', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);
    await request({ method: 'PUT', url: '/__hosanna-files/tmp/bundle/a.txt', body: Buffer.from('a') });
    await request({ method: 'PUT', url: '/__hosanna-files/tmp/bundle/nested/b.txt', body: Buffer.from('b') });

    const deleteResult = await request({ method: 'DELETE', url: '/__hosanna-files/tmp/bundle' });
    expect(deleteResult.statusCode).toBe(204);

    expect((await request({ method: 'GET', url: '/__hosanna-files/tmp/bundle/a.txt' })).statusCode).toBe(404);
    expect((await request({ method: 'GET', url: '/__hosanna-files/tmp/bundle/nested/b.txt' })).statusCode).toBe(404);
  });
});
