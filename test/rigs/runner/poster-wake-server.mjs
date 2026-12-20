// Run on a reachable LAN interface. Use a new run name in posterWakeBase per launch.
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';

const [host, device] = process.argv.slice(2);
if (!isIPv4(host) || !isIPv4(device)) {
  throw new Error('Usage: node test/rigs/runner/poster-wake-server.mjs <LAN IPv4> <Roku IPv4>');
}

const photos = new Map();
for (const id of ['1015', '1018', '1039', '1016']) {
  const response = await fetch(`https://picsum.photos/id/${id}/512/608`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok || response.headers.get('content-type') !== 'image/jpeg') {
    throw new Error(`Photo ${id} unavailable (HTTP ${response.status})`);
  }
  photos.set(id, Buffer.from(await response.arrayBuffer()));
}

const held = new Set();
createServer((request, response) => {
  const match = /^\/([a-zA-Z0-9_-]+)\/id\/(\d+)\/512\/608$/.exec(request.url);
  if (request.method !== 'GET' || request.socket.remoteAddress !== device || !match || !photos.has(match[2])) {
    response.writeHead(404).end();
    return;
  }
  const [, run, id] = match;
  const log = action => console.log(new Date().toISOString(), run, id, action);
  if (id === '1018' && !held.has(run)) {
    held.add(run);
    log('first request held');
    const timeout = setTimeout(() => response.destroy(), 90000);
    response.on('close', () => {
      clearTimeout(timeout);
      log('held connection closed');
    });
    return;
  }
  const image = photos.get(id);
  // A ready slide can be served from Roku's cache independently of the SDK binding.
  const cache = run.endsWith('-slides') && id === '1015' ? 'max-age=600' : 'no-store';
  response.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': image.length, 'Cache-Control': cache });
  response.end(image);
  log('served');
}).listen(18962, host, () => console.log(`Ready for ${device} at http://${host}:18962/<run>`));
