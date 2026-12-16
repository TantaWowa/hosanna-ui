// The caller owns the lease. Resolve the target only through that session on ms.
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { deploy } from 'roku-deploy';
import WebSocket from 'ws';

const [leaseFile, packageRoot, out, mode] = process.argv.slice(2);
const modes = ['fixture', 'replay', 'media', 'live-smoke', 'live', 'live-taps', 'live-media',
  'live-relaunch', 'live-samples', 'live-samples-media', 'live-samples-smoke'];
if (!modes.includes(mode)) throw new Error('Supply LEASE PACKAGE_DIR OUTPUT_DIR ' + modes.join('|'));
const { session, leaseToken } = JSON.parse(await readFile(leaseFile, 'utf8'));
const grant = { sessionId: session.id, leaseToken };
function deck(...args) {
  const child = spawnSync('devdeck', ['--deck', 'ms', ...args, '--json'], { encoding: 'utf8', timeout: 30000 });
  if (child.status !== 0) throw new Error('Device Deck operation failed: ' + args[0]);
  return JSON.parse(child.stdout);
}
const capabilities = deck('call', 'devices.capabilities', JSON.stringify(grant));
const device = capabilities.result.device;
if (capabilities.observation.sessionId !== session.id || device.id !== session.deviceId || device.id !== 'roku-aa529c42780d3914efac' ||
    device.name !== 'Roku Ultra' || device.platform !== 'Roku' || !net.isIPv4(device.connection.host) ||
    session.expiresAt < Date.now() + 240000) throw new Error('Expected a live lease for the non-CI Roku Ultra on ms');
if (!process.env.ROKU_DEVPASSWORD) throw new Error('Set the developer password in the environment');
const host = device.connection.host;
const ecp = async (action, method = 'POST') => {
  const res = await fetch('http://' + host + ':8060/' + action, { method, signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(action + ' returned ' + res.status);
  return res.text();
};
await mkdir(out);
const info = await ecp('query/device-info', 'GET');
const hardware = { id: device.id, name: device.name, mode };
for (const field of ['model-number', 'software-version', 'software-build', 'build-number']) {
  hardware[field] = info.match(new RegExp('<' + field + '>(.*?)</'))?.[1];
}
console.log(hardware);
await writeFile(path.join(out, 'hardware.json'), JSON.stringify(hardware, undefined, 2));

let log = '';
const waitFor = async (needle, maxMs = 15000) => {
  const end = Date.now() + maxMs;
  while (!log.includes(needle)) {
    if (Date.now() > end || /Brightscript Debugger>|runtime error|Compilation Error|Syntax Error|Error parsing XML|EXIT_JAVASCRIPT_EXCEPTION/i.test(log)) {
      throw new Error('Missing ' + needle + ', see device.log');
    }
    await pause(100);
  }
};
const socket = net.createConnection(8085, host);
socket.setEncoding('utf8').on('data', data => log += data);
const packets = [];
let trace;
let recording = false;
const credentials = ['--session', session.id, '--lease=' + leaseToken];
const save = (capture, filename) => {
  if (capture.status !== 'completed' || capture.deviceId !== session.deviceId) throw new Error('Invalid capture: ' + filename);
  deck('download', capture.id, '--output', path.resolve(out, filename));
};
const shot = name => save(deck('screenshot', ...credentials, '--mode', 'clean'), name + '.png');
try {
  await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  // Port 8085 replays the tail of the preceding developer channel on connect.
  await pause(600);
  log = '';
  const install = () => deploy({ host, password: process.env.ROKU_DEVPASSWORD, rootDir: path.resolve(packageRoot),
    outDir: path.resolve(out), files: ['**/*', '!**/*.map', '!**/.DS_Store'], timeout: 20000, logLevel: 'error' });
  const relaunch = mode === 'live-relaunch';
  if (relaunch) {
    // Establish the package under this lease. Only trace the second launch.
    await install();
    await waitFor('LIVE_READY', 24000);
    await pause(1100);
    await ecp('keypress/Back');
    await waitFor('LIVE_SHUTDOWN');
    await pause(1500);
    if (/LIVE_JS_ERROR|LIVE_TX_ERROR|runtime error/i.test(log)) throw new Error('Initial launch failed');
    log = '';
  }
  await ecp('perfetto/enable/dev');
  trace = new WebSocket('ws://' + host + ':8060/perfetto-session');
  trace.on('message', bytes => packets.push(bytes));
  await once(trace, 'open', { signal: AbortSignal.timeout(5000) });
  if (relaunch) await ecp('launch/dev');
  else await install();
  await waitFor('------ Running dev');
  log = log.slice(log.lastIndexOf('------ Running dev'));
  if (mode.startsWith('live')) {
    const { runLive } = mode.startsWith('live-samples') ? await import('./live/samples/journey.mjs') : await import('./live/journey.mjs');
    await runLive({ mode, packageRoot, out, ecp, waitFor, shot, startVideo() {
      deck('record', 'start', ...credentials, '--mode', 'clean');
      recording = true;
    }, stopVideo() {
      const video = deck('record', 'stop', ...credentials);
      recording = false;
      save(video, 'scroll.mp4');
    } });
  } else if (mode === 'fixture') {
    await waitFor('SPIKE_CAPTURE_END', 35000);
    console.log('Captured ' + (log.match(/SPIKE_FRAME /g) ?? []).length + ' native snapshots');
    await waitFor('SPIKE_IDLE ', 100000);
  } else {
    await waitFor('SPIKE_READY');
    console.log('Mounted and ready');
    const press = async (key, ms = 400) => {
      await ecp('keypress/' + key);
      await pause(ms);
    };
    const hold = async (key, ms, marker) => {
      await ecp('keydown/' + key);
      try {
        if (marker) await waitFor(marker, ms);
        else await pause(ms);
      } finally {
        await ecp('keyup/' + key);
      }
      await pause(260);
    };
    await pause(3000);
    await press('Select');
    if (mode === 'media') shot('changed');
    await press('Play');
    if (mode === 'media') {
      // Pause briefly on the sticky transition for HDMI evidence, outside the timing runs.
      await hold('Down', 155);
      shot('sticky');
      deck('record', 'start', ...credentials, '--mode', 'clean');
      recording = true;
      await pause(450);
    }
    await hold('Down', 4500, 'SPIKE_END_vertical');
    await press('Select');
    await press('Select');
    for (const ms of [180, 240, 300]) await hold('Right', ms);
    await hold('Right', 6500, 'SPIKE_END_horizontal');
    if (mode === 'media') {
      const video = deck('record', 'stop', ...credentials);
      recording = false;
      save(video, 'scroll.mp4');
      shot('recycled');
    }
    await press('Play', 800);
    await press('Info');
    await waitFor('SPIKE_RESULT ');
  }
  await pause(300);
  if (/LIVE_JS_ERROR|LIVE_TX_ERROR|SPIKE_TX_ERROR|runtime error|Return type mismatch|BrightScript Debugger>|syntax error/i.test(log)) {
    throw new Error('Device reported a failure, see device.log');
  }
} finally {
  if (recording) {
    try { deck('record', 'stop', ...credentials); } catch { console.warn('Recording interrupted'); }
  }
  socket.destroy();
  if (trace) trace.terminate();
  await writeFile(path.join(out, 'profile.trace'), Buffer.concat(packets));
  await writeFile(path.join(out, 'device.log'), log.replaceAll(process.env.ROKU_DEVPASSWORD, '[redacted]'), { mode: 0o600 });
  console.log('Received ' + log.length + ' log bytes and ' + packets.length + ' trace packets');
  await ecp('keypress/Home').catch(() => undefined);
  await ecp('perfetto/disable/dev').catch(() => undefined);
}
