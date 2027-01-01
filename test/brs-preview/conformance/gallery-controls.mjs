// The gallery has 15 channels with hard-coded HTTP URLs. On hardware a
// rewritten channel is a separate control, never an original measurement.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createConnection, isIPv4 } from 'node:net';
import { unzipSync, zipSync } from 'fflate';

const local = ip => isIPv4(ip) && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);

export function makeControl(zip, fixture, origin) {
  const url = new URL(origin);
  if (
    !local(url.hostname) ||
    !url.port ||
    !/^\/offline-[0-9a-f]{20}\/$/.test(url.pathname) ||
    origin !== 'http://' + url.host + url.pathname
  )
    throw Error('Invalid control endpoint');
  const files = unzipSync(fixture);
  const hosts = new Set(Object.keys(files).map(name => name.split('/')[1]));
  const edits = [];
  function rewrite(name, bytes) {
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const result = text.replace(/https?:\/\/([^/\s"<>']+)\//gi, (prefix, host) => {
      if (host === 'www.w3.org' || prefix === 'https://devtools.web.roku.com/') return prefix;
      if (prefix !== 'http://' + host + '/' || !hosts.has(host)) throw Error('Unmapped control host');
      if (!name.startsWith('http/')) edits.push(name);
      return origin + 'http/' + host + '/';
    });
    const audit = result
      .replace(
        /(?:xmlns:xsi|xsi:noNamespaceSchemaLocation)\s*=\s*"https?:\/\/(?:www.w3.org|devtools.web.roku.com)[^"]*"/gi,
        ''
      )
      .replaceAll(origin, '');
    if (/https?:\/\//i.test(audit)) throw Error('Unmapped network reference');
    return Buffer.from(result);
  }
  const responses = {};
  for (const name of Object.keys(files)) {
    if (name.endsWith('.xml')) files[name] = rewrite(name, files[name]);
    responses[origin.replace('://', '/') + name] = files[name];
  }
  const entries = unzipSync(zip);
  for (const name in entries) {
    if (name === 'manifest' || /\.(brs|bs|xml|json|txt|ini)$/i.test(name)) entries[name] = rewrite(name, entries[name]);
  }
  if (!edits.length) throw Error('No control substitutions');
  const options = { mtime: new Date(2000, 0, 1), level: 0 };
  return { zip: zipSync(entries, options), fixture: zipSync(responses, options), files, edits };
}

export function mime(name, bytes) {
  return name.endsWith('.xml') ? 'text/xml' : bytes[0] === 255 ? 'image/jpeg' : 'image/png';
}

export async function withControl(host, signal, input, requests, run) {
  // Select the local interface for this leased device, never a wildcard.
  const route = createConnection({ host, port: 8060, signal });
  let ip;
  try {
    await once(route, 'connect', { signal });
    ip = route.localAddress;
  } finally {
    route.destroy();
  }
  if (!local(host) || !local(ip)) throw Error('Expected a private lab network');
  const prefix = '/offline-' + randomBytes(10).toString('hex') + '/';
  let control;
  const server = createServer((req, res) => {
    if (req.socket.remoteAddress !== host || !['GET', 'HEAD'].includes(req.method) || !req.url.startsWith(prefix)) {
      return res.writeHead(404).end();
    }
    const name = req.url.slice(prefix.length);
    if (!control || !Object.hasOwn(control.files, name)) {
      requests.missing++;
      return res.writeHead(404).end();
    }
    const bytes = control.files[name];
    requests.hits.push(name);
    res.writeHead(200, {
      'Content-Type': mime(name, bytes),
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
    });
    res.end(bytes);
  });
  server.on('connection', socket => {
    if (socket.remoteAddress !== host) socket.destroy();
  });
  try {
    server.listen(0, ip);
    await once(server, 'listening', { signal });
    const origin = 'http://' + ip + ':' + server.address().port + prefix;
    control = makeControl(input.zip, input.fixture, origin);
    return await run(control, origin);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
