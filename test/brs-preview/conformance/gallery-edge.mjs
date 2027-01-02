import { realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { unzipSync } from 'fflate';
import { digest, dimensions, journey, recordLine } from './gallery-capture.mjs';
import { encodeVideo, sampleSwaps } from './gallery-video.mjs';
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
    return await servePreview(realpathSync(zip), 0, resources, false, 'native');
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
  // packageAssets checks mapped HTTP URLs here, before reading the blob.
  const expression = 'Object.hasOwn(zip, uri)';
  const lineNumber = lines.findIndex(line => line.includes(expression));
  if (lineNumber < 0) {
    run.gaps.push('Fixture lookup logpoint unavailable');
    return;
  }
  const urls = paths.map(name => name.replace('/', '://'));
  await session.send('Debugger.setBreakpointByUrl', {
    url,
    lineNumber,
    columnNumber: lines[lineNumber].indexOf(expression),
    condition: '(console.debug("GalleryRequest", ' + JSON.stringify(urls) + '.indexOf(uri)), false)',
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

export function engineDisplay({ mode, scene, canvas }, expected) {
  const sceneResolution = scene.join('x');
  const canvasResolution = canvas.join('x');
  const gaps = [];
  if (mode !== '1080p') gaps.push('Display mode mismatch');
  if (sceneResolution !== expected) gaps.push('Scene resolution mismatch');
  if (canvasResolution !== expected) gaps.push('Canvas resolution mismatch');
  return { profile: { displayMode: mode, sceneResolution, canvasResolution }, gaps };
}

// Starting the reference engine can reset the presentation canvas to HD.
// Request a fresh native redraw only when its actual buffer is already FHD.
// Never scale an HD-only buffer to supply a missing FHD result.
async function presentNativeFrame(page, viewport) {
  try {
    await page.waitForFunction(
      ({ width, height }) => {
        if (document.body.dataset.engine !== 'started') return false;
        const buffer = brs.getDisplayBuffer();
        return buffer?.width === width && buffer.height === height;
      },
      viewport,
      { timeout: 3600 }
    );
    await page.evaluate(({ width, height }) => brs.redraw(true, width, height, 1), viewport);
  } catch (error) {
    // The actual buffer, canvas and display are checked on every observation.
    if (error.name !== 'TimeoutError') throw error;
  }
}

// Playwright's viewport can already report HD while the first compositor
// swap still comes from a 1272 × 636 native surface. Size the page's content
// area before drawing the pre-roll or starting the launch clock.
export async function recordingPreRoll(page, viewport) {
  const session = await page.context().newCDPSession(page);
  try {
    const { windowId } = await session.send('Browser.getWindowForTarget');
    await session.send('Browser.setContentsSize', { windowId, ...viewport });
  } finally {
    await session.detach();
  }
  await page.goto('data:text/html,<body style="margin:0;background:white"></body>');
  return page.screenshot({ type: 'jpeg' });
}

async function edgeCapture(browser, modules, signal, input, folder, run) {
  const engine = run.target === 'engine';
  const viewport = dimensions(run.resolution);
  run.browser = browser.version();
  // Match the physical Ultra and Hosanna's GetUIResolution even when
  // the channel uses a 720p design buffer. The viewport follows the scene.
  run.displayResolution = '1920x1080';
  run.viewport = viewport.width + 'x' + viewport.height;
  if (engine) Object.assign(run, { engineVersion, sceneGraphVersion });
  const server = engine
    ? await serveEngine(modules, input.zip, { ...viewport, displayHeight: 1080 })
    : await preview(input, folder);
  let context, page, clock, duration;
  try {
    const origin = 'http://127.0.0.1:' + server.address().port;
    const responses = input.fixture ? unzipSync(input.fixture) : {};
    const paths = Object.keys(responses);
    context = await browser.newContext({
      viewport,
      serviceWorkers: 'block',
    });
    await routeOffline(context, origin, engine ? responses : {}, run.requests);
    page = await context.newPage();
    page.setDefaultTimeout(6000);
    const initial = run.recordMotion && (await recordingPreRoll(page, viewport));
    if (!engine && input.fixture) await watchLookups(page, origin, paths, run);
    const start = performance.now();
    const now = () => Math.round(performance.now() - start);
    if (initial) {
      // Edge reports wall timestamps. Use the same origin for the
      // compositor trace, checkpoint schedule and unrounded stop.
      clock = sampleSwaps(performance.timeOrigin + start, initial, viewport);
      await page.screencast.start({ size: viewport, quality: 90, onFrame: clock.onFrame });
    }
    observeConsole(page, run, paths, now);
    await page.goto(origin + '/', { waitUntil: 'domcontentloaded', timeout: 10000 });
    run.loadedMs = now();
    if (engine && run.resolution === 'fhd') await presentNativeFrame(page, viewport);
    const active = async () => {
      if (page.url() !== origin + '/') return false;
      if (engine) {
        const display = await page.evaluate(() => {
          const element = document.querySelector('#display');
          if (document.body.dataset.engine !== 'started' || !element) return;
          const buffer = brs.getDisplayBuffer();
          if (!buffer) return;
          return {
            mode: brs.getDisplayMode(),
            scene: [buffer.width, buffer.height],
            canvas: [element.width, element.height],
          };
        });
        if (!display) return false;
        const { profile, gaps } = engineDisplay(display, run.viewport);
        Object.assign(run, profile);
        run.gaps.push(...gaps);
        return true;
      }
      const stage = await page.evaluate(() => {
        // WebRoScreen marks its canvas on construction. The empty preview
        // page also has a canvas, so the tag by itself cannot establish launch.
        const element = document.querySelector('body > div, body > canvas#hsGameCanvas');
        if (!element || getComputedStyle(element).opacity !== '1' || !element.offsetWidth) return;
        if (element instanceof HTMLCanvasElement) {
          const size = element.width + 'x' + element.height;
          return { sceneResolution: size, canvasResolution: size };
        }
        return { sceneResolution: element.offsetWidth + 'x' + element.offsetHeight };
      });
      if (stage && stage.sceneResolution !== run.viewport) run.gaps.push('Scene resolution mismatch');
      if (stage) Object.assign(run, stage);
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
    if (run.failure && !run.frames.length) {
      const file = 'diagnostic.png';
      const image = await page.screenshot({ path: join(folder, file) });
      run.diagnostic = { file, sha: digest(image) };
    }
    if (clock) {
      await page.screencast.stop();
      duration = performance.now() - start;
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
  if (clock) await encodeVideo(clock, duration, folder, run);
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
    return await run(async (input, folder, target) => {
      controller.signal.throwIfAborted();
      await edgeCapture(browsers[target.target], modules, controller.signal, input, folder, target);
      controller.signal.throwIfAborted();
    });
  } finally {
    const closed = await Promise.allSettled(Object.values(browsers).map(browser => browser.close()));
    for (const signal of signals) process.off(signal, stop);
    const after = secureInput();
    if (closed.some(result => result.status === 'rejected')) throw Error('Unable to close Edge');
    if (!before && after) throw Error('Secure Input changed during gallery replay');
  }
}
