import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { build as buildWithVite, createServer as createViteServer } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachCompiledAppConfigPackageMiddleware,
  attachWebFileSystemMiddleware,
  attachControllerInfoMiddleware,
  getBuildConfigEnv,
  getImportedBuildConfigUrl,
  hosannaBuildConfigHotReloadPlugin,
  hosannaBuildConfigPlugin,
  hosannaInjectPlugin,
  selectGameControllerAdvertisedHost,
  toWebFileSystemHttpPath,
  webFileSystemServerPlugin,
} from './vite.js';

type ViteCompatibleUserConfig = {
  root?: string;
  resolve?: {
    alias?: Record<string, string>;
  };
  esbuild?: false | {
    drop?: Array<'console' | 'debugger'>;
    jsx?: 'transform' | 'preserve' | 'automatic';
  };
};

type ViteCompatiblePlugin = {
  name: string;
  config?(config: ViteCompatibleUserConfig, env: { command: 'serve' | 'build'; mode: string }): ViteCompatibleUserConfig | null;
};

// Keep the exported structural type assignable to Vite's plugin contract without
// making hosanna-tools install its own copy of Vite.
const viteCompatibleBuildConfigPlugin: ViteCompatiblePlugin = hosannaBuildConfigPlugin();
const viteCompatibleHotReloadPlugin: ViteCompatiblePlugin = hosannaBuildConfigHotReloadPlugin();
const viteCompatibleInjectPlugin: ViteCompatiblePlugin = hosannaInjectPlugin();
void viteCompatibleBuildConfigPlugin;
void viteCompatibleHotReloadPlugin;
void viteCompatibleInjectPlugin;

describe('Vite build config plugin helpers', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it('is assignable to the installed Vite plugin contract', () => {
    const contractDirectory = fs.mkdtempSync(path.join(process.cwd(), '.hosanna-vite-contract-'));
    const contractPath = path.join(contractDirectory, 'contract.mts');
    fs.writeFileSync(contractPath, [
      "import { defineConfig } from 'vite';",
      "import { hosannaBuildConfigHotReloadPlugin, hosannaBuildConfigPlugin, hosannaInjectPlugin } from '../src/vite.js';",
      'export default defineConfig({',
      '  plugins: [hosannaBuildConfigPlugin(), hosannaBuildConfigHotReloadPlugin(), hosannaInjectPlugin()],',
      '});',
    ].join('\n'));

    try {
      try {
        execFileSync(process.execPath, [
          path.resolve('node_modules/typescript/bin/tsc'),
          '--strict',
          '--noEmit',
          '--skipLibCheck',
          '--target',
          'ES2022',
          '--module',
          'Node16',
          '--moduleResolution',
          'Node16',
          contractPath,
        ], { cwd: process.cwd(), stdio: 'pipe' });
      } catch (error) {
        const output = error as { stdout?: Buffer; stderr?: Buffer };
        throw new Error(`${output.stdout?.toString() ?? ''}${output.stderr?.toString() ?? ''}`);
      }
    } finally {
      fs.rmSync(contractDirectory, { recursive: true, force: true });
    }
  });

  it('uses HS_BUILD_ENV when no query env or newer env aliases are set', () => {
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ENV: '',
      HS_BUILD_ENV: 'qa',
      HS_ENV: '',
      NODE_ENV: '',
    };

    expect(getBuildConfigEnv(null)).toBe('qa');
  });

  it('passes HS_BUILD_ENV through imported build config URLs', () => {
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ENV: '',
      HS_BUILD_ENV: 'prod',
      HS_ENV: '',
      NODE_ENV: '',
    };

    expect(getImportedBuildConfigUrl(new URL('/assets/meta/build-config.json?url', 'http://localhost'), undefined))
      .toBe('/assets/meta/build-config.json?env=prod');
  });

  it('normalizes Vite production mode to the prod build flavour', () => {
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ENV: '',
      HS_BUILD_ENV: '',
      HS_ENV: '',
      NODE_ENV: 'production',
    };

    expect(getBuildConfigEnv(null)).toBe('prod');
  });

  it('drops console calls for prod Vite builds by default', () => {
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ENV: 'prod',
      HS_BUILD_ENV: '',
      HS_ENV: '',
      NODE_ENV: 'production',
    };
    const plugin = hosannaBuildConfigPlugin({ platform: 'web' });

    expect(plugin.config?.({ root: process.cwd() }, { command: 'build', mode: 'production' }))
      .toMatchObject({ esbuild: { drop: ['console'] } });
  });

  it.each([false, true])('packages the runtime config at its fixed preview URL (isolated = %s)', async isolated => {
    const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'hosanna-vite-preview-'));
    const staged = path.join(root, 'staged/assets');
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ENV: 'prod',
      HOSANNA_BUILD_PLATFORM: 'web',
      HOSANNA_BUILD_ASSETS_ROOT: isolated ? staged : '',
      HS_BUILD_PROFILE: '',
    };

    try {
      fs.writeFileSync(path.join(root, 'index.html'), '<script type="module" src="/app.js"></script>');
      fs.writeFileSync(path.join(root, 'app.js'), `globalThis.files = import.meta.glob('/assets/**/*', { query: '?url', import: 'default', eager: true });`);
      fs.mkdirSync(path.join(root, 'build-config'));
      fs.writeFileSync(path.join(root, 'build-config/prod.web.json'), '{"name":"production","build":{"stripLogs":false}}');
      const previous = path.join(root, 'assets/meta/build-config.json');
      fs.mkdirSync(path.dirname(previous), { recursive: true });
      fs.writeFileSync(previous, '{"name":"stale dev"}');
      if (!isolated) fs.writeFileSync(path.join(root, 'assets/meta/app.config.tv.json'), '{"name":"uncompiled"}');
      const state = path.join(root, 'src-generated/app-config');
      const packageDir = path.join(state, 'browser/tv/package');
      fs.mkdirSync(path.join(packageDir, 'assets/meta'), { recursive: true });
      fs.writeFileSync(path.join(state, '.active-package.json'), JSON.stringify({ packageDir }));
      fs.writeFileSync(path.join(packageDir, 'assets/meta/app.config.tv.json'), '{"compiled":true}');
      if (isolated) {
        fs.mkdirSync(path.join(staged, 'meta'), { recursive: true });
        fs.writeFileSync(path.join(staged, 'meta/build-config.json'), '{"name":"staged"}');
      }

      await buildWithVite({
        root,
        configFile: false,
        logLevel: 'silent',
        plugins: [hosannaBuildConfigPlugin()],
        build: { outDir: 'preview' },
      });
      const packaged = JSON.parse(fs.readFileSync(path.join(root, 'preview/assets/meta/build-config.json'), 'utf8'));
      expect(packaged).toEqual(isolated
        ? { name: 'staged' }
        : expect.objectContaining({ name: 'production', $buildConfig: expect.objectContaining({ env: 'prod', platform: 'web' }) }));
      expect(fs.readFileSync(previous, 'utf8')).toBe('{"name":"stale dev"}');
      const assets = path.join(root, 'preview/assets');
      const code = fs.readdirSync(assets).filter(file => file.endsWith('.js'))
        .map(file => fs.readFileSync(path.join(assets, file), 'utf8')).join('\n');
      expect(code).toContain('/assets/meta/build-config.json');
      expect(code).not.toContain('data:application/json');
      const appConfig = path.join(root, 'preview/assets/meta/app.config.tv.json');
      if (isolated) {
        expect(fs.existsSync(appConfig)).toBe(false);
      } else {
        expect(JSON.parse(fs.readFileSync(appConfig, 'utf8'))).toEqual({ compiled: true });
      }
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('reads and aliases an isolated staged assets tree without resolving canonical build config', () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-vite-isolated-'));
    const assetsRoot = path.join(projectRoot, '.hosanna-tools/build/web/web-input/assets');
    fs.mkdirSync(path.join(assetsRoot, 'meta'), { recursive: true });
    fs.writeFileSync(path.join(assetsRoot, 'meta/build-config.json'), JSON.stringify({
      build: { stripLogs: true },
    }));
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ASSETS_ROOT: assetsRoot,
      HOSANNA_BUILD_CACHE_DIR: path.join(projectRoot, '.hosanna-tools/build/web/vite-cache'),
      HOSANNA_BUILD_ENV: 'prod',
    };

    try {
      const plugin = hosannaBuildConfigPlugin({ platform: 'web' });
      expect(plugin.config?.({ root: projectRoot }, { command: 'build', mode: 'production' }))
        .toEqual({
          resolve: { alias: { '/assets': assetsRoot } },
          cacheDir: path.join(projectRoot, '.hosanna-tools/build/web/vite-cache'),
          esbuild: { drop: ['console'] },
        });
      expect(fs.existsSync(path.join(projectRoot, 'assets/meta/build-config.json'))).toBe(false);
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });

  it('uses an explicit Vite mode as the build flavour', () => {
    process.env = {
      ...originalEnv,
      HOSANNA_BUILD_ENV: '',
      HS_BUILD_ENV: '',
      HS_ENV: '',
      NODE_ENV: 'production',
    };
    const plugin = hosannaBuildConfigPlugin({ platform: 'web' });

    expect(plugin.config?.({ root: process.cwd() }, { command: 'build', mode: 'debug' }))
      .toBeNull();
  });

  it('watches public framework source without following a local npm checkout back through its rigs', async () => {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-vite-npm-watch-'));
    const framework = path.join(temporary, 'framework');
    const consumer = path.join(temporary, 'consumer');
    const source = path.join(framework, 'src/hosanna-ui/proof.ts');
    const privateFile = path.join(framework, 'artifacts/delivery.md');
    const backup = path.join(consumer, 'hosanna-ui.before-npm');
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.mkdirSync(path.dirname(privateFile), { recursive: true });
    fs.writeFileSync(source, 'export const value = 1;\n');
    fs.writeFileSync(privateFile, 'before');
    fs.mkdirSync(backup, { recursive: true });
    fs.writeFileSync(path.join(backup, 'old.ts'), 'export {};\n');
    fs.mkdirSync(path.join(consumer, 'ignored-app'), { recursive: true });
    fs.writeFileSync(path.join(consumer, 'ignored-app/private.ts'), 'export {};\n');
    // Match npm file:.. in the private rigs app and npm link/file installation
    // in an external consumer. The compatibility path otherwise recurses forever.
    for (const app of [path.join(framework, 'rigs'), consumer]) {
      const installed = path.join(app, 'node_modules/@tantawowa/hosanna-ui');
      fs.mkdirSync(path.dirname(installed), { recursive: true });
      fs.symlinkSync(path.relative(path.dirname(installed), framework), installed, 'dir');
      fs.symlinkSync('node_modules/@tantawowa/hosanna-ui', path.join(app, 'hosanna-ui'), 'dir');
    }
    fs.mkdirSync(path.join(consumer, 'src'));
    fs.symlinkSync('../hosanna-ui/src/hosanna-ui', path.join(consumer, 'src/hosanna-ui'), 'dir');
    const changed: string[] = [];
    const errors: Error[] = [];
    let server: Awaited<ReturnType<typeof createViteServer>> | undefined;
    try {
      server = await createViteServer({
        root: consumer,
        configFile: false,
        plugins: [hosannaBuildConfigPlugin()],
        server: {
          watch: {
            // FSEvents can coalesce the creation and edit of this short-lived symlink fixture.
            ...(process.platform === 'darwin' ? { usePolling: true, interval: 50 } : {}),
            ignored: ['**/ignored-app/**'],
            awaitWriteFinish: { stabilityThreshold: 10, pollInterval: 5 },
          },
        },
      });
      server.watcher.on('change', file => changed.push(file));
      server.watcher.on('error', error => errors.push(error));
      const publicDirectory = path.join(consumer, 'src/hosanna-ui');
      await vi.waitFor(() => expect(server!.watcher.getWatched()[publicDirectory]).toContain('proof.ts'));
      const watched = Object.keys(server.watcher.getWatched());
      expect(watched.some(directory => directory.startsWith(path.join(consumer, 'hosanna-ui')))).toBe(false);
      expect(watched.some(directory => directory.includes('ignored-app'))).toBe(false);
      fs.writeFileSync(privateFile, 'after');
      fs.writeFileSync(source, 'export const value = 2;\n');
      await vi.waitFor(() => expect(changed).toContain(path.join(publicDirectory, 'proof.ts')));
      expect(changed.every(file => file.startsWith(publicDirectory))).toBe(true);
      expect(errors).toEqual([]);
    } finally {
      await server?.close();
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  });

  it('preserves a host that explicitly disables its Vite watcher', () => {
    expect(hosannaBuildConfigPlugin().config?.({ server: { watch: null } }, { command: 'serve', mode: 'dev' })).toBeNull();
  });
});

describe('Vite game controller host discovery', () => {
  it('prefers a physical private IPv4 address and supports an explicit override', () => {
    const interfaces = {
      lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
      utun4: [{ address: '10.20.0.2', family: 'IPv4', internal: false }],
      en0: [{ address: '10.23.45.67', family: 'IPv4', internal: false }],
    } as unknown as NodeJS.Dict<import('os').NetworkInterfaceInfo[]>;

    expect(selectGameControllerAdvertisedHost(interfaces, '')).toBe('10.23.45.67');
    expect(selectGameControllerAdvertisedHost(interfaces, 'games.local')).toBe('games.local');
  });

  it('serves controller discovery without consuming unrelated requests', async () => {
    const { server, request } = makeServer();
    attachControllerInfoMiddleware(server);

    const info = await request({ method: 'GET', url: '/__hosanna-controller-info' });
    expect(info.statusCode).toBe(200);
    expect(info.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(JSON.parse(info.body)).toHaveProperty('host');

    const unrelated = await request({ method: 'GET', url: '/game' });
    expect(unrelated.next).toHaveBeenCalledTimes(1);
  });
});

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
    async request(req: { method: string; url: string; body?: Buffer; headers?: Record<string, string> }) {
      const chunks: Buffer[] = [];
      const headers: Record<string, string> = {};
      let didEnd = false;
      const response = {
        statusCode: 200,
        setHeader: (name: string, value: string) => {
          headers[name.toLowerCase()] = value;
        },
        end: (body?: string | Buffer) => {
          if (typeof body === 'string') {
            chunks.push(Buffer.from(body));
          }
          if (Buffer.isBuffer(body)) {
            chunks.push(body);
          }
          didEnd = true;
        },
      };
      const next = vi.fn();
      const request = {
        method: req.method,
        url: req.url,
        headers: { host: 'localhost:5180', ...req.headers },
        on: (event: string, callback: (chunk?: Buffer) => void) => {
          if (event === 'data' && req.body) {
            callback(req.body);
          }
          if (event === 'end') {
            callback();
          }
          return request;
        },
      };
      handler?.(request, response, next);
      await Promise.resolve();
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

describe('Vite web filesystem server helpers', () => {
  it('serves the emulator cache in preview', async () => {
    const { server, request } = makeServer();
    const plugin = webFileSystemServerPlugin();
    expect(plugin.configurePreviewServer).toBeDefined();
    plugin.configurePreviewServer?.(server);
    const url = '/__hosanna-files/cachefs/theme/shape.png';
    expect((await request({ method: 'PUT', url, body: Buffer.from('shape') })).statusCode).toBe(204);
    expect((await request({ method: 'GET', url })).body).toBe('shape');
  });

  it('rejects cross-origin writes and their preflight without changing stored files', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);
    const url = '/__hosanna-files/tmp/origin.txt';
    expect((await request({ method: 'PUT', url, body: Buffer.from('safe'), headers: { origin: 'http://localhost:5180' } })).statusCode).toBe(204);
    for (const method of ['PUT', 'DELETE']) {
      expect((await request({ method, url, body: Buffer.from('changed'), headers: { origin: 'https://example.test' } })).statusCode).toBe(403);
      expect((await request({ method: 'OPTIONS', url, headers: { origin: 'https://example.test', 'access-control-request-method': method } })).statusCode).toBe(403);
    }
    expect((await request({ method: 'PUT', url, headers: { origin: 'null' } })).statusCode).toBe(403);
    expect((await request({ method: 'DELETE', url, headers: { 'sec-fetch-site': 'cross-site' } })).statusCode).toBe(403);
    expect((await request({ method: 'GET', url })).body).toBe('safe');
  });

  it('rejects malformed paths and unsafe response content types', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);
    expect((await request({ method: 'GET', url: '/__hosanna-files/tmp/%FF' })).statusCode).toBe(400);
    expect((await request({ method: 'PUT', url: '/__hosanna-files/tmp/file?contentType=text%2Fplain%0D%0Ax-evil%3Ayes', body: Buffer.from('data') })).statusCode).toBe(400);
  });

  it('bounds write size and keeps each server filesystem separate', async () => {
    const first = makeServer();
    const second = makeServer();
    attachWebFileSystemMiddleware(first.server);
    attachWebFileSystemMiddleware(second.server);
    const url = '/__hosanna-files/tmp/bounded.bin';
    expect((await first.request({ method: 'PUT', url, body: Buffer.from('original') })).statusCode).toBe(204);
    expect((await first.request({ method: 'PUT', url, body: Buffer.alloc(16 * 1024 * 1024 + 1) })).statusCode).toBe(413);
    expect((await first.request({ method: 'GET', url })).body).toBe('original');
    expect((await second.request({ method: 'GET', url })).statusCode).toBe(404);
  });

  it('bounds the number of stored files and releases capacity on directory deletion', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);
    for (let index = 0; index < 4096; index++) {
      expect((await request({ method: 'PUT', url: `/__hosanna-files/tmp/limit/${index}` })).statusCode).toBe(204);
    }
    expect((await request({ method: 'PUT', url: '/__hosanna-files/tmp/limit/overflow' })).statusCode).toBe(507);
    expect((await request({ method: 'DELETE', url: '/__hosanna-files/tmp/limit' })).statusCode).toBe(204);
    expect((await request({ method: 'PUT', url: '/__hosanna-files/tmp/limit/recovered' })).statusCode).toBe(204);
  });

  it('maps tmp volume paths to HTTP paths', () => {
    expect(toWebFileSystemHttpPath('tmp:/client3-fast-stream/session.m3u8')).toBe('/__hosanna-files/tmp/client3-fast-stream/session.m3u8');
    expect(toWebFileSystemHttpPath('/tmp/client3-fast-stream/session.m3u8')).toBe('/__hosanna-files/tmp/client3-fast-stream/session.m3u8');
    expect(toWebFileSystemHttpPath('pkg:/assets/app.png')).toBeUndefined();
  });

  it('stores mirrored writes and serves them with the original content type', async () => {
    const { server, request } = makeServer();
    attachWebFileSystemMiddleware(server);

    const put = await request({
      method: 'PUT',
      url: '/__hosanna-files/tmp/client3-fast-stream/session.m3u8?contentType=application%2Fvnd.apple.mpegurl',
      body: Buffer.from('#EXTM3U\n'),
    });
    expect(put.statusCode).toBe(204);

    const get = await request({
      method: 'GET',
      url: '/__hosanna-files/tmp/client3-fast-stream/session.m3u8',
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
      url: '/__hosanna-files/tmp/client3-fast-stream/session.m3u8?contentType=application%2Fvnd.apple.mpegurl',
      body: Buffer.from('#EXTM3U\n'),
    });

    const get = await request({
      method: 'GET',
      url: '/__hosanna-files/client3-fast-stream/session.m3u8',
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

describe('Vite compiled AppConfig package middleware', () => {
  it('rejects malformed encoding before filesystem middleware runs', async () => {
    const { server, request } = makeServer();
    attachCompiledAppConfigPackageMiddleware(server, process.cwd());
    expect((await request({ method: 'GET', url: '/__hosanna-files/tmp/%zz' })).statusCode).toBe(400);
    expect((await request({ method: 'GET', url: '/assets/%FF' })).statusCode).toBe(400);
  });

  it('returns a JavaScript URL module for Vite asset URL imports', async () => {
    const projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hosanna-vite-app-config-'));
    try {
      const packageDir = path.join(projectRoot, 'src-generated', 'app-config', 'web', 'tv', 'package');
      const configPath = path.join(packageDir, 'assets', 'meta', 'app.config.tv.json');
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      fs.writeFileSync(configPath, '{"compiled":true}');
      const pointerPath = path.join(projectRoot, 'src-generated', 'app-config', '.active-package.json');
      fs.mkdirSync(path.dirname(pointerPath), { recursive: true });
      fs.writeFileSync(pointerPath, JSON.stringify({ packageDir }));

      const { server, request } = makeServer();
      attachCompiledAppConfigPackageMiddleware(server, projectRoot);

      const imported = await request({
        method: 'GET',
        url: '/assets/meta/app.config.tv.json?import&url',
      });
      expect(imported.statusCode).toBe(200);
      expect(imported.headers['content-type']).toBe('text/javascript; charset=utf-8');
      expect(imported.body).toBe('export default "/assets/meta/app.config.tv.json";');

      const direct = await request({
        method: 'GET',
        url: '/assets/meta/app.config.tv.json',
      });
      expect(direct.headers['content-type']).toBe('application/json; charset=utf-8');
      expect(direct.body).toBe('{"compiled":true}');
    } finally {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    }
  });
});
