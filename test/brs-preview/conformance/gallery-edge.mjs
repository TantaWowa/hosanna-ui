import { realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { unzipSync } from 'fflate';
import { dimensions, journey, recordLine, videoMetadata } from './gallery-capture.mjs';
import { mime } from './gallery-controls.mjs';
import { engineVersion, sceneGraphVersion } from './probes.mjs';
import { press, secureInput, serveEngine } from './simulators.mjs';

async function preview(input, folder) {
  const { servePreview } = await import('../../../packages/tools/dist/preview/server.js');
  const zip = join(folder, 'sample.zip');
  const resources = input.fixture && join(folder, 'responses.zip');
  writeFileSync(zip, input.zip, { mode: 0o600, flag: 'wx' });
  try {
    if (resources) writeFileSync(resources, input.fixture, { mode: 0o600, flag: 'wx' });
    return await servePreview(realpathSync(zip), 0, resources);
  } finally {
    unlinkSync(zip);
    if (resources) unlinkSync(resources);
  }
}

// Hosanna resolves mapped responses inside assets.zip, without HTTP. Use a
// non-pausing Edge logpoint to observe real lookups without changing app code.
async function watchLookups(page, origin, paths, run) {
  const session = await page.context().newCDPSession(page);
  await session.send('Debugger.enable');
  const url = origin + '/app.js';
  const response = await page.request.get(url);
  const lines = (await response.text()).split('\n');
  const expression = 'zip[resolve(p)]';
  const lineNumber = lines.findIndex(line => line.includes('const bytes = (p) => ' + expression));
  if (lineNumber < 0) {
    run.gaps.push('Fixture lookup logpoint unavailable');
    return;
  }
  const urls = paths.map(name => name.replace('/', '://'));
  await session.send('Debugger.setBreakpointByUrl', {
    url,
    lineNumber,
    columnNumber: lines[lineNumber].indexOf(expression),
    condition:
      'typeof p==="string" && /^https?:/.test(p) && (console.debug("GalleryRequest", ' +
      JSON.stringify(urls) +
      '.indexOf(p)), false)',
  });
}

// The reference engine expects HTTP. Fulfill only exact in-memory fixtures.
// Both contexts block every other request, service worker and WebSocket.
async function routeOffline(context, origin, responses, requests) {
  await context.routeWebSocket('**/*', route => route.close());
  await context.route('**/*', route => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith(origin + '/')) return route.continue();
    const name = url.replace('://', '/');
    if (request.method() === 'GET' && Object.hasOwn(responses, name)) {
      const data = responses[name];
      requests.hits.push(name);
      return route.fulfill({
        body: Buffer.from(data),
        contentType: mime(name, data),
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Access-Control-Allow-Private-Network': 'true',
        },
      });
    }
    requests.missing++;
    return route.abort();
  });
}

function observeConsole(page, run, paths, now) {
  const error = text => {
    // The browser's optional DRM probe does not involve the offline samples.
    if (text.includes('DRM detection fallback')) return;
    const method = /(?:Unsupported [\w. ]+|\bro\w+\.\w+)/i.exec(text.split('\n')[0]);
    run.failure = method ? 'unsupported' : 'error';
    const message = method?.[0] ?? 'Simulator runtime error';
    if (!run.errors.includes(message)) run.errors.push(message);
  };
  page.on('pageerror', cause => error(cause.message));
  page.on('console', message => {
    const text = message.text();
    if (message.type() === 'error') return error(text);
    const index = /^GalleryRequest (-?\d+)$/.exec(text);
    if (index) {
      const name = paths[Number(index[1])];
      if (name) run.requests.hits.push(name);
      else run.requests.missing++;
      return;
    }
    for (const line of text.split(/\r?\n/)) recordLine(run, line, now());
  });
}

async function edgeCapture(browser, modules, signal, input, folder, run) {
  const engine = run.target === 'engine';
  const viewport = dimensions(run.resolution);
  run.browser = browser.version();
  run.displayResolution = viewport.width + 'x' + viewport.height;
  if (engine) Object.assign(run, { engineVersion, sceneGraphVersion });
  const server = engine ? await serveEngine(modules, input.zip, viewport) : await preview(input, folder);
  let context, page, video;
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const responses = input.fixture ? unzipSync(input.fixture) : {};
    const paths = Object.keys(responses);
    context = await browser.newContext({
      viewport,
      serviceWorkers: 'block',
      recordVideo: run.recordMotion ? { dir: folder, size: viewport } : undefined,
    });
    await routeOffline(context, origin, engine ? responses : {}, run.requests);
    page = await context.newPage();
    page.setDefaultTimeout(6000);
    video = page.video();
    if (!engine && input.fixture) await watchLookups(page, origin, paths, run);
    const start = performance.now();
    const now = () => Math.round(performance.now() - start);
    observeConsole(page, run, paths, now);
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 10000 });
    run.loadedMs = now();
    const active = async () => {
      if (page.url() !== origin + '/') return false;
      if (engine) {
        const canvas = await page.evaluate(() => {
          const element = document.querySelector('#display');
          if (document.body.dataset.engine !== 'started' || !element) return;
          return element.width + 'x' + element.height;
        });
        run.canvasResolution = canvas;
        if (canvas && canvas !== run.displayResolution) run.gaps.push('Canvas resolution mismatch');
        return Boolean(canvas);
      }
      const stage = await page.evaluate(() => {
        const element = document.querySelector('body > div');
        if (!element || getComputedStyle(element).opacity !== '1') return;
        return element.offsetWidth + 'x' + element.offsetHeight;
      });
      if (stage && stage !== run.displayResolution) run.gaps.push('Scene resolution mismatch');
      run.sceneResolution = stage;
      return Boolean(stage);
    };
    await journey(run, {
      now,
      signal,
      active,
      press: key => press(page, run.target, { key: key.toLowerCase(), holdMs: 75 }),
      screenshot: async i => {
        const name = 'frame-' + i + '.png';
        await page.screenshot({ path: join(folder, name) });
        return name;
      },
    });
    if (!engine && (await page.locator('#brs-error:visible').count())) {
      run.failure ??= 'error';
      run.errors.push('BrightScript error overlay');
    }
  } finally {
    try {
      if (engine && page && !page.isClosed()) await page.evaluate(() => brs.terminate()).catch(() => {});
      await context?.close();
    } finally {
      server.close();
      server.closeAllConnections();
    }
  }
  if (video) {
    const name = 'screen.webm';
    renameSync(await video.path(), join(folder, name));
    run.video = videoMetadata(folder, name);
  }
}

export async function withEdge(modules, run) {
  const before = secureInput();
  const browsers = {};
  const controller = new AbortController();
  const stop = () => controller.abort(new Error('Replay interrupted'));
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const signal of signals) process.on(signal, stop);
  try {
    for (const name of ['hosanna', 'engine']) {
      browsers[name] = await chromium.launch({
        channel: 'msedge',
        env: { ...process.env, HOME: userInfo().homedir },
        args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
      });
    }
    return await run((input, folder, target) => {
      controller.signal.throwIfAborted();
      return edgeCapture(browsers[target.target], modules, controller.signal, input, folder, target);
    });
  } finally {
    const closed = await Promise.allSettled(Object.values(browsers).map(browser => browser.close()));
    for (const signal of signals) process.off(signal, stop);
    const after = secureInput();
    if (closed.some(result => result.status === 'rejected')) throw Error('Unable to close Edge');
    if (!before && after) throw Error('Secure Input changed during gallery replay');
  }
}
