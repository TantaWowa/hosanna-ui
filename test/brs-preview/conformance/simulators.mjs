import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { engineVersion, sceneGraphVersion } from './probes.mjs';

export function secureInput() {
  return (
    process.platform === 'darwin' &&
    execFileSync('ioreg', ['-n', 'Root', '-d', '1'], { encoding: 'utf8' }).includes('kCGSSessionSecureInputPID')
  );
}

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function serveEngine(modules, zip, { width, height, displayHeight = height }) {
  const file = (pkg, path) => readFileSync(join(modules, pkg, path));
  for (const [name, version] of [
    ['brs-engine', engineVersion],
    ['brs-scenegraph', sceneGraphVersion],
  ]) {
    const pkg = JSON.parse(file(name, 'package.json'));
    if (pkg.name !== name || pkg.version !== version) throw failure('missing', 'Expected ' + name + '@' + version);
  }
  const html = `<!doctype html><link rel="icon" href="data:,"><style>body{margin:0;background:black;overflow:hidden}
    canvas{width:${width}px;height:${height}px}</style>
    <canvas width="${width}" height="${height}" id="display"></canvas><video id="player" hidden muted></video>
    <script src="/brs.api.js"></script><script>
      (async () => {
        brs.subscribe('replay', (event, data) => {
          if (event === 'error') console.error(String(data));
          if (event === 'started' || event === 'closed') document.body.dataset.engine = event;
        });
        await brs.initialize({displayMode:'${displayHeight}p',
          extensions: new Map([[brs.SupportedExtension.SceneGraph, '/brs-sg.js']])}, {debugToConsole:true});
        brs.redraw(true, ${width}, ${height}, 1);
        brs.execute('probe.zip', await (await fetch('/probe.zip')).arrayBuffer(),
          {clearDisplayOnExit:false}, new Map(new URLSearchParams(location.search)));
      })().catch(console.error);
    </script>`;
  const routes = new Map([
    ['/', ['text/html', html]],
    ['/probe.zip', ['application/zip', zip]],
    ['/assets/common.zip', ['application/zip', file('brs-scenegraph', 'assets/common.zip')]],
    ['/brs.api.js', ['text/javascript', file('brs-engine', 'lib/brs.api.js')]],
    ['/brs.worker.js', ['text/javascript', file('brs-engine', 'lib/brs.worker.js')]],
    ['/brs-sg.js', ['text/javascript', file('brs-scenegraph', 'lib/brs-sg.js')]],
  ]);
  const server = createServer((req, res) => {
    const route = routes.get(req.url.split('?')[0]);
    if (!route || req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': route[0],
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    });
    res.end(route[1]);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

async function serveHosanna(output, zip) {
  const { servePreview } = await import('../../../packages/tools/dist/preview/server.js');
  const input = join(output, 'probe.zip');
  writeFileSync(input, zip, { flag: 'wx' });
  try {
    return await servePreview(input, 0, undefined, false, 'native');
  } finally {
    unlinkSync(input);
  }
}

const buttons = new Map([
  ['play', 'Space'],
  ['up', 'ArrowUp'],
  ['down', 'ArrowDown'],
  ['left', 'ArrowLeft'],
  ['right', 'ArrowRight'],
  ['select', 'Enter'],
  ['fastforward', 'PageDown'],
  ['fwd', 'PageDown'],
  ['rev', 'PageUp'],
  ['info', '*'],
  ['back', 'Escape'],
]);

export async function press(page, simulator, { key, holdMs = 100 }) {
  if (!buttons.has(key)) throw failure('unsupported', 'Unknown Roku key');
  if (simulator === 'hosanna') return page.keyboard.press(buttons.get(key), { delay: holdMs });
  if (key === 'fastforward') key = 'fwd';
  await page.evaluate(key => brs.sendKeyDown(key), key);
  await delay(holdMs);
  await page.evaluate(key => brs.sendKeyUp(key), key);
}

// Schedule from the marker's captured frame. Measuring each offset from
// the same origin avoids adding the previous key hold to a reversal delay.
async function sendInputs(page, simulator, step, deadline) {
  const start = performance.now();
  let end = 0;
  for (const input of step.inputs ?? [{ key: step.key }]) {
    const { atMs = 0, holdMs = 100 } = input;
    if (!Number.isFinite(atMs) || !Number.isFinite(holdMs) || atMs < end || holdMs <= 0)
      throw failure('unsupported', 'Invalid or overlapping inputs');
    end = atMs + holdMs;
    const wait = Math.max(0, start + atMs - performance.now());
    if (Date.now() + wait + holdMs > deadline) throw failure('timeout', 'Input exceeds probe timeout');
    if (wait > 0) await delay(wait);
    await press(page, simulator, input);
  }
}

export async function runSimulator({ probe, simulator, modules, output }) {
  if (!['engine', 'hosanna'].includes(simulator)) throw new Error('Unknown simulator');
  if (!['hd', 'fhd'].includes(probe.resolution)) throw new Error('Unknown replay resolution');
  const engine = simulator === 'engine';
  const viewport = probe.resolution === 'fhd' ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
  const before = secureInput();
  const server = engine ? await serveEngine(modules, probe.zip, viewport) : await serveHosanna(output, probe.zip);
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  let browser, page;
  const lines = [],
    frames = [];
  try {
    browser = await chromium.launch({ channel: 'msedge', env: { ...process.env, HOME: userInfo().homedir } });
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    await context.route('**/*', route => {
      const url = route.request().url();
      return url.startsWith(origin + '/') ? route.continue() : route.abort();
    });
    page = await context.newPage();
    page.setDefaultTimeout(6000);
    let problem;
    const error = message => {
      const method = /(?:Unsupported [\w. ]+|ro\w+\.\w+)/i.exec(message.split('\n')[0]);
      problem ??= method ? failure('unsupported', method[0]) : failure('error', 'Simulator runtime error');
    };
    page.on('crash', () => error('Page crashed'));
    page.on('pageerror', e => error(e.message));
    page.on('console', message => {
      if (message.type() === 'error') return error(message.text());
      for (const line of message.text().split(/\r?\n/)) {
        if (probe.capture ? probe.capture.test(line) : line.startsWith('PROBE|')) lines.push(line);
      }
    });
    const url = new URL(origin);
    url.search = new URLSearchParams(probe.launch).toString();
    await page.goto(url.href);
    const deadline = Date.now() + probe.timeout;
    for (const [i, step] of [...probe.steps, { stop: probe.stop }].entries()) {
      const start = i ? lines.length : 0;
      if (i) await sendInputs(page, simulator, probe.steps[i - 1], deadline);
      while (!lines.slice(start).some(line => step.stop.test(line))) {
        if (problem) throw problem;
        if (Date.now() >= deadline) throw failure('timeout', 'No completion marker at checkpoint ' + (i + 1));
        await delay(40);
      }
      await delay(250); // let both compositors present the frame after the marker
      const path = join(output, simulator + '-' + (i + 1) + '.png');
      await page.screenshot({ path });
      if (problem) throw problem;
      frames.push(path);
    }
    return {
      port,
      lines,
      frames,
      screenshot: frames.at(-1),
      displayResolution: viewport.width + 'x' + viewport.height,
    };
  } finally {
    try {
      if (engine && page && !page.isClosed()) await page.evaluate(() => brs.terminate()).catch(() => {});
      await browser?.close();
    } finally {
      server.closeAllConnections();
      server.close();
      const after = secureInput();
      if (!before && after) throw new Error('Secure Input changed during replay');
    }
  }
}
