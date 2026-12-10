import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PNG } from 'pngjs';

export interface HosannaPwaIcon {
  /** Public URL written to the web app manifest. */
  src: string;
  /** Project-root-relative source file copied to `src`. */
  source: string;
  sizes: string;
  type?: string;
  purpose?: 'any' | 'maskable' | 'monochrome' | string;
}

export interface HosannaPwaManifestOptions {
  id: string;
  name: string;
  shortName: string;
  description?: string;
  startUrl: string;
  scope: string;
  display?: 'fullscreen' | 'standalone' | 'minimal-ui' | 'browser';
  orientation?: 'any' | 'natural' | 'landscape' | 'landscape-primary' | 'landscape-secondary' | 'portrait' | 'portrait-primary' | 'portrait-secondary';
  backgroundColor: string;
  themeColor: string;
  lang?: string;
  icons: HosannaPwaIcon[];
}

export interface HosannaPwaServiceWorkerOptions {
  offlineFallback: {
    /** Public root-relative URL, for example `/offline.html`. */
    url: string;
    /** Project-root-relative source file copied to `url`. */
    source: string;
  };
  /** Root-relative path prefixes that must always bypass service-worker caches. */
  networkOnly?: string[];
  cachePrefix?: string;
  filename?: string;
  registrationFilename?: string;
}

export interface HosannaPwaPluginOptions {
  manifest: HosannaPwaManifestOptions;
  manifestFilename?: string;
  serviceWorker: HosannaPwaServiceWorkerOptions;
}

type EmittedAsset = {
  type: 'asset';
  fileName: string;
  source: string | Buffer;
};

type VitePwaPluginContext = {
  emitFile(asset: EmittedAsset): string;
  error(message: string): never;
};

type VitePwaOutputBundle = Record<string, {
  type: 'asset' | 'chunk';
  source?: string | Uint8Array;
  code?: string;
}>;

type VitePwaPlugin = {
  name: string;
  apply: 'build';
  configResolved(config: { root: string }): void;
  transformIndexHtml(html: string): string;
  generateBundle(this: VitePwaPluginContext, outputOptions?: unknown, bundle?: VitePwaOutputBundle): void;
};

type WebManifest = {
  id: string;
  name: string;
  short_name: string;
  description?: string;
  start_url: string;
  scope: string;
  display: NonNullable<HosannaPwaManifestOptions['display']>;
  orientation?: HosannaPwaManifestOptions['orientation'];
  background_color: string;
  theme_color: string;
  lang?: string;
  icons: Array<{
    src: string;
    sizes: string;
    type?: string;
    purpose?: string;
  }>;
};

const DEFAULT_NETWORK_ONLY_PREFIXES = [
  '/api',
  '/assets/meta/',
  '/health',
  '/configurator',
];
const RUNTIME_CACHEABLE_BUNDLE_FILE = /(?:^|\/)[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|ttf|otf|png|jpe?g|webp|svg)$/i;

/**
 * Produces the build-time PWA shell shared by Hosanna host applications.
 * Product identity and caching policy remain explicit app inputs.
 */
export function hosannaPwaPlugin(options: HosannaPwaPluginOptions): VitePwaPlugin {
  validatePwaOptions(options);
  let projectRoot = process.cwd();
  const manifestFilename = normalizeOutputFileName(options.manifestFilename ?? 'manifest.webmanifest', 'manifestFilename');
  const serviceWorkerFilename = normalizeOutputFileName(options.serviceWorker.filename ?? 'sw.js', 'serviceWorker.filename');
  const registrationFilename = normalizeOutputFileName(options.serviceWorker.registrationFilename ?? 'pwa-register.js', 'serviceWorker.registrationFilename');
  const manifestUrl = `/${manifestFilename}`;
  const serviceWorkerUrl = `/${serviceWorkerFilename}`;
  const registrationUrl = `/${registrationFilename}`;

  return {
    name: 'hosanna-pwa',
    apply: 'build',
    configResolved(config) {
      projectRoot = config.root;
    },
    transformIndexHtml(html) {
      return injectHosannaPwaHtml(html, {
        manifestUrl,
        themeColor: options.manifest.themeColor,
        registrationUrl,
      });
    },
    generateBundle(_outputOptions, bundle = {}) {
      try {
        const manifest = createHosannaWebManifest(options.manifest);
        const copiedAssets = collectPwaAssets(projectRoot, options);
        const serviceWorkerPolicy = {
          scope: options.manifest.scope,
          offlineFallbackUrl: options.serviceWorker.offlineFallback.url,
          precacheUrls: [
            options.serviceWorker.offlineFallback.url,
            ...options.manifest.icons.map((icon) => icon.src),
          ],
          networkOnly: [
            ...DEFAULT_NETWORK_ONLY_PREFIXES,
            ...(options.serviceWorker.networkOnly ?? []),
          ],
          runtimeCacheUrls: collectRuntimeCacheUrls(bundle),
          cachePrefix: options.serviceWorker.cachePrefix ?? 'hosanna-pwa',
        };
        const version = createPwaVersion(manifest, copiedAssets, serviceWorkerPolicy, bundle);
        const serviceWorker = renderHosannaServiceWorker({ version, ...serviceWorkerPolicy });
        const registration = renderHosannaPwaRegistration({
          serviceWorkerUrl,
          scope: options.manifest.scope,
        });

        this.emitFile({
          type: 'asset',
          fileName: manifestFilename,
          source: `${JSON.stringify(manifest, undefined, 2)}\n`,
        });
        for (const asset of copiedAssets) {
          this.emitFile({ type: 'asset', fileName: asset.fileName, source: asset.source });
        }
        this.emitFile({ type: 'asset', fileName: serviceWorkerFilename, source: serviceWorker });
        this.emitFile({ type: 'asset', fileName: registrationFilename, source: registration });
      } catch (error) {
        this.error(error instanceof Error ? error.message : String(error));
      }
    },
  };
}

export function createHosannaWebManifest(options: HosannaPwaManifestOptions): WebManifest {
  return {
    id: options.id,
    name: options.name,
    short_name: options.shortName,
    ...(options.description ? { description: options.description } : {}),
    start_url: options.startUrl,
    scope: options.scope,
    display: options.display ?? 'standalone',
    ...(options.orientation ? { orientation: options.orientation } : {}),
    background_color: options.backgroundColor,
    theme_color: options.themeColor,
    ...(options.lang ? { lang: options.lang } : {}),
    icons: options.icons.map(({ src, sizes, type, purpose }) => ({
      src,
      sizes,
      ...(type ? { type } : {}),
      ...(purpose ? { purpose } : {}),
    })),
  };
}

export function injectHosannaPwaHtml(
  html: string,
  input: {
    manifestUrl: string;
    themeColor: string;
    registrationUrl: string;
  },
): string {
  const tags = [
    `<link rel="manifest" href="${escapeHtmlAttribute(input.manifestUrl)}">`,
    `<meta name="theme-color" content="${escapeHtmlAttribute(input.themeColor)}">`,
    '<meta name="mobile-web-app-capable" content="yes">',
    `<script type="module" src="${escapeHtmlAttribute(input.registrationUrl)}"></script>`,
  ].join('\n    ');

  if (!html.includes('</head>')) {
    throw new Error('Hosanna PWA requires an HTML document containing </head>.');
  }
  return html.replace('</head>', `    ${tags}\n  </head>`);
}

export function renderHosannaPwaRegistration(input: { serviceWorkerUrl: string; scope: string }): string {
  return `const REGISTRATION_EVENT = 'hosanna:pwa-registration';
const UPDATE_EVENT = 'hosanna:pwa-update-available';
const ERROR_EVENT = 'hosanna:pwa-registration-error';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(${JSON.stringify(input.serviceWorkerUrl)}, { scope: ${JSON.stringify(input.scope)} })
      .then((registration) => {
        window.dispatchEvent(new CustomEvent(REGISTRATION_EVENT, { detail: { registration } }));
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent(UPDATE_EVENT, { detail: { registration } }));
            }
          });
        });
      })
      .catch((error) => {
        window.dispatchEvent(new CustomEvent(ERROR_EVENT, { detail: { error } }));
      });
  }, { once: true });
}
`;
}

export function renderHosannaServiceWorker(input: {
  version: string;
  scope: string;
  offlineFallbackUrl: string;
  precacheUrls: string[];
  networkOnly: string[];
  runtimeCacheUrls?: string[];
  cachePrefix: string;
}): string {
  const cachePrefix = sanitizeCachePrefix(input.cachePrefix);
  const precacheUrls = [...new Set(input.precacheUrls)];
  const networkOnly = [...new Set(input.networkOnly)];
  const runtimeCacheUrls = [...new Set(input.runtimeCacheUrls ?? [])];
  return `const CACHE_PREFIX = ${JSON.stringify(cachePrefix)};
const PRECACHE = CACHE_PREFIX + '-precache-${input.version}';
const RUNTIME = CACHE_PREFIX + '-runtime-${input.version}';
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, undefined, 2)};
const NETWORK_ONLY_PREFIXES = ${JSON.stringify(networkOnly, undefined, 2)};
const RUNTIME_CACHE_URLS = ${JSON.stringify(runtimeCacheUrls, undefined, 2)};
const OFFLINE_FALLBACK = ${JSON.stringify(input.offlineFallbackUrl)};
const SCOPE_PATH = ${JSON.stringify(new URL(input.scope, 'https://hosanna.invalid').pathname)};
const MEDIA_EXTENSION = /\\.(?:m3u8|mpd|mp4|m4v|m4a|mp3|aac|ts|m2ts|m4s|webm|mov|vtt)(?:$|\\?)/i;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PRECACHE).then((cache) => cache.addAll(PRECACHE_URLS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX + '-') && key !== PRECACHE && key !== RUNTIME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith(SCOPE_PATH)) return;
  if (NETWORK_ONLY_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)) || MEDIA_EXTENSION.test(url.pathname)) {
    event.respondWith(fetch(request));
    return;
  }
  if (PRECACHE_URLS.includes(url.pathname)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_FALLBACK)));
    return;
  }
  if (RUNTIME_CACHE_URLS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (!response.ok) return response;
        const copy = response.clone();
        return caches.open(RUNTIME)
          .then((cache) => cache.put(request, copy))
          .then(() => response, () => response);
      }))
    );
  }
});
`;
}

function collectRuntimeCacheUrls(bundle: VitePwaOutputBundle): string[] {
  return Object.keys(bundle)
    .filter((fileName) => RUNTIME_CACHEABLE_BUNDLE_FILE.test(fileName))
    .sort()
    .map((fileName) => `/${fileName}`);
}

function collectPwaAssets(projectRoot: string, options: HosannaPwaPluginOptions): Array<{ fileName: string; source: Buffer }> {
  const assets = options.manifest.icons.map((icon) => {
    const source = readProjectFile(projectRoot, icon.source, `PWA icon ${icon.src}`);
    validateIconContents(icon, source);
    return {
      fileName: publicUrlToFileName(icon.src, 'manifest icon src'),
      source,
    };
  });
  assets.push({
    fileName: publicUrlToFileName(options.serviceWorker.offlineFallback.url, 'offline fallback url'),
    source: readProjectFile(projectRoot, options.serviceWorker.offlineFallback.source, 'PWA offline fallback'),
  });
  const seen = new Set<string>();
  for (const asset of assets) {
    if (seen.has(asset.fileName)) {
      throw new Error(`Hosanna PWA emits duplicate asset path: /${asset.fileName}`);
    }
    seen.add(asset.fileName);
  }
  return assets;
}

function validateIconContents(icon: HosannaPwaIcon, source: Buffer): void {
  const type = icon.type ?? (icon.source.toLowerCase().endsWith('.png') ? 'image/png' : undefined);
  if (type !== 'image/png' || icon.sizes === 'any') return;
  let image: { width: number; height: number };
  try {
    image = PNG.sync.read(source);
  } catch {
    throw new Error(`Hosanna PWA icon is not a valid PNG: ${icon.source}`);
  }
  const declaredSizes = icon.sizes.split(/\s+/);
  if (!declaredSizes.includes(`${image.width}x${image.height}`)) {
    throw new Error(
      `Hosanna PWA icon ${icon.source} is ${image.width}x${image.height}, which does not match declared sizes ${icon.sizes}.`,
    );
  }
}

function readProjectFile(projectRoot: string, configuredPath: string, label: string): Buffer {
  if (!configuredPath || path.isAbsolute(configuredPath)) {
    throw new Error(`${label} source must be a project-root-relative path.`);
  }
  const absolutePath = path.resolve(projectRoot, configuredPath);
  const relative = path.relative(projectRoot, absolutePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`${label} source escapes the project root: ${configuredPath}`);
  }
  if (!fs.statSync(absolutePath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(`${label} source does not exist: ${configuredPath}`);
  }
  return fs.readFileSync(absolutePath);
}

function createPwaVersion(
  manifest: WebManifest,
  assets: Array<{ fileName: string; source: Buffer }>,
  serviceWorkerPolicy: Omit<Parameters<typeof renderHosannaServiceWorker>[0], 'version'>,
  bundle: VitePwaOutputBundle,
): string {
  const hash = crypto.createHash('sha256');
  hash.update(JSON.stringify(manifest));
  hash.update(JSON.stringify(serviceWorkerPolicy));
  for (const asset of [...assets].sort((a, b) => a.fileName.localeCompare(b.fileName))) {
    hash.update(asset.fileName);
    hash.update(asset.source);
  }
  for (const fileName of Object.keys(bundle).sort()) {
    const output = bundle[fileName];
    hash.update(fileName);
    if (output.type === 'chunk' && output.code !== undefined) {
      hash.update(output.code);
    } else if (output.source !== undefined) {
      hash.update(output.source);
    }
  }
  return hash.digest('hex').slice(0, 16);
}

function validatePwaOptions(options: HosannaPwaPluginOptions): void {
  const manifest = options.manifest;
  for (const [label, value] of [
    ['manifest.id', manifest.id],
    ['manifest.startUrl', manifest.startUrl],
    ['manifest.scope', manifest.scope],
    ['serviceWorker.offlineFallback.url', options.serviceWorker.offlineFallback.url],
  ] as Array<[string, string]>) {
    validateRootRelativeUrl(value, label);
  }
  if (!manifest.name.trim() || !manifest.shortName.trim()) {
    throw new Error('Hosanna PWA manifest name and shortName are required.');
  }
  if (manifest.icons.length === 0) {
    throw new Error('Hosanna PWA requires at least one manifest icon.');
  }
  const scopePath = new URL(manifest.scope, 'https://hosanna.invalid').pathname;
  const startPath = new URL(manifest.startUrl, 'https://hosanna.invalid').pathname;
  if (!startPath.startsWith(scopePath)) {
    throw new Error(`Hosanna PWA startUrl must be inside manifest scope (${manifest.scope}).`);
  }
  for (const icon of manifest.icons) {
    validateRootRelativeUrl(icon.src, 'manifest icon src');
    if (!/^\d+x\d+(?:\s+\d+x\d+)*$/.test(icon.sizes) && icon.sizes !== 'any') {
      throw new Error(`Hosanna PWA icon sizes is invalid for ${icon.src}: ${icon.sizes}`);
    }
  }
  for (const prefix of options.serviceWorker.networkOnly ?? []) {
    validateRootRelativeUrl(prefix, 'serviceWorker.networkOnly entry');
  }
}

function validateRootRelativeUrl(value: string, label: string): void {
  if (!value.startsWith('/') || value.startsWith('//')) {
    throw new Error(`${label} must be a root-relative URL.`);
  }
  const parsed = new URL(value, 'https://hosanna.invalid');
  if (parsed.origin !== 'https://hosanna.invalid' || parsed.pathname.split('/').includes('..')) {
    throw new Error(`${label} must stay on the application origin.`);
  }
}

function publicUrlToFileName(value: string, label: string): string {
  validateRootRelativeUrl(value, label);
  const url = new URL(value, 'https://hosanna.invalid');
  if (url.search || url.hash || url.pathname.endsWith('/')) {
    throw new Error(`${label} must identify one output file without a query or fragment.`);
  }
  return url.pathname.slice(1);
}

function normalizeOutputFileName(value: string, label: string): string {
  if (!value || path.isAbsolute(value) || value.startsWith('/') || value.split('/').includes('..')) {
    throw new Error(`Hosanna PWA ${label} must be a relative output filename.`);
  }
  return value.split(path.sep).join('/');
}

function sanitizeCachePrefix(value: string): string {
  const normalized = value.trim().replace(/[^A-Za-z0-9._-]+/g, '-');
  if (!normalized) {
    throw new Error('Hosanna PWA cachePrefix must contain at least one letter or number.');
  }
  return normalized;
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
