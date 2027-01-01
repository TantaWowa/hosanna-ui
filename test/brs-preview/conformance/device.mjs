// Test-only, exclusive Device Deck capture. Do not expose command output, device
// addresses, serials or raw ECP/console responses in reports or exceptions.
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { createConnection, isIPv4 } from 'node:net';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { rokuDeploy } from 'roku-deploy';

function deck(...args) {
  try {
    return JSON.parse(
      execFileSync('devdeck', [...args, '--deck', 'ms', '--json'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 30_000,
      })
    );
  } catch {
    throw new Error('Device Deck ' + args[0] + ' failed on ms');
  }
}

export async function ecp(host, path, signal) {
  // A busy player can briefly decline ECP. Only setup and cleanup are
  // safe to retry. Preserve the exact launch, key order and observation times.
  try {
    return await sendEcp(host, path, signal);
  } catch (error) {
    if (path !== 'query/device-info' && path !== 'keypress/Home') throw error;
    if (signal?.aborted || (error.status && error.status !== 503)) throw error;
    await wait(200, undefined, { signal });
    return sendEcp(host, path, signal);
  }
}

async function sendEcp(host, path, signal) {
  let status;
  try {
    const response = await fetch('http://' + host + ':8060/' + path, {
      method: path.startsWith('query/') ? 'GET' : 'POST',
      redirect: 'error',
      // Launch can take longer than navigation to return a definitive
      // HTTP result. Retain the enclosing lease and probe deadlines.
      signal: AbortSignal.any([AbortSignal.timeout(path === 'launch/dev' ? 22_500 : 5000), signal].filter(Boolean)),
    });
    if (response.ok) return await response.text();
    status = response.status;
  } catch {
    /* Keep the ECP error private. */
  }
  throw Object.assign(new Error('Roku ' + path + ' failed'), { status });
}

function profile(xml, serial) {
  const field = name => xml.match(new RegExp('<' + name + '>([^<]+)</' + name + '>'))?.[1];
  if (!serial || field('serial-number') !== serial) throw new Error('Leased Roku identity mismatch');
  const model = field('model-number');
  const os = field('software-version');
  const sizes = new Map([
    ['720p', '1280x720'],
    ['1080p', '1920x1080'],
    ['2160p', '3840x2160'],
  ]);
  const displayResolution = sizes.get(field('ui-resolution'));
  if (!displayResolution || !/^\d{4}[A-Z]+$/.test(model) || !/^\d+(\.\d+)+$/.test(os)) {
    throw new Error('Unknown Roku model, OS or UI resolution');
  }
  return { model, os, displayResolution };
}

// Never send input until identity matches. Cleanup has its own deadline so
// cancellation of a capture cannot cancel returning to Home.
async function returnHome(request, host) {
  await request(host, 'keypress/Home');
  const deadline = AbortSignal.timeout(5000);
  while (!deadline.aborted) {
    const app = await request(host, 'query/active-app', deadline);
    if (/<app\b[^>]*\stype=["']home["']/i.test(app)) return;
    await wait(200);
  }
  throw new Error('Roku Home unconfirmed');
}

function release(command, id, token) {
  const close = () => command('release', '--session', id, '--lease', token);
  let closed;
  try {
    closed = close();
  } catch {
    closed = close(); // retry a transient Deck failure once, using the same lease
  }
  if (closed.id !== id || closed.state !== 'closed') throw new Error('Unconfirmed Device Deck release');
}

export async function withRoku(run, { command = deck, request = ecp } = {}) {
  const inventory = state => command('devices', '--platform', 'Roku', '--kind', 'physical', '--state', state);
  const device = inventory('free').find(
    d =>
      d.online &&
      !d.locked &&
      !/\bci\b/i.test(d.name) &&
      d.platform === 'Roku' &&
      d.kind === 'physical' &&
      d.connection?.serial &&
      isIPv4(d.connection.host)
  );
  if (!device) throw new Error('No free physical non-CI Roku on ms');
  const controller = new AbortController();
  const interrupt = () => controller.abort(new Error('Capture interrupted'));
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  for (const signal of signals) process.on(signal, interrupt);
  try {
    const { session, leaseToken } = command(
      'reserve',
      '--device',
      device.id,
      '--owner',
      'hosanna-probe-refresh',
      '--reason',
      'Offline SceneGraph reference capture',
      '--ttl',
      '5'
    );
    try {
      if (!session.id || !leaseToken || session.state !== 'active' || session.deviceId !== device.id) {
        throw new Error('Invalid Device Deck reservation');
      }
      const target = inventory('reserved').find(d => d.id === session.deviceId);
      if (
        !target ||
        target.connection?.host !== device.connection.host ||
        target.connection.serial !== device.connection.serial
      ) {
        throw new Error('Lease target changed');
      }
      const { host, serial } = target.connection;
      // The longest reviewed grid takes at least 71.6 s after launch. Allow
      // time to publish it and still leave half the five-minute lease for cleanup.
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(150_000)]);
      const metadata = profile(await request(host, 'query/device-info', signal), serial);
      try {
        signal.throwIfAborted();
        // Only the lease owner can record the active session. Keep the
        // credential out of capture drivers, reports and error messages.
        const record = action => command('record', action, '--session', session.id, '--lease', leaseToken);
        const lines = await run(host, signal, record);
        signal.throwIfAborted();
        return { ...metadata, lines };
      } finally {
        await returnHome(request, host);
        signal.throwIfAborted();
      }
    } finally {
      release(command, session.id, leaseToken);
    }
  } finally {
    for (const signal of signals) process.off(signal, interrupt);
  }
}

// A launch can close the existing console. Reconnect without relaunching or
// splicing partial runs together. Require one complete trace before the deadline.
async function trace(host, signal) {
  let launched = false;
  while (!signal.aborted) {
    const socket = createConnection({ host, port: 8085, signal }).setEncoding('utf8');
    socket.on('error', () => {}); // a disconnect during the ECP launch is handled below
    try {
      await once(socket, 'connect', { signal });
      if (!launched) {
        await ecp(host, 'launch/dev', signal);
        launched = true;
      }
      const lines = [];
      let tail = '';
      for await (const chunk of socket) {
        const parts = (tail + chunk).split(/\r?\n/);
        tail = parts.pop();
        for (const line of parts) {
          if (line.startsWith('PROBE|')) lines.push(line);
          if (line === 'PROBE|done') return lines;
        }
      }
    } catch (error) {
      if (!['ECONNRESET', 'ECONNREFUSED', 'EPIPE'].includes(error.code)) break;
    } finally {
      socket.destroy();
    }
    await wait(50);
  }
  throw new Error('Roku launch or console capture failed before the completion marker');
}

export async function captureDevice(probe, output) {
  const password = process.env.DEVICE_LAB_ROKU_PW || process.env.ROKU_DEVICE_PASSWORD;
  if (!password) throw new Error('Set DEVICE_LAB_ROKU_PW or ROKU_DEVICE_PASSWORD');
  writeFileSync(join(output, 'probe.zip'), probe.zip, { flag: 'wx', mode: 0o600 });
  const captured = await withRoku(async (host, signal) => {
    try {
      await rokuDeploy.publish({
        host,
        password,
        outDir: output,
        outFile: 'probe.zip',
        autoLaunch: false,
        deleteInstalledChannel: false,
        packagePort: 80,
        packageUploadOverrides: {},
        failOnCompileError: true,
        logLevel: 'off',
        timeout: 20_000,
      });
    } catch {
      throw new Error('Roku sideload failed');
    }
    signal.throwIfAborted();
    // Explicit launch also covers an identical package already on the device.
    return trace(host, AbortSignal.any([signal, AbortSignal.timeout(probe.timeout)]));
  });
  console.error('Roku Home confirmed and Device Deck session closed on ms');
  return captured;
}
