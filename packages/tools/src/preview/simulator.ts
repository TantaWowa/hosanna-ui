import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdtempSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { basename, join } from 'node:path';
import { readSimulatorConfig } from './simulator-config';
import { respondToPreview, type PreviewResponse } from './http';
import {
  handlePreviewSessionHttp,
  hasPreviewSessionOptions,
  PreviewSession,
  previewSessionOptionsFromEnv,
  type PreviewSessionOptions,
} from './session';

const path = '/__hosanna-preview';
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
type Build = (cwd: string, project: string, signal: AbortSignal) => Promise<PreviewResponse>;

export function simulatorProject(cwd: string, mode: string) {
  if (process.env.HOSANNA_RUN_PLATFORM !== 'browser' || process.env.HOSANNA_RUN_TARGET !== 'emulator' ||
      process.env.HOSANNA_RUN_ENV !== 'dev' || mode === 'production' || mode === 'prod') return;
  const file = (name: string) => lstatSync(join(cwd, name), { throwIfNoEntry: false })?.isFile();
  if (!file('platforms/roku/src/manifest') || !file('node_modules/@tantawowa/hsc/package.json')) return;
  const project = ['platforms/hsconfig-roku.dev.json', 'platforms/hsconfig-roku.json'].find(file);
  if (!project) return;
  try {
    readSimulatorConfig(cwd, project);
    return project;
  } catch {
    // A custom Roku project must not prevent the ordinary JavaScript dev server from running.
    return;
  }
}

function buildSnapshot(cwd: string, project: string, signal: AbortSignal) {
  const dir = mkdtempSync(join(cwd, '.hst-preview-'));
  return new Promise<PreviewResponse>((resolve, reject) => {
    const child = fork(join(__dirname, 'simulator-build.js'), [basename(dir), project], {
      cwd, detached: true, serialization: 'advanced', execArgv: [],
    });
    // Include the npm HSC launcher and its compiler subprocess on cancellation.
    function cancel() {
      if (!child.pid) return;
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* Already exited. */ }
    }
    signal.addEventListener('abort', cancel, { once: true });
    process.once('exit', cancel);
    let result: { output?: PreviewResponse; error?: string };
    child.once('message', message => { result = message as typeof result; });
    child.once('error', reject);
    child.once('close', () => {
      signal.removeEventListener('abort', cancel);
      process.removeListener('exit', cancel);
      if (!signal.aborted && result?.output) resolve(result.output);
      else reject(Error(result?.error || 'BrightScript build stopped. Retry the build.'));
    });
  }).finally(() => rmSync(dir, { recursive: true, force: true }));
}

export function createSimulator(
  cwd: string,
  project: string,
  build: Build = buildSnapshot,
  sessionOptions?: PreviewSessionOptions
) {
  const effectiveSessionOptions = hasPreviewSessionOptions(sessionOptions)
    ? sessionOptions
    : previewSessionOptionsFromEnv();
  const previewSession = effectiveSessionOptions ? new PreviewSession(effectiveSessionOptions) : undefined;
  const session = previewSession?.sessionId ?? randomUUID();
  let pending: AbortController | undefined;
  let snapshot: PreviewResponse | undefined;
  let closed = false;
  const profile = encodeURIComponent(process.env.HS_BUILD_PROFILE ?? '');
  const meta = (hash = '') =>
    `<meta name="hst-simulator" content="${session}" data-build="${hash}" data-profile="${profile}">`;
  return {
    html: (html: string) => html.replace(/<head\b[^>]*>/i, match => match + meta()),
    close() {
      closed = true;
      pending?.abort();
      snapshot = undefined;
    },
    async handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
      if (!req.url?.startsWith(path + '/')) return next();
      const { remoteAddress, localPort } = req.socket;
      const host = req.headers.host;
      const origin = 'http://' + host;
      if (closed || !remoteAddress || !loopback.has(remoteAddress) ||
          !['localhost', '127.0.0.1', '[::1]'].some(name => host === name + ':' + localPort) ||
          (req.headers.origin && req.headers.origin !== origin) ||
          ![undefined, 'none', 'same-origin'].includes(req.headers['sec-fetch-site'] as string)) {
        res.writeHead(403).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      const subPath = req.url.slice(path.length);
      if (previewSession && (subPath === '/__hst' || subPath.startsWith('/__hst/'))) {
        return handlePreviewSessionHttp(req, res, previewSession, undefined, subPath);
      }
      if (req.url === path + '/build') {
        if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['x-hst-session'] !== session ||
            req.headers['transfer-encoding'] || Number(req.headers['content-length'] ?? '0') !== 0) {
          res.writeHead(403).end();
          return;
        }
        if (pending) {
          res.writeHead(409).end('Another BrightScript build is still running. Retry in a moment.');
          return;
        }
        const controller = pending = new AbortController();
        res.once('close', () => controller.abort());
        try {
          const preview = await build(cwd, project, controller.signal);
          if (controller.signal.aborted) return;
          const hash = preview.channel?.sha256;
          const page = preview.routes.get('/');
          if (!hash || !page || !preview.previewId) throw Error('Incomplete BrightScript build. Retry the build.');
          page[1] = String(page[1]).replace('<title>', meta(hash) + '<title>');
          snapshot = preview;
          console.info('[hst] BrightScript channel SHA-256: ' + hash);
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: preview.previewId }));
        } catch (error) {
          if (controller.signal.aborted) return;
          const message = error instanceof Error ? error.message : 'BrightScript build failed.';
          console.error('[hst] ' + message);
          res.writeHead(422, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
        } finally {
          pending = undefined;
        }
        return;
      }
      const prefix = path + '/' + snapshot?.previewId;
      if (snapshot && req.url.startsWith(prefix + '/')) return respondToPreview(req, res, snapshot, prefix);
      // System fonts resolve one directory above app.js in the SDK.
      if (snapshot && req.url.startsWith(path + '/assets/fonts/')) return respondToPreview(req, res, snapshot, path);
      res.writeHead(410, { 'Content-Type': 'text/plain; charset=utf-8' }).end('This build has expired. Open the HST dev URL and restart in BrightScript.');
    },
  };
}
