import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { basename, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { unzipSync } from 'fflate';
import { rokuDeploy } from 'roku-deploy';
import { ecp, withRoku } from './device.mjs';
import { digest, journey, recordLine, videoMetadata } from './gallery-capture.mjs';
import { assertOriginalCapture } from './gallery.mjs';
import { withControl } from './gallery-controls.mjs';

function consoleStream(socket, run, now) {
  let tail = '';
  socket.on('data', chunk => {
    const lines = (tail + chunk).split(/\r?\n/);
    tail = lines.pop().slice(-512);
    for (const line of lines) {
      if (/runtime error|syntax error|compilation failed/i.test(line)) {
        run.errors.push('Roku reported a script error');
        run.failure = 'error';
      } else recordLine(run, line, now());
    }
  });
}

async function observe(host, signal, record, options, run, title) {
  const request = path => {
    run.phase = path;
    return ecp(host, path, signal);
  };
  run.phase = 'console connection';
  const socket = createConnection({ host, port: 8085, signal }).setEncoding('utf8');
  socket.on('error', () => {});
  let recording;
  try {
    await once(socket, 'connect', { signal });
    const start = performance.now();
    const now = () => Math.round(performance.now() - start);
    consoleStream(socket, run, now);
    const active = async () => {
      const app = await request('query/active-app');
      return /<app\b[^>]*\bid=["']dev["'][^>]*>/.test(app) && app.includes('>' + title + '</app>');
    };
    try {
      await request('launch/dev');
    } catch (error) {
      if (!error.status) throw error;
      run.failure = 'error';
      run.errors.push('Roku launch returned HTTP ' + error.status);
      return;
    }
    await wait(1000, undefined, { signal });
    while (now() < 6000 && !(await active())) await wait(200, undefined, { signal });
    if (!(await active())) {
      run.gaps.push('Expected dev app and title not active');
      return;
    }
    run.activeMs = now();
    try {
      if (run.recordMotion) {
        run.recordRequestedMs = now();
        run.phase = 'HDMI start';
        record('start');
        recording = true;
        run.recordReadyMs = now();
      }
      await journey(run, {
        now,
        signal,
        active,
        press: key => request('keypress/' + key),
        screenshot: async i => {
          run.phase = 'screenshot ' + i;
          return basename(await rokuDeploy.takeScreenshot({ ...options, outFile: 'frame-' + i }));
        },
      });
      if (socket.destroyed) run.gaps.push('Console disconnected');
    } finally {
      if (recording) {
        run.recordStopMs = now();
        const phase = run.phase;
        run.phase = 'HDMI stop';
        const result = record('stop');
        run.phase = phase;
        const id = result.capture?.id ?? result.video?.id ?? result.recording?.captureId ?? result.id;
        if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{5,160}$/.test(id)) throw Error('Missing capture ID');
        recording = id;
      }
    }
    return recording;
  } finally {
    socket.destroy();
  }
}

export async function captureDevice(input, folder, run) {
  const control = run.variant === 'control';
  const sha = digest(input.zip);
  const resourcesSha = input.fixture && digest(input.fixture);
  if (sha !== run.sha || resourcesSha !== run.resourcesSha) throw Error('Hardware input drift');
  const row = assertOriginalCapture({ ...run, variant: 'original' });
  if ((row.mode === 'external') !== control) throw Error('External originals cannot run on Roku');
  const password = process.env.DEVICE_LAB_ROKU_PW || process.env.ROKU_DEVICE_PASSWORD;
  if (!password) throw Error('Set the lab Roku password as documented in refresh.md');
  const title = /^title=(.+)$/im.exec(Buffer.from(unzipSync(input.zip).manifest).toString())?.[1].trim();
  if (!title) throw Error('Missing app title');
  const { lines: videoId, ...profile } = await withRoku(async (host, signal, record) => {
    const options = {
      host,
      password,
      outDir: folder,
      outFile: 'sample.zip',
      packagePort: 80,
      packageUploadOverrides: {},
      autoLaunch: false,
      deleteInstalledChannel: false,
      failOnCompileError: true,
      timeout: 18000,
      logLevel: 'off',
    };
    const launch = async ({ zip, fixture, edits }, origin) => {
      if (origin) {
        run.sha = digest(zip);
        run.resourcesSha = digest(fixture);
        run.edits = edits;
        // The private endpoint is only needed to regenerate the byte-identical
        // control for both Edge sessions. Do not include it in the report.
        writeFileSync(join(folder, 'endpoint'), origin, { mode: 0o600, flag: 'wx' });
      }
      const file = join(folder, options.outFile);
      writeFileSync(file, zip, { flag: 'wx', mode: 0o600 });
      try {
        signal.throwIfAborted();
        await rokuDeploy.publish(options);
      } finally {
        unlinkSync(file);
      }
      signal.throwIfAborted();
      run.installed = true;
      return observe(host, signal, record, options, run, title);
    };
    try {
      return await (control ? withControl(host, signal, input, run.requests, launch) : launch(input));
    } catch {
      signal.throwIfAborted();
      const phase = run.phase ?? 'sideload or fixture setup';
      throw Error('Roku ' + run.id + ' failed at ' + phase);
    }
  });
  delete run.phase;
  Object.assign(run, profile, { homeAndRelease: true });
  if (videoId) {
    downloadVideo(videoId, folder);
    run.video = videoMetadata(folder, 'hdmi.mp4');
  }
}

// A remote Deck may finish publishing just after stop. Retry only the
// transfer of this exact capture after cleanup, never a new recording.
export function downloadVideo(id, folder, transfer = execFileSync) {
  const file = join(folder, 'hdmi.mp4');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      transfer('devdeck', ['download', id, '--output', file, '--deck', 'ms'], { stdio: 'ignore', timeout: 50000 });
      return;
    } catch {
      rmSync(file, { force: true });
    }
  }
  throw Error('Unable to download Device Deck recording');
}
