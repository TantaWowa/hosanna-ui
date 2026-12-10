import fs from 'fs';
import os from 'os';
import path from 'path';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import { PNG } from 'pngjs';
import { runInNewContext } from 'vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareAppArtwork, type PreparedAppArtwork } from './artwork/app-artwork.js';
import { hosannaAppArtworkPlugin, renderHosannaLoadingScreenFunction, type HosannaAppArtworkPluginOptions } from './vite-app-artwork.js';

vi.mock('./artwork/app-artwork.js', () => ({ prepareAppArtwork: vi.fn() }));

const roots: string[] = [];
const servers: Server[] = [];
type WebArtwork = NonNullable<PreparedAppArtwork['web']>;

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  })));
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
  vi.clearAllMocks();
});

describe('Hosanna app artwork Vite adapter', () => {
  it('serves and emits loading artwork independently of PWA icons and supports deferred identity selection', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    artwork.loadingScreen = { ...artwork.icons[0], backgroundColor: '#123456' };
    const plugin = hosannaAppArtworkPlugin({ artwork, emitIcons: false });
    await plugin.configResolved({ root, command: 'build' });
    expect(emit(plugin).get(artwork.loadingScreen.src.slice(1))).toEqual(fs.readFileSync(path.join(root, artwork.loadingScreen.source)));
    expect(plugin.transformIndexHtml('<head></head><body></body>')).toContain('hosanna:app-ready');
    const host = await serve(root, { artwork, loadingScreen: 'defer', emitIcons: false });
    expect((await fetch(host + artwork.loadingScreen.src)).status).toBe(200);
    const deferred = hosannaAppArtworkPlugin({ artwork, loadingScreen: 'defer' });
    await deferred.configResolved({ root, command: 'build' });
    expect(deferred.transformIndexHtml('<head></head>')).not.toContain('hosanna:app-ready');
    expect(emit(deferred).has(artwork.loadingScreen.src.slice(1))).toBe(true);
  });

  it.each(['hosanna:app-ready', 'pagehide'])('removes a head-created loading surface and both owned listeners on %s', event => {
    type Element = { id?: string; style: Record<string, string>; children: Element[]; setAttribute: ReturnType<typeof vi.fn>; appendChild: (element: Element) => void; remove: () => void };
    const attached: Element[] = [];
    const document = { body: null, documentElement: { appendChild: (element: Element) => attached.push(element) },
      getElementById: (id: string) => attached.find(element => element.id === id),
      createElement: (): Element => {
        const element: Element = { style: {}, children: [], setAttribute: vi.fn(), appendChild: child => element.children.push(child), remove: () => { const index = attached.indexOf(element); if (index >= 0) attached.splice(index, 1); } };
        return element;
      } };
    const window = new EventTarget();
    const remove = vi.spyOn(window, 'removeEventListener');
    const artwork = { src: '/selected.png', backgroundColor: '#123456' };
    const invoke = () => runInNewContext(`(${renderHosannaLoadingScreenFunction()})(artwork)`, { window, document, artwork });
    invoke();
    expect(attached).toHaveLength(1);
    expect(attached[0].style.backgroundColor).toBe('#123456');
    expect(attached[0].children[0]).toMatchObject({ src: '/selected.png', alt: '' });
    expect(attached[0].children[0].style.cssText).toContain('object-fit:contain');
    invoke();
    expect(attached).toHaveLength(1);
    window.dispatchEvent(new Event(event));
    expect(attached).toHaveLength(0);
    expect(remove.mock.calls.map(call => call[0])).toEqual(['hosanna:app-ready', 'pagehide']);
    window.dispatchEvent(new Event('DOMContentLoaded'));
    expect(attached).toHaveLength(0);
  });

  it('serves selected, hashed icon bytes and HEAD metadata without exposing other files', async () => {
    const root = makeRoot();
    const first = makeArtwork(root, 'first', '1234abcd', [240, 40, 0]);
    const second = makeArtwork(root, 'second', '4567def0', [0, 40, 240]);
    const firstHost = await serve(root, { artwork: first });
    const firstResponse = await fetch(firstHost + first.icons[0].src + '?v=1');
    expect(Buffer.from(await firstResponse.arrayBuffer())).toEqual(fs.readFileSync(path.join(root, first.icons[0].source)));
    expect(firstResponse.headers.get('content-type')).toBe('image/png');
    expect(firstResponse.headers.get('cache-control')).toContain('immutable');
    const head = await fetch(firstHost + first.favicon!.src, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(Number(head.headers.get('content-length'))).toBe(fs.statSync(path.join(root, first.favicon!.source)).size);
    expect((await head.arrayBuffer()).byteLength).toBe(0);
    expect((await fetch(firstHost + second.icons[0].src)).status).toBe(404);
    expect((await fetch(firstHost + first.icons[0].src, { method: 'POST' })).status).toBe(404);
    expect((await fetch(firstHost + '/package.json')).status).toBe(404);

    const secondHost = await serve(root, { artwork: second });
    const secondBytes = Buffer.from(await (await fetch(secondHost + second.icons[0].src)).arrayBuffer());
    expect(secondBytes).toEqual(fs.readFileSync(path.join(root, second.icons[0].source)));
    expect(secondBytes).not.toEqual(fs.readFileSync(path.join(root, first.icons[0].source)));
    expect((await fetch(secondHost + first.icons[0].src)).status).toBe(404);
  });

  it('emits exact prepared bytes and replaces stale favicon links while preserving other metadata', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    const originals = [artwork.icons[0], artwork.favicon!].map(asset => fs.readFileSync(path.join(root, asset.source)));
    const plugin = hosannaAppArtworkPlugin({ artwork });
    await plugin.configResolved({ root, command: 'build' });
    const emitted = emit(plugin);
    expect([...emitted.keys()]).toEqual([artwork.icons[0].src.slice(1), artwork.favicon!.src.slice(1)]);
    expect([...emitted.values()]).toEqual(originals);
    const html = plugin.transformIndexHtml(`<html><head><link rel="shortcut icon" href="/old.png"><link rel="manifest" href="/identity.webmanifest"><link rel="stylesheet" href="/style.css"><meta name="theme-color" content="#fff"></head></html>`);
    expect(html).not.toContain('/old');
    expect(html).toContain(`rel="icon" type="image/png" href="${artwork.favicon!.src}"`);
    expect(html).toContain('/identity.webmanifest');
    expect(html).toContain('/style.css');
    expect(html).toContain('content="#fff"');
    expect([artwork.icons[0], artwork.favicon!].map(asset => fs.readFileSync(path.join(root, asset.source)))).toEqual(originals);
  });

  it('can delegate production icons to the existing PWA emitter without losing development icons', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    const plugin = hosannaAppArtworkPlugin({ artwork, emitIcons: false });
    await plugin.configResolved({ root, command: 'build' });
    expect([...emit(plugin).keys()]).toEqual([artwork.favicon!.src.slice(1)]);
    const host = await serve(root, { artwork, emitIcons: false });
    expect(Buffer.from(await (await fetch(host + artwork.icons[0].src)).arrayBuffer()))
      .toEqual(fs.readFileSync(path.join(root, artwork.icons[0].source)));
  });

  it('serves an optional development manifest with app-owned identity and no service worker', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    const pwaManifest = {
      id: '/existing-identity', name: 'Existing app', shortName: 'Existing',
      startUrl: '/?app=existing&expression=tv', scope: '/',
      themeColor: '#123456', backgroundColor: '#000000',
    };
    const plugin = hosannaAppArtworkPlugin({ artwork, pwaManifest });
    await plugin.configResolved({ root, command: 'serve' });
    const host = await attach(plugin);
    const response = await fetch(host + '/manifest.webmanifest');
    expect(response.headers.get('content-type')).toContain('application/manifest+json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({
      id: pwaManifest.id, start_url: pwaManifest.startUrl, scope: pwaManifest.scope,
      icons: [{ src: artwork.icons[0].src, sizes: '192x192', purpose: 'any' }],
    });
    const html = plugin.transformIndexHtml('<head><link rel="manifest" href="/stale.webmanifest"></head>');
    expect(html).toContain('href="/manifest.webmanifest"');
    expect(html).not.toContain('stale');
    expect(html).not.toContain('script');
    expect((await fetch(host + '/sw.js')).status).toBe(404);

    await plugin.configResolved({ root, command: 'build' });
    expect(plugin.transformIndexHtml('<head><link rel="manifest" href="/production.webmanifest"></head>'))
      .toContain('/production.webmanifest');
    expect([...emit(plugin).keys()]).not.toContain('manifest.webmanifest');
  });

  it('prepares an explicit app and manifest once at the resolved Vite root', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    vi.mocked(prepareAppArtwork).mockResolvedValue({ web: artwork } as PreparedAppArtwork);
    const plugin = hosannaAppArtworkPlugin({ app: 'selected', manifestPath: 'branding/artwork.json' });
    await plugin.configResolved({ root, command: 'serve' });
    expect(prepareAppArtwork).toHaveBeenCalledExactlyOnceWith({ cwd: root, app: 'selected', platform: 'browser', manifest: 'branding/artwork.json' });
    plugin.transformIndexHtml('<head></head>');
    emit(plugin);
    expect(prepareAppArtwork).toHaveBeenCalledTimes(1);
  });

  it('rejects missing files, escaping sources and unsafe output URLs before building', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    for (const source of ['missing.png', '../outside.png', path.join(root, artwork.icons[0].source)]) {
      const plugin = hosannaAppArtworkPlugin({ artwork: { icons: [{ ...artwork.icons[0], source }] } });
      await expect(plugin.configResolved({ root })).rejects.toThrow(/source (does not exist|escapes|must be project-root-relative)/);
    }
    for (const src of ['https://example.com/icon.png', '//example.com/icon.png', '/../icon.png', '/%2e%2e/icon.png', '/icon.png?v=1', '/icon%zz.png']) {
      const plugin = hosannaAppArtworkPlugin({ artwork: { icons: [{ ...artwork.icons[0], src }] } });
      await expect(plugin.configResolved({ root })).rejects.toThrow(/artwork URL/);
    }
    const outside = makeRoot();
    fs.writeFileSync(path.join(outside, 'secret.png'), 'private');
    fs.symlinkSync(path.join(outside, 'secret.png'), path.join(root, 'escape.png'));
    await expect(hosannaAppArtworkPlugin({ artwork: { icons: [{ ...artwork.icons[0], source: 'escape.png' }] } }).configResolved({ root }))
      .rejects.toThrow(/resolves outside the project root/);
  });

  it('rejects conflicting asset URLs', async () => {
    const root = makeRoot();
    const artwork = makeArtwork(root);
    await expect(hosannaAppArtworkPlugin({ artwork: { ...artwork, favicon: { ...artwork.favicon!, src: artwork.icons[0].src } } }).configResolved({ root }))
      .rejects.toThrow(/conflicting files/);
  });
});

function makeRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-web-artwork-'));
  roots.push(root);
  return root;
}

function makeArtwork(root: string, app = 'sample', hash = 'abcdef123456', color = [120, 80, 40]): WebArtwork {
  const prefix = `/_hosanna/artwork/${app}/${hash}`;
  const directory = path.join(root, '.hosanna-tools/artwork', app, hash);
  fs.mkdirSync(directory, { recursive: true });
  for (const [name, size] of [['icon.png', 192], ['favicon.png', 32]] as const) {
    const image = new PNG({ width: size, height: size });
    for (let index = 0; index < image.data.length; index += 4) {
      image.data[index] = color[0];
      image.data[index + 1] = color[1];
      image.data[index + 2] = color[2];
      image.data[index + 3] = 255;
    }
    fs.writeFileSync(path.join(directory, name), PNG.sync.write(image));
  }
  return {
    icons: [{ src: `${prefix}/icon.png`, source: path.relative(root, path.join(directory, 'icon.png')), sizes: '192x192', type: 'image/png', purpose: 'any' }],
    favicon: { src: `${prefix}/favicon.png`, source: path.relative(root, path.join(directory, 'favicon.png')) },
  };
}

function emit(plugin: ReturnType<typeof hosannaAppArtworkPlugin>): Map<string, Buffer> {
  const result = new Map<string, Buffer>();
  plugin.generateBundle.call({ emitFile(asset) { result.set(asset.fileName, asset.source); return asset.fileName; } });
  return result;
}

async function serve(root: string, options: HosannaAppArtworkPluginOptions): Promise<string> {
  const plugin = hosannaAppArtworkPlugin(options);
  await plugin.configResolved({ root, command: 'serve' });
  return attach(plugin);
}

async function attach(plugin: ReturnType<typeof hosannaAppArtworkPlugin>): Promise<string> {
  let middleware: (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  plugin.configureServer({ middlewares: { use(handler) { middleware = handler; } } });
  const server = createServer((req, res) => middleware(req, res, () => { res.statusCode = 404; res.end(); }));
  servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Expected a TCP server');
  return `http://127.0.0.1:${address.port}`;
}
