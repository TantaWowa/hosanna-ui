import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hosannaBuildConfigPlugin } from '../vite';
import type { PreviewResponse } from './http';
import { createSimulator, simulatorProject } from './simulator';
import { isolatedConfig } from './simulator-config';

const project = 'platforms/hsconfig-roku.json';
const output = 'platforms/roku/src/components';
const config = {
  cwd: '..', rootDir: '..', outDir: './' + output,
  staticFiles: [
    { src: output + '/hs_bridge_core.brs', dest: '../source/hs_bridge_core.brs' },
    { src: 'src/main.brs', dest: '../source/main.brs' },
    { src: ['assets/**'], dest: '../assets' },
    '!assets/meta/app.config.web.json',
  ],
};

let cwd: string;
beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'hst-switch-'));
  mkdirSync(join(cwd, 'platforms/roku/src'), { recursive: true });
  mkdirSync(join(cwd, 'node_modules/@tantawowa/hsc'), { recursive: true });
  writeFileSync(join(cwd, 'node_modules/@tantawowa/hsc/package.json'), '{}');
  writeFileSync(join(cwd, 'platforms/roku/src/manifest'), 'title=Test');
  writeFileSync(join(cwd, project), JSON.stringify(config));
  vi.stubEnv('HOSANNA_RUN_PLATFORM', 'browser');
  vi.stubEnv('HOSANNA_RUN_ENV', 'dev');
  vi.stubEnv('HOSANNA_RUN_TARGET', 'emulator');
});
afterEach(() => {
  rmSync(cwd, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

it('offers the switch only to supported HST development sessions', () => {
  expect(simulatorProject(cwd, 'development')).toBe(project);
  expect(simulatorProject(cwd, 'production')).toBeUndefined();
  vi.stubEnv('HOSANNA_RUN_ENV', 'prod');
  expect(simulatorProject(cwd, 'development')).toBeUndefined();
  vi.stubEnv('HOSANNA_RUN_ENV', 'dev');
  vi.stubEnv('HOSANNA_RUN_TARGET', undefined);
  expect(simulatorProject(cwd, 'development')).toBeUndefined();
  vi.stubEnv('HOSANNA_RUN_TARGET', 'emulator');
  writeFileSync(join(cwd, project), JSON.stringify({ ...config, outDir: 'platforms/roku/src/source' }));
  expect(simulatorProject(cwd, 'development')).toBeUndefined();
});

it('keeps Vite preview, production, externally bound hosts and non-HST pages free of build controls', () => {
  const html = '<html><head></head></html>';
  const plugin = hosannaBuildConfigPlugin();
  const mock = { middlewares: { use: vi.fn() } };
  expect(plugin.configurePreviewServer).toBeUndefined();
  expect(plugin.transformIndexHtml(html)).toBe(html);
  plugin.config({ root: cwd }, { command: 'serve', mode: 'development' });
  plugin.configResolved({ root: cwd, server: { host: '0.0.0.0' } });
  plugin.configureServer(mock);
  expect(plugin.transformIndexHtml(html)).toBe(html);
  plugin.configResolved({ root: cwd, server: { host: 'localhost' } });
  plugin.configureServer(mock);
  expect(plugin.transformIndexHtml(html)).toContain('name="hst-simulator"');
  plugin.buildEnd();
  expect(plugin.transformIndexHtml(html)).toBe(html);
});

it('isolates bridge copies without changing the checked-in config, app assets or source paths', () => {
  const result = isolatedConfig(cwd, project, '.hst-preview-a/build/roku/src/components');
  expect(result.staticFiles[0]).toEqual({ dest: '../source/hs_bridge_core.brs', src: result.outDir + '/hs_bridge_core.brs' });
  expect(result.staticFiles.slice(1)).toEqual(config.staticFiles.slice(1));
  expect(JSON.parse(readFileSync(join(cwd, project), 'utf8'))).toEqual(config);
});

function snapshot(id: string): PreviewResponse {
  return {
    routes: new Map([
      ['/', ['text/html', '<title>Generated</title>']],
      ['/app.js', ['text/javascript', 'channel()']],
      ['/app.js.map', ['application/json', 'local sources']],
    ]),
    previewId: id, channel: { sha256: 'a'.repeat(64) },
  };
}

async function serve(build: Parameters<typeof createSimulator>[2]) {
  const host = createSimulator(cwd, project, build);
  const server = createServer((req, res) => host.handle(req, res, () => res.writeHead(404).end()));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  const origin = 'http://127.0.0.1:' + port;
  const session = /content="([^"]+)"/.exec(host.html('<head>'))[1];
  const url = origin + '/__hosanna-preview/';
  const headers = { origin, 'x-hst-session': session };
  return {
    url, headers, host,
    post: (signal?: AbortSignal) => fetch(url + 'build', { method: 'POST', headers, signal }),
    close() {
      host.close();
      server.close();
      server.closeAllConnections();
    },
  };
}

it('denies GET mutation, cross-origin, stale session, command, path and body input before building', async () => {
  const build = vi.fn(async () => snapshot('never'));
  const { url, headers, close } = await serve(build);
  try {
    const post = { method: 'POST', headers };
    for (const request of [
      { headers }, { method: 'POST' }, { ...post, headers: { ...headers, origin: 'http://example.test' } },
      { ...post, headers: { ...headers, 'x-hst-session': 'expired' } }, { ...post, body: 'npm run other' },
    ]) expect((await fetch(url + 'build', request)).status).toBe(403);
    expect((await fetch(url + 'build?path=elsewhere', post)).status).toBe(410);
    expect(build).not.toHaveBeenCalled();
  } finally { close(); }
});

it('publishes complete snapshots with matched maps and leaves the previous build usable after failure', async () => {
  const build = vi.fn().mockResolvedValueOnce(snapshot('one')).mockRejectedValueOnce(Error('HSC failure'))
    .mockResolvedValueOnce(snapshot('two'));
  const { url, post, close } = await serve(build);
  try {
    expect(await (await post()).json()).toEqual({ id: 'one' });
    expect(build).toHaveBeenCalledWith(cwd, project, expect.any(AbortSignal));
    const page = await fetch(url + 'one/?case=Preview');
    expect(page.headers.get('X-HST-Channel-SHA256')).toBe('a'.repeat(64));
    expect(page.headers.get('Cache-Control')).toBe('no-store');
    expect(await page.text()).toContain('name="hst-simulator"');
    expect((await post()).status).toBe(422);
    expect(await (await fetch(url + 'one/app.js.map')).text()).toBe('local sources');
    expect(await (await post()).json()).toEqual({ id: 'two' });
    expect((await fetch(url + 'one/app.js.map')).status).toBe(410);
  } finally { close(); }
});

it('aborts outstanding work on disconnect and shutdown, and excludes simultaneous builds', async () => {
  const signals: AbortSignal[] = [];
  const { post, host, close } = await serve(async (_root, _project, signal) => {
    signals.push(signal);
    await once(signal, 'abort');
    return snapshot('aborted');
  });
  try {
    const controller = new AbortController();
    const pending = post(controller.signal).catch(error => error.name);
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    expect((await post()).status).toBe(409);
    controller.abort();
    expect(await pending).toBe('AbortError');
    await vi.waitFor(() => expect(signals[0].aborted).toBe(true));
    const stopped = post().catch(() => undefined);
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    host.close();
    expect(signals[1].aborted).toBe(true);
    close();
    await stopped;
  } finally { close(); }
});

it('serves isolated HST session presets and local fixtures under /__hosanna-preview/__hst when configured', async () => {
  const fixturesPath = join(cwd, 'local-fixtures.json');
  writeFileSync(
    fixturesPath,
    JSON.stringify([{ url: 'https://service.invalid/ping', response: { status: 200, json: { ok: true } } }])
  );
  const host = createSimulator(cwd, project, async () => snapshot('one'), {
    fixtures: fixturesPath,
    preset: 'express-hd',
    sessionId: 'sim-session-1',
  });
  const server = createServer((req, res) => host.handle(req, res, () => res.writeHead(404).end()));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  const origin = 'http://127.0.0.1:' + port;
  const headers = { origin, 'x-hst-session': 'sim-session-1', 'content-type': 'application/json' };
  try {
    const info = await (await fetch(`${origin}/__hosanna-preview/__hst/session`, { headers })).json();
    expect(info.sessionId).toBe('sim-session-1');
    expect(info.device.model).toBe('3960X');
    const svc = await (
      await fetch(`${origin}/__hosanna-preview/__hst/service/request`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ method: 'GET', url: 'https://service.invalid/ping' }),
      })
    ).json();
    expect(svc).toMatchObject({ ok: true, status: 200, body: '{"ok":true}' });
    expect((await fetch(`${origin}/__hosanna-preview/__hst/session`, { headers: { origin, 'x-hst-session': 'wrong' } })).status).toBe(403);
  } finally {
    host.close();
    server.close();
    server.closeAllConnections();
  }
});
