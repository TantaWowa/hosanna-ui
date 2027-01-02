import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { chromium } from 'playwright';
import { listenPreview, previewFiles } from '../../../packages/tools/dist/preview/server.js';
import { secureInput } from './simulators.mjs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Use the rig's aliases, decorators and generated SDK imports. Middleware
// mode gives the test a private loopback port without starting its CORS helper.
async function serveBridge(folder) {
  const root = fileURLToPath(new URL('../../../rigs/', import.meta.url));
  const vite = createRequire(join(root, 'package.json'))('vite');
  const { config } = await vite.loadConfigFromFile(
    { command: 'serve', mode: 'development' },
    join(root, 'vite.config.ts'),
    root
  );
  const server = createServer();
  const host = await vite.createServer({
    ...config,
    root,
    configFile: false,
    cacheDir: join(folder, 'vite'),
    plugins: config.plugins.filter(plugin => plugin.name !== 'cors-test-server'),
    server: { middlewareMode: true, hmr: { server }, watch: null },
  });
  server.on('request', (req, res) => {
    if (req.url !== '/') return host.middlewares(req, res);
    res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end('<!doctype html><style>body{margin:0;background:#502A82}div{position:absolute}</style><body>');
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return { server, host };
  } catch (error) {
    await host.close();
    throw error;
  }
}

// Each paired browser check runs the real HST channel and the rig's Vite
// imports in separate Edge contexts, with a disposable profile and servers.
export async function withBridgePair(channel, check) {
  const folder = mkdtempSync(join(tmpdir(), 'sg-bridge-'));
  const before = secureInput();
  let bridge, channelServer, browser;
  try {
    const file = join(folder, 'probe.zip');
    writeFileSync(file, channel);
    const build = await previewFiles(file);
    bridge = await serveBridge(folder);
    channelServer = await listenPreview(build, 0);
    browser = await chromium.launch({
      channel: 'msedge',
      env: { ...process.env, HOME: userInfo().homedir },
      args: [
        '--window-size=1440,960',
        '--disable-background-networking',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      ],
    });
    await check({ browser, jsServer: bridge.server, channelServer, build });
  } finally {
    await browser?.close();
    for (const server of [channelServer, bridge?.server]) {
      server?.closeAllConnections();
      server?.close();
    }
    await bridge?.host.close();
    rmSync(folder, { recursive: true, force: true });
    const after = secureInput();
    assert.ok(before || !after, 'Secure Input changed during browser check');
  }
}

export async function withBridgePage(browser, server, js, view, exercise) {
  const context = await browser.newContext({ viewport: view, serviceWorkers: 'block' });
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const errors = [],
      scripts = new Set();
    await context.routeWebSocket('**/*', socket =>
      js && socket.url().startsWith(origin.replace('http:', 'ws:') + '/') ? socket.connectToServer() : socket.close()
    );
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) {
        errors.push('Nonlocal request');
        return route.abort();
      }
      if (request.resourceType() === 'script') scripts.add(url.pathname);
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text().replace(/\?token=\S+/g, ''));
    });
    const result = await exercise(page, origin, scripts);
    assert.deepEqual(errors, []);
    return result;
  } finally {
    await context.close();
  }
}
