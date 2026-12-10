import fs from 'fs';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import { prepareAppArtwork, type PreparedAppArtwork } from './artwork/app-artwork.js';
import { createHosannaWebManifest, type HosannaPwaManifestOptions } from './vite-pwa.js';

export type HosannaAppArtworkPluginOptions = (
  | { artwork: NonNullable<PreparedAppArtwork['web']>; app?: never; manifestPath?: never }
  | { app: string; manifestPath: string; artwork?: never }
) & {
  /** Set false when a PWA plugin already emits the prepared manifest icons. */
  emitIcons?: boolean;
  /** Optional development manifest identity; production manifests remain PWA-owned. */
  pwaManifest?: Omit<HosannaPwaManifestOptions, 'icons'>;
  /** Public development manifest URL. Defaults to /manifest.webmanifest. */
  manifestUrl?: string;
  /** Defer selection to an app-owned multi-host bootstrap, or disable loading presentation. */
  loadingScreen?: 'auto' | 'defer' | false;
};

type ArtworkAsset = {
  src: string;
  fileName: string;
  body: Buffer;
  contentType: string;
  icon: boolean;
};

type ArtworkServer = {
  middlewares: {
    use(handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void): void;
  };
};

type ArtworkPlugin = {
  name: string;
  configResolved(config: { root: string; command?: 'serve' | 'build' }): Promise<void>;
  configureServer(server: ArtworkServer): void;
  transformIndexHtml(html: string): string;
  generateBundle(this: {
    emitFile(asset: { type: 'asset'; fileName: string; source: Buffer }): string;
  }): void;
};

/** Serve and package the same prepared artwork without changing PWA identity or policy. */
export function hosannaAppArtworkPlugin(options: HosannaAppArtworkPluginOptions): ArtworkPlugin {
  let artwork: PreparedAppArtwork['web'];
  let assets: ArtworkAsset[] = [];
  let devManifest: Buffer | undefined;
  const manifestUrl = options.manifestUrl ?? '/manifest.webmanifest';
  if (options.pwaManifest) outputFileName(manifestUrl);

  return {
    name: 'hosanna-app-artwork',
    async configResolved(config) {
      artwork = options.artwork ?? (await prepareAppArtwork({
        cwd: config.root,
        app: options.app!,
        platform: 'browser',
        manifest: options.manifestPath!,
      })).web;
      if (!artwork) throw new Error('Hosanna app artwork did not produce browser assets.');
      assets = collectAssets(config.root, artwork);
      devManifest = config.command === 'serve' && options.pwaManifest
        ? Buffer.from(JSON.stringify(createHosannaWebManifest({ ...options.pwaManifest, icons: artwork.icons }), null, 2) + '\n')
        : undefined;
      if (devManifest && assets.some(asset => asset.src === manifestUrl)) {
        throw new Error(`Hosanna development manifest conflicts with an artwork URL: ${manifestUrl}`);
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const url = new URL(req.url ?? '/', 'http://hosanna.local');
        const asset = assets.find(item => item.src === url.pathname);
        const manifest = devManifest && url.pathname === manifestUrl ? devManifest : undefined;
        if (!asset && !manifest) return next();
        res.statusCode = 200;
        res.setHeader('Content-Type', asset?.contentType ?? 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', asset ? 'public, max-age=31536000, immutable' : 'no-store');
        const body = asset?.body ?? manifest!;
        res.setHeader('Content-Length', body.length);
        res.end(req.method === 'HEAD' ? undefined : body);
      });
    },
    transformIndexHtml(html) {
      if (!artwork) throw new Error('Hosanna app artwork must be prepared before transforming HTML.');
      const links = [
        ...(artwork.favicon ? [`<link rel="icon" type="image/png" href="${escapeAttribute(artwork.favicon.src)}">`] : []),
        ...(devManifest ? [`<link rel="manifest" href="${escapeAttribute(manifestUrl)}">`] : []),
      ];
      if (links.length === 0 && !artwork.loadingScreen) return html;
      if (!/<\/head\s*>/i.test(html)) throw new Error('Hosanna app artwork requires an HTML document containing </head>.');
      const selected = html.replace(/<link\b[^>]*>/gi, tag => {
        const rel = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
        const tokens = (rel?.[1] ?? rel?.[2] ?? rel?.[3] ?? '').toLowerCase().split(/\s+/);
        const replaceIcon = artwork!.favicon && tokens.includes('icon');
        const replaceManifest = devManifest && tokens.includes('manifest');
        return replaceIcon || replaceManifest ? '' : tag;
      });
      const loading = artwork.loadingScreen && options.loadingScreen !== 'defer' && options.loadingScreen !== false
        ? `<script>(${renderHosannaLoadingScreenFunction()})(${JSON.stringify(artwork.loadingScreen).replace(/</g, '\\u003c')});</script>` : '';
      return selected.replace(/<\/head\s*>/i, `${links.join('\n')}\n${loading}\n</head>`);
    },
    generateBundle() {
      if (!artwork) throw new Error('Hosanna app artwork must be prepared before emitting assets.');
      for (const asset of assets) {
        if (asset.icon && options.emitIcons === false) continue;
        this.emitFile({ type: 'asset', fileName: asset.fileName, source: asset.body });
      }
    },
  };
}

function collectAssets(root: string, artwork: NonNullable<PreparedAppArtwork['web']>): ArtworkAsset[] {
  const assets = new Map<string, ArtworkAsset>();
  const inputs = [
    ...artwork.icons.map(icon => ({ ...icon, icon: true, contentType: icon.type ?? 'image/png' })),
    ...(artwork.favicon ? [{ ...artwork.favicon, icon: false, contentType: 'image/png' }] : []),
    ...(artwork.loadingScreen ? [{ ...artwork.loadingScreen, icon: false, contentType: 'image/png' }] : []),
  ];
  for (const input of inputs) {
    const fileName = outputFileName(input.src);
    if (!input.source || path.isAbsolute(input.source)) {
      throw new Error(`Hosanna artwork source must be project-root-relative: ${input.source}`);
    }
    const absolutePath = path.resolve(root, input.source);
    if (!isInside(root, absolutePath)) throw new Error(`Hosanna artwork source escapes the project root: ${input.source}`);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      throw new Error(`Hosanna artwork source does not exist: ${input.source}`);
    }
    if (!isInside(fs.realpathSync(root), fs.realpathSync(absolutePath))) {
      throw new Error(`Hosanna artwork source resolves outside the project root: ${input.source}`);
    }
    const body = fs.readFileSync(absolutePath);
    const previous = assets.get(input.src);
    if (previous && (!previous.body.equals(body) || previous.contentType !== input.contentType)) {
      throw new Error(`Hosanna artwork has conflicting files for URL: ${input.src}`);
    }
    if (previous) previous.icon = previous.icon && input.icon;
    else assets.set(input.src, { src: input.src, fileName, body, contentType: input.contentType, icon: input.icon });
  }
  return [...assets.values()];
}

/** A host bootstrap may call this function expression with its selected prepared loading role. */
export function renderHosannaLoadingScreenFunction(): string {
  return `function(artwork) {
    if (!artwork) return;
    if (!/^#[0-9a-fA-F]{6}$/.test(artwork.backgroundColor) || typeof artwork.src !== 'string' || !artwork.src.startsWith('/') || artwork.src.startsWith('//')) throw new Error('Invalid prepared loading artwork');
    if (document.getElementById('hst-app-loading-screen')) return;
    var surface = document.createElement('div');
    surface.id = 'hst-app-loading-screen';
    surface.setAttribute('aria-hidden', 'true');
    surface.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
    surface.style.backgroundColor = artwork.backgroundColor;
    var image = document.createElement('img');
    image.src = artwork.src;
    image.alt = '';
    image.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;';
    surface.appendChild(image);
    function remove() {
      window.removeEventListener('hosanna:app-ready', remove);
      window.removeEventListener('pagehide', remove);
      surface.remove();
    }
    window.addEventListener('hosanna:app-ready', remove);
    window.addEventListener('pagehide', remove);
    (document.body || document.documentElement).appendChild(surface);
  }`;
}

function outputFileName(src: string): string {
  if (!src.startsWith('/') || src.startsWith('//') || /[\\?#]/.test(src) || src.endsWith('/')) {
    throw new Error(`Hosanna artwork URL must identify a root-relative file: ${src}`);
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(src);
  } catch {
    throw new Error(`Hosanna artwork URL contains invalid escaping: ${src}`);
  }
  if (decoded.split('/').some(part => part === '.' || part === '..') || /[\\\0]/.test(decoded)) {
    throw new Error(`Hosanna artwork URL contains an unsafe path: ${src}`);
  }
  return src.slice(1);
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
