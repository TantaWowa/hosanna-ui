import fs from 'fs';
import os from 'os';
import path from 'path';
import { PNG } from 'pngjs';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createHosannaWebManifest,
  hosannaPwaPlugin,
  injectHosannaPwaHtml,
  renderHosannaServiceWorker,
  type HosannaPwaPluginOptions,
} from './vite-pwa.js';

const temporaryRoots: string[] = [];

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

describe('Hosanna Vite PWA scaffolding', () => {
  it('maps app-owned identity into a standards-shaped manifest', () => {
    expect(createHosannaWebManifest(makeOptions().manifest)).toEqual({
      id: '/client3',
      name: 'Client3',
      short_name: 'Client3',
      description: 'Client3 streaming',
      start_url: '/?app=client3&expression=phone',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      background_color: '#000000',
      theme_color: '#102a43',
      lang: 'en',
      icons: [
        { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    });
  });

  it('injects host metadata and registration without replacing app HTML ownership', () => {
    const result = injectHosannaPwaHtml('<html><head><title>Client3</title></head><body></body></html>', {
      manifestUrl: '/manifest.webmanifest',
      themeColor: '#102a43',
      registrationUrl: '/pwa-register.js',
    });

    expect(result).toContain('<link rel="manifest" href="/manifest.webmanifest">');
    expect(result).toContain('<meta name="theme-color" content="#102a43">');
    expect(result).toContain('<script type="module" src="/pwa-register.js"></script>');
    expect(result).toContain('<title>Client3</title>');
  });

  it('emits validated branded assets, a deterministic manifest, registration, and service worker', () => {
    const root = makeProjectRoot();
    const options = makeOptions();
    const plugin = hosannaPwaPlugin(options);
    plugin.configResolved({ root });
    const emitted = new Map<string, string | Buffer>();

    plugin.generateBundle.call({
      emitFile(asset) {
        emitted.set(asset.fileName, asset.source);
        return asset.fileName;
      },
      error(message): never {
        throw new Error(message);
      },
    }, undefined, {
      'assets/app-12345678.js': { type: 'chunk', code: 'console.info("client3");' },
    });

    expect([...emitted.keys()].sort()).toEqual([
      'manifest.webmanifest',
      'offline.html',
      'pwa-register.js',
      'pwa/icon-192.png',
      'pwa/icon-512.png',
      'sw.js',
    ]);
    expect(JSON.parse(String(emitted.get('manifest.webmanifest')))).toMatchObject({
      id: '/client3',
      start_url: '/?app=client3&expression=phone',
    });
    expect(String(emitted.get('pwa-register.js'))).toContain("hosanna:pwa-update-available");
    const worker = String(emitted.get('sw.js'));
    expect(() => new Function(worker)).not.toThrow();
    expect(worker).toContain('"/api"');
    expect(worker).toContain('"/auth"');
    expect(worker).toContain("caches.delete(key)");
    expect(worker).not.toContain('skipWaiting');
    expect(worker).toContain('const CACHE_PREFIX = "hosanna-test"');
    expect(worker).toContain('"/assets/app-12345678.js"');
    expect(worker).not.toContain('"/pwa-register.js"');
    expect(worker).toMatch(/'-precache-[a-f0-9]{16}'/);
  });

  it('rejects invalid icon dimensions before emitting a misleading manifest', () => {
    const root = makeProjectRoot();
    const options = makeOptions();
    options.manifest.icons[0].sizes = '180x180';
    const plugin = hosannaPwaPlugin(options);
    plugin.configResolved({ root });

    expect(() => plugin.generateBundle.call({
      emitFile: () => '',
      error(message): never {
        throw new Error(message);
      },
    })).toThrow(/does not match declared sizes/);
  });

  it('rotates cache versions when emitted bundle names or content change', () => {
    const root = makeProjectRoot();
    const options = makeOptions();

    const first = emitServiceWorker(root, options, {
      'assets/app-11111111.js': { type: 'chunk', code: 'console.info("first");' },
    });
    const changedContents = emitServiceWorker(root, options, {
      'assets/app-11111111.js': { type: 'chunk', code: 'console.info("second");' },
    });
    const changedName = emitServiceWorker(root, options, {
      'assets/app-22222222.js': { type: 'chunk', code: 'console.info("first");' },
    });

    expect(readPrecacheVersion(changedContents)).not.toBe(readPrecacheVersion(first));
    expect(readPrecacheVersion(changedName)).not.toBe(readPrecacheVersion(first));
  });
});

describe('Hosanna service worker policy', () => {
  it('keeps navigation network-first, media network-only, and runtime caching hash-scoped', () => {
    const worker = renderHosannaServiceWorker({
      version: '1234567890abcdef',
      scope: '/',
      offlineFallbackUrl: '/offline.html',
      precacheUrls: ['/offline.html', '/pwa/icon.png'],
      networkOnly: ['/api', '/assets/meta/'],
      runtimeCacheUrls: ['/assets/main-12345678.js', '/assets/main-12345678.css'],
      cachePrefix: 'client3-web',
    });

    expect(worker).toContain("request.mode === 'navigate'");
    expect(worker).toContain('fetch(request).catch(() => caches.match(OFFLINE_FALLBACK))');
    expect(worker).toContain('MEDIA_EXTENSION.test(url.pathname)');
    expect(worker).toContain('PRECACHE_URLS.includes(url.pathname)');
    expect(worker).toContain('caches.match(request).then((cached) => cached || fetch(request))');
    expect(worker).toContain('RUNTIME_CACHE_URLS.includes(url.pathname)');
    expect(worker).toContain('"/assets/main-12345678.js"');
    expect(worker).not.toContain('"/pwa-register.js"');
    expect(worker).toContain('return caches.open(RUNTIME)');
    expect(worker).not.toContain('void caches.open(RUNTIME)');
    expect(() => new Function(worker)).not.toThrow();
    expect(worker).toContain('const CACHE_PREFIX = "client3-web"');
    expect(worker).toContain("'-runtime-1234567890abcdef'");
  });
});

function makeOptions(): HosannaPwaPluginOptions {
  return {
    manifest: {
      id: '/client3',
      name: 'Client3',
      shortName: 'Client3',
      description: 'Client3 streaming',
      startUrl: '/?app=client3&expression=phone',
      scope: '/',
      display: 'standalone',
      orientation: 'any',
      backgroundColor: '#000000',
      themeColor: '#102a43',
      lang: 'en',
      icons: [
        { src: '/pwa/icon-192.png', source: 'fixtures/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa/icon-512.png', source: 'fixtures/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      ],
    },
    serviceWorker: {
      offlineFallback: { url: '/offline.html', source: 'fixtures/offline.html' },
      networkOnly: ['/auth'],
      cachePrefix: 'hosanna-test',
    },
  };
}

function makeProjectRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-pwa-'));
  temporaryRoots.push(root);
  const fixtures = path.join(root, 'fixtures');
  fs.mkdirSync(fixtures, { recursive: true });
  fs.writeFileSync(path.join(fixtures, 'icon-192.png'), createPng(192));
  fs.writeFileSync(path.join(fixtures, 'icon-512.png'), createPng(512));
  fs.writeFileSync(path.join(fixtures, 'offline.html'), '<!doctype html><title>Offline</title>');
  return root;
}

function emitServiceWorker(
  root: string,
  options: HosannaPwaPluginOptions,
  bundle: Record<string, { type: 'chunk'; code: string }>,
): string {
  const plugin = hosannaPwaPlugin(options);
  plugin.configResolved({ root });
  let worker = '';
  plugin.generateBundle.call({
    emitFile(asset) {
      if (asset.fileName === 'sw.js') worker = String(asset.source);
      return asset.fileName;
    },
    error(message): never {
      throw new Error(message);
    },
  }, undefined, bundle);
  return worker;
}

function readPrecacheVersion(worker: string): string {
  const match = worker.match(/'-precache-([a-f0-9]{16})'/);
  if (!match) throw new Error('Generated worker has no precache version.');
  return match[1];
}

function createPng(size: number): Buffer {
  const image = new PNG({ width: size, height: size });
  image.data.fill(0xff);
  return PNG.sync.write(image);
}
