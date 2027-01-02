import { execFileSync } from 'child_process';
import fs from 'fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'http';
import os from 'os';
import path from 'path';
import { WebSocketServer as WsWebSocketServer } from 'ws';
import { createSimulator, simulatorProject } from './preview/simulator.js';
import { resolveBuildConfig } from './support-tools/build-config-resolver.js';

export { hosannaAppArtworkPlugin, renderHosannaLoadingScreenFunction } from './vite-app-artwork.js';
export type { HosannaAppArtworkPluginOptions } from './vite-app-artwork.js';

export {
  hosannaInjectPlugin,
  resolveLazyInjectFromHsconfig,
  transformEagerInjectSource,
} from './vite-inject.js';
export type {
  HosannaInjectPluginOptions,
  TransformEagerInjectOptions,
} from './vite-inject.js';

export {
  createHosannaWebManifest,
  hosannaPwaPlugin,
  injectHosannaPwaHtml,
  renderHosannaPwaRegistration,
  renderHosannaServiceWorker,
} from './vite-pwa.js';
export type {
  HosannaPwaIcon,
  HosannaPwaManifestOptions,
  HosannaPwaPluginOptions,
  HosannaPwaServiceWorkerOptions,
} from './vite-pwa.js';

export interface HosannaBuildConfigPluginOptions {
  platform?: string;
  hstCliPath?: string;
}

type ViteServer = {
  middlewares: {
    use(path: string, handler: (req: IncomingMessage, res: ServerResponse) => void): void;
    use(handler: (req: IncomingMessage, res: ServerResponse, next: () => void) => void): void;
  };
  httpServer?: {
    on(event: 'upgrade', listener: (req: IncomingMessage, socket: unknown, head: Buffer) => void): void;
  } | null;
};

type ViteHotUpdateContext = {
  modules: Array<{ id?: string | null }>;
  server: {
    ws: {
      send(payload: { type: 'full-reload' }): void;
    };
  };
};

type VitePlugin = {
  name: string;
  apply?: 'serve' | 'build';
  config?(config: ViteUserConfigInput, env: { command: 'serve' | 'build'; mode: string }): ViteUserConfigResult | null;
  configResolved?(config: { root: string; server?: { host?: string | boolean; https?: unknown } }): void;
  configureServer?(server: ViteServer): void;
  transformIndexHtml?(html: string): string;
  configurePreviewServer?(server: ViteServer): void;
  handleHotUpdate?(ctx: ViteHotUpdateContext): void;
  buildStart?(this: {
    emitFile(asset: { type: 'asset'; fileName: string; source: string | Uint8Array }): string;
  }): Promise<void>;
  load?: { order: 'pre'; handler(id: string): string | undefined };
  buildEnd?(): void;
};

type ViteUserConfigInput = {
  root?: string;
  build?: { lib?: object | false; ssr?: boolean | string };
  server?: {
    watch?: object | null;
  };
  esbuild?: false | {
    drop?: Array<'console' | 'debugger'>;
  };
};

type ViteUserConfigResult = {
  cacheDir?: string;
  server?: {
    watch?: {
      ignored?: Array<(file: string) => boolean>;
    };
  };
  resolve?: {
    alias?: Record<string, string>;
  };
  esbuild?: {
    drop?: Array<'console' | 'debugger'>;
  };
};

const BUILD_CONFIG_ASSET_PATH = '/assets/meta/build-config.json';
const BUILD_CONFIG_QUERY_KEYS = ['env', 'profile'];
const WEB_FILE_SYSTEM_PREFIX = '/__hosanna-files/';
const WEB_FILE_MAX_BYTES = 16 * 1024 * 1024;
const WEB_FILE_STORE_MAX_BYTES = 128 * 1024 * 1024;
const WEB_FILE_STORE_MAX_ENTRIES = 4096;
const CONTROLLER_PREFIX = '/controller';
const CONTROLLER_WS_PATH = '/ws';
const CONTROLLER_INFO_PATH = '/__hosanna-controller-info';
const PKG_ASSETS_MANIFEST_PATH = '/__hosanna-pkg-assets.json';

export const CORS_TEST_PORT = 8080;

type StoredWebFile = {
  body: Buffer;
  contentType: string;
};

type RawWebSocketData = string | Buffer | ArrayBuffer | Buffer[];

type LooseWebSocket = {
  readonly OPEN: number;
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  on(event: 'message', listener: (data: RawWebSocketData) => void): void;
  on(event: 'close', listener: () => void): void;
};

type LooseWebSocketServer = {
  handleUpgrade(req: IncomingMessage, socket: unknown, head: Buffer, callback: (ws: LooseWebSocket) => void): void;
  emit(event: 'connection', ws: LooseWebSocket, req: IncomingMessage, session: string, role: string): boolean;
  on(event: 'connection', listener: (socket: LooseWebSocket, req: IncomingMessage, session: string, role: string) => void): void;
};

type RelayMessage = {
  connectionId?: string;
  message?: unknown;
  response?: unknown;
  control?: 'close';
};

type ControllerConnection = {
  session: string;
  socket: LooseWebSocket;
};

type HostConnection = {
  session: string;
  socket: LooseWebSocket;
};

export type PkgAssetsManifest = {
  ready: boolean;
  paths: string[];
};

const PKG_ASSET_SCAN_ROOTS: Array<{ relativeDir: string; pkgBase: string }> = [
  { relativeDir: 'assets', pkgBase: 'pkg:/assets' },
  { relativeDir: 'public/assets', pkgBase: 'pkg:/assets' },
];

export function hosannaBuildConfigPlugin(options: HosannaBuildConfigPluginOptions = {}): VitePlugin {
  const configuredPlatform = options.platform ?? 'web';
  let projectRoot = process.cwd();
  let runtimeConfig: Record<string, unknown> | undefined;
  let simulator: ReturnType<typeof createSimulator> | undefined;
  let simulatorMode: string | undefined;
  let local = false;
  let stagedAssets: string | undefined;
  const packageUrls = new Map<string, string>();

  return {
    name: 'hosanna-build-config',
    config(config, viteEnv) {
      const root = path.resolve(config.root ?? process.cwd());
      runtimeConfig = undefined;
      simulatorMode = viteEnv.command === 'serve' ? viteEnv.mode : undefined;
      if (viteEnv.command === 'serve') {
        if (config.server?.watch === null) return null;
        // The compatibility link can point at a development monorepo whose rigs
        // link back to the same SDK. Watch the app's public src links instead of
        // traversing that entire checkout (or a retained pre-migration backup).
        const excludedRoots = ['hosanna-ui', 'hosanna-ui.before-npm'].map(name => path.join(root, name));
        return {
          server: {
            watch: {
              ignored: [file => path.relative(root, file).startsWith('.hst-preview-') || excludedRoots.some(directory => {
                const relative = path.relative(directory, path.resolve(file));
                return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
              })],
            },
          },
        };
      }
      const env = getViteBuildConfigEnv(viteEnv.mode);
      const platform = process.env.HOSANNA_BUILD_PLATFORM ?? process.env.HS_PLATFORM ?? configuredPlatform;
      const profile = process.env.HS_BUILD_PROFILE;
      const isolatedAssetsRoot = isolatedBuildAssetsRoot(root);
      stagedAssets = isolatedAssetsRoot;
      const isolatedCacheDir = isolatedBuildCacheDir(root);
      const resolvedConfig = isolatedAssetsRoot
        ? readIsolatedBuildConfig(isolatedAssetsRoot)
        : resolveBuildConfig({
          cwd: root,
          env,
          platform,
          profile,
          allowProfileInProd: env === 'prod' && Boolean(profile) && process.env.HS_ALLOW_PROFILE_IN_PROD === 'true',
        }).config;
      runtimeConfig = config.build?.lib || config.build?.ssr ? undefined : resolvedConfig;
      const build = isRecord(resolvedConfig.build) ? resolvedConfig.build : {};
      if (!isolatedAssetsRoot && !isolatedCacheDir && build.stripLogs !== true) return null;
      const currentEsbuild = config.esbuild === false ? {} : config.esbuild ?? {};
      return {
        ...(isolatedAssetsRoot ? { resolve: { alias: { '/assets': isolatedAssetsRoot } } } : {}),
        ...(isolatedCacheDir ? { cacheDir: isolatedCacheDir } : {}),
        ...(build.stripLogs === true ? {
          esbuild: {
            ...currentEsbuild,
            drop: [...new Set([...(currentEsbuild.drop ?? []), 'console' as const])],
          },
        } : {}),
      };
    },
    configResolved(config) {
      projectRoot = config.root;
      const host = config.server?.host;
      local = !config.server?.https && (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1');
    },
    async buildStart() {
      packageUrls.clear();
      if (!runtimeConfig) return;
      const emit = (url: string, source: string | Uint8Array) => {
        this.emitFile({ type: 'asset', fileName: url.slice(1), source });
        packageUrls.set(path.resolve(projectRoot, url.slice(1)), url);
        if (stagedAssets) packageUrls.set(path.resolve(stagedAssets, url.slice('/assets/'.length)), url);
      };
      emit(BUILD_CONFIG_ASSET_PATH, JSON.stringify(runtimeConfig, null, 2) + '\n');
      if (stagedAssets) return;

      // Match the dev server's compiled theme overlay without picking up a Roku build.
      const dir = getActiveCompiledAppConfigPackageDir(projectRoot);
      if (!dir) return;
      const target = path.relative(path.join(projectRoot, 'src-generated', 'app-config'), dir).split(path.sep)[0];
      if (target !== 'browser' && target !== 'web') return;
      const compiledAssets = path.join(dir, 'assets');
      const files: string[] = [];
      await walkProjectFiles(compiledAssets, files);
      for (const file of files) {
        const url = toPkgPath(file, compiledAssets, '/assets');
        if (url !== BUILD_CONFIG_ASSET_PATH) emit(url, fs.readFileSync(file));
      }
    },
    // WebFileSystem's eager glob must reference the same files as early boot.
    // Otherwise Vite can inline stale source JSON into the application bundle.
    load: {
      order: 'pre',
      handler(id) {
        const [file, query] = id.split('?');
        if (!query || !new URLSearchParams(query).has('url')) return;
        const url = packageUrls.get(path.normalize(file));
        if (url) return `export default ${JSON.stringify(url)};`;
      },
    },
    transformIndexHtml(html) {
      return simulator?.html(html) ?? html;
    },
    buildEnd() {
      simulator?.close();
      simulator = undefined;
    },
    configureServer(server) {
      const project = local && simulatorMode && simulatorProject(projectRoot, simulatorMode);
      if (project) {
        simulator = createSimulator(projectRoot, project);
        server.middlewares.use(simulator.handle);
      }
      attachCompiledAppConfigPackageMiddleware(server, projectRoot);
      server.middlewares.use(BUILD_CONFIG_ASSET_PATH, (req, res) => {
        try {
          const url = new URL(req.url ?? '', 'http://localhost');
          if (url.searchParams.has('url') || url.searchParams.has('import')) {
            const buildConfigUrl = getImportedBuildConfigUrl(url, req.headers.referer);
            res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Vary', 'Referer');
            res.end(`export default ${JSON.stringify(buildConfigUrl)};`);
            return;
          }

          const env = getBuildConfigEnv(url.searchParams.get('env'));
          const profile = url.searchParams.get('profile') ?? process.env.HS_BUILD_PROFILE;
          const hstCli = options.hstCliPath ?? path.resolve(projectRoot, 'node_modules/@tantawowa/hosanna-tools/dist/cli.js');
          const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-build-config-'));
          const outputPath = path.join(tempDir, 'build-config.json');
          const args = [
            hstCli,
            'build-config:resolve',
            '--env',
            env,
            '--platform',
            process.env.HOSANNA_BUILD_PLATFORM ?? process.env.HS_PLATFORM ?? configuredPlatform,
            '--out',
            outputPath,
          ];
          if (profile) {
            args.push('--profile', profile);
          }

          try {
            execFileSync(process.execPath, args, {
              cwd: projectRoot,
              encoding: 'utf8',
              stdio: ['ignore', 'pipe', 'pipe'],
            });
            const output = fs.readFileSync(outputPath);
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store');
            res.end(output);
          } finally {
            fs.rmSync(tempDir, { recursive: true, force: true });
          }
        } catch (error) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({
            error: 'Failed to resolve build config',
            message: error instanceof Error ? error.message : String(error),
          }));
        }
      });
    },
  };
}

function isolatedBuildAssetsRoot(projectRoot: string): string | undefined {
  const configured = process.env.HOSANNA_BUILD_ASSETS_ROOT?.trim();
  if (!configured) return undefined;
  const resolved = path.resolve(projectRoot, configured);
  const relative = path.relative(projectRoot, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('HOSANNA_BUILD_ASSETS_ROOT must point inside the project root.');
  }
  return resolved;
}

function isolatedBuildCacheDir(projectRoot: string): string | undefined {
  const configured = process.env.HOSANNA_BUILD_CACHE_DIR?.trim();
  if (!configured) return undefined;
  const resolved = path.resolve(projectRoot, configured);
  const relative = path.relative(projectRoot, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('HOSANNA_BUILD_CACHE_DIR must point inside the project root.');
  }
  return resolved;
}

function readIsolatedBuildConfig(assetsRoot: string): Record<string, unknown> {
  const buildConfigPath = path.join(assetsRoot, 'meta', 'build-config.json');
  if (!fs.existsSync(buildConfigPath)) {
    throw new Error(`Isolated build config not found: ${buildConfigPath}`);
  }
  const parsed: unknown = JSON.parse(fs.readFileSync(buildConfigPath, 'utf8'));
  if (!isRecord(parsed)) throw new Error(`Isolated build config must contain a JSON object: ${buildConfigPath}`);
  return parsed;
}

export function hosannaBuildConfigHotReloadPlugin(): VitePlugin {
  return {
    name: 'hosanna-build-config-hot-reload',
    handleHotUpdate(ctx) {
      const changedFiles = ctx.modules.filter((module) =>
        module.id && (module.id.includes('build-config') || module.id.includes('secrets')) && module.id.endsWith('.json')
      );

      if (changedFiles.length > 0) {
        console.info('Build config changed, triggering full reload');
        ctx.server.ws.send({ type: 'full-reload' });
      }
    },
  };
}

export function getImportedBuildConfigUrl(url: URL, referer: string | undefined): string {
  const refererUrl = referer ? new URL(referer, 'http://localhost') : undefined;
  const sourceParams = refererUrl?.searchParams ?? url.searchParams;
  const buildConfigParams = new URLSearchParams();

  for (const key of BUILD_CONFIG_QUERY_KEYS) {
    const value = sourceParams.get(key) ?? getEnvFallbackForQueryKey(key);
    if (value) {
      buildConfigParams.set(key, value);
    }
  }

  const query = buildConfigParams.toString();
  return `${BUILD_CONFIG_ASSET_PATH}${query ? `?${query}` : ''}`;
}

export function toWebFileSystemHttpPath(filePath: string): string | undefined {
  const normalizedPath = normalizeWebFileSystemPath(filePath);
  if (!normalizedPath) {
    return undefined;
  }
  const volumeIndex = normalizedPath.indexOf(':/');
  const volume = normalizedPath.substring(0, volumeIndex);
  const pathPart = normalizedPath.substring(volumeIndex + 2).split('/').map(encodeURIComponent).join('/');
  return WEB_FILE_SYSTEM_PREFIX + volume + '/' + pathPart;
}

export function attachWebFileSystemMiddleware(server: ViteServer): void {
  const webFiles = new Map<string, StoredWebFile>();
  server.middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(WEB_FILE_SYSTEM_PREFIX)) {
      next();
      return;
    }

    const requestedMethod = req.method === 'OPTIONS' ? req.headers['access-control-request-method'] : req.method;
    if ((requestedMethod === 'PUT' || requestedMethod === 'DELETE') && !isSameOriginWebFileRequest(req)) {
      res.statusCode = 403;
      res.end('Cross-origin filesystem writes are forbidden');
      return;
    }
    setWebFileSystemCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const filePath = pathFromWebFileSystemHttpPath(url.pathname);
    if (!filePath) {
      res.statusCode = 400;
      res.end('Invalid Hosanna filesystem path');
      return;
    }

    if (req.method === 'PUT') {
      const contentType = getWebFileContentType(filePath, url.searchParams.get('contentType') ?? undefined);
      if (/[^\x20-\x7e]/.test(contentType)) {
        res.statusCode = 400;
        res.end('Invalid content type');
        return;
      }
      readRequestBody(req).then((body) => {
        if (!body) {
          res.statusCode = 413;
          res.end('Filesystem write exceeds 16 MiB');
          return;
        }
        let storedBytes = 0;
        for (const [storedPath, file] of webFiles) {
          if (storedPath !== filePath) storedBytes += file.body.length;
        }
        if (storedBytes + body.length > WEB_FILE_STORE_MAX_BYTES ||
          (!webFiles.has(filePath) && webFiles.size >= WEB_FILE_STORE_MAX_ENTRIES)) {
          res.statusCode = 507;
          res.end('Temporary filesystem storage limit reached');
          return;
        }
        webFiles.set(filePath, {
          body,
          contentType,
        });
        res.statusCode = 204;
        res.end();
      }).catch(() => {
        res.statusCode = 500;
        res.end('Failed to read request body');
      });
      return;
    }

    if (req.method === 'DELETE') {
      deleteWebFilePath(webFiles, filePath);
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      const file = webFiles.get(filePath);
      if (!file) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.statusCode = 200;
      res.end(req.method === 'HEAD' ? undefined : file.body);
      return;
    }

    next();
  });
}

export function webFileSystemServerPlugin(): VitePlugin {
  return {
    name: 'hosanna-web-file-system-server',
    apply: 'serve',
    configureServer: attachWebFileSystemMiddleware,
    configurePreviewServer: attachWebFileSystemMiddleware,
  };
}

export function gameControllerServerPlugin(): VitePlugin {
  let projectRoot = process.cwd();

  return {
    name: 'hosanna-game-controller-server',
    apply: 'serve',
    configResolved(config) {
      projectRoot = config.root;
    },
    configureServer(server) {
      attachControllerInfoMiddleware(server);
      attachControllerHttpMiddleware(server, projectRoot);
      attachControllerWebSocketRelay(server);
    },
  };
}

/**
 * Advertises a phone-reachable host to browser games opened through localhost.
 * HS_CONTROLLER_HOST wins when a development machine has several usable NICs.
 */
export function selectGameControllerAdvertisedHost(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
  configuredHost = process.env.HS_CONTROLLER_HOST,
): string {
  const override = configuredHost?.trim() ?? '';
  if (override !== '') return override;

  const preferred: string[] = [];
  const fallback: string[] = [];
  for (const interfaceName of Object.keys(interfaces)) {
    const addresses = interfaces[interfaceName] ?? [];
    for (let i = 0; i < addresses.length; i++) {
      const address = addresses[i];
      if (address.internal || address.family !== 'IPv4') continue;
      if (isPrivateIpv4(address.address) && !isVirtualNetworkInterface(interfaceName)) preferred.push(address.address);
      else fallback.push(address.address);
    }
  }
  return preferred[0] ?? fallback[0] ?? '';
}

export function attachControllerInfoMiddleware(server: ViteServer): void {
  server.middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== CONTROLLER_INFO_PATH) {
      next();
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ host: selectGameControllerAdvertisedHost() }));
  });
}

function isPrivateIpv4(address: string): boolean {
  if (address.startsWith('10.') || address.startsWith('192.168.')) return true;
  const parts = address.split('.');
  return parts[0] === '172' && Number(parts[1]) >= 16 && Number(parts[1]) <= 31;
}

function isVirtualNetworkInterface(interfaceName: string): boolean {
  const name = interfaceName.toLowerCase();
  return name.startsWith('utun') || name.startsWith('docker') || name.startsWith('bridge')
    || name.startsWith('vmnet') || name.startsWith('vbox') || name.startsWith('llw');
}

export function pkgAssetsManifestPlugin(): VitePlugin {
  const manifest: PkgAssetsManifest = { ready: false, paths: [] };
  let projectRoot = process.cwd();

  function refreshManifest(): void {
    setImmediate(() => {
      void scanProjectAssets(projectRoot)
        .then((paths) => {
          manifest.paths = paths;
          manifest.ready = true;
          console.info(`[hosanna-pkg-assets-manifest] indexed ${paths.length} pkg paths`);
        })
        .catch((err) => {
          console.error('[hosanna-pkg-assets-manifest] scan failed', err);
          manifest.ready = true;
          manifest.paths = [];
        });
    });
  }

  return {
    name: 'hosanna-pkg-assets-manifest',
    configResolved(config) {
      projectRoot = config.root;
    },
    configureServer(server) {
      attachManifestMiddleware(server, manifest);
      refreshManifest();
    },
    configurePreviewServer(server) {
      attachManifestMiddleware(server, manifest);
      refreshManifest();
    },
  };
}

export function corsTestServer(): VitePlugin {
  let corsServer: Server | null = null;

  return {
    name: 'cors-test-server',
    configureServer() {
      corsServer = createServer((req: IncomingMessage, res: ServerResponse) => {
        if (req.url === '/api/cors-test' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            success: true,
            message: 'CORS test successful - cross-origin request was allowed.',
            timestamp: new Date().toISOString(),
          }));
          return;
        }
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');
      });

      corsServer.listen(CORS_TEST_PORT, '127.0.0.1', () => {
        console.info(`CORS test server started on http://127.0.0.1:${CORS_TEST_PORT}`);
      });

      corsServer.on('error', (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE') {
          console.warn(`CORS test server port ${CORS_TEST_PORT} is already in use. Skipping CORS test server.`);
        } else {
          console.error('CORS test server error:', err);
        }
      });
    },
    buildEnd() {
      if (corsServer) {
        corsServer.close();
      }
    },
  };
}

function normalizeWebFileSystemPath(filePath: string): string | undefined {
  if (filePath.startsWith('/tmp/')) {
    return 'tmp:/' + filePath.substring('/tmp/'.length);
  }
  if (filePath.startsWith('/cachefs/')) {
    return 'cachefs:/' + filePath.substring('/cachefs/'.length);
  }
  if (filePath.startsWith('/common/')) {
    return 'common:/' + filePath.substring('/common/'.length);
  }
  if (filePath.startsWith('tmp:/') || filePath.startsWith('cachefs:/') || filePath.startsWith('common:/')) {
    return filePath;
  }
  return undefined;
}

function pathFromWebFileSystemHttpPath(pathname: string): string | undefined {
  const rest = pathname.substring(WEB_FILE_SYSTEM_PREFIX.length);
  const slashIndex = rest.indexOf('/');
  if (slashIndex <= 0) {
    return undefined;
  }
  const volume = rest.substring(0, slashIndex);
  const hasExplicitVolume = volume === 'tmp' || volume === 'cachefs' || volume === 'common';
  let filePath: string;
  try {
    filePath = (hasExplicitVolume ? rest.substring(slashIndex + 1) : rest)
      .split('/')
      .map(decodeURIComponent)
      .join('/');
  } catch {
    return undefined;
  }
  if (!filePath || filePath.includes('\0') || filePath.split('/').includes('..')) {
    return undefined;
  }
  return (hasExplicitVolume ? volume : 'tmp') + ':/' + filePath;
}

function isSameOriginWebFileRequest(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return req.headers['sec-fetch-site'] !== 'cross-site';
  if (!req.headers.host) return false;
  try {
    const protocol = req.socket && 'encrypted' in req.socket && req.socket.encrypted ? 'https:' : 'http:';
    return new URL(origin).origin === new URL(`${protocol}//${req.headers.host}`).origin;
  } catch {
    return false;
  }
}

function readRequestBody(req: IncomingMessage): Promise<Buffer | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > WEB_FILE_MAX_BYTES) {
        chunks.length = 0;
        resolve(undefined);
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function deleteWebFilePath(webFiles: Map<string, StoredWebFile>, filePath: string): void {
  webFiles.delete(filePath);
  const directoryPrefix = filePath.endsWith('/') ? filePath : filePath + '/';
  for (const storedPath of [...webFiles.keys()]) {
    if (storedPath.startsWith(directoryPrefix)) {
      webFiles.delete(storedPath);
    }
  }
}

function getWebFileContentType(filePath: string, contentType?: string): string {
  if (filePath.endsWith('.m3u8')) {
    return 'application/vnd.apple.mpegurl';
  }
  if (contentType) {
    return contentType;
  }
  return 'application/octet-stream';
}

function setWebFileSystemCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function attachControllerHttpMiddleware(server: ViteServer, projectRoot: string): void {
  const controllerRoot = path.resolve(projectRoot, 'src/hosanna-game/control/assets');
  server.middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== CONTROLLER_PREFIX && !url.pathname.startsWith(CONTROLLER_PREFIX + '/')) {
      next();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    const fileName = url.pathname === CONTROLLER_PREFIX ? 'controller.html' : path.basename(url.pathname);
    const allowed = fileName === 'controller.html' || fileName === 'controller.css' || fileName === 'controller.js';
    if (!allowed) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }

    const filePath = path.join(controllerRoot, fileName);
    if (!fs.existsSync(filePath)) {
      res.statusCode = 404;
      res.end('Not found');
      return;
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', getControllerContentType(fileName));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(filePath));
  });
}

function attachControllerWebSocketRelay(server: ViteServer): void {
  if (!server.httpServer) {
    return;
  }
  const WebSocketServer = WsWebSocketServer as unknown as new (options: { noServer: boolean }) => LooseWebSocketServer;
  const hosts = new Map<string, HostConnection>();
  const controllers = new Map<string, ControllerConnection>();
  const wss = new WebSocketServer({ noServer: true });

  server.httpServer.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname !== CONTROLLER_WS_PATH) {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const session = url.searchParams.get('session') ?? '';
      const role = url.searchParams.get('role') === 'host' ? 'host' : 'controller';
      wss.emit('connection', ws, req, session, role);
    });
  });

  wss.on('connection', (socket: LooseWebSocket, _req: IncomingMessage, session: string, role: string) => {
    if (!session) {
      socket.close();
      return;
    }
    if (role === 'host') {
      hosts.set(session, { session, socket });
      socket.on('message', (data: RawWebSocketData) => handleHostMessage(session, data, controllers));
      socket.on('close', () => {
        if (hosts.get(session)?.socket === socket) {
          hosts.delete(session);
        }
      });
      return;
    }

    const connectionId = createConnectionId();
    controllers.set(connectionId, { session, socket });
    socket.on('message', (data: RawWebSocketData) => {
      const host = hosts.get(session);
      if (!host || host.socket.readyState !== host.socket.OPEN) {
        return;
      }
      const message = parseJson(data);
      if (message) {
        host.socket.send(JSON.stringify({ connectionId, message }));
      }
    });
    socket.on('close', () => {
      controllers.delete(connectionId);
      const host = hosts.get(session);
      if (host && host.socket.readyState === host.socket.OPEN) {
        host.socket.send(JSON.stringify({ type: 'disconnect', connectionId }));
      }
    });
  });
}

function handleHostMessage(session: string, data: RawWebSocketData, controllers: Map<string, ControllerConnection>): void {
  const envelope = parseJson(data) as RelayMessage | undefined;
  if (!envelope?.connectionId) {
    return;
  }
  const controller = controllers.get(envelope.connectionId);
  if (!controller || controller.session !== session) {
    return;
  }
  if (envelope.response && controller.socket.readyState === controller.socket.OPEN) {
    controller.socket.send(JSON.stringify(envelope.response));
  }
  if (envelope.control === 'close') {
    controller.socket.close();
    controllers.delete(envelope.connectionId);
  }
}

function parseJson(data: RawWebSocketData): unknown {
  try {
    const text = typeof data === 'string' ? data : data.toString();
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function createConnectionId(): string {
  return 'web-controller-' + Math.random().toString(36).slice(2) + '-' + Date.now().toString(36);
}

function getControllerContentType(fileName: string): string {
  if (fileName.endsWith('.html')) {
    return 'text/html; charset=utf-8';
  }
  if (fileName.endsWith('.css')) {
    return 'text/css; charset=utf-8';
  }
  if (fileName.endsWith('.js')) {
    return 'application/javascript; charset=utf-8';
  }
  return 'application/octet-stream';
}

async function walkProjectFiles(dir: string, out: string[]): Promise<void> {
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkProjectFiles(fullPath, out);
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
}

function toPkgPath(absFile: string, absRoot: string, pkgBase: string): string {
  const rel = path.relative(absRoot, absFile);
  const posix = rel.split(path.sep).join('/');
  return `${pkgBase}/${posix}`;
}

async function scanProjectAssets(projectRoot: string): Promise<string[]> {
  const set = new Set<string>();
  for (const { relativeDir, pkgBase } of PKG_ASSET_SCAN_ROOTS) {
    const absRoot = path.resolve(projectRoot, relativeDir);
    const files: string[] = [];
    await walkProjectFiles(absRoot, files);
    for (const filePath of files) {
      set.add(toPkgPath(filePath, absRoot, pkgBase));
    }
  }
  const compiledPackageDir = getActiveCompiledAppConfigPackageDir(projectRoot);
  if (compiledPackageDir) {
    const assetsRoot = path.join(compiledPackageDir, 'assets');
    const files: string[] = [];
    await walkProjectFiles(assetsRoot, files);
    for (const filePath of files) set.add(toPkgPath(filePath, assetsRoot, 'pkg:/assets'));
  }
  return [...set].sort();
}

export function attachCompiledAppConfigPackageMiddleware(server: ViteServer, projectRoot: string): void {
  server.middlewares.use((req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.statusCode = 400;
      res.end('Invalid request path');
      return;
    }
    if (!pathname.startsWith('/assets/')) {
      next();
      return;
    }
    const packageDir = getActiveCompiledAppConfigPackageDir(projectRoot);
    if (!packageDir) {
      next();
      return;
    }
    const candidate = path.resolve(packageDir, pathname.slice(1));
    const relative = path.relative(packageDir, candidate);
    if (relative.startsWith('..') || path.isAbsolute(relative) || !fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
      next();
      return;
    }
    if (url.searchParams.has('url')) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(`export default ${JSON.stringify(url.pathname)};`);
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', compiledAssetContentType(candidate));
    res.setHeader('Cache-Control', 'no-store');
    res.end(fs.readFileSync(candidate));
  });
}

function getActiveCompiledAppConfigPackageDir(projectRoot: string): string | undefined {
  const pointerPath = path.join(projectRoot, 'src-generated', 'app-config', '.active-package.json');
  if (!fs.existsSync(pointerPath)) return undefined;
  try {
    const pointer = JSON.parse(fs.readFileSync(pointerPath, 'utf8')) as { packageDir?: unknown };
    if (typeof pointer.packageDir !== 'string') return undefined;
    const packageDir = path.resolve(pointer.packageDir);
    const relative = path.relative(projectRoot, packageDir);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative) && fs.existsSync(packageDir)
      ? packageDir
      : undefined;
  } catch {
    return undefined;
  }
}

function compiledAssetContentType(filePath: string): string {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === '.json') return 'application/json; charset=utf-8';
  if (extension === '.png') return 'image/png';
  if (extension === '.ttf') return 'font/ttf';
  if (extension === '.otf') return 'font/otf';
  if (extension === '.woff2') return 'font/woff2';
  return 'application/octet-stream';
}

function attachManifestMiddleware(server: ViteServer, manifest: PkgAssetsManifest): void {
  server.middlewares.use((req, res, next) => {
    const url = req.url?.split('?')[0] ?? '';
    if (url !== PKG_ASSETS_MANIFEST_PATH) {
      next();
      return;
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.statusCode = 204;
      res.end();
      return;
    }
    if (req.method !== 'GET') {
      next();
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(JSON.stringify(manifest));
  });
}

function getEnvFallbackForQueryKey(key: string): string | undefined {
  if (key === 'profile') {
    return process.env.HS_BUILD_PROFILE;
  }
  if (key === 'env') {
    return normalizeBuildConfigEnv(process.env.HOSANNA_BUILD_ENV)
      ?? normalizeBuildConfigEnv(process.env.HS_BUILD_ENV)
      ?? normalizeBuildConfigEnv(process.env.HS_ENV);
  }
  return undefined;
}

function normalizeBuildConfigEnv(env: string | null | undefined): string | undefined {
  if (!env) {
    return undefined;
  }
  if (env === 'development') return 'dev';
  if (env === 'production') return 'prod';
  return env;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getBuildConfigEnv(urlEnv: string | null): string {
  return normalizeBuildConfigEnv(urlEnv)
    ?? normalizeBuildConfigEnv(process.env.HOSANNA_BUILD_ENV)
    ?? normalizeBuildConfigEnv(process.env.HS_BUILD_ENV)
    ?? normalizeBuildConfigEnv(process.env.HS_ENV)
    ?? normalizeBuildConfigEnv(process.env.NODE_ENV)
    ?? 'dev';
}

export function getViteBuildConfigEnv(mode: string): string {
  return normalizeBuildConfigEnv(process.env.HOSANNA_BUILD_ENV)
    ?? normalizeBuildConfigEnv(process.env.HS_BUILD_ENV)
    ?? normalizeBuildConfigEnv(process.env.HS_ENV)
    ?? normalizeBuildConfigEnv(mode)
    ?? normalizeBuildConfigEnv(process.env.NODE_ENV)
    ?? 'dev';
}
